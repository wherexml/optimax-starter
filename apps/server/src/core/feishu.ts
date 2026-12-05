// Feishu Enterprise OAuth 2.0 + PKCE S256 with zero third-party OAuth dependencies:
// Node 24 `fetch` + `node:crypto` only. Validates tenant_key and strips upstream secrets.
import { performance } from "node:perf_hooks";
import {
  DEFAULT_FEISHU_LABEL,
  type FeishuAuthTestResponse,
  type FeishuRegion,
} from "@optimax-starter/api";
import { getCorsOrigin } from "./config";
import { isSecureUrl, OidcError, readSecretValue } from "./oidc";

export const FEISHU_REGION_ENDPOINTS: Record<
  FeishuRegion,
  { authorizeUrl: string; apiBase: string }
> = {
  feishu: {
    authorizeUrl: "https://accounts.feishu.cn/open-apis/authen/v1/authorize",
    apiBase: "https://open.feishu.cn",
  },
  lark: {
    authorizeUrl: "https://accounts.larksuite.com/open-apis/authen/v1/authorize",
    apiBase: "https://open.larksuite.com",
  },
};

const DEFAULT_FEISHU_AUTHORIZE_URL = FEISHU_REGION_ENDPOINTS.feishu.authorizeUrl;
const DEFAULT_FEISHU_API_BASE = FEISHU_REGION_ENDPOINTS.feishu.apiBase;
const FETCH_TIMEOUT_MS = 10_000;
const TENANT_PROBE_TIMEOUT_MS = 5_000;
const MAX_BODY_BYTES = 256 * 1024;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function inferFeishuRegion(apiBase?: string | null): FeishuRegion {
  if (!apiBase) return "feishu";
  try {
    const host = new URL(apiBase).hostname.toLowerCase();
    return host.endsWith("larksuite.com") ? "lark" : "feishu";
  } catch {
    return "feishu";
  }
}

export function getDefaultFeishuCallbackUrl(env: NodeJS.ProcessEnv = process.env): string {
  const origin = (env.CORS_ORIGIN?.trim() || getCorsOrigin()).replace(/\/+$/, "");
  return `${origin}/console/auth/sso/feishu/callback`;
}

export type FeishuConfig = {
  providerId: "feishu";
  label: string;
  appId: string;
  appSecret: string;
  tenantKey: string;
  redirectUri: string;
  allowEmailLink: boolean;
  autoProvision: boolean;
  authorizeUrl: string;
  apiBase: string;
};

export type FeishuIdentity = {
  openId: string;
  unionId?: string;
  name: string;
  email?: string;
};

function cleanDisplayText(raw: unknown, max: number): string {
  if (typeof raw !== "string") return "";
  const cleaned = [...raw]
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join("")
    .trim();
  return cleaned ? cleaned.slice(0, max) : "";
}

function normalizeEmail(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 254 || !EMAIL_RE.test(trimmed)) return undefined;
  return trimmed;
}

/** Returns null when Feishu OAuth is disabled or required fields/URLs are invalid. */
export function getFeishuConfig(env: NodeJS.ProcessEnv = process.env): FeishuConfig | null {
  if (env.AUTH_FEISHU_ENABLED !== "true") return null;
  const appId = env.AUTH_FEISHU_APP_ID?.trim();
  const appSecret = readSecretValue(env, "AUTH_FEISHU_APP_SECRET_FILE", "AUTH_FEISHU_APP_SECRET");
  const tenantKey = env.AUTH_FEISHU_TENANT_KEY?.trim();
  if (!appId || !appSecret || !tenantKey) return null;

  const production = env.NODE_ENV === "production";
  const authorizeUrl = (env.AUTH_FEISHU_AUTHORIZE_URL?.trim() || DEFAULT_FEISHU_AUTHORIZE_URL).replace(
    /\/+$/,
    "",
  );
  const apiBase = (env.AUTH_FEISHU_API_BASE?.trim() || DEFAULT_FEISHU_API_BASE).replace(/\/+$/, "");
  const redirectUri = env.AUTH_FEISHU_REDIRECT_URI?.trim() || getDefaultFeishuCallbackUrl(env);

  if (
    !isSecureUrl(authorizeUrl, production) ||
    !isSecureUrl(apiBase, production) ||
    !isSecureUrl(redirectUri, production)
  ) {
    return null;
  }

  return {
    providerId: "feishu",
    label: cleanDisplayText(env.AUTH_FEISHU_LABEL, 60) || DEFAULT_FEISHU_LABEL,
    appId,
    appSecret,
    tenantKey,
    redirectUri,
    allowEmailLink: env.AUTH_FEISHU_ALLOW_EMAIL_LINK !== "false",
    autoProvision: env.AUTH_FEISHU_AUTO_PROVISION === "true",
    authorizeUrl,
    apiBase,
  };
}

