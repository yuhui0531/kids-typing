# 小八打字岛

给 9 岁孩子用的打字练习网页：从基准键一路练到全部字母，以拼音音节为主要素材。不登录也能用（数据只在本机，支持离线）；登录家庭账户后多台设备共用数据，有家庭排行和管理后台。

设计文档见 [docs/design.md](docs/design.md)，家庭平台见 [docs/family-design.md](docs/family-design.md)（验收记录 [docs/family-acceptance.md](docs/family-acceptance.md)），界面原型见 [design/prototype.html](design/prototype.html)。

## 本地运行

需要 Node 24（服务端用内置的 `node:sqlite`；见 `.nvmrc`）。

```bash
npm install
npm run dev
```

打开 <http://localhost:5173/kids-typing/>。同一局域网内的平板，用终端打印出来的 Network 地址访问。

### 带家庭平台一起跑

```bash
npm run server                # 构建并启动服务端（:8787，数据在 ./data）
BASE=/ npm run dev            # 孩子端，/api 和 /v1 由开发代理转到 :8787
npm run dev:admin             # 管理后台（:5174/admin/）
```

家庭平台功能只在 `BASE=/`（新网址）的构建里出现；GitHub Pages 旧站上没有。第一次要管理员账号时，启动服务端前设置 `ADMIN_USER` 和 `ADMIN_INITIAL_PASSWORD`（只在库里还没有管理员时用一次）。

## 测试

```bash
npm run lint        # ESLint + Prettier
npm run typecheck   # svelte-check
npm test            # 单元测试 + 课程素材检查 + 字体子集是否最新
npm run e2e         # Playwright 冒烟测试（首次运行先执行 npx playwright install chromium）
```

改了界面上的中文以后，运行 `npm run fonts`，重新生成字体子集。手工测试清单见 [docs/manual-test.md](docs/manual-test.md)。

## 部署（家庭平台）

```bash
deploy/deploy.sh root@<服务器> <域名> [旧同步服务的 IP]
```

本机构建孩子端、后台和服务端，传到服务器 `/opt/kids-typing/`，用 Docker 跑 Node 24 + Caddy（[deploy/Caddyfile](deploy/Caddyfile)：`/` 孩子端、`/admin/` 后台、`/api` 和 `/v1` 接口）。每天 3:30 用 `VACUUM INTO` 备份，保留 14 天。旧同步服务的数据目录挂进来，迁移窗口内旧站的 `/v1` 继续能用。管理员初始账号写在服务器的 `/opt/kids-typing/app/admin.env`（不进仓库）。

## 部署（GitHub Pages 旧站）

1. 进入仓库的 Settings → Pages，把 Source 选为 **GitHub Actions**。
2. 在 Actions 里手动运行 [deploy.yml](.github/workflows/deploy.yml)，发布到 `https://<用户名>.github.io/<仓库名>/`。push 不再自动部署；检查和测试由 [ci.yml](.github/workflows/ci.yml) 跑。
3. 发“搬家”最后一版：运行时填 `moved_to` = 新网址，旧站顶部会显示搬家说明。

构建时的路径前缀默认是 `/kids-typing/`，可以用环境变量 `BASE` 覆盖。workflow 会自动把它设为仓库名。

## 为什么必须始终用同一个网址访问

练习记录保存在浏览器的 IndexedDB 里，而浏览器是**按网址的来源（协议 + 域名 + 端口）分开保存数据**的。换成别的网址、换一个端口，或者从 `localhost` 换到正式网址，之前的进度都会"看不到"（数据没有丢，只是在另一个来源下）。

所以：

- 孩子日常使用时，请固定用部署后的正式网址，并把它加进收藏夹，或"添加到主屏幕"。
- iPad 上的 Safari 会清除 7 天没访问过的网站数据。添加到主屏幕后打开，可以避开这个问题。
- 需要换网址或换设备时，先在家长区导出备份，到新网址再导入。
