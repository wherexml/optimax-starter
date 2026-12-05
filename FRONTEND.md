# OptiMax 团队前端工程规范

> 本文件是 OptiMax 团队前端开发 spec。它以团队成熟 RiskOps 前端为参考实现，沉淀 React/Vite 企业工具的默认做法；未来新项目可以选择不同框架，但必须保留真实数据优先、清晰分层、权限态、错误态和浏览器验收。

---

## 1. 参考实现边界

团队默认推荐以下前端组合，适合企业工作台、风险运营、数据报表、后台管理和 Agent 工具：

| 类型 | 默认推荐 | 可替换条件 |
| --- | --- | --- |
| 应用框架 | React + Vite | 项目需要 SSR、移动端或已有 Vue/Next 基础 |
| 路由 | TanStack Router | 需支持稳定 URL、鉴权、动态路由和懒加载 |
| 服务端状态 | TanStack Query | 必须有缓存隔离、失效、重试和加载/错误态 |
| 表格 | TanStack Table | 必须支持列配置、排序、筛选、分页或虚拟滚动 |
| 本地状态 | Zustand | 仅存登录上下文、布局、偏好、跨页 UI 状态 |
| UI 基础 | shadcn/ui + Radix | 必须满足无障碍、键盘、状态和可组合性 |
| 图标 | Lucide | 图标按钮必须有 tooltip 或 aria-label |
| 图表 | Recharts / ECharts | 必须有标题、单位、时间范围、空态 |
| 地图 | MapLibre / deck.gl | 必须有图例、图层控制和降级列表 |
| 表单 | React Hook Form + Zod | 必须有 schema 校验和字段级错误 |
| 测试 | Playwright 等浏览器 E2E；确需隔离测试时用 Vitest | 行为验收以真实浏览器 E2E 为准；隔离测试须实现前先写失败用例（见 TESTING.md） |

这套技术栈是参考实现，不是硬性锁定。项目如果替换技术栈，需要在事实卡里说明替换原因和等价验收方式。

---

## 2. 前端事实卡

复制到项目根目录后，先按真实项目补齐。启动与端口见 [PROJECT.md](./PROJECT.md)，验证命令与场景见 [TESTING.md](./TESTING.md)，API 地址见 [API_CONVENTIONS.md](./API_CONVENTIONS.md)，认证方案见 [AUTH.md](./AUTH.md)。

| 项 | 内容 |
| --- | --- |
| 前端目录 | `apps/web`；`src/config/app-config.ts` 集中维护品牌、存储前缀与侧栏/`Cmd+K` 导航注册表，`src/routes` 只做路由与 URL 参数，页面在 `src/features/{auth,dashboard,assets,accounts,permissions,system,audit,settings,assistant,navigation,forms-demo,refresh,filters}` |
| 技术栈 | React + Vite、TanStack Router / Query / Table、React Hook Form + Zod（共享契约见 [packages/api](./packages/api/README.md)） |
| 包管理器 | Bun 1.3.14 |
| API 代理方式 | Vite 代理同源 `/console` 到 `API_PROXY_TARGET`（生产单容器由 Hono `SERVE_WEB_DIST` 同源托管）；数据库 Session Cookie，不在前端保存 token |
| UI 组件库 | 共享 `@optimax-starter/ui`（`Dialog`、`FormDialog`、`DetailDrawer` 含顶部操作栏与左下角上下条切换、`PageTabs`、`Toaster` / `toast` 右下角全局通知、`FieldLayout`/`FormSection`、`Label`、`Input`/`InputGroup`/`ClearableInput`/`CopyableInput`、`PasswordInput`、`NumberInput`、`TagInput`、`Select`、`Combobox`、`MultiSelect`、`SegmentedControl`、`Textarea`、`Switch`、`Checkbox`、`ContentRefresh` / `PageSkeleton`）及高层列表槽位 [ResourceTableSlot](./apps/web/src/components/crud/README.md)；详情页超过 10 字段或含图表/大图时改用独立详情路由；不使用原生 HTML dialog |
| 图表/地图库 | `@optimax-starter/ui` 内置 Recharts 与 Tremor Raw 风格可视化原语（`KpiCard`、`SparkChart`、`TrendAreaChart`、`DonutChart`、`CategoryBar`、`BarList`、`Tracker`）及交互式 High-DPI Canvas2D 超大图拓扑画布与泳道视图；登录页使用 4K 装饰背景图与透明产品标识，详见 [登录与品牌](./apps/web/src/features/auth/README.md) |
| 是否允许 mock | 否；本地演示数据由服务端幂等写入 PostgreSQL，页面只读真实 API |
| AI 服务 | [资产自然语言筛选](./apps/web/src/features/assets/README.md) 为可选服务端 OpenAI-compatible 模型能力（详见 [core/ai](./apps/server/src/core/ai/README.md)）；UI SDK 路由遵循 [starter-ui-sdk](./.agents/skills/starter-ui-sdk/SKILL.md)，默认关闭 |

---

### 单选下拉

- 组件位于 `packages/ui/src/components/select.tsx`，从 `@optimax-starter/ui/components/select` 导入。简单的受控选择用 `SelectControl` 和 `SelectItem`，分组用 `SelectGroup` 和 `SelectLabel`。需要独立布局或定位时组合 `Select`、`SelectTrigger`、`SelectValue` 和 `SelectContent`。后台的旧导入路径仍可用。
- 触发器用字段标签或可访问名称标识。列表贴近触发器，根据视口可用空间翻转和滚动。触发器里的长值截断，列表里完整换行。勾选表示已提交值，悬停和键盘移动只高亮选项。
- 使用方向键和 Enter 选择，Esc 关闭并归还焦点。在 Radix Dialog 里按一次 Esc 只关闭列表。Radix 将空字符串留给占位，显式的「全部」「不关联」选项用业务域之外的非空值，并在调用处映射回原有空值。
- 浏览器验收覆盖窄屏长选项、弹窗内键盘焦点、筛选清空及分页。多选沿用 [FILTERS.md](./FILTERS.md) 的字段约定。

