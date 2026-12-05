import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createSkillRegistry, diffSkills, parseSkill, resolvePinnedSkill } from "./skills";

const temps: string[] = [];

function makeTempDir(prefix = "starter-skills-"): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
}

function writeSkillFile(root: string, name: string, content: string): string {
  const dir = path.join(root, name);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "SKILL.md");
  writeFileSync(file, content, "utf-8");
  return file;
}

afterEach(() => {
  for (const dir of temps.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("分层多 Skill 引擎与快照固定", () => {
  it("兼容解析 Starter（系统/收尾/重试）与 CMI（检索词/抽取/对话）结构及 maxSteps", () => {
    const raw = `---
name: assets
version: 1.2.0
scope: assets
description: 资产台账专项指引
maxSteps: 14
---

# 资产台账专项

## 检索词

- 待复核
- 责任团队
- AS-001

## 系统指引

优先核对资产编码。

## 抽取规则

每条记录核对编码、业务域与阶段。

## 对话指引

表格化展示结果并附带 [[E1]] 引用。

## 收尾指引

总结已核查的资产数量与缺口。

## 重试指引

按已有资产记录直接作答。

## 自定义扩展

附加业务说明
`;

    const skill = parseSkill(raw, "assets", { path: "/tmp/assets/SKILL.md", source: "bundled" });
    expect(skill.name).toBe("assets");
    expect(skill.version).toBe("1.2.0");
    expect(skill.scope).toBe("assets");
    expect(skill.description).toBe("资产台账专项指引");
    expect(skill.maxSteps).toBe(14);
    expect(skill.searchTerms).toEqual(["待复核", "责任团队", "AS-001"]);
    expect(skill.system).toContain("优先核对资产编码");
    expect(skill.extraction).toContain("每条记录核对编码");
    expect(skill.chat).toContain("表格化展示结果");
    expect(skill.conclusion).toContain("总结已核查的资产数量");
    expect(skill.retry).toContain("按已有资产记录直接作答");
    expect(skill.sections.自定义扩展).toBe("附加业务说明");
    expect(skill.sha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it("拦截越界 maxSteps 与不匹配的 frontmatter name", () => {
    expect(() =>
      parseSkill(
        `---\nname: assets\nversion: 1.0.0\nmaxSteps: 31\n---\n\n## 系统指引\n测试\n`,
        "assets",
        { path: "/tmp/assets/SKILL.md", source: "bundled" },
      ),
    ).toThrow(/maxSteps/);

    expect(() =>
      parseSkill(`---\nname: other\nversion: 1.0.0\n---\n\n## 系统指引\n测试\n`, "assets", {
        path: "/tmp/assets/SKILL.md",
        source: "bundled",
      }),
    ).toThrow(/name/);
  });

  it("按 explicit > env > local > bundled 优先级加载并返回 source 标识", async () => {
    const root = makeTempDir();
    const envDir = path.join(root, "env");
    const localDir = path.join(root, "local");
    const bundledDir = path.join(root, "bundled");
    const explicitFile = path.join(root, "explicit.md");

    writeSkillFile(
      bundledDir,
      "assistant",
      "---\nname: assistant\nversion: 1.0.0\n---\n\n## 系统指引\nbundled\n",
    );
    writeSkillFile(
      localDir,
      "assistant",
      "---\nname: assistant\nversion: 1.1.0\n---\n\n## 系统指引\nlocal\n",
    );
    writeSkillFile(
      envDir,
      "assistant",
      "---\nname: assistant\nversion: 1.2.0\n---\n\n## 系统指引\nenv\n",
    );
    writeFileSync(
      explicitFile,
      "---\nname: assistant\nversion: 1.3.0\n---\n\n## 系统指引\nexplicit\n",
      "utf-8",
    );

    let activeEnv: string | undefined = envDir;
    const registry = createSkillRegistry({
      envDir: () => activeEnv,
      localDir,
      bundledDirs: [bundledDir],
    });

    const fromExplicit = await registry.load("assistant", explicitFile);
    expect(fromExplicit.source).toBe("explicit");
    expect(fromExplicit.version).toBe("1.3.0");

    const fromEnv = await registry.load("assistant");
    expect(fromEnv.source).toBe("env");
    expect(fromEnv.version).toBe("1.2.0");

    activeEnv = undefined;
    const fromLocal = await registry.load("assistant");
    expect(fromLocal.source).toBe("local");
    expect(fromLocal.version).toBe("1.1.0");

    rmSync(path.join(localDir, "assistant"), { recursive: true, force: true });
    const fromBundled = await registry.load("assistant");
    expect(fromBundled.source).toBe("bundled");
    expect(fromBundled.version).toBe("1.0.0");
  });

  it("基于文件 mtimeMs 与 size 实现零延迟热更新，并在内容未变时命中缓存", async () => {
    const root = makeTempDir();
    const localDir = path.join(root, "local");
    const bundledDir = path.join(root, "bundled");
    writeSkillFile(
      bundledDir,
      "assistant",
      "---\nname: assistant\nversion: 1.0.0\n---\n\n## 系统指引\n基础版\n",
    );
    const localFile = writeSkillFile(
      localDir,
      "assistant",
      "---\nname: assistant\nversion: 1.0.1\n---\n\n## 系统指引\n热更新版A\n",
    );

    const registry = createSkillRegistry({ localDir, bundledDirs: [bundledDir] });
    const first = await registry.load("assistant");
    const cached = await registry.load("assistant");
    expect(cached).toBe(first);

    writeFileSync(
      localFile,
      "---\nname: assistant\nversion: 1.0.2\n---\n\n## 系统指引\n热更新版B（长度不同）\n",
      "utf-8",
    );
    const future = new Date(Date.now() + 5000);
    utimesSync(localFile, future, future);

    const updated = await registry.load("assistant");
    expect(updated).not.toBe(first);
    expect(updated.version).toBe("1.0.2");
    expect(updated.sha256).not.toBe(first.sha256);
    expect(updated.system).toContain("热更新版B");
  });

  it("拒绝非法名称、超大文件与符号链接", async () => {
    const root = makeTempDir();
    const localDir = path.join(root, "local");
    const bundledDir = path.join(root, "bundled");
    const targetFile = path.join(root, "secret.md");
    writeFileSync(
      targetFile,
      "---\nname: link-skill\nversion: 1.0.0\n---\n\n## 系统指引\nhi\n",
      "utf-8",
    );

    mkdirSync(path.join(localDir, "link-skill"), { recursive: true });
    symlinkSync(targetFile, path.join(localDir, "link-skill", "SKILL.md"));

    writeSkillFile(
      bundledDir,
      "huge-skill",
      `---\nname: huge-skill\nversion: 1.0.0\n---\n\n## 系统指引\n${"a".repeat(65 * 1024)}\n`,
    );

    const registry = createSkillRegistry({ localDir, bundledDirs: [bundledDir] });
    await expect(registry.load("../secret")).rejects.toThrow();
    await expect(registry.load("link-skill")).rejects.toThrow(/symlink|符号链接/i);
    await expect(registry.load("huge-skill")).rejects.toThrow(/64|large|过大/i);
  });

  it("支持快照版本固定（pinSkills）并在磁盘更新后仍按锁定快照回读，且可输出 diff", async () => {
    const root = makeTempDir();
    const localDir = path.join(root, "local");
    const bundledDir = path.join(root, "bundled");
    writeSkillFile(
      bundledDir,
      "assistant",
      "---\nname: assistant\nversion: 1.0.0\n---\n\n## 系统指引\n通用v1\n",
    );
    const assetsFile = writeSkillFile(
      localDir,
      "assets",
      "---\nname: assets\nversion: 1.0.0\n---\n\n## 检索词\n- 待复核\n\n## 抽取规则\n专项v1\n",
    );

    const registry = createSkillRegistry({ localDir, bundledDirs: [bundledDir] });
    const pins = await registry.pin(["assistant", "assets", "missing-optional"]);
    expect(Object.keys(pins).sort()).toEqual(["assets", "assistant"]);

    const persisted = JSON.parse(JSON.stringify(pins));
    const pinnedAssetsBeforeEdit = resolvePinnedSkill(persisted, "assets");
    expect(pinnedAssetsBeforeEdit?.version).toBe("1.0.0");

    // 磁盘热更新后，旧快照必须维持原版本与内容，新加载读取新版本
    writeFileSync(
      assetsFile,
      "---\nname: assets\nversion: 2.0.0\nmaxSteps: 12\n---\n\n## 检索词\n- 待复核\n- 已归档\n\n## 抽取规则\n专项v2\n",
      "utf-8",
    );
    const future = new Date(Date.now() + 5000);
    utimesSync(assetsFile, future, future);

    expect(resolvePinnedSkill(persisted, "assets")?.version).toBe("1.0.0");
    expect(resolvePinnedSkill(persisted, "assets")?.extraction).toBe("专项v1");

    const latestAssets = await registry.load("assets");
    const diff = diffSkills(pinnedAssetsBeforeEdit!, latestAssets);
    expect(diff.versionChanged).toBe(true);
    expect(diff.addedSearchTerms).toEqual(["已归档"]);
    expect(diff.removedSearchTerms).toEqual([]);
    expect(diff.changedSections).toContain("抽取规则");
  });
});
