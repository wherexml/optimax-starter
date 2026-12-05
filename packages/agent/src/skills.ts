import { createHash } from "node:crypto";
import type { Stats } from "node:fs";
import { lstat, readFile } from "node:fs/promises";
import path from "node:path";

export type SkillSource = "explicit" | "env" | "local" | "bundled";

export type AgentSkill = {
  name: string;
  version: string;
  description?: string;
  scope?: string;
  maxSteps?: number;
  sha256: string;
  source: SkillSource;
  path: string;
  /** `## 系统指引` */
  system: string;
  /** `## 抽取规则` */
  extraction: string;
  /** `## 对话指引` */
  chat: string;
  /** `## 收尾指引` */
  conclusion: string;
  /** `## 重试指引` */
  retry: string;
  /** `## 检索词` */
  searchTerms: string[];
  sections: Record<string, string>;
};

export type PinnedSkill = {
  name: string;
  version: string;
  sha256: string;
  source: SkillSource;
  skill: AgentSkill;
};

export type PinnedSkillSet = Record<string, PinnedSkill>;

export type SkillSectionChange = {
  section: string;
  status: "added" | "removed" | "modified";
  fromChars: number;
  toChars: number;
  fromLines: number;
  toLines: number;
};

export type SkillDiff = {
  name: string;
  versionChanged: boolean;
  sha256Changed: boolean;
  fromVersion: string;
  toVersion: string;
  fromSha256: string;
  toSha256: string;
  maxStepsChanged: boolean;
  fromMaxSteps?: number;
  toMaxSteps?: number;
  addedSearchTerms: string[];
  removedSearchTerms: string[];
  changedSections: string[];
  sectionChanges: SkillSectionChange[];
};

export type SkillRegistryOptions = {
  envDir?: string | (() => string | undefined);
  localDir?: string;
  bundledDirs: readonly string[];
};

export const SKILL_NAME_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const MAX_SKILL_BYTES = 64 * 1024;
const MAX_SEARCH_TERMS = 40;
const MAX_SEARCH_TERM_CHARS = 60;
const MIN_MAX_STEPS = 1;
const MAX_MAX_STEPS = 30;

function assertValidSkillName(name: string): void {
  if (!SKILL_NAME_RE.test(name)) {
    throw new Error(`Invalid skill name: ${name}`);
  }
}

function parseFrontmatter(raw: string): { fields: Record<string, string>; body: string } {
  const normalized = raw.replace(/\r\n/g, "\n");
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(normalized);
  const fields: Record<string, string> = {};
  if (!match) return { fields, body: normalized };
  for (const line of (match[1] ?? "").split("\n")) {
    const field = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (field?.[1]) {
      fields[field[1]] = (field[2] ?? "").trim().replace(/^["']|["']$/g, "");
    }
  }
  return { fields, body: normalized.slice(match[0].length) };
}

function parseSections(body: string): Record<string, string> {
  const sections: Record<string, string> = {};
  let current: string | null = null;
  let lines: string[] = [];
  const flush = () => {
    if (current) sections[current] = lines.join("\n").trim();
  };
  for (const line of body.split("\n")) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading?.[1]) {
      flush();
      current = heading[1];
      lines = [];
    } else if (current) {
      lines.push(line);
    }
  }
  flush();
  return sections;
}

function parseSearchTerms(section: string | undefined): string[] {
  if (!section) return [];
  const terms: string[] = [];
  const seen = new Set<string>();
  for (const line of section.split("\n")) {
    const match = /^[-*]\s+(.+)$/.exec(line.trim());
    const term = match?.[1]?.trim().slice(0, MAX_SEARCH_TERM_CHARS);
    if (term && !seen.has(term)) {
      seen.add(term);
      terms.push(term);
      if (terms.length >= MAX_SEARCH_TERMS) break;
    }
  }
  return terms;
}

