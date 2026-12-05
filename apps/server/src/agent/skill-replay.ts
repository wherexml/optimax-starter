/** Read-only skill validator, structural diff tool, and optional live model replay CLI. */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { type AgentSkill, diffSkills, runTextPrompt, SKILL_NAME_RE } from "@optimax-starter/agent";
import { composeSkillInstructions, loadBundledSkill, loadSkill } from "./skills";

function usage(): void {
  console.log(`用法:
  bun --cwd apps/server src/agent/skill-replay.ts --skill <name> [options]

选项:
  --skill <name>       Skill 名称（如 assistant、assets）
  --baseline <path>    基线 SKILL.md 路径（默认读取内置模板）
  --draft <path>       草稿 SKILL.md 路径（默认读取当前最高优先级生效文件）
  --out <dir>          对比报告输出目录（默认 .local/skill-replay）
  --live               连接已配置模型网关对 --prompt 做双版本对照回复（不写业务数据）
  --prompt <text>      --live 模式的测试问题
`);
}

function summarizeSkill(skill: AgentSkill) {
  return {
    name: skill.name,
    version: skill.version,
    sha256: skill.sha256,
    source: skill.source,
    path: skill.path,
    ...(skill.maxSteps !== undefined ? { maxSteps: skill.maxSteps } : {}),
    searchTermsCount: skill.searchTerms.length,
    sections: Object.keys(skill.sections),
  };
}

async function runLiveReplay(baseline: AgentSkill, draft: AgentSkill, prompt: string) {
  const { createManagedAgentGateway } = await import("./model-settings");
  const model = createManagedAgentGateway();
  try {
    const gateway = await model.load();
    if (!gateway.configured) {
      throw new Error("当前模型未配置，无法执行 --live 对照回放");
    }
    const general = draft.name === "assistant" ? null : await loadSkill("assistant");
    const buildSystem = (skill: AgentSkill) =>
      general
        ? composeSkillInstructions(
            "当前为离线回放验证环境，请严格依据指令与输入作答。",
            general,
            skill,
          )
        : composeSkillInstructions(
            "当前为离线回放验证环境，请严格依据指令与输入作答。",
            skill,
            null,
          );

    const [before, after] = await Promise.all([
      runTextPrompt({
        gateway,
        system: buildSystem(baseline),
        prompt,
        actor: "skill-replay:baseline",
      }),
      runTextPrompt({
        gateway,
        system: buildSystem(draft),
        prompt,
        actor: "skill-replay:draft",
      }),
    ]);

    return {
      prompt,
      model: gateway.modelLabel,
      baseline: {
        latencyMs: before.latencyMs,
        finishReason: before.finishReason,
        length: before.text.length,
        excerpt: before.text.slice(0, 800),
      },
      draft: {
        latencyMs: after.latencyMs,
        finishReason: after.finishReason,
        length: after.text.length,
        excerpt: after.text.slice(0, 800),
      },
    };
  } finally {
    await model.close();
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      skill: { type: "string" },
      baseline: { type: "string" },
      draft: { type: "string" },
      out: { type: "string" },
      live: { type: "boolean", default: false },
      prompt: { type: "string", default: "请简要说明你的工作原则和输出规范。" },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help || !values.skill) {
    usage();
    if (!values.help) process.exitCode = 1;
    return;
  }

  const skillName = values.skill.trim();
  if (!SKILL_NAME_RE.test(skillName)) {
    throw new Error(`非法的 Skill 名称: ${skillName}`);
  }

  const [baseline, draft] = await Promise.all([
    values.baseline
      ? loadSkill(skillName, path.resolve(values.baseline))
      : loadBundledSkill(skillName),
    values.draft ? loadSkill(skillName, path.resolve(values.draft)) : loadSkill(skillName),
  ]);

  const diff = diffSkills(baseline, draft);
  const live = values.live ? await runLiveReplay(baseline, draft, values.prompt) : null;

  const outDir = path.resolve(values.out ?? ".local/skill-replay");
  await mkdir(outDir, { recursive: true, mode: 0o700 });
  const reportPath = path.join(outDir, `${Date.now()}-${skillName}.json`);
  const report = {
    generatedAt: new Date().toISOString(),
    skill: skillName,
    baseline: summarizeSkill(baseline),
    draft: summarizeSkill(draft),
    diff,
    ...(live ? { live } : {}),
  };
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, { mode: 0o600 });

  console.log(
    JSON.stringify({
      skill: skillName,
      baselineVersion: baseline.version,
      draftVersion: draft.version,
      baselineSource: baseline.source,
      draftSource: draft.source,
      sha256Changed: diff.sha256Changed,
      changedSections: diff.changedSections,
      addedSearchTerms: diff.addedSearchTerms,
      removedSearchTerms: diff.removedSearchTerms,
      report: reportPath,
      ...(live
        ? {
            live: {
              model: live.model,
              beforeMs: live.baseline.latencyMs,
              afterMs: live.draft.latencyMs,
            },
          }
        : {}),
    }),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Skill 回放校验失败");
  process.exitCode = 1;
});
