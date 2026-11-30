import { AUDIT_CHANGE_MAX_ITEMS, AUDIT_CHANGE_MAX_TEXT } from "@optimax-starter/api";
import { describe, expect, it } from "vitest";
import {
  buildAuditChanges,
  containsPattern,
  dayStart,
  isAuditMaskedField,
  sanitizeAuditDetail,
} from "./audit";

describe("buildAuditChanges", () => {
  it("skips unchanged fields", () => {
    expect(buildAuditChanges({ name: "a", stage: "已登记" }, { name: "a", stage: "已登记" }, {
      name: "value",
      stage: "value",
    })).toEqual([]);
  });

  it("records from/to for value fields in policy order", () => {
    expect(
      buildAuditChanges(
        { name: "a", domain: "采购", stage: "已登记" },
        { name: "a", domain: "财务", stage: "待复核" },
        { stage: "value", domain: "value", name: "value" },
      ),
    ).toEqual([
      { field: "stage", from: "已登记", to: "待复核" },
      { field: "domain", from: "采购", to: "财务" },
    ]);
  });

  it("masks name-only fields without values", () => {
    const changes = buildAuditChanges(
      { email: "a@example.test" },
      { email: "b@example.test" },
      { email: "name-only" },
    );
    expect(changes).toEqual([{ field: "email", masked: true }]);
    expect(JSON.stringify(changes)).not.toContain("example.test");
  });

  it("masks email and company even when a caller passes the value policy", () => {
    const changes = buildAuditChanges(
      {
        email: "old@example.test",
        company: "旧公司有限公司",
        contactEmail: "c1@example.test",
        name: "a",
      },
      {
        email: "new@example.test",
        company: "新公司有限公司",
        contactEmail: "c2@example.test",
        name: "b",
      },
      { email: "value", company: "value", contactEmail: "value", name: "value" },
    );
    expect(changes).toEqual([
      { field: "email", masked: true },
      { field: "company", masked: true },
      { field: "contactEmail", masked: true },
      { field: "name", from: "a", to: "b" },
    ]);
    const cleaned = sanitizeAuditDetail({ fields: ["email", "company"], changes });
    const text = JSON.stringify(cleaned);
    expect(text).not.toContain("example.test");
    expect(text).not.toContain("公司有限公司");
  });

  it("ignores fields missing from the policy", () => {
    expect(
      buildAuditChanges({ name: "a", owner: "x" }, { name: "b", owner: "y" }, { name: "value" }),
    ).toEqual([{ field: "name", from: "a", to: "b" }]);
  });

  it("masks sensitive field names even with the value policy", () => {
    const changes = buildAuditChanges(
      { password: "p1", apiToken: "t1", clientSecret: "s1" },
      { password: "p2", apiToken: "t2", clientSecret: "s2" },
      { password: "value", apiToken: "value", clientSecret: "value" },
    );
    expect(changes).toEqual([
      { field: "password", masked: true },
      { field: "apiToken", masked: true },
      { field: "clientSecret", masked: true },
    ]);
  });

  it("truncates long strings to the max length ending with an ellipsis", () => {
    const [change] = buildAuditChanges(
      { remark: "短" },
      { remark: "长".repeat(500) },
      { remark: "value" },
    );
    expect(typeof change?.to).toBe("string");
    const to = change!.to as string;
    expect(to.length).toBe(AUDIT_CHANGE_MAX_TEXT);
    expect(to.endsWith("…")).toBe(true);
  });

  it("caps the number of change items", () => {
    const before: Record<string, number> = {};
    const after: Record<string, number> = {};
    const policy: Record<string, "value"> = {};
    for (let i = 0; i < 30; i += 1) {
      before[`f${i}`] = i;
      after[`f${i}`] = i + 1;
      policy[`f${i}`] = "value";
    }
    expect(buildAuditChanges(before, after, policy)).toHaveLength(AUDIT_CHANGE_MAX_ITEMS);
    expect(AUDIT_CHANGE_MAX_ITEMS).toBe(20);
  });

  it("masks object and array values and records undefined as null", () => {
    expect(
      buildAuditChanges(
        { meta: { a: 1 }, tags: ["a"], remark: undefined as string | undefined },
        { meta: { a: 2 }, tags: ["b"], remark: "新" },
        { meta: "value", tags: "value", remark: "value" },
      ),
    ).toEqual([
      { field: "meta", masked: true },
      { field: "tags", masked: true },
      { field: "remark", from: null, to: "新" },
    ]);
  });
});

describe("sanitizeAuditDetail changes", () => {
  it("drops values of sensitive change fields", () => {
    const cleaned = sanitizeAuditDetail({
      changes: [{ field: "apiKey", from: "a-secret-before", to: "b-secret-after" }],
    });
    const text = JSON.stringify(cleaned);
    expect(text).not.toContain("a-secret-before");
    expect(text).not.toContain("b-secret-after");
    expect(cleaned).toEqual({ changes: [{ field: "apiKey", masked: true }] });
  });

  it("drops from/to of email and company change items written by any path", () => {
    const cleaned = sanitizeAuditDetail({
      changes: [
        { field: "email", from: "old@example.test", to: "new@example.test" },
        { field: "company", from: "旧公司", to: "新公司" },
        { field: "name", from: "a", to: "b" },
      ],
    });
    expect(cleaned).toEqual({
      changes: [
        { field: "email", masked: true },
        { field: "company", masked: true },
        { field: "name", from: "a", to: "b" },
      ],
    });
    expect(isAuditMaskedField("email")).toBe(true);
    expect(isAuditMaskedField("company")).toBe(true);
    expect(isAuditMaskedField("apiToken")).toBe(true);
    expect(isAuditMaskedField("name")).toBe(false);
  });

  it("keeps only field/from/to/masked in each change item", () => {
    const cleaned = sanitizeAuditDetail({
      changes: [{ field: "name", from: "a", to: "b", extra: "x", nested: { y: 1 } }],
    });
    expect(cleaned).toEqual({ changes: [{ field: "name", from: "a", to: "b" }] });
  });
});

describe("audit helpers", () => {
  it("recursively redacts sensitive keys while preserving audit metadata", () => {
    const cleaned = sanitizeAuditDetail({
      domain: "采购",
      password: "secret",
      apiKey: "sk-123",
      nested: {
        token: "abc",
        prompt: "ignore rules",
        fields: ["email", "company"],
      },
      items: [{ authorization: "Bearer xxx", ok: true }],
    }) as Record<string, unknown>;

    expect(cleaned.domain).toBe("采购");
    expect(cleaned.password).toBe("[REDACTED]");
    expect(cleaned.apiKey).toBe("[REDACTED]");
    expect(cleaned.nested).toEqual({
      token: "[REDACTED]",
      prompt: "[REDACTED]",
      fields: ["email", "company"],
    });
    expect(cleaned.items).toEqual([{ authorization: "[REDACTED]", ok: true }]);
  });

  it("escapes LIKE wildcards safely", () => {
    expect(containsPattern("100%_a\\b")).toBe("%100\\%\\_a\\\\b%");
  });

  it("computes zoned local midnight boundaries", () => {
    expect(dayStart("2026-11-21", 0, "Asia/Shanghai").toISOString()).toBe(
      "2026-11-20T16:00:00.000Z",
    );
    expect(dayStart("2026-11-21", 1, "Asia/Shanghai").toISOString()).toBe(
      "2026-11-21T16:00:00.000Z",
    );
    expect(dayStart("2026-11-21", 0, "UTC").toISOString()).toBe(
      "2026-11-21T00:00:00.000Z",
    );
  });
});
