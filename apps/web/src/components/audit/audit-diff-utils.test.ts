import { describe, expect, it } from "vitest";
import { buildAuditDiffRows, createAuditDiffContext } from "./audit-diff-utils";
import { getAuditSummaryFieldLabel } from "./audit-field-labels";

describe("getAuditSummaryFieldLabel (table and CSV baseline text)", () => {
  it("keeps the pre-diff flat labels and raw fallback", () => {
    const summary = (fields: string[]) =>
      `字段：${fields.map((f) => getAuditSummaryFieldLabel(f)).join("、")}`;
    expect(summary(["name"])).toBe("字段：姓名");
    expect(summary(["email", "company"])).toBe("字段：邮箱、公司");
    expect(summary(["domain", "owner", "stage"])).toBe("字段：业务域、责任团队、登记状态");
    expect(summary(["legacyKey"])).toBe("字段：legacyKey");
    expect(getAuditSummaryFieldLabel("toString")).toBe("toString");
  });
});

// Test-only labels so the generic cases do not depend on the example assets registry
// (they must keep passing after `strip-example` removes it).
const TEST_FIELD_LABELS: Record<string, Record<string, string>> = {
  account: { name: "姓名", email: "邮箱", company: "公司" },
  widget: { domain: "测试域", stage: "测试状态", owner: "测试负责人" },
};
const TEST_PERMISSION_LABELS: Record<string, string> = {
  "workbench:read": "查看概览",
  "audit:read": "查看操作日志",
  "widget:read": "查看测试台账",
};

const ctx = createAuditDiffContext({
  fieldLabel: (action, field) => {
    const labels = TEST_FIELD_LABELS[action.split(".")[0] ?? ""];
    return labels && Object.hasOwn(labels, field) ? labels[field] : undefined;
  },
  permissionLabel: (code) => TEST_PERMISSION_LABELS[code],
});