### 表单弹窗与输入控件

- **沉淀位置与导入约定**：标准化弹窗与输入基础组件统一维护在 `packages/ui/src/components/`，推荐从 `@optimax-starter/ui/components/<name>` 导入；`apps/web/src/components/ui/*` 作为兼容层重导出，React Hook Form 绑定层保留在 `apps/web/src/components/ui/form.tsx`。新增业务模块（含 `bun run gen:module`）必须直接复用这套组件，禁止在页面内手写密码显隐按钮、未保存提示框或自定义边框输入框。
- **三段式弹窗布局（`Dialog` + `FormDialog`）**：
  - 遮罩使用轻量暖灰透明色 `rgb(24 24 22 / 0.38)` 配轻微背景模糊 `backdrop-blur-[2px]`，容器采用 `12px` 外圆角与 `0.5px` 边框，内嵌控件统一 `8px`（`rounded-md`）同心圆角。
  - **原则上采用单列纵向布局与匹配宽度**：弹窗表单默认单列流式排布（`flex flex-col gap-4`），避免双列栅格造成视线 Z 字跳跃与复合输入挤压。弹窗尺寸体系按内容分层：`sm`（`440px`，确认弹窗与极简表单）、`md`（`480px`，`FormDialog` 默认标准单列表单宽度）、`lg`（`540px`，含长路径/标签/开关的复杂长表单）、`xl`（`672px`，含预览数据表的导入类弹窗）。
  - **固定头部（`DialogHeader`）**：`px-6 py-4 pr-14`，主标题固定 `18px / 28px`（`font-semibold`），带内容区时底边设 `0.5px` 分隔线；右上关闭按钮（`32×32px`）与主标题光学水平居中对齐。
  - **独立滚动主体（`[data-slot="form-dialog-body"]`）**：`px-6 py-5`（上下各 `20px`，`overscroll-contain` 避免滚穿底层页面），内置 `ResizeObserver` + 滚动监听自动在主体顶部/底部渲染轻量渐变阴影提示（`[data-slot="form-dialog-scroll-top/bottom"]`），长表单仅在主体内部滚动，不滚走标题与底部按钮；复杂表单按业务域使用 `FormSection` 分组（组间 `20px` + `0.5px` 分隔线，组内默认单列 `flex flex-col gap-4`）。
  - **双轴视口自适应**：纵向高度 `≤ 780px`（如 `1280×720` / `1440×900` 低高度笔记本浏览器视口）自动收紧弹窗头尾留白与表单组间距，提升首屏可见字段数；横向宽度 `< 640px`（移动端）`FormDialog` 自动切换为全宽贴底抽屉式面板（Bottom Sheet，仅顶部大圆角 + 安全区底部留白），`footerStart` 提示稳居上方、底部取消与主操作按钮等宽并排，避免顺序倒置。
  - **固定底部（`DialogFooter` + `UnsavedChangesBanner`）**：`px-6 py-3.5` + 顶边 `0.5px` 分隔线，左侧 `footerStart` 承载必填提示或辅助动作，右侧为「取消 + 主操作」；存在未保存草稿时按 `Esc`、点遮罩或取消，统一通过 `FormDialog` 的 `unsaved` 属性在底部按钮上方固定弹出「继续编辑 / 放弃更改」，不随滚动隐藏，关闭后通过 `onCloseAutoFocus` 归还触发按钮焦点。
- **输入控件五态与无间隙焦点环**：
  - 所有输入与选择类控件（`Input`、`InputGroup` / `ClearableInput` / `CopyableInput` / `PasswordInput` / `NumberInput`、`Textarea`、`SelectTrigger`、`Combobox`、`MultiSelect`、`TagInput`）统一为精确 `36px`（`h-9`）默认高度、`0.5px` 细边加微阴影（`--control-shadow`）与柔和占位提示（`placeholder:text-muted-foreground/65`）。
  - 聚焦与展开态统一采用**无间隙一体式焦点环**（`border-primary` + `--control-focus-shadow`，含 `0.5px` 内补强实线与 `3px` 贴边柔和光环），禁止使用 `outline-offset-2` 形成双层白缝外框；校验错误态对应 `--control-invalid-border` / `--control-invalid-shadow`，同时保留 `forced-colors` 高对比度兜底。
- **字段间距与字号红线**：
  - **禁止在字段容器上使用 `space-y-*`**：Tailwind CSS v4 的 `space-y-*` 将 `margin-block-end` 施加在前序子元素上，遇到默认行内 `<label>` 会导致标签与输入框间距塌陷为 `0px`。统一使用 `FormItem` / `FieldLayout`（`flex flex-col gap-2`，保证标签行到控件固定 `8px` 间距）与 `Label`（`inline-flex items-center`，必填 `*` 紧贴标签文案右侧，支持 `optional` 选填标记）。
  - 弹窗内严格保持 3 档字号：弹窗标题 `18px`，分组标题/标签/输入正文/按钮 `14px`，字数统计（`FieldCharCount`）/辅助原因（`FieldHint`）/字段错误（`FormMessage`）`12px`。
- **共享输入控件选型表**：

