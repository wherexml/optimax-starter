import { randomUUID } from "node:crypto";
import {
  type ActorSource,
  type AuditChange,
  DEFAULT_FEISHU_LABEL,
  FEISHU_REGIONS,
  type FeishuAuthClearInput,
  type FeishuAuthSettingsResponse,
  type FeishuAuthSettingsUpdateInput,
  type FeishuAuthTestInput,
  type FeishuAuthTestResponse,
  type FeishuRegion,
} from "@optimax-starter/api";
import { accounts, authIdentities, systemSettings } from "@optimax-starter/db/schema/console";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../services";
import { auditResource, buildAuditChanges } from "./audit";
import {
  FEISHU_REGION_ENDPOINTS,
  type FeishuConfig,
  getDefaultFeishuCallbackUrl,
  getFeishuConfig,
  inferFeishuRegion,
  probeFeishuCredentials,
} from "./feishu";
import { type Party, Refusal, type Tx } from "./guards";
import { isSecureUrl } from "./oidc";
import { decryptSecret, encryptSecret, ensureSecretCipherKey } from "./secret-crypto";

export const SETTING_AUTH_FEISHU = "auth.feishu";
const AUTH_SECRETS_KEY_FILE = "auth-secrets.key";
const INITIAL_REVISION = "deployment";
const CACHE_TTL_MS = 2_000;

type Reader = Tx | typeof db;

const storedFeishuSchema = z
  .object({
    enabled: z.boolean(),
    region: z.enum(FEISHU_REGIONS),
    appId: z.string().max(128),
    /** base64(iv | ciphertext | tag); never returned to clients. */
    secretCipher: z.string().max(4096).optional(),
    tenantKey: z.string().max(128),
    label: z.string().max(60),
    redirectUri: z.string().max(512),
    allowEmailLink: z.boolean(),
    autoProvision: z.boolean(),
    disablePasswordLogin: z.boolean(),
    revision: z.uuid(),
  })
  .strict();

type StoredFeishuSettings = z.infer<typeof storedFeishuSchema>;

export interface EffectiveFeishuRuntime {
  feishu: FeishuConfig | null;
  disablePasswordLogin: boolean;
  source: "database" | "env" | "unconfigured";
}

let runtimeCache: { expiresAt: number; value: EffectiveFeishuRuntime } | null = null;

export function invalidateFeishuSettingsCache(): void {
  runtimeCache = null;
}

function feishuCipherKey(): Buffer {
  return ensureSecretCipherKey(AUTH_SECRETS_KEY_FILE);
}

function encryptFeishuSecret(plain: string): string {
  return encryptSecret(plain, SETTING_AUTH_FEISHU, feishuCipherKey());
}

function tryDecryptFeishuSecret(cipher?: string): string | undefined {
  if (!cipher) return undefined;
  try {
    return decryptSecret(cipher, SETTING_AUTH_FEISHU, feishuCipherKey());
  } catch {
    return undefined;
  }
}

async function readStoredSetting(reader: Reader = db) {
  const [row] = await reader
    .select({
      value: systemSettings.value,
      updatedAt: systemSettings.updatedAt,
      updatedBy: accounts.name,
    })
    .from(systemSettings)
    .leftJoin(accounts, eq(systemSettings.updatedBy, accounts.id))
    .where(eq(systemSettings.key, SETTING_AUTH_FEISHU));

  if (!row) {
    return { row: undefined, value: undefined, revision: INITIAL_REVISION };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.value);
  } catch {
    parsed = undefined;
  }
  const saved = storedFeishuSchema.safeParse(parsed);
  if (!saved.success) {
    return { row: undefined, value: undefined, revision: INITIAL_REVISION };
  }
  return { row, value: saved.data, revision: saved.data.revision };
}

