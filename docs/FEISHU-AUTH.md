# 飞书企业登录配置与操作指南

OptiMax Starter 内置完整的**飞书 / Lark 企业 OAuth 2.0 + PKCE S256** 登录能力，支持超级管理员在网页端「系统配置 → 基础配置」中一键开启、填参、测试连接并热生效（免重启服务、免手工改 `.env`），同时完整保留 `.env` 环境变量回退兼容。

## 功能特性与安全边界

- **网页端加密直配与热生效**：配置持久化在 `console_setting("auth.feishu")`（无需新增数据库表或迁移），`App Secret` 使用独立的 AES-256-GCM 密钥文件（`<STARTER_UPLOAD_DIR>/.system/auth-secrets.key`，权限 `0600`，`AAD = "auth.feishu"`）加密落库，接口与审计日志永不回传明文。
- **超级管理员独占维护**：仅 `super_admin` 可查看凭据、测试连接、修改或清空飞书配置；普通管理员仅见脱敏后的启用状态。
- **企业租户强校验**：授权回调强制校验 `user_info.tenant_key === config.tenantKey`，非本企业飞书账号会被服务端直接拦截并返回 `tenant_forbidden`。
- **三道防锁死门禁**：
  1. 开启「关闭账号密码登录（仅允许飞书登录）」前，当前超级管理员必须已在 `console_auth_identity` 中绑定飞书 `open_id`，否则前后端同时拦截（`400 FEISHU_LOCKOUT_GUARD`）。
  2. 处于纯飞书模式时，禁止在「账户管理」中解绑最后一个活跃超级管理员的飞书身份。
  3. 关闭或清空飞书配置后，系统自动恢复账号密码登录；若无可用 SSO 提供方，服务端运行时亦自动兜底放行密码登录。
- **兼容 `--no-agent` 剥离与环境变量回退**：飞书配置与加密工具均位于服务端核心层（`apps/server/src/core/`），不受 `--no-agent` 影响；数据库中尚无记录时自动回退读取 `AUTH_FEISHU_*` 环境变量。

---

## 前置准备

