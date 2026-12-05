# 快速导航

`QuickNav.tsx` 基于 `@ui-sdk/react/command` 与共享 Radix Dialog；页面入口与按有效权限过滤（`getVisibleNavItems`）统一来自 `config/app-config.ts`，并在输入非空关键字时异步联动 [entity-search.ts](./entity-search.ts) 直达具体业务实体详情页。

- 搜索使用中文页面名及英文别名；输入提示只保留“搜索页面”。
- `.quick-nav-list` 为可滚动单列，`.quick-nav-item` 是整行按钮，最小高度 44px。选中项用主题浅蓝背景，图标、名称和当前页标记对齐。
- 样式按类名绑定，不依赖 DOM 是 `ul/li` 还是 `div/button`。2026-11-16 修复了旧标签选择器与实际 DOM 不匹配导致的选项横排、文字拥挤。
- 弹窗限制视口内高度，列表单独滚动；方向键选择自动滚入可视区。关闭按钮与搜索输入各有独立空间。
- Cmd/Ctrl+K 打开，↑/↓ 循环选择，Enter 跳转，Esc 关闭并归还焦点；保留输入法组合输入保护。

## 键盘效率体系

- **顶部锚定与定高**：`QuickNav` 与 `ShortcutSheet` 统一使用 `DialogContent placement="top" scrollable={false}` 与 `h-[min(520px,72dvh)]`，连续输入、删除、空结果之间外框与输入框位移为 0px；空态与加载态在定高列表内居中，分组标题 `text-xs`。
- **唯一全局监听**：[useGlobalShortcuts.ts](./useGlobalShortcuts.ts) 是唯一的 `window keydown` 监听，处理 `Cmd/Ctrl+K`、`?` 与 `G` 序列；纯函数在 [shortcuts.ts](./shortcuts.ts)（`isEditableTarget`、`shouldIgnoreKeyEvent`、`createSequenceMatcher`、`findShortcutConflicts`、`buildShortcutSheet`），单测见 `shortcuts.test.ts`。
- **忽略条件**：输入法组合中、`defaultPrevented`、焦点在输入框、文本域、下拉、`contenteditable` 或 `role=textbox|combobox|searchbox` 内、带 `Ctrl/Meta/Alt` 修饰，或任一 `dialog / alertdialog / menu / listbox` 浮层打开时，`?` 与 `G` 序列不触发；`Cmd/Ctrl+K` 任何位置可用。监听只读不拦截，只有 `Cmd/Ctrl+K` 与命中序列的第二键调用 `preventDefault`。
- **G 序列**：按 `G` 后 1200ms 内按第二键跳转；超时、`Esc` 或未登记键静默复位。登记在 `app-config.ts` 的 `NavLeafItem.shortcut`：概览 `G O`、资产台账 `G A`（示例块内，随 `--no-example` 移除）、账户管理 `G U`、系统权限 `G P`、系统配置 `G S`、操作日志 `G L`、个人设置 `G E`。`getNavShortcuts(subject)` 复用 `canAccessNavLeaf`，无权限入口既不绑定也不出现在速查表。`gen:module` 不自动分配快捷键，派生项目手工登记后由 `findShortcutConflicts` 守护用例在测试期暴露撞键。
- **操作分组**：分组顺序为控制台页面、业务实体（有结果时）、操作；查询为空时也显示「操作」。动作由根路由组装为 `QuickNavAction[]` 传入（切换浅色 / 深色 / 跟随系统、折叠或展开菜单、复制当前页链接、快捷键速查，以及 `@starter:agent-start/end` 块内的「打开智能助理」），`QuickNav` 不直接依赖主题、侧栏或助理模块。动作在面板关闭、焦点归还后执行；「快捷键速查」把焦点交给速查弹窗，关闭后归还到最初的触发元素。页面条目右侧显示 `G` 序列键帽，「当前」标记保留。
- **速查弹窗**：按 `?` 打开，标题「快捷键」，分导航、操作、通用三组；通用固定为打开搜索、快捷键速查、关闭弹窗，以及仅 `system:settings:manage` 可见的应用系统配置。键帽样式 `.kbd` 在 `index.css`，多键之间 4px 间距，不用加号或中点连接，无过渡动画。

