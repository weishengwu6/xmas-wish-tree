# 部署与控制台配置

此分支是待验收的开发版本。不要直接覆盖 main，也不要在没有完成下列检查时改变现有 GitHub Pages 部署来源。没有自动部署 workflow，也未执行生产 SQL。浏览器中的 Publishable Key 是公开项目标识，不是管理员密钥。

## 1. 本地检查

Node.js 22 或 24：

```powershell
npm ci
npm run check
npm test
node tests/browser.mjs
```

最后一项默认使用 Windows 安装的 Edge；其他系统可修改测试中的 executablePath，或使用 Playwright 安装的浏览器。启动任意仅供本机的 HTTP 静态服务器后访问页面（不要直接双击 file://）：

```powershell
python -m http.server 4173 --bind 127.0.0.1
```

所有功能只使用相对路径，适用于 `/xmas-wish-tree/` 子路径。生产需要 HTTPS。

本地云端验证还需在第二个终端启动独立来源（仅公开验证文件）：

```powershell
node scripts/verify-server.mjs
```

主站是 `http://127.0.0.1:4173/`，验证页位于 `http://127.0.0.1:4174/verify.html`。不要把两个服务合并到同一来源。

## 2. Cloudflare Turnstile（免费）

1. 登录 Cloudflare Dashboard → **Turnstile** → **Add widget / 添加小组件**。无需把域名 DNS 迁移到 Cloudflare。
2. 名称 `xmas-wish-tree`；Widget Mode 选 **Managed**。
3. Hostname 添加实际验证站点域名，不要填协议、端口或 URL 路径。本地真实验证时将 `127.0.0.1` 加入 Hostname Management；用 localhost 打开时另加 `localhost`。建议生产与本地分开 widget，不把官方测试密钥用于生产。
4. 创建后获得 **Site Key** 和 **Secret Key**。将 Site Key 写入 `config.js` 的 `turnstileSiteKey`。Secret Key 只用于下一步 Supabase Auth 配置，绝不放入仓库、前端、URL 或截图。
5. 真实测试发现不透明来源会导致 Turnstile 拒绝 `null` 来源消息。当前改为**独立 origin**，iframe 使用 `sandbox="allow-scripts allow-same-origin"`，靠跨来源隔离阻止第三方脚本读取父页面。代码拒绝把验证页配置到主站同一 origin。不能将同一账号 GitHub Pages 下另一个仓库路径当作独立来源。
6. 正式部署前，将 `verify.html`、`verify.js` 两个公共静态文件托管到你控制的独立 HTTPS 来源（如单独的免费 Cloudflare Pages 静态项目，无需 Functions/R2）。不把主站内容、配置、备份或密钥放在那里。把完整验证页 URL 写入 `config.js` 的 `verificationUrl`，并将该**确切来源**加入 `index.html` CSP 的 `frame-src`。Cloudflare 小组件 Hostname Management 同样加入该验证域名。未配置生产验证来源时，应用拒绝新的云端登录。