| 控件 | 导入路径 | 适用场景与交互约定 |
| --- | --- | --- |
| `Input` / `InputGroup` | `@optimax-starter/ui/components/{input,input-group}` | 单行文本，以及带协议前缀（如 `https://`）、图标、单位后缀的复合输入；焦点环与 `aria-invalid` 红框统一作用于组合外框 |
| `ClearableInput` | `@optimax-starter/ui/components/input-group` | 高频可编辑文本/邮箱/搜索输入，非空时显示一键清空按钮并归还焦点 |
| `CopyableInput` | `@optimax-starter/ui/components/input-group` | 账户名、回调地址等只读标识，浅灰底色保持高可读性并提供一键复制反馈 |
| `PasswordInput` | `@optimax-starter/ui/components/password-input` | 登录密码、初始密码、接入密钥；内置显隐切换（`aria-pressed`）及可选 `onGenerate`（基于 `crypto.getRandomValues` 随机生成） |
| `NumberInput` | `@optimax-starter/ui/components/number-input` | 周期、并发、配额等整数输入；支持步进加减、上下方向键、最小/最大钳制与单位后缀 |
| `Select` / `Combobox` | `@optimax-starter/ui/components/{select,combobox}` | 少量固定枚举用 `Select`；多选项或需关键字检索用 `Combobox`（弹窗内按一次 `Esc` 仅收起浮层，不关闭弹窗） |
| `MultiSelect` | `@optimax-starter/ui/components/multi-select` | 多值枚举选择，超过 6 项默认展示搜索框，保留全选与清空 |
| `SegmentedControl` | `@optimax-starter/ui/components/segmented-control` | 2–4 个互斥模式切换（`role="radiogroup"`，方向键移动），减少下拉点击 |
| `TagInput` | `@optimax-starter/ui/components/tag-input` | 白名单域名、IP/CIDR、多标签录入；支持回车/逗号/批量粘贴拆分、单项校验与 `Backspace` 删除，不拦截 `Tab` 键移出焦点 |
| `Textarea` | `@optimax-starter/ui/components/textarea` | 多行备注与说明，配合 `FieldLabelRow` + `FieldCharCount` 显示字数上限 |
| `SwitchField` / `Checkbox` | `@optimax-starter/ui/components/{switch,checkbox}` | 策略开关行（含简短影响说明）与显式复选确认项 |

- **只读与禁用态**：只读使用 `readOnly` 或 `CopyableInput`；因联动条件不可编辑的控件设置 `disabled` 时，必须在紧邻的 `FieldHint` 说明不可用原因（见 [复杂表单弹窗 Demo](./apps/web/src/features/forms-demo/README.md)，入口 `/demo/forms?dialog=create`）。
- **浏览器验收**：运行 `scripts/e2e/forms-dialog.mjs` 覆盖「新增/编辑账户」真实持久化（含可选邮箱与公司、审计不记敏感原值）及 `/demo/forms` 复杂弹窗的三段式间距、独立滚动、12 类控件交互、浮层 `Esc` 隔离、脏改动拦截与窄屏无横向溢出。

### 搜索与选择器弹窗（防跳动与保留态过渡）

- **顶部锚定与定高外框（0px 位移红线）**：包含实时搜索、异步筛选、命令面板或实体/知识选择的弹窗，统一使用 `DialogContent` 的 `placement="top"`、`scrollable={false}` 与固定高度（例如 `h-[min(640px,80dvh)]`），禁止沿用默认垂直居中加自适应高度。头部与搜索栏设 `shrink-0`，仅中间列表容器 `min-h-0 flex-1 overflow-y-auto` 独立纵向滚动，确保连续输入、删除、切换筛选和空结果之间，搜索框的视口 Y 坐标位移为 `0px`。
- **保留态过渡（Stale-While-Revalidating）**：输入防抖期与异步重新请求期禁止清空已有列表 DOM，也不得替换为单行「等待输入...」提示导致塌陷闪白。保留上一批已展示列表（配合 TanStack Query `placeholderData` 或受控保留态），在列表容器标注 `aria-busy="true"` 与轻量降噪态（`opacity-60 pointer-events-none`），同时禁用勾选项和提交触发器，防止误选旧结果。加载反馈只用不占布局高度的轻量指示：搜索框前缀图标原地切换为等尺寸 `Loader2`，或在滚动容器顶边叠加 `2px` 绝对定位细进度条。
- **等高占位与克制文案**：首次无历史数据加载时，在定高列表区内渲染 4–5 行等高骨架条；空态、引导提示与错误态在定高列表容器内居中展示，不压缩弹窗外框。不向用户暴露「等待输入完成后检索...」「正在清除检索词...」等防抖实现细节文案。
- **浏览器验收**：采样弹窗初始打开、防抖窗口内、请求加载中、结果返回、切换筛选与无结果空态的 `getBoundingClientRect().top`，弹窗外框与搜索输入框的最大垂直位移必须为 `0px`，且过渡期无列表清空闪白。
- **已落地实例**：`QuickNav`（`Cmd/Ctrl+K`）与 `ShortcutSheet`（`?`）均为 `placement="top"`、`scrollable={false}`、`h-[min(520px,72dvh)]`，分组标题 `text-xs`；验收脚本 `scripts/e2e/quick-nav.mjs` 与 `scripts/e2e/keyboard-shortcuts.mjs`。

### 全局键盘快捷键

- 全站只有一个 `window keydown` 监听（`features/navigation/useGlobalShortcuts.ts`），处理 `Cmd/Ctrl+K`、`?` 与 `G` 序列；页面与组件不得另挂全局快捷键监听，局部键盘交互（画布、列表、弹窗）在自身元素上处理。
- 单键快捷键只触发无副作用的导航或打开面板，不触发写操作；不提供用户自定义键位。焦点在可编辑控件、输入法组合中、浮层打开或带 `Ctrl/Meta/Alt` 修饰时不触发；`Cmd/Ctrl+K` 例外，任何位置可用。
- 新页面快捷键登记在 `app-config.ts` 的 `NavLeafItem.shortcut`（`G` 加一个字母），速查表与绑定都按 `canAccessNavLeaf` 过滤；`shortcuts.test.ts` 对 `NAV_REGISTRY` 做撞键守护。`Cmd/Ctrl+K` 的「操作」分组由根路由组装 `QuickNavAction[]` 注入，可选模块的动作写在对应裁剪块内。细节见 [navigation](./apps/web/src/features/navigation/README.md)。

### 表格密度与变更对照