export function buildFeishuAuthorizeUrl(
  config: Pick<FeishuConfig, "authorizeUrl" | "appId" | "redirectUri">,
  params: { state: string; codeChallenge: string },
): string {
  const url = new URL(config.authorizeUrl);
  url.searchParams.set("client_id", config.appId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

async function fetchFeishuJson(url: string, init: RequestInit): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch {
    throw new OidcError("token_failed", "feishu upstream request failed");
  }
  const contentType = res.headers.get("content-type") ?? "";
  const text = await res.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new OidcError("token_failed", "feishu upstream body too large");
  }
  if (!res.ok || !contentType.includes("application/json")) {
    throw new OidcError("token_failed", `feishu upstream status ${res.status}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new OidcError("token_failed", "feishu upstream invalid JSON");
  }
}

type FeishuTokenPayload = {
  code?: number;
  error?: string;
  access_token?: string;
};

type FeishuUserInfoPayload = {
  code?: number;
  data?: {
    tenant_key?: string;
    open_id?: string;
    union_id?: string;
    name?: string;
    en_name?: string;
    email?: string;
    enterprise_email?: string;
  };
};

/**
 * Exchanges an authorization code + PKCE verifier with Feishu v2 OAuth, fetches v1 user_info,
 * enforces `tenant_key === config.tenantKey`, and returns a sanitized identity without secrets.
 */
export async function verifyFeishuCode(
  config: FeishuConfig,
  code: string,
  codeVerifier: string,
): Promise<FeishuIdentity> {
  const tokenBody = (await fetchFeishuJson(`${config.apiBase}/open-apis/authen/v2/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      grant_type: "authorization_code",
      client_id: config.appId,
      client_secret: config.appSecret,
      redirect_uri: config.redirectUri,
      code,
      code_verifier: codeVerifier,
    }),
  })) as FeishuTokenPayload | null;

  if (
    !tokenBody ||
    typeof tokenBody !== "object" ||
    tokenBody.error ||
    (tokenBody.code !== undefined && tokenBody.code !== 0) ||
    typeof tokenBody.access_token !== "string" ||
    !tokenBody.access_token
  ) {
    throw new OidcError("token_failed", "feishu token exchange rejected");
  }

  const profileBody = (await fetchFeishuJson(`${config.apiBase}/open-apis/authen/v1/user_info`, {
    headers: { Authorization: `Bearer ${tokenBody.access_token}`, Accept: "application/json" },
  })) as FeishuUserInfoPayload | null;

  if (
    !profileBody ||
    typeof profileBody !== "object" ||
    profileBody.code !== 0 ||
    !profileBody.data ||
    typeof profileBody.data !== "object"
  ) {
    throw new OidcError("token_failed", "feishu user_info rejected");
  }

  const data = profileBody.data;
  if (typeof data.tenant_key !== "string" || data.tenant_key !== config.tenantKey) {
    throw new OidcError("tenant_forbidden", "feishu tenant mismatch");
  }

  const openId = typeof data.open_id === "string" ? data.open_id.trim() : "";
  if (!openId || openId.length > 255) {
    throw new OidcError("token_failed", "feishu open_id missing");
  }

  const unionId = cleanDisplayText(data.union_id, 128) || undefined;
  const name =
    cleanDisplayText(data.name, 80) || cleanDisplayText(data.en_name, 80) || "飞书用户";
  const email = normalizeEmail(data.enterprise_email) ?? normalizeEmail(data.email);

  return {
    openId: openId.slice(0, 128),
    ...(unionId ? { unionId } : {}),
    name,
    ...(email ? { email } : {}),
  };
}