官方步骤：[Turnstile get started](https://developers.cloudflare.com/turnstile/get-started/)。

## 3. Supabase Authentication

如果需要临时暂停验证码，在 **Authentication → Attack Protection** 关闭 **Enable CAPTCHA protection** 后保存。网页会根据 Supabase 的要求决定是否显示验证。暂停期间，Auth 的验证码防刷停止，现有的数据库权限、配额及操作限流仍生效。恢复时重新打开同一个开关即可。

打开项目 `goargvudunptbdesqqyi`。

1. **Authentication → Sign In / Providers**（部分界面为 Providers）→ 确认 **Allow new users to sign up** 和 **Anonymous Sign-Ins** 启用。
2. **Authentication → Settings → Bot and Abuse Protection / CAPTCHA protection**（部分界面位于 Attack Protection）→ 启用 CAPTCHA，选择 **Cloudflare Turnstile**，粘贴 **Secret Key**，保存。
3. **Authentication → Rate Limits**：检查匿名注册、token 刷新和每 IP 限制。保持适合 Free 小规模活动的保守值，不为了排错取消 CAPTCHA 或提升至无限制。
4. **Authentication → URL Configuration**：Site URL 为 `https://weishengwu6.github.io/xmas-wish-tree/`。应用没有 OAuth/邮件重定向，不需要添加通配的回调地址。
5. 登录操作只在使用云端时触发。未配置 Site Key 时前端拒绝创建新云端会话；**仅靠前端拒绝并不保护 Auth API，必须在 Supabase 服务端启用 CAPTCHA**。

官方说明：[匿名认证](https://supabase.com/docs/guides/auth/auth-anonymous)、[CAPTCHA 配置](https://supabase.com/docs/guides/auth/auth-captcha)。匿名身份在数据库中属于 `authenticated` 角色，不能给所有 authenticated 用户开放树数据。

## 4. 初始化数据库

已初始化的项目请在 SQL Editor 运行最新版 `supabase/upgrade-stable-recovery.sql`。该脚本只更新 RPC，将每个身份可拥有的云端树限制为 2 棵，保留已有云端树及当前有效的管理凭证。之前执行过旧版本也可以运行本次更新。新项目直接使用完整的 `supabase/schema.sql`。

**30 天保留期**：`tree_api` 已内置保留期逻辑（过期树不可读/写、列表隐藏、仅允许 delete），但**真正删除数据需要每日定时任务**。在 SQL Editor 运行一次 `supabase/enable-retention-cron.sql`（注册 pg_cron 任务 `purge-expired-trees`，每天 04:23 UTC 清理创建满 30 天的树并归还配额）。该脚本可重复运行。未运行前，过期树只是不可访问，数据仍占用配额。

1. 首先确认没有需要保留的同名业务表。本脚本是**新业务结构的一次性初始化**，不是可反复执行的迁移，不会主动删除旧表。
2. **SQL Editor → New query**，粘贴仓库完整 `supabase/schema.sql`，以默认 postgres 身份运行。不要只执行其中一部分，不关闭 RLS。
3. **Table Editor**：确认四张业务表上 RLS 均开启。private schema 中另有 limits、rates 两表也开启 RLS。
4. **Storage → Buckets → tree-photos**：确认 **Public bucket 为 OFF**、文件上限 `102428` bytes、仅允许 `application/octet-stream`。这个桶在当前架构中不存放业务照片，所有客户端读写被拒绝是预期行为。不要添加“authenticated 全部可访问”的策略。
5. **Project Settings → API / Data API**：保留 public 为 exposed schema，**不要**暴露 private schema。不要授予业务表直接读写权限。
6. 业务照片密文存储在 PostgreSQL bytea 中，与文字及版本事务一致。默认全球逻辑密文实际限制 200 MiB，同时数据库物理大小超过 350 MiB 时暂停增长；800 MiB 配置上限不代表 Free 数据库可以存放 800 MiB。保护值包含余量但不是绝对配额保证。

管理员检查 SQL（不含用户明文和密钥）：

```sql
select used_bytes, max_bytes, db_ceiling, cloud_enabled from private.limits;
select pg_size_pretty(pg_database_size(current_database()));
select schemaname, tablename, policyname, cmd from pg_policies
where schemaname in ('public','storage');
select relname, relrowsecurity from pg_class
where oid in ('public.trees'::regclass, 'public.tree_photos'::regclass,
              'public.tree_shares'::regclass, 'public.tree_members'::regclass);
```

容量接近阈值时管理员暂停所有新增（仍可查看、删除、导出、保存不增大的快照）：

```sql
update private.limits set cloud_enabled=false where id=true;
```

删除记录后 PostgreSQL 可能不会立即归还数据库文件大小；不要直接提高阈值来绕过暂停。通过 Supabase 控制台检查真实数据库、磁盘、流量、Auth 用量和套餐。应用层控制不覆盖认证注册、失败请求流量、平台开销、维护占用或 DoS，不替代平台限额。

## 5. 配置日志与安全

`config.js` 只包含已提供的 Project URL、Publishable Key 和公共 Site Key。不使用 Service Role Key、数据库密码或 Edge Function Secret。

不接入 analytics、广告、第三方字体、错误收集或 session replay。不要在反向代理、调试脚本、Supabase 审计扩展中记录 RPC 请求体/绑定参数；邀请/恢复原始凭证会通过 TLS 请求体参与服务端哈希，因此具备请求体日志权限的运维仍是信任边界。解密密钥永不进入这些请求。

主页面 CSP 通过 meta 提供；GitHub Pages 不提供自定义响应头，不能仅靠仓库添加 headers 文件实现 frame-ancestors/HSTS。浏览器扩展、Pages 托管方和仓库发布权限都属于客户端信任边界。上线前保护 GitHub 账号及分支。

## 6. 验收后再部署

1. 先完成 `TESTING.md` 的真实 Supabase、真实 Turnstile、Safari、Chrome、微信验收；独立测试数据，管理凭证单独保管。
2. 代码评审该分支，检查没有秘密、用户备份和测试截图入库。`test-results/` 和 node_modules 已忽略。
3. 将开发分支推送并创建 PR；合并或部署操作由维护者在验收后决定。本次未执行 push、PR、merge 或发布。
4. GitHub → Repository → **Settings → Pages**。保持现有来源，只有验收通过后才将测试过的提交用于 Pages。若使用 Deploy from a branch，确保根目录发布包含 index.html、legacy.js、app.js、crypto.js、merge.js、cloud.js、config.js、app.css、verify.html、verify.js。
5. 不要把 node_modules 或数据库凭证发布为网页；GitHub 仓库只放公共配置。
6. 上线后重新执行两身份隔离和只读 API 验证；保存发布前提交 SHA，发现问题可回退静态页面，但不要删除本地数据键或自动回退数据库内容。

未完成控制台配置前，本地模式可继续使用；云端按钮会提示配置未完成。没有升级付费套餐的步骤。

## 7. 修改域名 / 验证来源 / Supabase 项目核对清单

更换主站部署域名、独立验证页来源（Cloudflare Workers / Pages）或 Supabase 项目时，请逐项核对以下位置，避免遗漏导致登录或 CSP 失败：

- [ ] `config.js`：更新 `url`（Supabase Project URL）、`publishableKey`、`turnstileSiteKey`、`verificationUrl`。
- [ ] `index.html`（第 7 行 CSP meta）：
  - 更新 `connect-src` 中的 Supabase 项目 origin；
  - 更新 `frame-src` 中的独立验证页 origin。
- [ ] `verify.js`（第 12 行）：更新允许的父页面 `parentOrigin`（主站域名），并重新发布 `verify.html` 与 `verify.js` 到独立验证站点。
- [ ] `tests/production-verifier.mjs`（第 6 行）：更新默认 `appOrigin`（或通过环境变量 `APP_ORIGIN` 指定）。
- [ ] **Cloudflare Turnstile → Hostname Management**：添加新的独立验证站点主机名（不含协议和路径）。
- [ ] **Supabase → Authentication → URL Configuration**：更新 `Site URL` 为新的主站完整地址。
- [ ] **Supabase → Authentication → Attack Protection (CAPTCHA)**：若更换了 Turnstile 小组件，同步更新 `Secret Key`。
- [ ] 运行 `npm run check`、`npm test`、`node tests/browser.mjs` 和 `node tests/production-verifier.mjs` 复核。