async function readSuperAdminBindings(reader: Reader, actorId: number) {
  const boundRows = await reader
    .select({ accountId: accounts.id })
    .from(authIdentities)
    .innerJoin(accounts, eq(authIdentities.accountId, accounts.id))
    .where(
      and(
        eq(authIdentities.provider, "feishu"),
        eq(accounts.role, "super_admin"),
        eq(accounts.active, true),
      ),
    );
  const uniqueIds = new Set(boundRows.map((r) => r.accountId));
  return {
    selfFeishuBound: uniqueIds.has(actorId),
    boundSuperAdminCount: uniqueIds.size,
  };
}

function buildRuntimeFromStored(
  stored: StoredFeishuSettings,
  env: NodeJS.ProcessEnv = process.env,
): EffectiveFeishuRuntime {
  if (!stored.enabled) {
    return { feishu: null, disablePasswordLogin: false, source: "database" };
  }
  const appId = stored.appId.trim();
  const tenantKey = stored.tenantKey.trim();
  const appSecret = tryDecryptFeishuSecret(stored.secretCipher)?.trim();
  if (!appId || !tenantKey || !appSecret) {
    return { feishu: null, disablePasswordLogin: false, source: "database" };
  }

  const production = env.NODE_ENV === "production";
  const endpoints = FEISHU_REGION_ENDPOINTS[stored.region];
  const redirectUri = stored.redirectUri.trim() || getDefaultFeishuCallbackUrl(env);
  if (
    !isSecureUrl(endpoints.authorizeUrl, production) ||
    !isSecureUrl(endpoints.apiBase, production) ||
    !isSecureUrl(redirectUri, production)
  ) {
    return { feishu: null, disablePasswordLogin: false, source: "database" };
  }

  return {
    feishu: {
      providerId: "feishu",
      label: stored.label.trim() || DEFAULT_FEISHU_LABEL,
      appId,
      appSecret,
      tenantKey,
      redirectUri,
      allowEmailLink: stored.allowEmailLink,
      autoProvision: stored.autoProvision,
      authorizeUrl: endpoints.authorizeUrl,
      apiBase: endpoints.apiBase,
    },
    disablePasswordLogin: stored.disablePasswordLogin,
    source: "database",
  };
}

/**
 * Resolves active Feishu OAuth runtime configuration:
 * 1) database setting (`console_setting("auth.feishu")`) takes precedence and hot-reloads;
 * 2) when no database record exists, gracefully falls back to `AUTH_FEISHU_*` env vars.
 */
export async function getEffectiveFeishuRuntime(
  env: NodeJS.ProcessEnv = process.env,
): Promise<EffectiveFeishuRuntime> {
  const now = Date.now();
  if (env === process.env && runtimeCache && runtimeCache.expiresAt > now) {
    return runtimeCache.value;
  }

  const { value } = await readStoredSetting(db);
  let resolved: EffectiveFeishuRuntime;
  if (value) {
    resolved = buildRuntimeFromStored(value, env);
  } else {
    const envCfg = getFeishuConfig(env);
    resolved = {
      feishu: envCfg,
      disablePasswordLogin: Boolean(envCfg && env.AUTH_PASSWORD_LOGIN_ENABLED === "false"),
      source: envCfg ? "env" : "unconfigured",
    };
  }

  if (env === process.env) {
    runtimeCache = { expiresAt: now + CACHE_TTL_MS, value: resolved };
  }
  return resolved;
}

