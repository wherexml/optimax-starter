# 服务端智能助理（apps/server/src/agent）

可选模块，基于 [`@optimax-starter/agent`](../../../../packages/agent/README.md) 运行时。初始化时 `--no-agent` 会删除本目录及所有 `@starter:agent-*` 接入块，不涉及数据库迁移。

## 路由

均挂载在 `/console` 下，助理对话与模型配置只接受网页会话（Bearer 返回 `PERM_INTERACTIVE_REQUIRED`）。

| 方法与路径                   | 权限                     | 说明                                                                                  |
| ---------------------------- | ------------------------ | ------------------------------------------------------------------------------------- |
| `GET /agent/status`          | 已登录                   | `enabled`、`configured`、`circuitOpen`、`editable`；仅 `agent:use` 账户可见模型显示名 |
| `POST /agent/chat`           | `agent:use`              | UI Message SSE 流；只取最近 8 条消息、每条 4000 字；未配置或熔断时返回 503            |
| `POST /agent/test`           | `system:settings:manage` | 用已保存配置跑一次工具调用探针                                                        |
| `GET /system/ai/model`       | `system:settings:read`   | 模型配置（不含密钥，`hasKey` 仅表示是否存在）                                         |
| `POST /system/ai/model`      | `system:settings:manage` | 保存并应用配置，16 KiB 上限，同一事务写 `system.ai_model` 审计                        |
| `POST /system/ai/model/test` | `system:settings:manage` | 用未应用的草稿配置探测连接                                                            |
| `POST /system/ai/model/clear` | `system:settings:manage` | 清空数据库中的模型配置并回退未配置态，写入 `system.ai_model` 审计                    |

每轮对话结束在同一事务写入 `agent.chat` 审计，只记录步数、轮次上限、工具名、结束原因、Skill 版本与 SHA-256、耗时；不记录提问、回答或密钥。

## 模型配置存储与安全边界

见 `model-settings.ts` 与 `model-crypto.ts`。

- **全量网页端配置（无环境变量门禁）**：所有环境默认可直接在 `/system?tab=settings` 维护协议、模型 ID、API 地址、密钥与结构化输出方式，不再依赖 `STARTER_AI_CONFIG_KEY_FILE` 或 `STARTER_AI_ALLOWED_ORIGINS`。
- **自动主密钥加密**：API 密钥使用 AES-256-GCM 加密存于 `console_setting`（`key = "ai.model"`），主密钥由服务端在持久化目录 `<STARTER_UPLOAD_DIR>/.system/ai-model.key` 自动生成并按 `0600` 权限持久化；留空沿用旧密钥，`revision` 做乐观锁。
- **SSRF 与传输安全校验**：内置拒绝云元数据与保留未指定地址（如 `169.254.169.254`、`100.100.100.200`、`0.0.0.0`），生产环境要求 `https://`（开发与本地调试允许 `http://`）；更换 API 地址的 origin 时强制重新输入密钥，防止旧密钥外泄。

`managedGateway` 按 revision 与配置缓存网关，配置变化后旧网关在超时后关闭，进行中的对话不受影响。

## 模型输出裁剪（toModelOutput）

只读工具向 `context.citations` 追加完整引用（`{ id, title, snippet, to, search }`）供前端渲染来源卡、芯片与跳转；但投喂给模型的工具结果应当裁剪，避免把展示字段与长文本重复灌进上下文浪费 token。

- 用 AI SDK 的 `tool({ ..., toModelOutput })` 把模型侧载荷收敛为精简 JSON：只保留模型推理必需的字段（如编号、名称、关键状态与命中数量），省略 `to`、`search`、完整 `snippet`、HTML/Markdown 片段与前端展示专用字段。
- `execute` 的返回值仍是完整对象，前端 `tool-*` part 的 `output` 据此渲染富表格、引用胶囊与实体芯片；`toModelOutput` 只影响喂给模型的那一份。
- 流式中间进度结果请在返回中标记 `preliminary: true`（运行时在 `packages/agent/src/chat.ts` 的 `onStepEnd` 中跳过它们，避免被误判为「无进展」而提前收尾），只有最终结果参与进度与重复判定。
- 裁剪后仍需保证引用编号（`E1`、`E2`）在模型文本与前端来源列表之间一致，便于「引用来源」回链与跨轮继承。

