---
name: agent-ops
description: 维护、热覆盖与回放验收 Starter 业务智能助理的分层 Skills（通用 assistant 与模块专项 SKILL.md）。当需要调整对话策略、业务专项抽取/对话指引、maxSteps 上限或对比基线与草稿差异时使用。
---

# Starter 智能助理 Skill 运维

本脚手架默认不开放网页端修改提示词；智能助理指令与模块专项策略通过受版本控制和文件校验的 Markdown Skill 体系在服务端运行时加载。

## 1. 分层与覆盖优先级

- **通用层**：`assistant`（默认内置于 `apps/server/src/agent/skills/assistant/SKILL.md`），控制全局对话规范、引用标注、收尾与重试行为。
- **模块专项层**：按前端 `AskAssistant` 传入的 `scope.kind` 自动匹配 `<scope>/SKILL.md`（例如 `apps/server/src/agent/skills/assets/SKILL.md`），仅在该业务域上下文下叠加生效，并可覆盖 `maxSteps`、`## 收尾指引` 与 `## 重试指引`。
- **目录查找顺序**（命中即停止，拒绝符号链接，单文件上限 `64 KiB`）：
  1. `STARTER_AGENT_SKILLS_DIR/<name>/SKILL.md`（环境变量显式目录）
  2. `.local/skills/<name>/SKILL.md`（本机或挂载卷热覆盖目录）
  3. 内置随应用打包的 `apps/server/src/agent/skills/<name>/SKILL.md`

缓存按 `(path, mtimeMs, size)` 自动失效：使用原子替换更新覆盖文件后，下一次对话请求立即生效，无需重启服务或等待固定 TTL。

## 2. 章节协议与 Frontmatter 字段

```markdown
---
name: assets
version: 1.0.0
scope: assets
description: 资产台账专项检索与状态维护指引
maxSteps: 12
---

## 检索词

- 关键词一

## 系统指引

## 抽取规则

## 对话指引

## 收尾指引

## 重试指引
```

- `name` 若写在 Frontmatter 中，必须与目录名完全一致。
- `maxSteps` 可选，限制为 `1..30` 的整数。
- `agent.chat` 审计日志会记录命中的 `skillVersion`、`skillSha256`、`skillSource` 以及 `scopeSkill` 元数据，不记录提示词正文与对话文本。

## 3. 后台任务快照固定（Pinning）

长链路后台任务或批处理流程在启动时应调用 `pinWorkspaceSkills(["assistant", moduleName])` 将当前生效的 Skill 版本与原文固定进运行快照；后续重试与分步恢复统一使用 `resolvePinnedSkill(snapshot.skillPins, name)`，确保不因中途文件更新而出现前后口径漂移。

## 4. 离线校验与在线对照回放

先复制基线准备本地覆盖草稿，再执行对比脚本验证结构与差异：

```bash
mkdir -p .local/skills/assistant
cp apps/server/src/agent/skills/assistant/SKILL.md .local/skills/assistant/SKILL.md

# 离线校验并生成基线 vs 草稿差异报告（默认写入 .local/skill-replay/）
bun --cwd apps/server src/agent/skill-replay.ts --skill assistant

# 如已配置模型网关，可附加 --live 与 --prompt 执行真实模型对照回答（零业务写操作）
bun --cwd apps/server src/agent/skill-replay.ts --skill assistant --live --prompt "汇总待复核资产"
```