function parseMaxSteps(raw: string | undefined): number | undefined {
  if (raw === undefined || raw === "") return undefined;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < MIN_MAX_STEPS || parsed > MAX_MAX_STEPS) {
    throw new Error(
      `Invalid maxSteps "${raw}": expected integer ${MIN_MAX_STEPS}..${MAX_MAX_STEPS}`,
    );
  }
  return parsed;
}

export function parseSkill(
  raw: string,
  expectedName: string,
  meta: { path: string; source: SkillSource },
): AgentSkill {
  assertValidSkillName(expectedName);
  const { fields, body } = parseFrontmatter(raw);
  if (fields.name && fields.name !== expectedName) {
    throw new Error(
      `Skill name "${fields.name}" in ${meta.path} does not match expected "${expectedName}"`,
    );
  }
  const sections = parseSections(body);
  const maxSteps = parseMaxSteps(fields.maxSteps);
  return {
    name: expectedName,
    version: fields.version || "0.0.0",
    ...(fields.description ? { description: fields.description } : {}),
    ...(fields.scope ? { scope: fields.scope } : {}),
    ...(maxSteps !== undefined ? { maxSteps } : {}),
    sha256: createHash("sha256").update(raw).digest("hex"),
    source: meta.source,
    path: meta.path,
    system: sections.系统指引 ?? "",
    extraction: sections.抽取规则 ?? "",
    chat: sections.对话指引 ?? "",
    conclusion: sections.收尾指引 ?? "",
    retry: sections.重试指引 ?? "",
    searchTerms: parseSearchTerms(sections.检索词),
    sections,
  };
}

type CacheEntry = {
  path: string;
  source: SkillSource;
  mtimeMs: number;
  size: number;
  skill: AgentSkill;
};

type Candidate = {
  path: string;
  source: SkillSource;
};

export class SkillRegistry {
  private readonly envDirOption?: string | (() => string | undefined);
  private readonly localDir?: string;
  private readonly bundledDirs: readonly string[];
  private readonly cache = new Map<string, CacheEntry>();

  constructor(options: SkillRegistryOptions) {
    this.envDirOption = options.envDir;
    this.localDir = options.localDir;
    this.bundledDirs = options.bundledDirs;
  }

  private resolveCandidates(name: string, explicitPath?: string): Candidate[] {
    if (explicitPath) {
      return [{ path: path.resolve(explicitPath), source: "explicit" }];
    }
    const rawCandidates: Candidate[] = [];
    const envDir =
      typeof this.envDirOption === "function" ? this.envDirOption() : this.envDirOption;
    if (envDir?.trim()) {
      rawCandidates.push({ path: path.join(envDir.trim(), name, "SKILL.md"), source: "env" });
    }
    if (this.localDir?.trim()) {
      rawCandidates.push({
        path: path.join(this.localDir.trim(), name, "SKILL.md"),
        source: "local",
      });
    }
    for (const dir of this.bundledDirs) {
      if (dir?.trim()) {
        rawCandidates.push({ path: path.join(dir.trim(), name, "SKILL.md"), source: "bundled" });
      }
    }
    const seen = new Set<string>();
    const deduped: Candidate[] = [];
    for (const candidate of rawCandidates) {
      const resolved = path.resolve(candidate.path);
      if (seen.has(resolved)) continue;
      seen.add(resolved);
      deduped.push({ path: resolved, source: candidate.source });
    }
    return deduped;
  }