## 侧栏宽度自适应、即时提示与激活滑块

- [sidebar-layout.ts](./sidebar-layout.ts) 基于品牌名称、当前可见菜单项与用户身份宽度，在 `176px` 至 `224px` 紧凑区间自动计算并同步 `--sidebar-expanded-width`（`≤ 1440px` 笔记本视口进一步钳制在 `192px` 内），短菜单保持 `176px` 基准，超长文案由省略截断与右侧即时 `Tooltip`（`@optimax-starter/ui/components/tooltip`）兜底；`56px` 折叠态为全部图标项提供 `aria-label` 与右侧 `Tooltip`。
- [useSidebarGlide.ts](./useSidebarGlide.ts) 与 `index.css` 实现 Magpie 风格纵向滑行指示器 `.nav-glide-pill` 及内容区 `.route-stage` 入场过渡（`prefers-reduced-motion` 下自动禁用位移动画）。
- 兼容桌面展开态（`176px–224px`）、图标折叠态（`56px`）与移动端抽屉（`min(220px, 76vw)`）尺寸/方向重算；通过 `pointerup` 防抖计时器与 `settleToActive` 消除异步导航切换时的首帧回弹。
- 二级分组配置 `defaultCollapsed: true` 与 `icon`（如「系统管理」）时，首次无本地记录默认收起为单行，用户手动展开或收起后状态持久化并跨页面保持（不因切回其他页面而自动收起）；收起状态下若当前路由属于该分组，分组按钮高亮并贴合 `.nav-glide-pill`、右侧展示当前子页短标签，路由进入该分组子页时自动展开；`56px` 折叠图标栏下进入该分组页面时自动展开右侧无顶标 `Popover` 子菜单，离开分组时自动关闭，并支持键盘方向键导航与点击页面空白/`Esc` 收起。

## 浏览器验收

先启动本地 Compose 并以本地演示管理员登录，在 Ego TaskSpace 执行：

```js
const { verifyQuickNav } = await import('/Users/steve/Projects/00-optimax/optimax-starter/scripts/e2e/quick-nav.mjs');
console.log(await verifyQuickNav(task, {
  evidenceDir: '/Users/steve/Projects/00-optimax/optimax-starter/evidence/quick-nav',
}));
```

默认页面 `http://127.0.0.1:38140/assets`；其他部署传入 `baseUrl`。脚本保存桌面、375px 手机、375×400 低高度视口截图及 `results.json`。检查单列、最小点击高度、输入框避让、无横向溢出、快捷键、顶边距 `min(10dvh,88px)`、连续输入与空结果之间 0px 位移、12px 分组标题、过滤/空态、跳转、焦点恢复和选中项滚动。测试只读取资产，不创建或修改业务数据。

键盘效率体系另用 `scripts/e2e/keyboard-shortcuts.mjs`：

```js
const { verifyKeyboardShortcuts } = await import('/Users/steve/Projects/00-optimax/optimax-starter/scripts/e2e/keyboard-shortcuts.mjs');
console.log(await verifyKeyboardShortcuts(task, {
  evidenceDir: '/Users/steve/Projects/00-optimax/optimax-starter/evidence/r1-keyboard',
  memberPage: 'p2', // 可选：已用成员账号登录的标签页，验证无权限序列不出现、不绑定
}));
```

覆盖操作分组、主题动作与焦点归还、复制链接与通知、`?` 速查弹窗顶部锚定与分组、`G A` / `G L` / `G O` 跳转与 1.5 秒超时、输入框内与输入法组合期间不触发、弹窗打开时不触发、折叠侧栏与 375px 手机布局。主题偏好在结束时恢复。
