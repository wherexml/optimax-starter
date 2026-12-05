import { existsSync } from "node:fs";
import path from "node:path";
import {
  type AgentSkill,
  createSkillRegistry,
  diffSkills,
  type PinnedSkillSet,
  parseSkill,
  resolvePinnedSkill,
  SKILL_NAME_RE,
} from "@optimax-starter/agent";

export type { AgentSkill, PinnedSkillSet, SkillDiff } from "@optimax-starter/agent";
export { diffSkills, parseSkill, resolvePinnedSkill };

export function bundledSkillDirs(): string[] {
  const here = import.meta.dirname ?? process.cwd();
  const dirs = [
    path.join(here, "skills"),
    path.join(here, "agent", "skills"),
    // Bundled build (apps/server/dist) -> apps/server/src/agent/skills.
    path.join(here, "..", "src", "agent", "skills"),
    path.resolve("apps/server/src/agent/skills"),
    path.resolve("src/agent/skills"),
  ];
  return [...new Set(dirs.map((d) => path.resolve(d)))];
}

export function skillRoots(): string[] {
  const roots = [
    process.env.STARTER_AGENT_SKILLS_DIR?.trim(),
    path.resolve(".local/skills"),
    ...bundledSkillDirs(),
  ].filter((root): root is string => Boolean(root));
  return [...new Set(roots.map((r) => path.resolve(r)))];
}

const serverRegistry = createSkillRegistry({
  envDir: () => process.env.STARTER_AGENT_SKILLS_DIR?.trim(),
  localDir: path.resolve(".local/skills"),
  bundledDirs: bundledSkillDirs(),
});

export async function loadSkill(name: string, explicitPath?: string): Promise<AgentSkill> {
  return serverRegistry.load(name, explicitPath);
}

export async function loadBundledSkill(name: string): Promise<AgentSkill> {
  for (const dir of bundledSkillDirs()) {
    const candidate = path.join(dir, name, "SKILL.md");
    if (existsSync(candidate)) {
      return serverRegistry.load(name, candidate);
    }
  }
  throw new Error(`Bundled skill not found: ${name}`);
}

export async function tryLoadScopeSkill(scopeKind?: string): Promise<AgentSkill | null> {
  const trimmed = scopeKind?.trim();
  if (!trimmed || trimmed === "assistant" || !SKILL_NAME_RE.test(trimmed)) {
    return null;
  }
  return serverRegistry.tryLoad(trimmed);
}

export async function pinWorkspaceSkills(names: readonly string[]): Promise<PinnedSkillSet> {
  return serverRegistry.pin(names);
}

export function clearSkillCache(): void {
  serverRegistry.clearCache();
}

export function composeSkillInstructions(
  baseRules: string,
  general: AgentSkill,
  scoped?: AgentSkill | null,
  systemContext?: string,
): string {
  const parts: string[] = [baseRules, general.system, general.extraction, general.chat];

  if (scoped) {
    const scopedBlocks = [scoped.system, scoped.extraction, scoped.chat].filter(Boolean);
    if (scopedBlocks.length > 0) {
      parts.push(`## 模块专项指引（${scoped.name}）\n\n${scopedBlocks.join("\n\n")}`);
    }
  }

  if (systemContext) {
    parts.push(systemContext);
  }

  return parts.filter(Boolean).join("\n\n");
}

export function resolveSkillChatOptions(
  general: AgentSkill,
  scoped?: AgentSkill | null,
  defaultMaxSteps = 10,
): {
  maxSteps: number;
  conclusionInstructions?: string;
  retryInstructions?: string;
} {
  return {
    maxSteps: scoped?.maxSteps ?? general.maxSteps ?? defaultMaxSteps,
    conclusionInstructions: scoped?.conclusion || general.conclusion || undefined,
    retryInstructions: scoped?.retry || general.retry || undefined,
  };
}