  async load(name: string, explicitPath?: string): Promise<AgentSkill> {
    assertValidSkillName(name);
    for (const candidate of this.resolveCandidates(name, explicitPath)) {
      let stat: Stats;
      try {
        stat = await lstat(candidate.path);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "ENOTDIR") continue;
        throw error;
      }
      if (stat.isSymbolicLink()) {
        throw new Error(`Skill file must not be a symlink: ${candidate.path}`);
      }
      if (!stat.isFile()) continue;
      if (stat.size > MAX_SKILL_BYTES) {
        throw new Error(`Skill file exceeds 64 KiB limit: ${candidate.path}`);
      }
      const cached = this.cache.get(name);
      if (
        cached &&
        cached.path === candidate.path &&
        cached.source === candidate.source &&
        cached.mtimeMs === stat.mtimeMs &&
        cached.size === stat.size
      ) {
        return cached.skill;
      }
      const raw = await readFile(candidate.path, "utf-8");
      if (Buffer.byteLength(raw) > MAX_SKILL_BYTES) {
        throw new Error(`Skill file exceeds 64 KiB limit: ${candidate.path}`);
      }
      const skill = parseSkill(raw, name, { path: candidate.path, source: candidate.source });
      this.cache.set(name, {
        path: candidate.path,
        source: candidate.source,
        mtimeMs: stat.mtimeMs,
        size: stat.size,
        skill,
      });
      return skill;
    }
    throw new Error(`Skill not found: ${name}`);
  }

  async tryLoad(name: string, explicitPath?: string): Promise<AgentSkill | null> {
    try {
      return await this.load(name, explicitPath);
    } catch (error) {
      if (error instanceof Error && error.message === `Skill not found: ${name}`) {
        return null;
      }
      throw error;
    }
  }

  async pin(names: readonly string[]): Promise<PinnedSkillSet> {
    const pins: PinnedSkillSet = {};
    for (const name of names) {
      const skill = await this.tryLoad(name);
      if (!skill) continue;
      pins[name] = {
        name: skill.name,
        version: skill.version,
        sha256: skill.sha256,
        source: skill.source,
        skill,
      };
    }
    return pins;
  }

  clearCache(): void {
    this.cache.clear();
  }
}

export function createSkillRegistry(options: SkillRegistryOptions): SkillRegistry {
  return new SkillRegistry(options);
}

export function resolvePinnedSkill(
  pins: PinnedSkillSet | undefined,
  name: string,
): AgentSkill | undefined {
  return pins?.[name]?.skill;
}

function lineCount(text: string): number {
  return text ? text.split("\n").length : 0;
}

export function diffSkills(baseline: AgentSkill, draft: AgentSkill): SkillDiff {
  const baseTerms = new Set(baseline.searchTerms);
  const draftTerms = new Set(draft.searchTerms);
  const addedSearchTerms = draft.searchTerms.filter((t) => !baseTerms.has(t));
  const removedSearchTerms = baseline.searchTerms.filter((t) => !draftTerms.has(t));

  const sectionNames = [
    ...new Set([...Object.keys(baseline.sections), ...Object.keys(draft.sections)]),
  ];
  const sectionChanges: SkillSectionChange[] = [];
  for (const section of sectionNames) {
    const fromText = baseline.sections[section];
    const toText = draft.sections[section];
    if (fromText === toText) continue;
    sectionChanges.push({
      section,
      status: fromText === undefined ? "added" : toText === undefined ? "removed" : "modified",
      fromChars: fromText?.length ?? 0,
      toChars: toText?.length ?? 0,
      fromLines: lineCount(fromText ?? ""),
      toLines: lineCount(toText ?? ""),
    });
  }

  return {
    name: draft.name,
    versionChanged: baseline.version !== draft.version,
    sha256Changed: baseline.sha256 !== draft.sha256,
    fromVersion: baseline.version,
    toVersion: draft.version,
    fromSha256: baseline.sha256,
    toSha256: draft.sha256,
    maxStepsChanged: baseline.maxSteps !== draft.maxSteps,
    ...(baseline.maxSteps !== undefined ? { fromMaxSteps: baseline.maxSteps } : {}),
    ...(draft.maxSteps !== undefined ? { toMaxSteps: draft.maxSteps } : {}),
    addedSearchTerms,
    removedSearchTerms,
    changedSections: sectionChanges.map((item) => item.section),
    sectionChanges,
  };
}
