import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { auditFieldPolicy, DEFAULT_FIELDS, parseFieldsSpec } from "./lib/gen-module-fields.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Central registries gen-module edits; copied into a temp root so a real (non dry-run) generation
// can be inspected without touching the working tree.
const CENTRAL_FILES = [
  "packages/db/src/schema/index.ts",
  "packages/api/src/index.ts",
  "packages/api/src/contracts.ts",
  "packages/api/src/permissions.ts",
  "apps/server/src/console.ts",
  "apps/web/src/config/app-config.ts",
  "apps/web/src/features/dashboard/registry.ts",
  "apps/web/src/components/audit/audit-field-labels.ts",
];

// Agent registries; copying them makes gen-module emit apps/server/src/agent/<slug>-tools.ts.
const AGENT_FILES = [
  "apps/server/src/agent/registry.ts",
  "apps/server/src/agent/routes.ts",
  "apps/web/src/features/assistant/ToolSteps.tsx",
];

function generateInTempRoot(args: string[], { withAgent = false } = {}) {
  const tmp = mkdtempSync(path.join(tmpdir(), "gen-module-"));
  for (const rel of withAgent ? [...CENTRAL_FILES, ...AGENT_FILES] : CENTRAL_FILES) {
    const src = path.join(ROOT, rel);
    if (!existsSync(src)) continue;
    mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
    cpSync(src, path.join(tmp, rel));
  }
  execFileSync("node", ["scripts/gen-module.mjs", ...args], {
    cwd: ROOT,
    encoding: "utf-8",
    env: { ...process.env, STARTER_GEN_ROOT: tmp },
  });
  return {
    read: (rel: string) => readFileSync(path.join(tmp, rel), "utf-8"),
    cleanup: () => rmSync(tmp, { recursive: true, force: true }),
  };
}

describe("gen-module fields parser", () => {
  it("returns default 4 fields when spec is omitted", () => {
    expect(parseFieldsSpec("")).toEqual(DEFAULT_FIELDS);
    expect(parseFieldsSpec(undefined)).toEqual(DEFAULT_FIELDS);
  });

  it("parses supported field types, enums, labels, and optional flag", () => {
    const parsed = parseFieldsSpec(
      "code:string:合同编号,amount:number:金额,qty:int:数量,kind:enum:采购|销售|框架:类型,signedAt:date:签约日期,active:boolean:有效,remark:text:备注?,codeHint:string",
    );
    expect(parsed).toEqual([
      { name: "code", type: "string", label: "合同编号", optional: false },
      { name: "amount", type: "number", label: "金额", optional: false },
      { name: "qty", type: "int", label: "数量", optional: false },
      {
        name: "kind",
        type: "enum",
        options: ["采购", "销售", "框架"],
        label: "类型",
        optional: false,
      },
      { name: "signedAt", type: "date", label: "签约日期", optional: false },
      { name: "active", type: "boolean", label: "有效", optional: false },
      { name: "remark", type: "text", label: "备注", optional: true },
      { name: "codeHint", type: "string", label: "codeHint", optional: false },
    ]);
  });

  it("rejects invalid field names, duplicates, reserved columns, and bad enums", () => {
    expect(() => parseFieldsSpec("1bad:string")).toThrow();
    expect(() => parseFieldsSpec("id:string:编号")).toThrow();
    expect(() => parseFieldsSpec("createdAt:date")).toThrow();
    expect(() => parseFieldsSpec("name:string,name:text")).toThrow();
    expect(() => parseFieldsSpec("kind:enum:唯一选项:类型")).toThrow();
    expect(() => parseFieldsSpec("foo:unknown")).toThrow();
  });
});