- `DataTable` 行高为全局偏好（默认 44px / 紧凑 36px），在列设置「行高」段切换；新表格必须使用共享 `TableHead` / `TableCell` 以继承 `--dt-*` 变量，不要写死 `h-10` / `h-11`。审计类「变更前 / 变更后」展示复用 `components/audit/AuditDiffView`，字段中文标签登记到 `audit-field-labels.ts`，不得回显原始键名。细节见 [CRUD 槽位](./apps/web/src/components/crud/README.md)。

## 3. 前端总原则

> 团队通用红线（真实数据优先、前端隐藏入口≠权限、生产默认只读、不提交密钥等）以 [AGENTS.md 核心约束](./AGENTS.md#核心约束) 为唯一正文，本文件不再重述，只补充前端领域细则。

- 页面层保持薄，只放路由、布局、参数读取、权限跳转和模块组合。
- 业务模块按 domain 或 feature 拆分，不按按钮、卡片这类 UI 形态拆业务。
- API 层统一鉴权、base URL、错误处理、类型边界、缓存和失效策略。
- 服务端数据和本地 UI 状态分开管理。
- 每个用户可见页面必须覆盖 loading、empty、error、disabled、permission denied。
- 详情页必须可刷新、可分享，不能依赖列表跳转后的内存状态。

---

## 4. 推荐目录分层

React/Vite 项目优先使用下面结构。其他框架可改目录名，但职责边界保持一致。

```text
src/
├── App.tsx
├── main.tsx
├── router.tsx                  # 路由树、鉴权、懒加载
├── router-utils.ts             # requireAuth、redirect、路由工具
├── config/
│   └── navigation.ts           # 导航和 activePath
├── pages/                      # 页面入口，保持薄
│   ├── Dashboard.tsx
│   ├── Login.tsx
│   ├── risk/
│   ├── supplier/
│   ├── warroom/
│   ├── reports/
│   ├── rules/
│   └── admin/
├── components/
│   ├── ui/                     # 基础 UI
│   ├── common/                 # 跨模块业务组件
│   ├── layout/                 # AppShell、Sidebar、TopBar
│   ├── DataTable/              # 表格封装
│   └── <domain>/               # 模块组件
├── hooks/                      # 模块数据 hooks 和共享 hooks
├── stores/                     # auth、layout、theme、assistant 等跨页状态
├── lib/
│   ├── trpc.ts / api-client.ts # API client
│   ├── query-client.ts         # QueryClient、默认重试和缓存策略
│   ├── tokens/                 # 设计 token
│   └── utils.ts
├── types/                      # 前端补充类型
├── __tests__/                  # 隔离测试（仅限实现前先写失败用例）
├── __fixtures__/               # 仅测试/故事/临时演示使用
└── mocks/                      # 默认不启用；仅明确要求时使用
```

### 分层规则

| 层级 | 可以做 | 不要做 |
| --- | --- | --- |
| 路由层 | 页面入口、布局、参数读取、权限跳转、懒加载 | 复杂数据计算、业务写操作细节 |
| 页面层 | 组合模块、处理 URL 状态、安排页面布局 | 散写 fetch、直接操作缓存、写权限规则 |
| 业务模块 | 业务组件、hooks、表格列、详情区、表单 | 反向依赖其它模块内部实现 |
| API 层 | 请求、鉴权、错误标准化、类型转换 | 在组件里硬编码 URL 或 token |
| 全局状态 | 登录态、当前组织、布局、跨页偏好 | 保存所有表单草稿和局部弹窗 |
| 基础 UI | 通用组件和交互样式 | 绑定业务 API 或业务文案 |

---

## 5. App Shell 与页面信息架构

企业工具默认页面骨架：

```text
AppShell
├── Sidebar
│   └── navigationItems
├── TopBar
│   ├── GlobalSearch
│   ├── OrgSwitcher / WorkspaceSwitcher
│   ├── NotificationCenter
│   └── UserMenu
└── ContentArea
    └── Router Outlet
```

导航建议按任务组织：

| 模块 | 常见路径 | 设计重点 |
| --- | --- | --- |
| Agent | `/opti-agent` 或 `/agent` | 全局助手、执行状态、引用和确认 |
| 总览 | `/` | KPI、异常、待办、趋势和核心入口 |
| 风险/监控 | `/risk/workbench` | 筛选、表格、批量、详情抽屉 |
| 地图/网络 | `/map` | 全宽地图、图层、排行、详情 |
| 对象档案 | `/suppliers`、`/:id` | 列表、画像、历史、关系 |
| 协同 | `/warroom`、`/:id` | 摘要、任务、评论、方案、纪要 |
| 优化 | `/optimization` | 场景、约束、方案比较、执行清单 |
| 报告 | `/reports` | 模板、编辑、预览、发布、导出 |
| 规则 | `/rules` | 条件、动作、版本、执行记录 |
| 管理 | `/admin/*` | 用户、角色、数据源、SLA、审计 |

---

### UI SDK 开发入口

前端交互、UI SDK 控件、自定义 primitive 或 Agent 操作先读项目 [starter-ui-sdk](./.agents/skills/starter-ui-sdk/SKILL.md)，按任务进入当前安装版本的文档和现有实现。普通表单、表格、弹窗继续复用共享组件；仅纯样式/文案修改沿用本文与 DESIGN。技能中的项目适配同时覆盖页面路由、统一导航注册、URL 状态、Agent 动作边界和 E2E，不依赖个人全局技能目录。

## 6. 路由规范

- 路由路径要稳定、可分享、可刷新。
- 登录页是公开路由；业务页默认走鉴权布局。
- Tab、筛选、排序、分页等影响页面语义的状态优先进入 URL。
- 动态详情页使用明确参数，例如 `/risk/events/$eventId`、`/suppliers/$supplierId`。
- 详情页自己拉取数据，不能依赖列表页塞进来的对象。
- 删除页面时，同步清理导航、路由表、懒加载 import、测试入口。
- 404、无权限、未登录、加载失败要有清楚反馈。

### 独立详情页路由与筛选上下文透传

- 满足 [DESIGN 详情承载选型](./DESIGN.md#详情承载选型独立详情页-vs-右侧抽屉) 任一条件时，使用 TanStack Router 非嵌套兄弟路由文件 `apps/web/src/routes/<slug>_.$id.tsx`（声明 `createFileRoute("/<slug>_/$id")` 与复用列表页 `validateSearch`），避免与父级列表 `routes/<slug>.tsx` 发生 `<Outlet />` 嵌套冲突，同时保持侧栏 `<Link to="/<slug>">` 前缀高亮与 `isPathAccessible` 权限拦截。
- 列表页通过 `navigate({ to: "/<slug>/$id", params: { ... }, search })` 透传筛选/排序/分页查询参数；详情页左上角 `<Link to="/<slug>" search={search}>` 原位返回。新生成模块可传入 `--detail page`（默认 `drawer`）。

路由事实表：

| 路径 | 页面 | 权限 | 数据来源 | 验收入口 |
| --- | --- | --- | --- | --- |
| `/login` | `features/auth/LoginPage` | 公开；已有 Session 时仍可访问，不自动跳转 | `/console` 登录 API，设置 Session Cookie | `http://127.0.0.1:38140/login` |
| `/` | `features/dashboard/DashboardPage`（概览） | `workbench:read` | `/console/assets`、`/console/accounts`、`/console/audit`（按有效权限请求） | `http://127.0.0.1:38140/` |
| `/assets` | `features/assets/AssetsPage` + `AssetLedgerAnalyticsPanel`（资产台账与顶部概览） | `assets:read`（写操作需 `assets:manage`） | `/console/assets/page`、`/console/assets/summary`；URL 参数 `code`、`q`、`stage`、`domain`、`owner`、`sortBy`、`page` | `http://127.0.0.1:38140/assets` |
| `/assets/$assetId` | `features/assets/AssetDetailPage` + `AssetTopologyGraph`（资产独立可视化详情页） | `assets:read`（写操作需 `assets:manage`） | `/console/assets/:id/detail`、`/console/assets/topology`、`/console/attachments` | `http://127.0.0.1:38140/assets/1` |
| `/accounts` | `features/accounts/AccountsPage` + `CreateAccountDialog` | `accounts:read`（写操作需 `accounts:manage`，提权仅限 `super_admin`） | `/console/accounts`；URL 参数 `q`、`status`、`role` | `http://127.0.0.1:38140/accounts` |
| `/permissions` | `features/permissions/PermissionsPage`（系统权限） | `super_admin`（`system:permission:read`） | `/console/system/permissions` | `http://127.0.0.1:38140/permissions` |
| `/system` | `features/system/SystemPage`（系统配置） | `system:ai:read` 或 `system:settings:read` | `/console/system/status`、`/console/system/settings`；URL 参数 `tab=status\|settings` | `http://127.0.0.1:38140/system?tab=status` |
| `/audit` | `features/audit/AuditPage`（操作日志） | `audit:read` | `/console/audit` 服务端分页；URL 参数 `source`、`action`、`actor`、`start`、`end`、`page`、`size` | `http://127.0.0.1:38140/audit` |
| `/settings` | `features/settings/SettingsPage`（个人设置） | 全部已登录账户 | `/console/me`、`/console/me/password` | `http://127.0.0.1:38140/settings` |
| `/demo/forms` | `features/forms-demo/FormsDemoPage` + `ComplexFormDialog` | 登录（受 `VITE_ENABLE_DEMOS` 控制） | `/console/assets` 候选源 + 页内策略状态 + 右下角通知速查；可选参数 `dialog=create\|edit` | `http://127.0.0.1:38140/demo/forms?dialog=create` |

### 页面顶部与共享标题

各业务页面共用 `components/ui/page-header.tsx` 和 `index.css` 的 `.content` / `.page-header`；尺寸正文见 [DESIGN 页面标题区](./DESIGN.md#页面标题区)。禁止页面另加重复顶部 padding 或标题下 margin。只有右侧页内 Tab 沿用 World Model 下划线样式，侧栏及全局主题保持 Starter。

### 页内导航与标签行为

> 本 starter 的项目规则；二级侧栏上限、顶部 Tab 位置与键盘语义见 [DESIGN.md 页内导航与标签](./DESIGN.md#页内导航与标签)。可操作实现见 [系统配置 PageTabs](./apps/web/src/features/system/SystemPage.tsx)。

- **共享组件与筛选约定**：内容区顶层平级标签统一复用 `components/ui/page-tabs.tsx`（`PageTabs` / `PageTabsPanel`，支持 `hideSingleTab` 单视图自动降级与内置横向滚入可视区），禁止在业务页面重复导入 `@ui-sdk/react/tabs` 或手写 `.page-tabs-scroll` 与滚动定位 `useEffect`；卡片内 2–4 项局部切换复用 `components/ui/segmented-control.tsx`；列表与子面板条件筛选统一复用 `components/filters/FilterBar.tsx`。
- **状态与深链**：当前标签写入 URL 搜索参数 `tab`，取稳定的英文值（例如 `/reports?tab=drafts`），不用中文显示名。路由 `validateSearch` 只接受白名单值；缺省或非法时显示默认标签，并用 `replace: true` 改正 URL。切换标签同样使用 `replace: true`，与现有搜索参数一致。
- **默认标签**：没有 `tab` 参数时打开最常用的视图，不把上次选择当默认值。
- **数据**：每个面板自己的 query 独立请求，未激活面板不请求；不依赖其他面板已加载的数据。面板专属参数（搜索、筛选）在切换标签时清除，不串到其他面板。
- **权限**：无权限的标签不渲染；URL 直接指向无权限标签时，面板显示权限不足，不静默跳到默认标签，也不显示为空数据。后端照常鉴权。
- **草稿**：面板有未保存内容时，切换标签或离开路由前显示“继续编辑 / 放弃更改”（与新增账户弹窗一致）；继续编辑时焦点回到表单。离开路由用 TanStack Router 的 blocker 拦截。

**可选模式：多页标签条**（RiskOps 与本 starter 均未实现）

- **去重**：按规范化路由和对象标识去重，例如 `/suppliers/$supplierId` 归为 `suppliers:42`，不按显示名去重。对象改名后再次打开仍是同一项；同名的不同对象是两项。再次打开已有项时直接激活，不新建。
- **恢复状态**：每项保存完整 URL（含搜索参数）、滚动位置和未提交草稿。草稿只放内存 store，按当前用户隔离，不保存密码等敏感字段；登出、切换用户或失去权限时清空或关闭相应项。
- **关闭**：有未保存草稿时先确认，取消则保留。关闭当前项后激活右侧相邻项；没有右侧项时激活左侧项；全部关闭后回到 `/`。关闭非当前项不改变激活项。

**可复现验收用例**（浏览器 E2E，结果记录到 [TESTING.md](./TESTING.md)）

1. 直接打开并刷新 `?tab=<非默认值>`：选中对应标签和面板。
2. 打开 `?tab=invalid`：显示默认标签，URL 已改正。
3. 键盘：Tab 进入选中标签，←/→、Home/End 切换，焦点环可见，再按 Tab 进入面板。
4. 375px 宽度：标签条横向滚动，页面不横向滚动，选中项可见。
5. 成员打开管理员标签 URL：显示权限不足，不是空表。
6. 面板有草稿时切换标签：出现确认；继续编辑后焦点回到字段；放弃后完成切换。
7. （多页标签条）从菜单两次打开同一对象，或对象改名后再打开：只有一项。
8. （多页标签条）在 A 筛选并滚动，切到 B 再回 A：筛选与滚动位置恢复。
9. （多页标签条）关闭中间的当前项激活右侧项；关闭最右项激活左侧项；关闭最后一项回到 `/`。
10. （多页标签条）关闭含草稿的项出现确认，取消后保留；登出再登录后标签条为空。

---

## 7. API 与数据获取

### API 事实卡

| 项 | 内容 |
| --- | --- |
| API 客户端文件 | `apps/web/src/console-client.ts` |
| QueryClient 文件 | `apps/web/src/main.tsx` |
| 代理配置文件 | `apps/web/vite.config.ts`（开发代理 `/console` → `API_PROXY_TARGET`；生产由 Hono `SERVE_WEB_DIST` 同源托管） |
| 错误展示方式 | 列表与面板加载失败采用内联重试态，表单校验与冲突贴近字段显示，写操作结果与动作异常采用右下角全局 `Toaster`（`components/ui/toast.tsx`） |

### 请求规范

- 所有请求从统一 API client、tRPC client 或模块 service 发出。
- API client 负责 base URL、鉴权、超时、错误标准化和响应解析。
- 组件不直接拼接生产地址、内网地址、token 或第三方 URL。
- GET/query 请求可以缓存，但必须按登录用户、组织、workspace、关键筛选隔离。
- mutation 成功后必须刷新或失效相关缓存。
- 上传、下载、HTML/PDF/图片预览要明确鉴权、大小限制、失败态和 sandbox。
- SSE/WebSocket 必须有断线重连、错误反馈和退出清理。

### Query key 规则

推荐按业务域组织：

```typescript
['events', orgId, filters]
['event', orgId, eventId]
['suppliers', orgId, filters]
['reports', orgId, filters]
['audit-log', orgId, page, filters]
```

规则：

- query key 必须包含租户或当前用户上下文。
- 筛选条件进入 query key 前要标准化，避免对象顺序导致重复缓存。
- 写操作后只失效相关业务域，不全量刷新整个应用。
- 身份上下文变化时的缓存清理统一按下节执行。

---

## 8. 登录态、权限与启动自检

> 「前端隐藏入口≠权限」「后端最终鉴权」等通用红线见 [AGENTS.md 核心约束](./AGENTS.md#核心约束)；认证字段、Session、RBAC 细则以 [AUTH.md](./AUTH.md) 为准。本节只讲前端登录态的行为。

- 应用启动时必须调用 `me` 或等价接口确认当前用户及实时有效权限集合（`permissions`）。
- 未登录时跳转登录页；直达当前账号无查看权限的模块路由时，按统一导航顺序自动跳转首个可访问页面（兜底 `/settings`），页面内写权限不足时展示只读徽章或明确提示，不伪装成空数据。
- 登录态 store 只保存必要用户、组织、角色和 session 信息。
- 凭证存储与传递边界见 [AUTH.md §12](./AUTH.md#12-cookiebearer-与本地存储)。
- 登出、Session 过期或服务端撤销身份后，清理登录态、query cache 和账号绑定的持久数据，关闭 SSE/WebSocket、轮询及 Agent 会话，再进入登录页。
- 切换用户、组织或 workspace 时，先取消旧上下文请求并关闭旧连接，失效对应缓存；新身份确认后再加载数据，不能回显旧请求结果。

---

## 9. 状态管理

| 类型 | 推荐位置 | 示例 |
| --- | --- | --- |
| 服务端数据 | Query 库或 API hook | 列表、详情、统计、报告 |
| 登录态/当前上下文 | 全局 store/context | user、org、workspace、session |
| 页面语义状态 | URL 或页面级状态 | tab、filters、sort、page |
| 临时 UI 状态 | 组件本地状态 | dialog open、hover、draft input |
| 持久偏好 | localStorage 或后端配置 | 主题、密度、列宽、最近视图 |

Store 规则：

- 不做一个装下所有业务的巨型 store。
- Store 不直接调用 React hooks 或框架生命周期。
- 持久化 store 必须有版本、默认值和清理策略。
- 持久化内容及 key 的安全限制见 [AUTH.md §12](./AUTH.md#12-cookiebearer-与本地存储)。
- 服务端数据不要复制进 store 后长期不同步。

---

## 10. 组件规范

内容加载与主动刷新统一使用共享 [ContentRefresh / PageSkeleton](./packages/ui/README.md)。侧栏和页面 Tab 放在边界外；首次读取跟随当前活动查询，工具栏刷新跟随实际 Promise。保留内容挂载及原有错误/空状态，后台更新、表单提交不覆盖整页。接入示例为 `features/refresh/WorkspaceRefresh.tsx`，不要在页面另写旋转图标、假进度或固定加载时长。

### 组件类型

| 类型 | 作用 | 规则 |
| --- | --- | --- |
| 基础 UI | Button、Input、Dialog、Table 等 | 不绑定业务 API，不写业务判断 |
| 通用业务组件 | StatusBadge、SeverityBadge、Timeline、FilePreview 等 | 可以跨模块复用 |
| 模块组件 | 某个业务域内的列表、详情、表单 | 只服务当前业务域 |
| 页面组件 | 组合页面和路由上下文 | 保持薄，避免塞满业务逻辑 |

### 组件质量标准

- props 有明确类型，命名表达业务含义。
- 组件默认支持空值、长文本、窄屏、禁用态。
- 表格列、筛选项、状态 badge、操作按钮要有一致顺序。
- 危险操作必须有确认、权限判断和结果反馈。
- 弹窗、下拉、浮层不能遮挡关键内容或相互冲突。
- 图标按钮必须使用现成图标库，并补 tooltip 或 aria-label。
- 不在组件里硬编码生产 URL、token、真实账号或第三方凭据。

---

## 11. 页面模式

### Dashboard

- 数据 hooks 独立，例如 `useDashboard`。
- KPI、趋势、待办、异常入口要能分别 loading/empty/error。
- 不要为一个指标额外请求一堆重复接口；必要时后端聚合。

### 工作台

- 表格列配置集中维护，避免页面和详情重复写字段口径。
- 高频筛选和 URL 状态同步。
- 行点击打开详情页或详情抽屉，但详情数据独立请求。
- 批量操作显示选中数量、影响范围和执行结果。

### 地图页

- 地图主画布不要包在装饰卡片里。
- 图层开关、排行、详情抽屉和降级列表要齐全。
- 地图 SDK 加载失败时仍能查看列表数据。

### 作战室/协同页

- 默认先展示摘要和进度，再展示任务/评论等重协同内容。
- tabs 用于同一 case 的不同视图，不用于跨模块导航。
- 评论、任务、纪要、附件的写操作要有权限和失败反馈。

### 后台管理

- 管理页要明确管理员权限，普通用户路径要可验证。
- 审计日志、数据源、订阅、SLA 等页面优先表格和筛选，不做花哨展示。

---

## 12. 表格、筛选与详情页

### 表格

- 必须有加载、空数据、错误态、分页或滚动边界。
- 数字右对齐，文本左对齐，状态用 badge 或明确文案。
- 时间字段显示时区或业务口径。
- 批量操作要显示选中数量和影响范围。
- 大表格考虑服务端分页、虚拟滚动或列裁剪。

### 筛选

- 高频筛选常驻，低频筛选放高级筛选。
- 筛选条件改变后，URL 或页面状态要可复现。
- 清空操作（“清空”按钮）必须可见。
- 后端不支持的筛选不要在前端假装支持。

### 详情页

- 顶部说明对象身份、状态、更新时间和主要操作。
- 详情页要能直接刷新打开。
- 操作区、信息区、历史区、证据区要分清。
- 删除、归档、发布、回滚要写清影响范围。

---

## 13. 表单、权限与反馈

### 表单

- 必填、格式错误、业务错误、服务端错误都要在表单内展示。
- 保存按钮要有 loading 和防重复提交。
- 取消、关闭、刷新前要保护未保存改动。
- 敏感字段不回显明文，API Key 只显示一次或掩码。

### 权限

> 「前端隐藏入口≠权限边界」「后端最终鉴权」见 [AGENTS.md 核心约束](./AGENTS.md#核心约束)；权限码、角色、租户隔离见 [AUTH.md](./AUTH.md)。前端只补充表现层要求：

- 普通用户、管理员、禁用用户、过期登录态都要有明确表现。
- 跨用户、跨组织、跨 workspace 的数据不能在前端缓存中串用。

### 反馈

- 成功反馈说明完成了什么。
- 失败反馈说明为什么失败和下一步。
- 长任务要展示进度或状态查询入口，不让用户盲等。

---

## 14. Mock、fixtures 与演示数据

- 默认不启用 MSW，不从 mocks 或 fixtures 取页面业务数据。
- fixtures 只允许用于隔离测试、组件故事、无后端早期原型或明确授权的演示。
- 使用 mock 必须写清开启入口、覆盖范围、退出条件和验收风险。
- 任务结束时必须确认 mock 没有影响真实页面验收。
- 真实后端暂不可用时，可以做降级页面，但文案要说明数据不可用，不能伪造正常结果。

---

## 15. 设计与可用性

- 设计规则以 [DESIGN.md](./DESIGN.md) 为准。
- 企业工具优先信息密度、清晰层级和稳定布局。
- 不做营销页式大 hero，不滥用装饰渐变、大圆角、大阴影。
- 图表必须标明数据日期、口径和空数据状态。
- 金融、风险、报告类页面不得暗示收益承诺、确定性结论或自动执行。
- 触达用户决策的 AI 输出必须区分事实、推断、建议和待人工确认。

---

## 16. 性能与可维护性

- 首屏只加载当前页面必要数据。
- 重数据、图表、地图、详情浮层按需加载。
- 大表格、大列表要考虑分页、虚拟滚动或服务端查询。
- 避免在 render 中做重计算，必要时 memoize 或下沉到数据层。
- 缓存 TTL 要和业务场景匹配，风险、告警、任务类数据不能长时间静默缓存。
- 错误监控和用户关键路径事件要能定位到页面、接口和用户操作。

---

## 17. 测试与浏览器验收

测试策略、浏览器实操步骤、项目场景、验证命令和证据统一维护在 [TESTING.md](./TESTING.md)。修改路由、交互或布局时更新该文档中的相应场景。

---

## 18. 常见错误

- 只看旧文档，不看当前路由、API 和运行态配置。
- 页面用 mock 正常，真实后端一接就崩。
- 改了页面文件，但导航、路由、懒加载 import 没同步。
- 改了 GET 缓存，没有按用户隔离或写后清理。
- 把生产 URL、内网地址、token 或第三方账号写进前端代码。
- 只跑构建，不打开页面看实际布局和交互。
- 用前端隐藏按钮替代后端权限校验。
- 让详情页依赖列表页内存，刷新后丢数据。

## 概览与外壳

- `/` 为概览：由 `features/dashboard/registry.ts` 驱动「业务总览 / 治理与审计」双视图 Bento 布局，按当前账户有效权限按需请求数据，各卡片提供流光骨架加载、空态与错误重试，详见 [概览模块](./apps/web/src/features/dashboard/README.md)。
- `/assets` 为资产台账，筛选参数 `code`、`codeOp`、`q`、`qOp`、`domain`、`owner`、`stage` 写入 URL。
- 内容区不设顶栏；内层 `.page` 按路由分型应用三档居中最大宽度（`narrow: 1080px` 设置/系统配置/权限、`standard: 1560px` 概览/详情/演示、`wide: 1840px` 台账/账户/日志）并承担 `@container main-content` 容器查询边界。桌面端折叠按钮位于侧栏品牌栏内、紧贴品牌名右侧；展开宽度按品牌名、菜单文案与账号角色在 `176px`–`224px` 区间弹性自适应（短菜单保持 `176px`，`≤ 1440px` 笔记本屏上限 `192px`，超长省略截断并在右侧弹出即时 `Tooltip`）；折叠为 `56px` 图标栏时品牌栏改为纵向（标识在上、展开按钮在下），不横向裁切，全部图标项保留 `aria-label` 与右侧即时 `Tooltip`。折叠状态保存在 `localStorage` 的 `optimax-starter.sidebar`，存储不可用时只在当前页面内生效；打开智能助理或窄桌面视口（`< 1080px`，回滞恢复阈值 `1120px`）自动临时收起而不覆盖用户偏好。
- 720px 以下侧栏变为抽屉：抽屉关闭时内容区左上角显示打开按钮，抽屉内标识旁为关闭按钮；Esc、遮罩、关闭按钮或切换页面均可关闭。打开时内容区设为 `inert`，关闭时焦点先回到打开按钮，再将侧栏设为 `inert`。
- 动效仅用于侧栏宽度、抽屉、页面淡入、弹窗进出场与悬停反馈，`prefers-reduced-motion` 下全部关闭。

## 组合筛选、操作日志、快速导航

- 筛选：`components/filters/FilterBar.tsx` 采用动态条件列表，条件之间为 AND。空态通过“+ 添加筛选项”（有条件行后仅显示“+”）追加第一个未使用的字段；每行包含字段选择、取值和移除按钮；字段下拉名称与顺序同下方表格列一致，并展示全部可筛字段（其他行已选中的字段置灰禁用），切换后取值清空。改动先保存为草稿，按 Enter 或“搜索”后通过 `onApply(next)` 一次提交；有未应用的改动时，搜索按钮高亮。“清空”立即提交空条件；删除已生效的行后，需要点击“搜索”才会生效。URL 变化（导航、恢复、前进后退）会同步到草稿，普通重新渲染不会覆盖正在输入的内容；空白行在本页内保留，但不写入 URL，也不保存。多选和匹配方式需要逐字段开启：下拉字段设 `multi: true` 时改为复选多选，同一字段内各值为“或”，不同行之间为“且”；文本字段设 `operatorKey` 时出现“包含/等于”选择，默认为包含。资产台账按列对齐为 `code/codeOp/q/qOp/domain/owner/stage`，账户管理为 `q/username/role/status`，操作日志为 `start/end/action/source/actor`，后台任务为 `type/status`。完整约定见 [FILTERS.md](./FILTERS.md)。
- 筛选保存：`hooks/usePersistedFilters.ts` 把下拉筛选按“账户 ID + 页面”存入 `localStorage`，键为 `optimax-starter.filters.v1:<账户ID>:<页面>`；文本搜索 `q` 不保存。进入页面时，URL 里已有筛选就以 URL 为准并保存；没有时只恢复一次已保存的值。清空后保存 `{}`，刷新后仍为空。存储内容无效或存储不可用时忽略，只用 URL。
- 操作日志：`/audit` 仅管理员可见，可按操作类型、操作人、开始/结束日期筛选（含结束当天，按当前生效的系统时区，默认 UTC+8）。日志由服务端分页（每页 20/50/100），表格通过 `DataTable` 的 `pagination` 参数接入。
- 快速导航：按 Cmd/Ctrl+K 或点侧栏底部、用户信息正上方的“搜索”打开（展开、折叠和移动端抽屉中位置相同）。除本地页面中英文别名检索外，输入非空关键词时同步联动 `features/navigation/entity-search.ts` 直达具体业务实体详情页；方向键选择、Enter 跳转、Esc 关闭，关闭后焦点回到打开前的位置。输入法组合输入期间不触发快捷键。成员看不到账户管理和操作日志。
- 快速导航的布局、滚动和验收入口见 [navigation](./apps/web/src/features/navigation/README.md)。样式使用 `.quick-nav-list` / `.quick-nav-item`，不绑定 `ul/li` 等具体标签。
