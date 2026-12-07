# 🎄 圣诞愿望树

保留点云圣诞树、雪花、烟花、合成音乐和照片/礼物交互，增加本地模式与客户端加密云端模式。原数据键保留，不会在更新时自动删除旧内容。

开发分支，尚未部署；云端需要维护者先配置 Supabase SQL 和 Turnstile。默认云端安全配置未完成时，请使用本地模式。

- [部署与控制台步骤](DEPLOYMENT.md)
- [架构与修改清单](ARCHITECTURE.md)
- [安全边界](SECURITY.md)
- [隐私与数据管理](PRIVACY.md)
- [测试结果和待验收项](TESTING.md)

```powershell
npm ci
npm run check
npm test
node tests/browser.mjs
python -m http.server 4173 --bind 127.0.0.1
```

浏览器打开 `http://127.0.0.1:4173/`。生产没有构建步骤、CDN 运行依赖或付费组件。不要把管理凭证或备份钥匙提交到仓库。