describe("gen-module dry-run mapping", () => {
  const runDry = (args: string[]) =>
    execFileSync("node", ["scripts/gen-module.mjs", ...args, "--dry-run"], {
      cwd: ROOT,
      encoding: "utf-8",
    });

  it("validates default fields and rich enum/date/combobox combinations in dry-run", () => {
    const basic = runDry(["qa-items", "--label", "测试台账", "--singular", "qa-item"]);
    expect(basic).toContain("Dry-run 通过");

    const rich = runDry([
      "agreements",
      "--label",
      "合同台账",
      "--singular",
      "agreement",
      "--fields",
      "code:string:合同编号,kind:enum:采购|销售|框架:合同类型,region:enum:华北|华东|华南|华中|西南|西北|东北:所属大区,status:enum:生效|归档:状态,signedAt:date:签约日期,amount:number:金额,active:boolean:有效,remark:text:备注?",
    ]);
    expect(rich).toContain("共 8 个字段");

    const numericOnly = runDry([
      "counters",
      "--label",
      "计数台账",
      "--singular",
      "counter",
      "--fields",
      "seq:int:序号,enabled:boolean:启用",
    ]);
    expect(numericOnly).toContain("共 2 个字段");
  });

  it("writes structured audit changes and registers field labels", () => {
    const out = runDry([
      "tickets",
      "--label",
      "工单",
      "--singular",
      "ticket",
      "--fields",
      "title:string:工单标题,level:enum:低|中|高:优先级,remark:text:备注?",
    ]);
    expect(out).toContain("apps/server/src/modules/tickets.ts");
    expect(out).toMatch(/更新审计.*buildAuditChanges/);
    expect(out).toContain("~ apps/web/src/components/audit/audit-field-labels.ts");
    expect(out).toContain("审计字段标签：工单标题、优先级、备注");

    const page = runDry(["tickets", "--label", "工单", "--singular", "ticket", "--detail", "page"]);
    expect(page).toMatch(/更新审计.*buildAuditChanges/);
  });
});

describe("gen-module audit policy", () => {
  it("maps email, company and credential-like names to name-only", () => {
    expect(auditFieldPolicy("email")).toBe("name-only");
    expect(auditFieldPolicy("contactEmail")).toBe("name-only");
    expect(auditFieldPolicy("company")).toBe("name-only");
    expect(auditFieldPolicy("apiToken")).toBe("name-only");
    expect(auditFieldPolicy("password")).toBe("name-only");
    expect(auditFieldPolicy("title")).toBe("value");
    expect(auditFieldPolicy("companyName")).toBe("value");
  });

  it("emits name-only policies and changed-field-only fields in the real server module", () => {
    const gen = generateInTempRoot([
      "contacts",
      "--label",
      "联系人",
      "--singular",
      "contact",
      "--fields",
      "title:string:姓名,email:string:邮箱,company:string:公司,apiToken:string:接口令牌?,level:enum:低|高:级别",
    ]);
    try {
      const server = gen.read("apps/server/src/modules/contacts.ts");
      expect(server).toContain('title: "value",');
      expect(server).toContain('level: "value",');
      expect(server).toContain('email: "name-only",');
      expect(server).toContain('company: "name-only",');
      expect(server).toContain('apiToken: "name-only",');
      expect(server).not.toMatch(/email: "value"/);
      expect(server).not.toMatch(/company: "value"/);
      expect(server).toContain("fields: changes.map((change) => change.field),");
      expect(server).not.toContain("fields: Object.keys(parsed.data)");

      const labels = gen.read("apps/web/src/components/audit/audit-field-labels.ts");
      expect(labels).toContain("contact: {");
      expect(labels).toContain('email: "邮箱",');
    } finally {
      gen.cleanup();
    }
  });

  it("never writes a name-only primary field value into audit targetName", () => {
    const gen = generateInTempRoot(
      [
        "mailboxes",
        "--label",
        "邮箱台账",
        "--singular",
        "mailbox",
        "--code-prefix",
        "MB",
        "--fields",
        "email:string:联系邮箱,status:enum:正常|停用:状态",
      ],
      { withAgent: true },
    );
    try {
      const server = gen.read("apps/server/src/modules/mailboxes.ts");
      const toResource = server.slice(
        server.indexOf("const toResource"),
        server.indexOf("});", server.indexOf("const toResource")),
      );
      expect(toResource).toContain("const toResource = (row: { id: number }) =>");
      expect(toResource).toMatch(/name: `MB-\$\{String\(row\.id\)\.padStart\(3, "0"\)\}`/);
      expect(toResource).not.toContain("row.email");

      const agent = gen.read("apps/server/src/agent/mailboxes-tools.ts");
      const create = agent.slice(agent.indexOf("tools.create_mailbox"));
      expect(create).toContain("{ id: row.id, code: recordCode(row.id), name: recordCode(row.id) }");
      expect(create).toContain("name: recordCode(row.id) };");
      expect(create).not.toContain("nameVal");
    } finally {
      gen.cleanup();
    }
  });

  it("keeps the primary field value as audit name for value-policy fields", () => {
    const gen = generateInTempRoot([
      "tickets",
      "--label",
      "工单",
      "--singular",
      "ticket",
      "--fields",
      "title:string:工单标题,level:enum:低|高:优先级",
    ]);
    try {
      const server = gen.read("apps/server/src/modules/tickets.ts");
      expect(server).toContain("name: String(row.title ?? row.id),");
    } finally {
      gen.cleanup();
    }
  });
});