export async function getFeishuAuthSettingsPayload(
  actor: { id: number; role: string },
  reader: Reader = db,
  env: NodeJS.ProcessEnv = process.env,
): Promise<FeishuAuthSettingsResponse> {
  const editable = actor.role === "super_admin";
  const { row, value, revision } = await readStoredSetting(reader);
  const defaultCallbackUrl = getDefaultFeishuCallbackUrl(env);
  const bindings = editable
    ? await readSuperAdminBindings(reader, actor.id)
    : { selfFeishuBound: false, boundSuperAdminCount: 0 };

  if (value) {
    const hasSecret = Boolean(tryDecryptFeishuSecret(value.secretCipher));
    return {
      editable,
      enabled: value.enabled,
      region: value.region,
      appId: editable ? value.appId : "",
      hasSecret: editable ? hasSecret : false,
      tenantKey: editable ? value.tenantKey : "",
      label: value.label || DEFAULT_FEISHU_LABEL,
      redirectUri: editable ? value.redirectUri : "",
      defaultCallbackUrl,
      allowEmailLink: value.allowEmailLink,
      autoProvision: value.autoProvision,
      disablePasswordLogin: value.enabled && value.disablePasswordLogin,
      selfFeishuBound: bindings.selfFeishuBound,
      boundSuperAdminCount: bindings.boundSuperAdminCount,
      source: "database",
      updatedAt: row?.updatedAt?.toISOString() ?? null,
      updatedBy: row?.updatedBy ?? null,
      revision,
    };
  }

  const envCfg = getFeishuConfig(env);
  if (envCfg) {
    const region = inferFeishuRegion(envCfg.apiBase);
    const customRedirect = env.AUTH_FEISHU_REDIRECT_URI?.trim() ?? "";
    return {
      editable,
      enabled: true,
      region,
      appId: editable ? envCfg.appId : "",
      hasSecret: editable,
      tenantKey: editable ? envCfg.tenantKey : "",
      label: envCfg.label || DEFAULT_FEISHU_LABEL,
      redirectUri: editable ? customRedirect : "",
      defaultCallbackUrl,
      allowEmailLink: envCfg.allowEmailLink,
      autoProvision: envCfg.autoProvision,
      disablePasswordLogin: env.AUTH_PASSWORD_LOGIN_ENABLED === "false",
      selfFeishuBound: bindings.selfFeishuBound,
      boundSuperAdminCount: bindings.boundSuperAdminCount,
      source: "env",
      updatedAt: null,
      updatedBy: null,
      revision,
    };
  }

  return {
    editable,
    enabled: false,
    region: "feishu",
    appId: "",
    hasSecret: false,
    tenantKey: "",
    label: DEFAULT_FEISHU_LABEL,
    redirectUri: "",
    defaultCallbackUrl,
    allowEmailLink: true,
    autoProvision: false,
    disablePasswordLogin: false,
    selfFeishuBound: bindings.selfFeishuBound,
    boundSuperAdminCount: bindings.boundSuperAdminCount,
    source: "unconfigured",
    updatedAt: null,
    updatedBy: null,
    revision,
  };
}

function validateRedirectUri(raw: string, env: NodeJS.ProcessEnv = process.env): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const production = env.NODE_ENV === "production";
  if (!isSecureUrl(trimmed, production)) {
    throw new Refusal(
      400,
      production
        ? "自定义回调地址必须是有效的 https:// URL"
        : "自定义回调地址必须是有效的 http(s):// URL",
      "FEISHU_CONFIG_INVALID",
    );
  }
  return trimmed;
}

