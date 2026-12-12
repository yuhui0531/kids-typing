# 小八打字岛

面向家庭的 PC 实体键盘指法练习。登录家庭后，每个孩子使用自己的档案，从基准键逐步练到完整键盘。已登录的设备支持离线练习，联网后同步记录。

设计文档见 [docs/design.md](docs/design.md)，家庭平台见 [docs/family-design.md](docs/family-design.md)（验收记录 [docs/family-acceptance.md](docs/family-acceptance.md)），界面原型见 [design/prototype.html](design/prototype.html)。

## 全局试衣间与海岛挑战

从地图头像旁、小八衣橱或闯关大厅进入「试衣间」。晴帆港、极光湾免费，其他十套可试穿，需用当前孩子的 240–680 个海星币购买。一次解锁整套的键盘、小岛和小八，混搭时按未拥有的套装去重，确认购买才会扣币。已穿戴的衣橱单件优先显示。升级前已穿上的部位可原位沿用，换下后再次选择该付费主题需购买。恢复原装保留已购内容、难度和进度。

通过主线 1-1 后，从地图或出海码头进入「海岛闯关」。轻松和进阶各有 12 座岛，每岛 12 关，逐关开放。换主题不影响航线。旧版成绩和贴纸保留，旧存档按原规则续玩，百键挑战独立计星。

每关有 8 分钟有效练习时间，轻松 100–154 键，进阶 140–225 键。错键不前进，重复错误也计入命中率。打完整关后，轻松要求命中率 90%–94%，进阶 94%–97%，四段各自的最低命中率比整关低 5 个百分点。达标得一星，达到通关线和满分的中点得两星，全对得三星，保留最高星级。每组四关全过收集一张贴纸。

每个孩子按北京时间每天首次通过同一难度同一关，少于 140 键得 6 币，至少 140 键得 9 币，全对加 3 币。单人与接力共享该次奖励，计入重放类活动每天合计 60 币的上限。旧版和错键回练不发币。错键回练、家庭接力不推进个人关卡。

家庭有多名孩子时，当前孩子可邀请其他已通关 1-1 的家庭成员。每人按自己的难度完成同一关，结算后点击「交给」切换到下一位。全队都完成才会点亮这座岛的家庭星。最后一棒可以切回第一位，也可以留在本人的档案。

## 本地运行

需要 Node 24（服务端用内置的 `node:sqlite`；见 `.nvmrc`）。

```bash
npm install
npm run server        # 构建并启动家庭接口服务
npm run dev           # 在另一个终端启动孩子端
```

在电脑浏览器打开 <http://localhost:5173/kids-typing/>。海岛活动的计分和装扮同步依赖配套接口版本，更新时先更新家庭服务，再更新孩子端。

### 带家庭账户和管理后台一起跑

```bash
npm run server        # 构建并启动接口服务（:8787，数据在 ./data）
npm run dev           # 孩子端，/api 由开发代理转到 :8787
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
- **接口和管理后台**：`deploy/deploy.sh root@8.137.110.203 8.137.110.203`。本机构建服务端和后台，传到服务器 `/opt/kids-typing-sync/`，用 Docker 跑 Node 24 + Caddy（[deploy/Caddyfile](deploy/Caddyfile)：`/api` 家庭接口、`/admin/` 管理后台）。每天 3:30 备份（SQLite 用 `VACUUM INTO`），保留 14 天。管理员初始账号写在服务器的 `/opt/kids-typing-sync/app/admin.env`（不进仓库）。

构建时的路径前缀默认是 `/kids-typing/`，可以用环境变量 `BASE` 覆盖。workflow 会自动把它设为仓库名。

## 为什么必须始终用同一个网址访问

练习记录保存在浏览器的 IndexedDB 里，而浏览器是**按网址的来源（协议 + 域名 + 端口）分开保存数据**的。换成别的网址、换一个端口，或者从 `localhost` 换到正式网址，之前的进度都会"看不到"（数据没有丢，只是在另一个来源下）。

所以：

- 孩子日常使用时，请固定用部署后的正式网址，并把它加进收藏夹，或"添加到主屏幕"。
- iPad 上的 Safari 会清除 7 天没访问过的网站数据。添加到主屏幕后打开，可以避开这个问题。
- 需要换网址或换设备时，先在家长区导出备份，到新网址再导入。