type TenantTokenPayload = {
  code?: number;
  msg?: string;
  tenant_access_token?: string;
};

type TenantQueryPayload = {
  code?: number;
  data?: {
    tenant?: {
      name?: string;
      tenant_key?: string;
    };
  };
};

function mapFeishuProbeError(code?: number): string {
  switch (code) {
    case 10003:
    case 10014:
    case 20003:
      return "App ID 或 App Secret 无效，请检查应用凭据";
    case 10004:
    case 10012:
      return "飞书应用未启用或已被停用";
    case 10006:
      return "应用尚未发布或未开通企业自建应用能力";
    default:
      return code !== undefined
        ? `飞书凭据校验失败（错误码 ${code}），请核对 App ID、App Secret 与平台区域`
        : "飞书凭据校验失败，请检查应用凭据与网络连接";
  }
}

/**
 * Probes Feishu/Lark credentials via `auth/v3/tenant_access_token/internal` (zero extra scopes),
 * then performs a best-effort `tenant/v2/tenant/query` check if the app holds tenant read scope.
 */
export async function probeFeishuCredentials(params: {
  region: FeishuRegion;
  appId: string;
  appSecret: string;
  expectedTenantKey?: string;
  apiBaseOverride?: string;
}): Promise<FeishuAuthTestResponse> {
  const apiBase = (
    params.apiBaseOverride?.trim() || FEISHU_REGION_ENDPOINTS[params.region].apiBase
  ).replace(/\/+$/, "");
  const start = performance.now();

  let tokenBody: TenantTokenPayload | null = null;
  try {
    tokenBody = (await fetchFeishuJson(`${apiBase}/open-apis/auth/v3/tenant_access_token/internal`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        app_id: params.appId,
        app_secret: params.appSecret,
      }),
    })) as TenantTokenPayload | null;
  } catch {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - start),
      error: "无法连接飞书开放平台，请检查网络出口与平台区域（飞书 / Lark）",
    };
  }

  const latencyMs = Math.round(performance.now() - start);
  if (
    !tokenBody ||
    typeof tokenBody !== "object" ||
    tokenBody.code !== 0 ||
    typeof tokenBody.tenant_access_token !== "string" ||
    !tokenBody.tenant_access_token
  ) {
    return {
      ok: false,
      latencyMs,
      error: mapFeishuProbeError(typeof tokenBody?.code === "number" ? tokenBody.code : undefined),
    };
  }

  // Best-effort tenant_key check when the app also has tenant:tenant:readonly scope.
  try {
    const res = await fetch(`${apiBase}/open-apis/tenant/v2/tenant/query`, {
      headers: {
        Authorization: `Bearer ${tokenBody.tenant_access_token}`,
        Accept: "application/json",
      },
      redirect: "error",
      signal: AbortSignal.timeout(TENANT_PROBE_TIMEOUT_MS),
    });
    const contentType = res.headers.get("content-type") ?? "";
    if (res.ok && contentType.includes("application/json")) {
      const text = await res.text();
      if (text.length <= MAX_BODY_BYTES) {
        const tenantBody = JSON.parse(text) as TenantQueryPayload | null;
        const tenant = tenantBody?.code === 0 ? tenantBody.data?.tenant : undefined;
        const detectedTenantKey = cleanDisplayText(tenant?.tenant_key, 128);
        const detectedTenantName = cleanDisplayText(tenant?.name, 80);
        if (detectedTenantKey) {
          const expected = params.expectedTenantKey?.trim() ?? "";
          if (expected && detectedTenantKey !== expected) {
            return {
              ok: false,
              latencyMs,
              error: `企业租户标识不匹配：该应用属于「${detectedTenantName || detectedTenantKey}」`,
              detectedTenantKey,
              ...(detectedTenantName ? { detectedTenantName } : {}),
              tenantKeyMatched: false,
            };
          }
          return {
            ok: true,
            latencyMs,
            detectedTenantKey,
            ...(detectedTenantName ? { detectedTenantName } : {}),
            ...(expected ? { tenantKeyMatched: true } : {}),
          };
        }
      }
    }
  } catch {
    // Missing tenant read scope or transient timeout is non-fatal for OAuth-only apps.
  }

  return { ok: true, latencyMs };
}