export async function saveFeishuAuthSettingsTx(
  tx: Tx,
  actor: Party & { role: string },
  input: FeishuAuthSettingsUpdateInput,
  actorSource: ActorSource = "human",
  env: NodeJS.ProcessEnv = process.env,
): Promise<FeishuAuthSettingsResponse> {
  const { value: existing, revision } = await readStoredSetting(tx);
  if (input.revision !== revision) {
    throw new Refusal(409, "飞书登录配置已更新，请刷新后重试", "FEISHU_CONFIG_CONFLICT");
  }

  const appId = input.appId.trim();
  const tenantKey = input.tenantKey.trim();
  const label = input.label?.trim() || DEFAULT_FEISHU_LABEL;
  const redirectUri = validateRedirectUri(input.redirectUri ?? "", env);
  const newSecret = input.appSecret?.trim() || undefined;

  const credentialsTargetChanged = Boolean(
    existing?.appId &&
      ((appId && appId !== existing.appId) || input.region !== existing.region),
  );

  let nextSecretCipher: string | undefined;
  let secretChanged = false;

  if (newSecret) {
    nextSecretCipher = encryptFeishuSecret(newSecret);
    secretChanged = true;
  } else if (existing?.secretCipher) {
    if (credentialsTargetChanged && input.enabled) {
      throw new Refusal(
        400,
        "更换 App ID 或平台区域后请重新填写 App Secret",
        "FEISHU_SECRET_REQUIRED",
      );
    }
    const decrypted = tryDecryptFeishuSecret(existing.secretCipher);
    if (decrypted) {
      nextSecretCipher = existing.secretCipher;
    } else if (input.enabled) {
      throw new Refusal(400, "原有密钥无法解密，请重新填写 App Secret", "FEISHU_SECRET_REQUIRED");
    }
  } else if (input.enabled) {
    // Allow adopting the env secret only when keeping the exact same appId + region from env.
    const envCfg = getFeishuConfig(env);
    if (
      envCfg &&
      envCfg.appId === appId &&
      inferFeishuRegion(envCfg.apiBase) === input.region
    ) {
      nextSecretCipher = encryptFeishuSecret(envCfg.appSecret);
    }
  }

  if (input.enabled) {
    if (!appId) {
      throw new Refusal(400, "启用飞书登录前请填写 App ID", "FEISHU_CONFIG_INVALID");
    }
    if (!nextSecretCipher) {
      throw new Refusal(400, "启用飞书登录前请填写 App Secret", "FEISHU_SECRET_REQUIRED");
    }
    if (!tenantKey) {
      throw new Refusal(
        400,
        "启用飞书登录前请填写企业租户标识（Tenant Key）",
        "FEISHU_CONFIG_INVALID",
      );
    }
  }

  const disablePasswordLogin = input.enabled ? input.disablePasswordLogin : false;
  if (disablePasswordLogin) {
    const { selfFeishuBound } = await readSuperAdminBindings(tx, actor.id);
    if (!selfFeishuBound) {
      throw new Refusal(
        400,
        "关闭账号密码登录前，请先在账户管理中为当前超级管理员绑定飞书 open_id，避免锁死控制台",
        "FEISHU_LOCKOUT_GUARD",
      );
    }
  }

  const nextRevision = randomUUID();
  const nextStored: StoredFeishuSettings = {
    enabled: input.enabled,
    region: input.region,
    appId,
    ...(nextSecretCipher ? { secretCipher: nextSecretCipher } : {}),
    tenantKey,
    label,
    redirectUri,
    allowEmailLink: input.allowEmailLink,
    autoProvision: input.autoProvision,
    disablePasswordLogin,
    revision: nextRevision,
  };

  const now = new Date();
  await tx
    .insert(systemSettings)
    .values({
      key: SETTING_AUTH_FEISHU,
      value: JSON.stringify(nextStored),
      updatedAt: now,
      updatedBy: actor.id,
    })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: {
        value: JSON.stringify(nextStored),
        updatedAt: now,
        updatedBy: actor.id,
      },
    });

  const beforeAudit = {
    enabled: existing?.enabled ?? false,
    region: (existing?.region ?? "feishu") as FeishuRegion,
    appId: existing?.appId ?? "",
    tenantKey: existing?.tenantKey ?? "",
    label: existing?.label ?? DEFAULT_FEISHU_LABEL,
    redirectUri: existing?.redirectUri ?? "",
    allowEmailLink: existing?.allowEmailLink ?? true,
    autoProvision: existing?.autoProvision ?? false,
    ssoOnlyLogin: existing ? existing.enabled && existing.disablePasswordLogin : false,
  };
  const afterAudit = {
    enabled: nextStored.enabled,
    region: nextStored.region,
    appId: nextStored.appId,
    tenantKey: nextStored.tenantKey,
    label: nextStored.label,
    redirectUri: nextStored.redirectUri,
    allowEmailLink: nextStored.allowEmailLink,
    autoProvision: nextStored.autoProvision,
    ssoOnlyLogin: nextStored.enabled && nextStored.disablePasswordLogin,
  };

  const changes: AuditChange[] = buildAuditChanges(beforeAudit, afterAudit, {
    enabled: "value",
    region: "value",
    appId: "value",
    tenantKey: "value",
    label: "value",
    redirectUri: "value",
    allowEmailLink: "value",
    autoProvision: "value",
    ssoOnlyLogin: "value",
  });
  if (secretChanged) {
    changes.push({ field: "appSecret", masked: true });
  }

  await auditResource(
    tx,
    "system.auth_feishu_update",
    actor,
    { code: SETTING_AUTH_FEISHU, name: "飞书企业登录" },
    {
      changes,
      ...(secretChanged ? { keyChanged: true } : {}),
      revision: nextRevision,
    },
    actorSource,
  );

  return getFeishuAuthSettingsPayload(actor, tx, env);
}

