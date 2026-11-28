# 小八打字岛

给 9 岁孩子用的打字练习网页：从基准键一路练到全部字母，以拼音音节为主要素材。数据只保存在浏览器本地，支持离线使用。

设计文档见 [docs/design.md](docs/design.md)，界面原型见 [design/prototype.html](design/prototype.html)。

## 本地运行

需要 Node 20.19 或更高版本。

```bash
npm install
npm run dev
```

打开 <http://localhost:5173/kids-typing/>。同一局域网内的平板，用终端打印出来的 Network 地址访问。

## 测试

```bash
npm run lint        # ESLint + Prettier
npm run typecheck   # svelte-check
npm test            # 单元测试 + 课程素材检查 + 字体子集是否最新
npm run e2e         # Playwright 冒烟测试（首次运行先执行 npx playwright install chromium）
```

改了界面上的中文以后，运行 `npm run fonts`，重新生成字体子集。手工测试清单见 [docs/manual-test.md](docs/manual-test.md)。

## 部署（GitHub Pages）

1. 在 GitHub 上建好仓库，把代码推到 `main` 分支。
2. 进入仓库的 Settings → Pages，把 Source 选为 **GitHub Actions**。
3. 每次推送到 `main`，[deploy.yml](.github/workflows/deploy.yml) 都会先跑检查和测试，通过后再构建并发布到 `https://<用户名>.github.io/<仓库名>/`。

构建时的路径前缀默认是 `/kids-typing/`，可以用环境变量 `BASE` 覆盖。workflow 会自动把它设为仓库名。

## 为什么必须始终用同一个网址访问

练习记录保存在浏览器的 IndexedDB 里，而浏览器是**按网址的来源（协议 + 域名 + 端口）分开保存数据**的。换成别的网址、换一个端口，或者从 `localhost` 换到正式网址，之前的进度都会"看不到"（数据没有丢，只是在另一个来源下）。

所以：

- 孩子日常使用时，请固定用部署后的正式网址，并把它加进收藏夹，或"添加到主屏幕"。
- iPad 上的 Safari 会清除 7 天没访问过的网站数据。添加到主屏幕后打开，可以避开这个问题。
- 需要换网址或换设备时，先在家长区导出备份，到新网址再导入。
