// Site-wide Chinese labels for audit field keys, scoped by the action prefix ("asset.update" uses
// "asset"). Raw keys are never rendered: unregistered fields show as 「未登记字段」.
// `bun run gen:module` registers new modules before the marker line at the end of the object.

export const AUDIT_FIELD_LABELS: Record<string, Record<string, string>> = {
  account: { name: "姓名", email: "邮箱", company: "公司", feishuOpenId: "飞书 open_id" },
  profile: { name: "姓名", email: "邮箱", company: "公司" },
  auth: { email: "邮箱" },
  system: {
    enabled: "启用状态",
    region: "平台区域",
    appId: "App ID",
    appSecret: "App Secret",
    tenantKey: "企业租户标识",
    label: "按钮文案",
    redirectUri: "自定义回调地址",
    allowEmailLink: "按邮箱自动关联",
    autoProvision: "自动创建成员",
    ssoOnlyLogin: "仅飞书登录",
  },
  // @starter:example-assets-start
  asset: { name: "资产名称", domain: "业务域", owner: "责任团队", stage: "登记状态" },
  // @starter:example-assets-end
  // @starter:audit-field-labels
};

export const UNREGISTERED_FIELD_LABEL = "未登记字段";

/**
 * Flat labels used only by the audit table 「详情」 summary and CSV export. Frozen to the text
 * written before module-scoped labels existed, so historical rows export byte-for-byte the same
 * (unknown keys keep their raw name there). The diff view uses AUDIT_FIELD_LABELS instead.
 */
const AUDIT_SUMMARY_FIELD_LABELS: Record<string, string> = {
  name: "姓名",
  email: "邮箱",
  company: "公司",
  domain: "业务域",
  owner: "责任团队",
  stage: "登记状态",
  feishuOpenId: "飞书 open_id",
};

/** Baseline summary label for the table/CSV 「字段：…」 text. */
export function getAuditSummaryFieldLabel(field: string): string {
  return Object.hasOwn(AUDIT_SUMMARY_FIELD_LABELS, field)
    ? AUDIT_SUMMARY_FIELD_LABELS[field]!
    : field;
}

/** Chinese label for `field` under the action's module scope, or undefined when unregistered. */
export function getAuditFieldLabel(action: string, field: string): string | undefined {
  const scope = action.split(".")[0] ?? "";
  const labels = AUDIT_FIELD_LABELS[scope];
  return labels && Object.hasOwn(labels, field) ? labels[field] : undefined;
}