1. 在 [飞书开放平台](https://open.feishu.cn/app)（海外版为 [Lark Developer Console](https://open.larksuite.com/app)）拥有一个**已启用且已发布**的企业自建应用，且可用范围覆盖待登录的本企业成员。
2. 在 OptiMax Starter 中以**超级管理员（`super_admin`）**身份登录控制台。

---

## 完整配置与验证操作旅程

### 第 1 步：在飞书开放平台添加重定向 URL

进入控制台的 **系统配置 → 基础配置**（`/system?tab=settings`），打开「飞书企业登录」右上角开关，点击 **回调地址（Redirect URI）** 右侧复制按钮获取完整回调地址：

- 本地开发默认：`http://127.0.0.1:38140/console/auth/sso/feishu/callback`
- 线上生产环境：`https://<你的业务域名>/console/auth/sso/feishu/callback`（生产环境强制 `https://`）

在飞书开放平台打开目标企业自建应用，进入左侧 **开发配置 → 安全设置 → 重定向 URL**，粘贴并点击 **添加**。重定向 URL 保存后即时生效，无需重新发布应用版本。

![飞书开放平台安全设置添加重定向 URL](./images/feishu-auth/01-feishu-console-redirect-url.png)

### 第 2 步：获取 App ID、App Secret 与企业租户标识（Tenant Key）

进入飞书开放平台左侧 **基础信息 → 凭证与基础信息**，复制应用凭据区的 **App ID** 与 **App Secret**：

![飞书开放平台凭证与基础信息](./images/feishu-auth/02-feishu-console-credentials.png)

关于 **企业租户标识（Tenant Key）** 的获取方式：

- **自动检测回填（推荐）**：如果该飞书应用已开通 `tenant:tenant:readonly` 权限，可以先填好 `App ID` 与 `App Secret` 后点击控制台右上角的 **测试连接**，后端会自动识别应用所属企业名称与 `tenant_key`，并在输入框下方提供 **一键填入** 按钮。
- **手工获取**：若应用仅用于 OAuth 登录未开通租户读权限，可从飞书管理后台或任意已授权用户的 `GET /open-apis/authen/v1/user_info` 响应中取得 `tenant_key` 后填入。

### 第 3 步：在系统配置页启用飞书登录、保存并测试连接

回到控制台 **系统配置 → 基础配置**，在「飞书企业登录」卡片中依次完成配置：

1. 选择 **平台区域**：国内企业选 **飞书（中国）**（`open.feishu.cn`），海外租户选 **Lark（海外）**（`open.larksuite.com`）。
2. 依次填入 **企业租户标识（Tenant Key）**、**App ID** 与 **App Secret**。
3. 点击页面右上角 **应用**（或按 `Cmd/Ctrl + S`）加密落库并即时热生效，卡片状态切换为 **已启用**，`App Secret` 输入框自动切换为「已保存，留空沿用当前密钥」。
4. 点击卡片右上角 **测试连接**，后端将用已落库的加密凭据实时调用 `POST /open-apis/auth/v3/tenant_access_token/internal`（零额外权限），确认出现绿色 **连接正常（xxx ms）** 提示。

> 提示：如果在飞书开放平台与控制台标签页之间来回复制凭据，控制台会自动保留当前未保存草稿，不会因切页刷新丢失输入。

![系统配置页启用飞书企业登录并测试连接通过](./images/feishu-auth/03-starter-settings-config.png)

### 第 4 步：按需展开高级选项与开启「仅允许飞书登录」

点击 **高级选项（按钮文案、回调地址覆写、账号关联与密码登录门禁）** 展开策略区：

- **登录按钮文案**：登录页飞书按钮展示文案，默认为 `使用飞书登录`。
- **自定义回调地址（可选）**：反向代理或自定义外网域名场景下覆写默认回调 URL，留空则自动按 `CORS_ORIGIN` 推导。
- **允许按企业邮箱自动关联已有成员账户**（默认开启）：首次飞书登录时，若企业邮箱唯一匹配已有普通成员账户则自动绑定；管理员与超级管理员始终需要手工绑定 `open_id`，防止特权接管。
- **首次登录自动创建成员账户**（默认关闭）：开启后，同企业租户的新员工首次通过飞书登录时将自动创建 `member` 角色账户；关闭时仅允许已预先建号或绑定 `open_id` 的员工登录。
- **关闭账号密码登录（仅允许飞书登录）**（默认关闭）：
  - 若当前超级管理员尚未绑定飞书 `open_id`，开关保持置灰禁用，并提示先前往 **账户管理** 完成绑定（或先用飞书登录后由超管提权绑定）。
  - 当前超级管理员已绑定飞书 `open_id` 时，开启该开关会展示黄色风险提示横幅，点击顶部 **应用** 即生效。

![系统配置页展开高级选项并开启仅允许飞书登录](./images/feishu-auth/04-starter-feishu-only-mode.png)

### 第 5 步：退出登录并核验纯飞书登录入口

开启「关闭账号密码登录（仅允许飞书登录）」并应用后，系统会同步产生 3 处联动变化：

1. **个人设置（`/settings`）** 自动隐藏「修改密码」卡片，**账户管理（`/accounts`）** 隐藏重置密码与激活链接，默认使用免密 `ssoOnly` 建号。
2. 服务端接口 `POST /console/login` 直接返回 `403 AUTH_PASSWORD_DISABLED`，阻止口令登录。
3. 点击侧栏左下角账户菜单 → **退出登录**，登录页（`/login`）不再渲染用户名和密码表单，直接展示 **企业单点登录** 与 **使用飞书登录** 入口：

![仅允许飞书登录模式下的登录页效果](./images/feishu-auth/05-login-feishu-only.png)

### 第 6 步：通过飞书官方授权页完成 OAuth 2.0 + PKCE 重登

点击登录页的 **使用飞书登录**，浏览器跳转至飞书官方授权确认页（携带随机 `state` 与 `code_challenge_method=S256`）：

![飞书官方 OAuth 2.0 授权确认页](./images/feishu-auth/06-feishu-oauth-consent.png)

点击 **授权** 后，飞书将授权码回传至 `/console/auth/sso/feishu/callback`：

1. 服务端原子消费单次 `state` 并校验同浏览器绑定 Cookie，阻断重放与 CSRF。
2. 携带 `code_verifier` 换取飞书 v2 OAuth token，拉取 `user_info` 并强制比对 `tenant_key`。
3. 签发 HttpOnly 会话 Cookie，自动跳转回控制台概览页（`/`），恢复已绑定账号的角色与权限。

### 第 7 步：在操作日志核验配置变更与登录审计

进入 **系统管理 → 操作日志**（`/audit`），可按操作类型筛选 `更新飞书登录配置`（`system.auth_feishu_update`）与 `SSO 登录`（`auth.sso_login`）：

- 打开详情抽屉，**审计概览 → 变更对照** 以纯中文列出每个配置项的变更前后值（如 `仅飞书登录：关闭 → 开启`），`App Secret` 永远脱敏记录为 **已变更，未记录取值**。
- 原始操作编码与脱敏 JSON 收纳在底部 **技术详情（脱敏）** 折叠区，需要排障时可按需展开复制。

![操作日志详情抽屉查看飞书登录配置变更对照](./images/feishu-auth/07-audit-feishu-diff.png)

---

## 参数与接口速查

### 管理端接口（挂在 `/console` 下）

| 接口 | 权限要求 | 用途 |
| --- | --- | --- |
| `GET /console/system/auth/feishu` | `system:settings:read` | 读取脱敏配置（非超管屏蔽 `appId` / `tenantKey`，永不回传 `App Secret`） |
| `PUT /console/system/auth/feishu` | `super_admin` + `system:settings:manage` | 乐观锁（`revision`）保存并加密落库，执行防锁死校验并写入审计 |
| `POST /console/system/auth/feishu/test` | `super_admin` + `system:settings:manage` | 支持草稿或已存密文探测 `tenant_access_token` 与可选 `tenant_key` 核对 |
| `POST /console/system/auth/feishu/clear` | `super_admin` + `system:settings:manage` | 清空数据库配置（回退 `.env` 或未配置态，并自动恢复密码登录） |

### 公开登录接口

| 接口 | 说明 |
| --- | --- |
| `GET /console/auth/providers` | 仅返回 `{ id, label, loginPath, icon, passwordLoginDisabled }`，严禁暴露任何凭据或租户信息 |
| `GET /console/auth/sso/feishu/start` | 生成 `state` + PKCE `S256` 并跳转飞书 / Lark 授权页 |
| `GET /console/auth/sso/feishu/callback` | 消费 `state`、校验 `tenant_key`、匹配或创建账号并签发会话 |

---

## 常见问题排查

| 现象或错误码 | 常见原因 | 处理方法 |
| --- | --- | --- |
| 飞书授权页提示重定向 URL 不合法 | 飞书开放平台未添加与控制台一致的回调地址 | 复制控制台「回调地址（Redirect URI）」完整粘贴到飞书开放平台「安全设置 → 重定向 URL」 |
| 测试连接提示 `App ID 或 App Secret 无效` | 凭据填错、密钥未更新，或国内飞书与海外 Lark 区域选反 | 核对「平台区域」与飞书开放平台凭据，重新粘贴 `App Secret` 后再测 |
| 回调跳回登录页提示 `非本企业飞书账号`（`tenant_forbidden`） | 填入的 `Tenant Key` 与登录账号所属企业不一致 | 核对企业真实 `tenant_key`，若应用开了租户读权限可点击「测试连接」一键回填 |
| 回调提示 `该企业身份未关联任何账户`（`unmatched`） | 未开启「首次登录自动创建成员账户」且该员工尚未绑定 `open_id` | 在「操作日志」的 `SSO 登录失败` 记录中复制该用户的 `open_id`，前往「账户管理」对应账户详情完成绑定；或按需开启自动建号 |
| 无法勾选「关闭账号密码登录」（`FEISHU_LOCKOUT_GUARD`） | 当前超级管理员账号尚未绑定飞书 `open_id` | 先在「账户管理」为当前超级管理员绑定飞书 `open_id`，或先用飞书登录并在库内提权后再切换 |
| 需要紧急回退到账号密码登录 | 误配或需临时停用飞书登录 | 在「系统配置 → 基础配置」点击「清空配置」或关闭总开关并应用；若已无法进入页面，可直接删除数据库中 `console_setting` 表 `key = 'auth.feishu'` 的记录（2 秒内自动生效并恢复密码登录） |
