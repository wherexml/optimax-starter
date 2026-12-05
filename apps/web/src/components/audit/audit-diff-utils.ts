import {
  type AccountRole,
  FEISHU_REGION_LABELS,
  type FeishuRegion,
  formatSessionTtlLabel,
  JOB_STATUS_LABELS,
  type JobStatus,
  normalizeSessionTtlHours,
  PERMISSION_CATALOG,
  ROLE_LABELS,
} from "@optimax-starter/api";
import { getAuditFieldLabel, UNREGISTERED_FIELD_LABEL } from "./audit-field-labels";

export interface AuditDiffRow {
  /** Stable React key; never derived from raw field names. */
  key: string;
  /** Chinese label. */
  label: string;
  kind: "value" | "masked" | "list";
  /** Formatted values; empty values read "空". */
  before?: string;
  after?: string;
  /** kind=list: added items (Chinese labels). */
  added?: string[];
  /** kind=list: removed items (Chinese labels). */
  removed?: string[];
}

export interface AuditDiffContext {
  fieldLabel: (action: string, field: string) => string | undefined;
  formatValue: (action: string, field: string, v: unknown) => string;
  permissionLabel: (code: string) => string | undefined;
}

export const EMPTY_VALUE_TEXT = "空";
export const UNREGISTERED_PERMISSION_LABEL = "未登记权限";

const ROLE: Record<string, string> = ROLE_LABELS as Record<AccountRole, string>;
const JOB_STATUS: Record<string, string> = JOB_STATUS_LABELS as Record<JobStatus, string>;
const PERMISSION_LABELS = new Map(PERMISSION_CATALOG.map((p) => [p.code, p.label]));

/** Value formatting shared by the audit table summary, CSV export and the diff view. */
export function formatAuditValue(action: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return EMPTY_VALUE_TEXT;
  if (action === "account.role") return ROLE[String(v)] ?? String(v);
  if (action === "account.status") return v ? "已启用" : "已停用";
  if (action === "system.ai_circuit") return v ? "正常放行" : "已熔断";
  if (action === "system.auth_feishu_update") {
    if (v === "feishu" || v === "lark") return FEISHU_REGION_LABELS[v as FeishuRegion];
    if (typeof v === "boolean") return v ? "开启" : "关闭";
  }
  if (action === "system.session_ttl_update") {
    const parsed = normalizeSessionTtlHours(v);
    return parsed !== null ? formatSessionTtlLabel(parsed) : String(v);
  }
  if (action === "permission.reset") return v === "default" ? "默认矩阵" : "自定义矩阵";
  if (action.startsWith("job.")) return JOB_STATUS[String(v)] ?? String(v);
  if (typeof v === "boolean") return v ? "是" : "否";
  return String(v);
}

export function createAuditDiffContext(
  overrides: Partial<AuditDiffContext> = {},
): AuditDiffContext {
  return {
    fieldLabel: getAuditFieldLabel,
    formatValue: (action, _field, v) => formatAuditValue(action, v),
    permissionLabel: (code) => PERMISSION_LABELS.get(code),
    ...overrides,
  };
}

/** Legacy `from/to` labels that belong to the action rather than a field. */
const ACTION_VALUE_LABELS: Record<string, string> = {
  "account.role": "角色",
  "account.status": "状态",
  "system.timezone_update": "系统时区",
  "system.session_ttl_update": "登录有效期",
  "system.ai_circuit": "AI 放行状态",
  "permission.reset": "权限矩阵",
  "job.create": "任务状态",
  "job.retry": "任务状态",
  "job.cancel": "任务状态",
};

/** Which field a legacy `from/to` pair describes, matching what each writer historically stored. */
function legacyFromToField(action: string, fields: string[]): string | undefined {
  if (action === "account.update" || action === "profile.update") return "name";
  if (action === "asset.update") {
    if (fields.includes("stage")) return "stage";
    if (fields.includes("name")) return "name";
  }
  return fields[0];
}

const stringList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

/**
 * Builds diff rows from the structured `changes` list, falling back to legacy shapes
 * (`beforePermissions/afterPermissions`, `from/to`, `fields`) so historical records also render.
 */
export function buildAuditDiffRows(
  action: string,
  detail: Record<string, unknown>,
  ctx: AuditDiffContext,
): AuditDiffRow[] {
  const d = detail ?? {};
  const rows: AuditDiffRow[] = [];
  const covered = new Set<string>();
  const labelOf = (field: string) => ctx.fieldLabel(action, field) ?? UNREGISTERED_FIELD_LABEL;
  const fields = stringList(d.fields);

  if (Array.isArray(d.changes)) {
    d.changes.forEach((item, index) => {
      if (!item || typeof item !== "object") return;
      const change = item as Record<string, unknown>;
      if (typeof change.field !== "string" || !change.field) return;
      const field = change.field;
      covered.add(field);
      const label = labelOf(field);
      const hasValues = "from" in change || "to" in change;
      if (change.masked === true || !hasValues) {
        rows.push({ key: `change-${index}`, label, kind: "masked" });
        return;
      }
      rows.push({
        key: `change-${index}`,
        label,
        kind: "value",
        before: ctx.formatValue(action, field, change.from),
        after: ctx.formatValue(action, field, change.to),
      });
    });
  } else if (Array.isArray(d.beforePermissions) && Array.isArray(d.afterPermissions)) {
    const before = stringList(d.beforePermissions);
    const after = stringList(d.afterPermissions);
    const beforeSet = new Set(before);
    const afterSet = new Set(after);
    const toLabel = (code: string) => ctx.permissionLabel(code) ?? UNREGISTERED_PERMISSION_LABEL;
    const added = after.filter((code) => !beforeSet.has(code)).map(toLabel);
    const removed = before.filter((code) => !afterSet.has(code)).map(toLabel);
    if (added.length || removed.length) {
      rows.push({ key: "permissions", label: "权限项", kind: "list", added, removed });
    }
  } else if ("from" in d || "to" in d) {
    let label = ACTION_VALUE_LABELS[action];
    const field = label ? undefined : legacyFromToField(action, fields);
    if (!label) {
      if (field) {
        covered.add(field);
        label = labelOf(field);
      } else {
        label = "变更内容";
      }
    }
    rows.push({
      key: "value",
      label,
      kind: "value",
      before: ctx.formatValue(action, field ?? "", d.from),
      after: ctx.formatValue(action, field ?? "", d.to),
    });
  }

  // Field names without values only describe legacy updates. When `changes` exists it already
  // lists every changed field, so `fields` (which may include unchanged keys) is not replayed.
  if (action.endsWith(".update") && !Array.isArray(d.changes)) {
    fields.forEach((field, index) => {
      if (covered.has(field)) return;
      covered.add(field);
      rows.push({ key: `field-${index}`, label: labelOf(field), kind: "masked" });
    });
  }

  return rows;
}
