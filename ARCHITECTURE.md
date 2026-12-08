# 技术架构与实施记录

## 原项目检查

仓库原来仅有 `index.html`，无构建工具、后端或自动化测试。点云树、雪花、烟花、照片挂件、礼物、点击命中检测、Web Audio 合成音乐均由原生浏览器代码实现。旧数据键为 `xmasTreeItems_v1`，内容为挂件数组，照片是 data URL。原来的导出是明文 JSON，导入仅检查 kind，图片无硬性大小或数量限制。

开发分支：`codex/privacy-first-cloud`。没有向 main 合并或部署。

## 实现

静态 GitHub Pages → 原生 ES Modules / Web Crypto → Supabase Auth / PostgREST RPC → PostgreSQL。

不引入线上 npm/CDN 依赖，不使用 Edge Functions、R2、轮询或付费服务。唯一外部运行脚本是云端登录时的 Turnstile，放在与主站不同 origin 的 sandbox iframe 中。真实验证发现 opaque/null origin 不被 Turnstile 接受，因此不能仅用同站不透明 sandbox 隔离。本地验证服务只提供两个公共验证文件，监听 4174；主站 4173。生产需另配只托管验证文件的独立 HTTPS 来源。主页面不允许第三方脚本；进入模块立即清除地址栏 Fragment。

每棵树：随机 UUID、独立随机 256 bit AES 密钥、随机 256 bit 管理凭证。每个邀请再生成随机 256 bit 访问凭证；凭证与密钥独立。凭证仅在 TLS RPC 请求体中传递，数据库只存 SHA-256。密钥完全留在客户端，AAD 绑定应用版本、树 ID、内容/照片 ID。

数据库将加密挂件清单和独立的照片密文槽位放在一个事务里保存。**这是有意的容量取舍：当前实现不把密文照片写入 Storage**，避免预留额度、上传成功但数据库失败、孤儿对象及删除回收的一致性问题。`tree-photos` 私有桶完全禁止客户端读写，仅为明确关闭原始文件入口。业务照片也没有公开 URL。

因此 800 MiB 为配置上的全局上限，实际会先受 200 MiB 密文上限 / 350 MiB 实际数据库大小保护限制。照片、文字、角色和恢复均由数据库 RPC 处理，未依赖不受限的文件上传接口。500MB 数据库免费配额应在部署时以 Supabase 当前控制台为准；逻辑密文字节无法精确等同于表、索引、TOAST、WAL、平台占用。不要把此设计宣传为“免费存满 800MB 照片”。

## 数据与权限

| 对象 | 内容 | 客户端权限 |
|---|---|---|
| trees | 所有者、版本、内容密文、恢复哈希、时间 | 仅 RPC |
| tree_photos | 树 ID、挂件 ID、IV、照片密文 | 仅 RPC |
| tree_shares | 邀请哈希、角色、有效状态、30 天过期时间 | 管理者 RPC |
| tree_members | 身份与邀请的绑定关系 | 仅 RPC |
| private.limits | 全局密文字节与暂停开关 | 仅数据库管理员 |
| private.rates | 每个身份一分钟操作计数 | 仅数据库管理员 |

所有表开启 RLS，撤销业务表对 anon/authenticated 的直接授权，避免读取恢复哈希、凭证哈希。`tree_api` 是唯一授权 RPC；以 `auth.uid()` 确认身份并按具体操作核验权限，固定空 search_path。此函数是经过显式校验的 SECURITY DEFINER，不能把它当成自动受到 RLS 过滤的普通查询。RLS SELECT 策略提供额外隔离，写路径始终由 RPC 执行。私有 helper 函数不向客户端开放。

撤销邀请时，成员授权随邀请失效。换设备恢复会转移管理权并关闭已有邀请，恢复凭证及哈希保持原值。同一身份重复打开管理链接不会清除邀请。主动更换钥匙会重加密内容并撤销旧邀请与旧恢复凭证。

## 同步与额度

1. 本机先保存草稿、基线和 pending 标志，再去抖 1.5 秒上传；刷新后仍可继续处理草稿。
2. 保存前取当前版本；按挂件 ID 三方合并不同挂件的编辑，同一挂件冲突暂停，支持保留本地副本。
3. 服务端再次校验 revision，拒绝竞态中的旧版本写入。客户端不会强制覆盖。
4. 所有操作按全局 quota 行 → 树行的顺序加锁。创建、照片数量、容量判断和写入在同一事务完成。该简单串行化牺牲吞吐量以保护 Free 小型应用。
5. 保存后的相同照片用已有槽位引用，避免反复传输；文字修改不重复上传照片。首次重新打开树后会重新建立缓存，第一次保存可能重新上传照片。
6. 每个匿名身份最多拥有 2 棵云端树；每棵 10 张照片、200 挂件、32KiB 文字清单、30 个邀请记录、100 个访客绑定；RPC 每身份每分钟最多 40 次，失败凭证尝试同样计费。

## 文件修改清单

`index.html` 增加首页、中文数据管理界面、CSP 和 referrer 限制；`legacy.js` 保留原绘制/动画/音乐并收紧导入；`app.js` 产品流程和持久草稿；`crypto.js` 加密、照片重新编码和验证；`merge.js` 合并；`cloud.js` 登录和 REST；`verify.html/js` 独立验证页；`config.js` 公共配置；`app.css` 手机与桌面布局；`supabase/schema.sql` 完整初始化；`tests/` 本地加密、数据库和浏览器回归；`DEPLOYMENT.md`、`SECURITY.md`、`PRIVACY.md`、`TESTING.md` 文档；`.github/workflows/ci.yml` 检查。

## 阶段与发布门槛

已完成本地代码、SQL、自动化测试及浏览器回归。尚未连接生产 Supabase、配置真实 Turnstile 或在真实 iPhone/微信完成验收。完成 DEPLOYMENT 的控制台配置和 TESTING 的真机清单后才能选择部署；不要把本分支自动推上生产 Pages。
