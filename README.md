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

### 带家庭账户和管理后台一起跑

```bash
npm run server        # 构建并启动接口服务（:8787，数据在 ./data）
npm run dev           # 孩子端，/api 和 /v1 由开发代理转到 :8787
npm run dev:admin     # 管理后台（:5174/admin/）
```

第一次要管理员账号时，启动接口服务前设置 `ADMIN_USER` 和 `ADMIN_INITIAL_PASSWORD`（只在库里还没有管理员时用一次）。

## 测试

```bash
npm run lint        # ESLint + Prettier
npm run typecheck   # svelte-check
npm test            # 单元测试 + 课程素材检查 + 字体子集是否最新
npm run e2e         # Playwright 冒烟测试（首次运行先执行 npx playwright install chromium）
```

改了界面上的中文以后，运行 `npm run fonts`，重新生成字体子集。手工测试清单见 [docs/manual-test.md](docs/manual-test.md)。

## 部署

孩子端仍然发布在 GitHub Pages（`https://yuhui0531.github.io/kids-typing/`），网址不变，本机数据也还在。家庭账户的接口和管理后台在云同步那台服务器上（`https://8.137.110.203`），孩子端跨站调用接口，登录凭证是放在请求头里的令牌（不用 Cookie）。

- **孩子端**：仓库 Settings → Pages 的 Source 选 **GitHub Actions**；每次推送到 `main`，[deploy.yml](.github/workflows/deploy.yml) 先跑检查和测试，通过后发布。
- **接口和管理后台**：`deploy/deploy.sh root@8.137.110.203 8.137.110.203`。本机构建服务端和后台，传到服务器 `/opt/kids-typing-sync/`，用 Docker 跑 Node 24 + Caddy（[deploy/Caddyfile](deploy/Caddyfile)：`/api` 家庭接口、`/v1` 旧同步接口、`/admin/` 管理后台）。旧同步数据原地保留，`/v1` 照常可用。每天 3:30 备份（SQLite 用 `VACUUM INTO`），保留 14 天。管理员初始账号写在服务器的 `/opt/kids-typing-sync/app/admin.env`（不进仓库）。

构建时的路径前缀默认是 `/kids-typing/`，可以用环境变量 `BASE` 覆盖。workflow 会自动把它设为仓库名。

## 为什么必须始终用同一个网址访问

练习记录保存在浏览器的 IndexedDB 里，而浏览器是**按网址的来源（协议 + 域名 + 端口）分开保存数据**的。换成别的网址、换一个端口，或者从 `localhost` 换到正式网址，之前的进度都会"看不到"（数据没有丢，只是在另一个来源下）。

所以：

- 孩子日常使用时，请固定用部署后的正式网址，并把它加进收藏夹，或"添加到主屏幕"。
- iPad 上的 Safari 会清除 7 天没访问过的网站数据。添加到主屏幕后打开，可以避开这个问题。
- 需要换网址或换设备时，先在家长区导出备份，到新网址再导入。