示例骨架：

```ts
tool({
  description: "检索资产台账",
  inputSchema,
  async execute(input) {
    const rows = await queryAssets(input);
    rows.forEach((row, i) => context.citations.push({ id: `E${i + 1}`, title: row.name, snippet: row.summary, to: `/assets/${row.id}` }));
    return { items: rows, citations: context.citations }; // 前端展示用完整对象
  },
  toModelOutput: ({ items }) => ({
    type: "json",
    value: { count: items.length, items: items.map((r) => ({ id: `AS-${r.id}`, name: r.name, stage: r.stage })) },
  }),
});
```

## 写操作确认

需要确认的工具声明 `needsApproval: true`。服务端把 SDK 的确认 id 替换为 HMAC-SHA256 签名（绑定账户、调用 id、工具名、输入、15 分钟有效期，密钥只在进程内存中）。确认回传时 `routes.ts` 会：

1. 只接受最后一条助手消息上的 `approval-responded` 部件；
2. 校验工具在写工具表中、账户仍有对应模块权限、签名有效；
3. 工具 `execute` 内再次检查确认记录，并在事务中用 `lockPermission` 重新校验权限后写入，审计来源为 `agent`。

## Skill

分层多 Skill 引擎位于 `@optimax-starter/agent/skills`（`packages/agent/src/skills.ts`），服务端通过 `apps/server/src/agent/skills.ts` 接入双层能力：

- **通用层 + 业务专项层**：每次对话加载通用 `assistant` Skill，并按前端 `scope.kind` 自动叠加同名的模块专项 `<scope>/SKILL.md`（例如示例模块 `skills/assets/SKILL.md`，以及 `bun run gen:module` 自动生成的 `<slug>/SKILL.md`）。专项 Skill 可覆盖 `maxSteps`（`1..30`）、`## 收尾指引` 与 `## 重试指引`。
- **目录优先级与实时热更新**：按 `STARTER_AGENT_SKILLS_DIR`、`.local/skills`、内置 `src/agent/skills`（生产镜像由 `Dockerfile.prod` 复制）顺序查找 `<目录>/<name>/SKILL.md`，拒绝符号链接与超过 `64 KiB` 的文件；基于 `(path, mtimeMs, size)` 自动失效缓存，修改覆盖文件后下一次请求立即生效。
- **审计与快照固定**：`agent.chat` 审计记录通用与命中的专项 Skill 的版本、`source` 与 SHA-256（不记录正文）；后台任务可调用 `pinWorkspaceSkills` 将生效版本固定到运行快照并通过 `resolvePinnedSkill` 读取。
- **离线校验与在线对照回放**：通过 `bun --cwd apps/server src/agent/skill-replay.ts --skill <name>` 对比内置基线与覆盖草稿的结构、检索词及段落差异（可选 `--live --prompt` 跑通已配置网关的对照回答），运维指引见 `.agents/skills/agent-ops/SKILL.md`。

## 为新业务模块添加工具

1. 新建 `apps/server/src/agent/<模块>-tools.ts`，导出 `xxxTools(context: AgentToolContext): ToolSet`，按 `context.actor.permissions` 决定注册哪些工具；只读工具把引用追加到 `context.citations`（`{ id: "E1", title, snippet, to, search }`），`to` 必须是站内路径。
2. 写工具声明 `needsApproval: true`，在 `execute` 中检查 `context.approvals.has(toolCallId)`，事务内 `lockPermission` 后写入并调用 `auditResource(..., "agent")`。同时导出 `{ 工具名: { permission, input } }`，在 `routes.ts` 的 `writeTools` 中注册。
3. 在 `registry.ts` 的 `buildAgentTools` 中合并工具；前端在 `features/assistant/ToolSteps.tsx` 的 `TOOLS`（以及写工具的 `WRITE_TOOLS`）里补充中文名称。
4. 参考 `example-assets-tools.ts`；示例块用 `// @starter:example-assets-*` 包裹，便于 `--no-example` 移除。
