import {
  DEFAULT_FEISHU_LABEL,
  FEISHU_REGION_LABELS,
  type FeishuAuthSettingsResponse,
  type FeishuAuthSettingsUpdateInput,
  type FeishuAuthTestInput,
  type FeishuAuthTestResponse,
  type FeishuRegion,
} from "@optimax-starter/api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronDown, PlugZap, RotateCcw, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CopyableInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch, SwitchField } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { request } from "@/console-client";
import { FeishuLogo } from "@/features/auth/FeishuLogo";
import type { RegisterSettingsSection } from "./settings-controller";

export const FEISHU_AUTH_SETTINGS_KEY = ["feishu-auth-settings"] as const;

type Draft = {
  enabled: boolean;
  region: FeishuRegion;
  appId: string;
  appSecret: string;
  tenantKey: string;
  label: string;
  redirectUri: string;
  allowEmailLink: boolean;
  autoProvision: boolean;
  disablePasswordLogin: boolean;
};

const REGION_OPTIONS: readonly { value: FeishuRegion; label: string }[] = [
  { value: "feishu", label: FEISHU_REGION_LABELS.feishu },
  { value: "lark", label: FEISHU_REGION_LABELS.lark },
];

const toDraft = (settings: FeishuAuthSettingsResponse): Draft => ({
  enabled: settings.enabled,
  region: settings.region,
  appId: settings.appId,
  appSecret: "",
  tenantKey: settings.tenantKey,
  label: settings.label || DEFAULT_FEISHU_LABEL,
  redirectUri: settings.redirectUri,
  allowEmailLink: settings.allowEmailLink,
  autoProvision: settings.autoProvision,
  disablePasswordLogin: settings.disablePasswordLogin,
});

function isValidHttpUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.hash
    );
  } catch {
    return false;
  }
}

function ProbeResult({ result }: { result?: FeishuAuthTestResponse }) {
  if (!result) return null;
  if (result.ok) {
    const tenantSuffix = result.tenantKeyMatched
      ? `，已核对企业「${result.detectedTenantName || result.detectedTenantKey}」`
      : result.detectedTenantKey
        ? `，检测到企业「${result.detectedTenantName || result.detectedTenantKey}」`
        : "";
    return (
      <span role="status" className="text-xs text-[var(--success-foreground)]">
        连接正常（{result.latencyMs} ms）{tenantSuffix}
      </span>
    );
  }
  return (
    <span role="alert" className="text-xs text-destructive">
      连接失败：{result.error ?? "请检查应用凭据与网络"}
    </span>
  );
}

