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

## 2. Cloudflare Turnstile（免费）

1. 登录 Cloudflare Dashboard → **Turnstile** → **Add widget / 添加小组件**。无需把域名 DNS 迁移到 Cloudflare。
2. 名称 `xmas-wish-tree`；Widget Mode 选 **Managed**。
3. Hostname 添加 `weishengwu6.github.io`，不要填 URL 路径。需要本地真实验证时另建测试 widget 并按 Cloudflare 控制台规则加入本地测试主机，不把测试密钥用于生产。
4. 创建后获得 **Site Key** 和 **Secret Key**。将 Site Key 写入 `config.js` 的 `turnstileSiteKey`。Secret Key 只用于下一步 Supabase Auth 配置，绝不放入仓库、前端、URL 或截图。
5. 当前验证 iframe 是 `sandbox="allow-scripts"` 的独立不透明来源。必须用真实 widget 验证成功、失败、取消、超时和微信浏览器场景。如果 Turnstile 对不透明来源的挑战不能通过，不要增加 `allow-same-origin`；改为独立无敏感内容的验证 origin 后再验收。不可为了上线去掉隔离。

官方步骤：[Turnstile get started](https://developers.cloudflare.com/turnstile/get-started/)。

## 3. Supabase Authentication

打开项目 `goargvudunptbdesqqyi`。

1. **Authentication → Sign In / Providers**（部分界面为 Providers）→ 确认 **Allow new users to sign up** 和 **Anonymous Sign-Ins** 启用。
2. **Authentication → Settings → Bot and Abuse Protection / CAPTCHA protection**（部分界面位于 Attack Protection）→ 启用 CAPTCHA，选择 **Cloudflare Turnstile**，粘贴 **Secret Key**，保存。
3. **Authentication → Rate Limits**：检查匿名注册、token 刷新和每 IP 限制。保持适合 Free 小规模活动的保守值，不为了排错取消 CAPTCHA 或提升至无限制。
4. **Authentication → URL Configuration**：Site URL 为 `https://weishengwu6.github.io/xmas-wish-tree/`。应用没有 OAuth/邮件重定向，不需要添加通配的回调地址。
5. 登录操作只在使用云端时触发。未配置 Site Key 时前端拒绝创建新云端会话；**仅靠前端拒绝并不保护 Auth API，必须在 Supabase 服务端启用 CAPTCHA**。

官方说明：[匿名认证](https://supabase.com/docs/guides/auth/auth-anonymous)、[CAPTCHA 配置](https://supabase.com/docs/guides/auth/auth-captcha)。匿名身份在数据库中属于 `authenticated` 角色，不能给所有 authenticated 用户开放树数据。

## 4. 初始化数据库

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