describe("buildAuditDiffRows", () => {
  it("maps structured changes to Chinese labels", () => {
    const rows = buildAuditDiffRows(
      "widget.update",
      {
        fields: ["domain", "stage"],
        changes: [
          { field: "domain", from: "采购", to: "财务" },
          { field: "stage", from: "已登记", to: "待复核" },
        ],
      },
      ctx,
    );
    expect(rows.map(({ label, kind, before, after }) => ({ label, kind, before, after }))).toEqual([
      { label: "测试域", kind: "value", before: "采购", after: "财务" },
      { label: "测试状态", kind: "value", before: "已登记", after: "待复核" },
    ]);
  });

  it("does not turn fields outside changes into 已变更 rows when changes exist", () => {
    const rows = buildAuditDiffRows(
      "widget.update",
      {
        fields: ["domain", "stage", "owner"],
        changes: [{ field: "domain", from: "采购", to: "财务" }],
      },
      ctx,
    );
    expect(rows.map(({ label, kind }) => ({ label, kind }))).toEqual([
      { label: "测试域", kind: "value" },
    ]);
  });

  it("keeps an empty changes list as no rows even when fields are present", () => {
    expect(
      buildAuditDiffRows("widget.update", { fields: ["domain", "owner"], changes: [] }, ctx),
    ).toEqual([]);
  });

  it("renders masked changes without values", () => {
    const rows = buildAuditDiffRows(
      "account.update",
      { changes: [{ field: "email", masked: true }] },
      ctx,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ label: "邮箱", kind: "masked" });
    expect(rows[0]?.before).toBeUndefined();
    expect(rows[0]?.after).toBeUndefined();
  });

  it("formats null values as 空", () => {
    const rows = buildAuditDiffRows(
      "widget.update",
      { changes: [{ field: "owner", from: null, to: "平台组" }] },
      ctx,
    );
    expect(rows[0]).toMatchObject({ label: "测试负责人", before: "空", after: "平台组" });
  });

  it("derives a role row from legacy from/to", () => {
    const rows = buildAuditDiffRows("account.role", { from: "member", to: "admin" }, ctx);
    expect(rows).toEqual([
      expect.objectContaining({ label: "角色", kind: "value", before: "成员", after: "管理员" }),
    ]);
  });

  it("formats account.status booleans", () => {
    const rows = buildAuditDiffRows("account.status", { from: true, to: false, sessions: 2 }, ctx);
    expect(rows).toEqual([
      expect.objectContaining({ label: "状态", before: "已启用", after: "已停用" }),
    ]);
  });

  it("builds a permission list row with Chinese labels", () => {
    const rows = buildAuditDiffRows(
      "permission.update",
      {
        targetRole: "admin",
        beforePermissions: ["workbench:read", "widget:read", "legacy:unknown"],
        afterPermissions: ["workbench:read", "audit:read"],
      },
      ctx,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      label: "权限项",
      kind: "list",
      added: ["查看操作日志"],
      removed: ["查看测试台账", "未登记权限"],
    });
  });

  it("turns legacy fields-only records into masked rows", () => {
    const rows = buildAuditDiffRows("account.update", { fields: ["email", "company"] }, ctx);
    expect(rows.map(({ label, kind }) => ({ label, kind }))).toEqual([
      { label: "邮箱", kind: "masked" },
      { label: "公司", kind: "masked" },
    ]);
  });

  it("labels the legacy from/to row by fields[0] and masks the remaining fields", () => {
    const rows = buildAuditDiffRows(
      "account.update",
      { from: "张三", to: "李四", fields: ["name", "email"] },
      ctx,
    );
    expect(rows.map(({ label, kind }) => ({ label, kind }))).toEqual([
      { label: "姓名", kind: "value" },
      { label: "邮箱", kind: "masked" },
    ]);
  });

  it("never exposes unregistered raw keys", () => {
    const rows = buildAuditDiffRows(
      "widget.update",
      {
        fields: ["legacyFieldName", "snake_case_key"],
        changes: [{ field: "legacyFieldName", from: "a", to: "b" }],
      },
      ctx,
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.label === "未登记字段")).toBe(true);
    const text = JSON.stringify(rows);
    expect(text).not.toContain("legacyFieldName");
    expect(text).not.toContain("snake_case_key");
  });

  it("returns no rows for an empty detail", () => {
    expect(buildAuditDiffRows("widget.update", {}, ctx)).toEqual([]);
    expect(buildAuditDiffRows("auth.login", { ip: "127.0.0.1" }, ctx)).toEqual([]);
  });

  it("does not duplicate rows when changes and fields coexist", () => {
    const rows = buildAuditDiffRows(
      "account.update",
      {
        from: "张三",
        to: "李四",
        fields: ["name", "email"],
        changes: [
          { field: "name", from: "张三", to: "李四" },
          { field: "email", masked: true },
        ],
      },
      ctx,
    );
    expect(rows.map((row) => row.label)).toEqual(["姓名", "邮箱"]);
  });
});

describe("buildAuditDiffRows with the default registries", () => {
  const registryCtx = createAuditDiffContext();

  it("labels account fields from AUDIT_FIELD_LABELS", () => {
    const rows = buildAuditDiffRows(
      "account.update",
      { changes: [{ field: "company", masked: true }] },
      registryCtx,
    );
    expect(rows).toEqual([expect.objectContaining({ label: "公司", kind: "masked" })]);
  });

  // @starter:example-assets-start
  it("labels example asset fields and permissions", () => {
    const rows = buildAuditDiffRows(
      "asset.update",
      {
        fields: ["domain", "stage"],
        changes: [
          { field: "domain", from: "采购", to: "财务" },
          { field: "stage", from: "已登记", to: "待复核" },
        ],
      },
      registryCtx,
    );
    expect(rows.map((row) => row.label)).toEqual(["业务域", "登记状态"]);
    const permissions = buildAuditDiffRows(
      "permission.update",
      { beforePermissions: ["assets:read"], afterPermissions: [] },
      registryCtx,
    );
    expect(permissions[0]).toMatchObject({ removed: ["查看资产台账"] });
  });
  // @starter:example-assets-end
});