export function FeishuAuthSettingsCard({
  canManageSettings,
  registerSection,
}: {
  canManageSettings: boolean;
  registerSection?: RegisterSettingsSection;
}) {
  const cache = useQueryClient();
  const settingsQuery = useQuery({
    meta: { contentRefresh: true },
    queryKey: FEISHU_AUTH_SETTINGS_KEY,
    queryFn: () => request<FeishuAuthSettingsResponse>("/system/auth/feishu"),
  });

  const [draft, setDraft] = useState<Draft>();
  const [probe, setProbe] = useState<FeishuAuthTestResponse>();

  const settings = settingsQuery.data;
  const syncedVersionKey = settings
    ? `${settings.revision}:${settings.updatedAt ?? ""}:${settings.source}`
    : "";
  const lastSyncedVersionRef = useRef("");
  useEffect(() => {
    if (!settings || lastSyncedVersionRef.current === syncedVersionKey) return;
    lastSyncedVersionRef.current = syncedVersionKey;
    setDraft(toDraft(settings));
  }, [settings, syncedVersionKey]);

  const invalidateRelated = useCallback(async () => {
    await Promise.all([
      cache.invalidateQueries({ queryKey: FEISHU_AUTH_SETTINGS_KEY }),
      cache.invalidateQueries({ queryKey: ["system-status"] }),
      cache.invalidateQueries({ queryKey: ["audit"] }),
      cache.invalidateQueries({ queryKey: ["me"] }),
    ]);
  }, [cache]);

  const save = useMutation({
    mutationFn: (payload: FeishuAuthSettingsUpdateInput) =>
      request<FeishuAuthSettingsResponse>("/system/auth/feishu", "PUT", payload),
    onSuccess: async (saved) => {
      setDraft(toDraft(saved));
      setProbe(undefined);
      await invalidateRelated();
    },
  });

  const clear = useMutation({
    mutationFn: (revision: string) =>
      request<FeishuAuthSettingsResponse>("/system/auth/feishu/clear", "POST", { revision }),
    onSuccess: async (cleared) => {
      setDraft(toDraft(cleared));
      setProbe(undefined);
      await invalidateRelated();
      toast.success("已清空飞书登录配置");
    },
    onError: (error) =>
      toast.error("清空配置失败", {
        description: error instanceof Error ? error.message : "请稍后重试",
      }),
  });

  const test = useMutation({
    mutationFn: (payload: FeishuAuthTestInput) =>
      request<FeishuAuthTestResponse>("/system/auth/feishu/test", "POST", payload),
    onMutate: () => setProbe(undefined),
    onSuccess: setProbe,
    onError: (error) =>
      toast.error("飞书连接测试失败", {
        description: error instanceof Error ? error.message : "请稍后重试",
      }),
  });

  const current = draft ?? (settings ? toDraft(settings) : undefined);
  const editable = Boolean(canManageSettings && settings?.editable);

  const appIdTrimmed = current?.appId.trim() ?? "";
  const appSecretTrimmed = current?.appSecret.trim() ?? "";
  const tenantKeyTrimmed = current?.tenantKey.trim() ?? "";
  const labelTrimmed = current?.label.trim() || DEFAULT_FEISHU_LABEL;
  const redirectUriTrimmed = current?.redirectUri.trim() ?? "";

  const credentialsTargetChanged = Boolean(
    settings?.appId &&
      ((appIdTrimmed && appIdTrimmed !== settings.appId) ||
        (current && current.region !== settings.region)),
  );
  const canReuseSecret = Boolean(settings?.hasSecret && !credentialsTargetChanged);

  const dirty = Boolean(
    editable &&
      settings &&
      current &&
      (current.enabled !== settings.enabled ||
        current.region !== settings.region ||
        appIdTrimmed !== settings.appId ||
        appSecretTrimmed.length > 0 ||
        tenantKeyTrimmed !== settings.tenantKey ||
        labelTrimmed !== (settings.label || DEFAULT_FEISHU_LABEL) ||
        redirectUriTrimmed !== settings.redirectUri ||
        current.allowEmailLink !== settings.allowEmailLink ||
        current.autoProvision !== settings.autoProvision ||
        current.disablePasswordLogin !== settings.disablePasswordLogin),
  );

  let validationError: string | null = null;
  if (editable && settings && current) {
    if (redirectUriTrimmed && !isValidHttpUrl(redirectUriTrimmed)) {
      validationError = "自定义回调地址需为不含账号与锚点的有效 http(s):// URL";
    } else if (current.enabled) {
      if (!appIdTrimmed) {
        validationError = "启用飞书登录前请填写 App ID";
      } else if (!appSecretTrimmed && !canReuseSecret) {
        validationError = credentialsTargetChanged
          ? "更换 App ID 或平台区域后请重新填写 App Secret"
          : "启用飞书登录前请填写 App Secret";
      } else if (!tenantKeyTrimmed) {
        validationError = "启用飞书登录前请填写企业租户标识（Tenant Key）";
      } else if (current.disablePasswordLogin && !settings.selfFeishuBound) {
        validationError = "关闭账号密码登录前，请先为当前超级管理员绑定飞书 open_id";
      }
    }
  }

  const valid = !dirty || validationError === null;
  const pending = save.isPending || clear.isPending || test.isPending;

  const buildSaveInput = useCallback((): FeishuAuthSettingsUpdateInput => {
    if (!settings || !current) {
      return {
        enabled: false,
        region: "feishu",
        appId: "",
        tenantKey: "",
        label: DEFAULT_FEISHU_LABEL,
        redirectUri: "",
        allowEmailLink: true,
        autoProvision: false,
        disablePasswordLogin: false,
        revision: "deployment",
      };
    }
    return {
      enabled: current.enabled,
      region: current.region,
      appId: current.appId.trim(),
      ...(current.appSecret.trim() ? { appSecret: current.appSecret.trim() } : {}),
      tenantKey: current.tenantKey.trim(),
      label: current.label.trim() || DEFAULT_FEISHU_LABEL,
      redirectUri: current.redirectUri.trim(),
      allowEmailLink: current.allowEmailLink,
      autoProvision: current.autoProvision,
      disablePasswordLogin: current.enabled ? current.disablePasswordLogin : false,
      revision: settings.revision,
    };
  }, [current, settings]);

  const reset = useCallback(() => {
    if (!settings) return;
    setDraft(toDraft(settings));
    setProbe(undefined);
  }, [settings]);

  const apply = useCallback(async () => {
    if (!editable || !settings || !dirty || !valid) return;
    await save.mutateAsync(buildSaveInput());
  }, [buildSaveInput, dirty, editable, save, settings, valid]);

  useEffect(() => {
    if (!registerSection) return;
    registerSection("feishu-auth", {
      dirty,
      valid,
      pending: save.isPending || clear.isPending,
      apply,
      reset,
    });
  }, [apply, clear.isPending, dirty, registerSection, reset, save.isPending, valid]);

  useEffect(() => {
    return () => registerSection?.("feishu-auth", null);
  }, [registerSection]);

  if (settingsQuery.isPending) {
    return (
      <div role="status" aria-label="正在加载" className="panel p-6 text-sm text-muted-foreground">
        正在读取飞书企业登录配置…
      </div>
    );
  }

  if (settingsQuery.isError || !settings || !current) {
    return (
      <div role="alert" className="panel flex items-center justify-between gap-3 p-5">
        <p className="m-0 text-sm text-destructive">
          {settingsQuery.error?.message ?? "飞书企业登录配置读取失败"}
        </p>
        <Button variant="outline" size="sm" onClick={() => void settingsQuery.refetch()}>
          重试
        </Button>
      </div>
    );
  }

  const disabled = !editable || pending;
  const canProbe = Boolean(editable && appIdTrimmed && (appSecretTrimmed || canReuseSecret));
  const effectiveCallbackUrl = redirectUriTrimmed || settings.defaultCallbackUrl;

  const statusBadge =
    settings.source === "env" ? (
      <Badge variant="outline">环境变量接管</Badge>
    ) : settings.enabled ? (
      <Badge variant="brand">已启用</Badge>
    ) : (
      <Badge variant="neutral">未启用</Badge>
    );

  const showDetectedTenantFill = Boolean(
    editable && probe?.detectedTenantKey && tenantKeyTrimmed !== probe.detectedTenantKey,
  );

  return (
    <section className="panel" aria-label="飞书企业登录">
      <header className="panel-head flex-wrap">
        <div className="flex items-center gap-2.5">
          <FeishuLogo className="h-[18px] w-[18px] shrink-0" />
          <h2>飞书企业登录</h2>
          {statusBadge}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {editable && current.enabled ? <ProbeResult result={probe} /> : null}
          {editable && settings.source === "database" ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => clear.mutate(settings.revision)}
            >
              <RotateCcw size={14} />
              {clear.isPending ? "清空中…" : "清空配置"}
            </Button>
          ) : null}
          {editable && current.enabled ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pending || !canProbe}
              onClick={() =>
                test.mutate({
                  region: current.region,
                  appId: appIdTrimmed,
                  ...(appSecretTrimmed ? { appSecret: appSecretTrimmed } : {}),
                  ...(tenantKeyTrimmed ? { tenantKey: tenantKeyTrimmed } : {}),
                  revision: settings.revision,
                })
              }
            >
              <PlugZap size={14} />
              {test.isPending ? "测试中…" : "测试连接"}
            </Button>
          ) : null}
          {editable ? (
            <div className="flex items-center gap-2 pl-1">
              <Label
                htmlFor="feishu-auth-enabled"
                className="cursor-pointer text-xs font-medium text-muted-foreground"
              >
                启用
              </Label>
              <Switch
                id="feishu-auth-enabled"
                aria-label="启用飞书企业登录"
                checked={current.enabled}
                disabled={disabled}
                onCheckedChange={(checked) => {
                  setProbe(undefined);
                  setDraft({
                    ...current,
                    enabled: checked,
                    disablePasswordLogin: checked ? current.disablePasswordLogin : false,
                  });
                }}
              />
            </div>
          ) : null}
        </div>
      </header>

      {!editable ? (
        <div className="flex flex-col gap-1.5 text-sm text-muted-foreground">
          <p className="m-0">
            当前状态：
            <span className="font-medium text-foreground">
              {settings.enabled
                ? `已启用（${FEISHU_REGION_LABELS[settings.region]}）`
                : "未启用"}
            </span>
          </p>
          <p className="m-0 text-xs">仅超级管理员可查看凭据并修改飞书企业登录配置。</p>
        </div>
      ) : !current.enabled ? (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-xs leading-relaxed text-muted-foreground">
            开启后可在登录页使用飞书企业 OAuth 2.0 登录，并按企业租户标识限制仅本企业成员访问。
          </p>
          {dirty && settings.enabled ? (
            <p role="status" className="m-0 text-xs text-[var(--warning-foreground)]">
              点击顶部「应用」后将关闭飞书企业登录，并自动恢复账号密码登录。
            </p>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {settings.source === "env" ? (
            <AlertBanner tone="info">
              当前生效配置来自环境变量，点击顶部「应用」后将转为数据库热配置并优先接管。
            </AlertBanner>
          ) : null}

          <div className="flex flex-col gap-2">
            <Label htmlFor="feishu-callback-url">回调地址（Redirect URI）</Label>
            <CopyableInput
              id="feishu-callback-url"
              value={effectiveCallbackUrl}
              copyLabel="复制飞书回调地址"
            />
            <p className="m-0 text-xs leading-relaxed text-muted-foreground">
              请将此地址完整填入飞书开放平台「安全设置 → 重定向 URL」，否则授权回调会被拦截。
            </p>
          </div>

          <div className="cq-grid-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="feishu-region">平台区域</Label>
              <SegmentedControl
                id="feishu-region"
                label="飞书平台区域"
                value={current.region}
                options={REGION_OPTIONS}
                disabled={disabled}
                onValueChange={(next) => {
                  setProbe(undefined);
                  setDraft({ ...current, region: next });
                }}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="feishu-tenant-key">企业租户标识（Tenant Key）</Label>
              <Input
                id="feishu-tenant-key"
                value={current.tenantKey}
                maxLength={128}
                autoComplete="off"
                spellCheck={false}
                placeholder="例如 736588c9260f175e"
                disabled={disabled}
                onChange={(event) => {
                  setProbe(undefined);
                  setDraft({ ...current, tenantKey: event.target.value });
                }}
              />
              {showDetectedTenantFill && probe?.detectedTenantKey ? (
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>
                    检测到应用所属企业：
                    <strong className="font-medium text-foreground">
                      {probe.detectedTenantName || probe.detectedTenantKey}
                    </strong>
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={disabled}
                    onClick={() => {
                      setDraft({ ...current, tenantKey: probe.detectedTenantKey! });
                      setProbe({ ...probe, ok: true, error: undefined, tenantKeyMatched: true });
                    }}
                  >
                    <Sparkles size={12} aria-hidden="true" />
                    一键填入（{probe.detectedTenantKey}）
                  </Button>
                </div>
              ) : null}
            </div>
          </div>

          <div className="cq-grid-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="feishu-app-id">App ID</Label>
              <Input
                id="feishu-app-id"
                value={current.appId}
                maxLength={128}
                autoComplete="off"
                spellCheck={false}
                placeholder="cli_xxxxxxxxxxxxxxxx"
                disabled={disabled}
                onChange={(event) => {
                  setProbe(undefined);
                  setDraft({ ...current, appId: event.target.value });
                }}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="feishu-app-secret">App Secret</Label>
              <PasswordInput
                id="feishu-app-secret"
                value={current.appSecret}
                maxLength={512}
                autoComplete="new-password"
                placeholder={
                  canReuseSecret ? "已保存，留空沿用当前密钥" : "输入飞书自建应用 App Secret"
                }
                disabled={disabled}
                onChange={(event) => {
                  setProbe(undefined);
                  setDraft({ ...current, appSecret: event.target.value });
                }}
              />
            </div>
          </div>

          <details className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-md border-[0.5px] border-border bg-[var(--surface-subtle)] px-3.5 py-2 text-xs font-medium text-muted-foreground select-none transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
              <span>高级选项（按钮文案、回调地址覆写、账号关联与密码登录门禁）</span>
              <ChevronDown
                size={14}
                aria-hidden="true"
                className="shrink-0 transition-transform duration-150 group-open:rotate-180"
              />
            </summary>

            <div className="mt-3 flex flex-col gap-4 rounded-lg border-[0.5px] border-border p-3.5">
              <div className="cq-grid-2">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="feishu-label">登录按钮文案</Label>
                  <Input
                    id="feishu-label"
                    value={current.label}
                    maxLength={60}
                    autoComplete="off"
                    placeholder={DEFAULT_FEISHU_LABEL}
                    disabled={disabled}
                    onChange={(event) => setDraft({ ...current, label: event.target.value })}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="feishu-redirect-uri">自定义回调地址（可选）</Label>
                  <Input
                    id="feishu-redirect-uri"
                    value={current.redirectUri}
                    maxLength={512}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="留空使用默认回调地址"
                    disabled={disabled}
                    onChange={(event) => setDraft({ ...current, redirectUri: event.target.value })}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                <SwitchField
                  id="feishu-allow-email-link"
                  label="允许按企业邮箱自动关联已有成员账户"
                  description="首次飞书登录时，若企业邮箱唯一匹配已有普通成员账户则自动绑定；管理员与超级管理员仍需在账户管理中手工绑定。"
                  checked={current.allowEmailLink}
                  disabled={disabled}
                  onCheckedChange={(checked) =>
                    setDraft({ ...current, allowEmailLink: checked })
                  }
                />

                <SwitchField
                  id="feishu-auto-provision"
                  label="首次登录自动创建成员账户"
                  description="未匹配到已有账户时自动创建「成员」角色账户；关闭时仅允许已预先录入或关联的员工登录。"
                  checked={current.autoProvision}
                  disabled={disabled}
                  onCheckedChange={(checked) => setDraft({ ...current, autoProvision: checked })}
                />

                <div className="flex flex-col gap-2">
                  <SwitchField
                    id="feishu-disable-password"
                    label="关闭账号密码登录（仅允许飞书登录）"
                    description="开启后登录页将隐藏账号密码表单，并拦截密码登录接口，仅保留企业单点登录入口。"
                    checked={current.disablePasswordLogin}
                    disabled={disabled || !settings.selfFeishuBound}
                    onCheckedChange={(checked) =>
                      setDraft({ ...current, disablePasswordLogin: checked })
                    }
                  />
                  {!settings.selfFeishuBound ? (
                    <p
                      data-feishu-lockout-guard
                      className="m-0 px-1 text-xs leading-relaxed text-muted-foreground"
                    >
                      防锁死门禁：当前超级管理员尚未绑定飞书 open_id，无法关闭密码登录。请先前往
                      <Link
                        to="/accounts"
                        className="mx-1 font-medium text-primary underline underline-offset-2"
                      >
                        账户管理
                      </Link>
                      完成绑定。
                    </p>
                  ) : current.disablePasswordLogin ? (
                    <AlertBanner tone="warning">
                      关闭密码登录前，请先点击右上角「测试连接」并核对飞书开放平台的重定向
                      URL，确保当前超级管理员账号可通过飞书正常登录。
                    </AlertBanner>
                  ) : null}
                </div>
              </div>
            </div>
          </details>

          {dirty && validationError ? (
            <p role="alert" className="m-0 text-xs text-destructive">
              {validationError}
            </p>
          ) : null}
        </div>
      )}
    </section>
  );
}