export async function clearFeishuAuthSettingsTx(
  tx: Tx,
  actor: Party & { role: string },
  input: FeishuAuthClearInput,
  actorSource: ActorSource = "human",
  env: NodeJS.ProcessEnv = process.env,
): Promise<FeishuAuthSettingsResponse> {
  const { value: existing, revision } = await readStoredSetting(tx);
  if (input.revision !== revision) {
    throw new Refusal(409, "飞书登录配置已更新，请刷新后重试", "FEISHU_CONFIG_CONFLICT");
  }
  if (existing) {
    await tx.delete(systemSettings).where(eq(systemSettings.key, SETTING_AUTH_FEISHU));
    await auditResource(
      tx,
      "system.auth_feishu_update",
      actor,
      { code: SETTING_AUTH_FEISHU, name: "飞书企业登录" },
      { cleared: true },
      actorSource,
    );
  }
  return getFeishuAuthSettingsPayload(actor, tx, env);
}

export async function testFeishuAuthSettings(
  input: FeishuAuthTestInput,
  env: NodeJS.ProcessEnv = process.env,
): Promise<FeishuAuthTestResponse> {
  const { value: existing, revision } = await readStoredSetting(db);
  if (input.revision !== revision) {
    throw new Refusal(409, "飞书登录配置已更新，请刷新后重试", "FEISHU_CONFIG_CONFLICT");
  }

  const appId = input.appId.trim();
  let appSecret = input.appSecret?.trim() || undefined;

  if (!appSecret) {
    if (existing?.secretCipher) {
      if (existing.appId && (appId !== existing.appId || input.region !== existing.region)) {
        throw new Refusal(
          400,
          "更换 App ID 或平台区域后请重新填写 App Secret",
          "FEISHU_SECRET_REQUIRED",
        );
      }
      appSecret = tryDecryptFeishuSecret(existing.secretCipher);
    } else {
      const envCfg = getFeishuConfig(env);
      if (
        envCfg &&
        envCfg.appId === appId &&
        inferFeishuRegion(envCfg.apiBase) === input.region
      ) {
        appSecret = envCfg.appSecret;
      }
    }
  }

  if (!appSecret) {
    throw new Refusal(400, "请填写 App Secret 后再测试连接", "FEISHU_SECRET_REQUIRED");
  }

  return probeFeishuCredentials({
    region: input.region,
    appId,
    appSecret,
    expectedTenantKey: input.tenantKey,
  });
}

/**
 * Prevents unbinding the last bound active super_admin while password login is disabled in DB settings.
 */
export async function assertCanUnbindFeishuTx(
  tx: Tx,
  target: { id: number; role: string },
): Promise<void> {
  if (target.role !== "super_admin") return;
  const { value } = await readStoredSetting(tx);
  if (!value?.enabled || !value.disablePasswordLogin) return;
  const { boundSuperAdminCount, selfFeishuBound } = await readSuperAdminBindings(tx, target.id);
  if (selfFeishuBound && boundSuperAdminCount <= 1) {
    throw new Refusal(
      400,
      "当前已关闭账号密码登录，无法解绑最后一个超级管理员的飞书身份；请先在系统配置中恢复密码登录",
      "FEISHU_LOCKOUT_GUARD",
    );
  }
}
