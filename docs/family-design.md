# 家庭平台设计（family-design）v0.2 — 第 1 节已确认，已实现（未上线）

> 需求来源：`docs/family-prompt.md`（下称"需求"）。本文确认后是新功能的实现依据；旧 `design.md` 没被本文修改的部分继续有效。
> **2026-11-30 变更（用户决定）**：不换网址。孩子端继续用 `https://yuhui0531.github.io/kids-typing/`，接口和管理后台放在现有云同步服务器 `https://8.137.110.203`。因此 1.3「同源部署与域名」和 1.10「旧站搬家」作废：家庭接口改为跨站调用，登录凭证用请求头里的令牌（`Authorization: Bearer`），服务端只对允许的网站开 CORS；管理后台由接口服务器同源提供，仍用 Cookie。本机数据不用跨网址搬家，「这台设备上的档案」原地合并即可。
>
> 状态：第 1 节按推荐方案确认（用户 2026-11-30 指示"做完再说"：1.1–1.10 全部按推荐执行，迁移窗口暂定 90 天，上周排行不冻结）。本机已有 nvm 的 Node v24.22.0，开发和测试用它，不改默认 Node。

---

## 0. 现状核实（对照代码，2026-11-30）

需求第 0 节逐条核对。✅ 一致；⚠️ 有出入或需求没写到、会影响设计。

| # | 需求原文要点 | 结论 | 代码依据 / 差异 |
|---|---|---|---|
| 0.1 | Vite + TS strict + Svelte 5 + idb + vite-plugin-pwa | ✅ | `package.json`、`vite.config.ts` |
| 0.2 | `base` 默认 `/kids-typing/`，Playwright 写死 | ✅ | `vite.config.ts:9`，`playwright.config.ts:7,9`。另：GitHub workflow 每次 push main 都用 `BASE=/<仓库名>/` 构建并发布（`.github/workflows/deploy.yml`）——"旧站保留为搬家页、workflow 不得覆盖"需要改这个触发条件 |
| 0.3 | IndexedDB 单库 `kids-typing`，五个 store 及主键 | ✅ | `src/store/db.ts:7,104-111` |
| 0.4 | 启动读全部档案；Profile 字段 | ✅ | `state.svelte.ts:82`；`db.ts:10-34`。刷新后**不记**上次选的成员，路由默认 `profiles`（`state.svelte.ts:65`） |
| 0.5 | 进步页数据来源 progress / keyStats / sessions | ✅ | `Progress.svelte:14,58-62,77` |
| 0.6 | `reload()` 只加载本周一往前 7 天 | ✅，且比需求说的更严重 | `state.svelte.ts:204`。进步页的"双周对比"上一窗口是 `now-28d ~ now-14d`（`Progress.svelte:54`），在这个窗口里**永远拿不全**，prevAcc 基本恒为 null 或偏差 |
| 0.7 | 家长周报加载全部 sessions | ✅ | `Parent.svelte:52` |
| 0.8 | `isPractice`/`played`：游戏不算练习 | ✅，补充 | 两处各写一份（`goal.ts:27`，`stats.ts:13`），条件都是 `kind !== 'game' && durationMs > 0`，**不排除 U0、不看 30 秒** |
| 0.9 | `avgAccuracy` 按课次平均 | ✅，补充 | 只算 `kind === 'lesson'`，**加练不算**（`stats.ts:96`） |
| 0.10 | 速度显示 bestWpm，排除 U10 | ✅ | `Progress.svelte:63-65`（用 `l.ime` 判断） |
| 0.11 | `isCleared` 把待回炉算通关 | ✅ | `progress.ts:76-78` |
| 0.12 | `dayStart`/`weekStart` 用本地时区 | ✅，补充 | `dayStart` 在 `goal.ts:12` 和 `stats.ts:7` **重复实现两份**；`badges.ts:39-71` 也有一份本地时区的日/周计算；`Progress.svelte:47`、`Parent.svelte:66`、`Badges.svelte:27` 直接 `new Date().getDay()/getMonth()`。改 UTC+8 时这些都要改 |
| 0.13 | 游戏记录 `targetChars=得分, accuracy=1, wpm=0` | ✅，补充 | 另有 `firstTryCorrect = 得分`、`cpm = 得分/分钟`、`refId = 'rain:<mode>'`（`state.svelte.ts:388-403`） |
| 0.14 | 未完成课程 `targetChars` 仍是整课长度；`correctChars` 不入库 | ✅ | `session.ts:158,161`；`SessionRec` 无 `correctChars` |
| 0.15 | 暂停/隐藏写 `complete:false`，之后覆盖同一条 | ✅ | `Lesson.svelte:131-157,257`，`ImeLesson.svelte:46-70,122` |
| 0.16 | PIN：`salt:sha256(salt+pin)`，无锁定，`unlocked` 是页面变量 | ✅ | `repo.ts:231-249`，`Parent.svelte:19` |
| 0.17 | 选人页"新增"不要 PIN | ✅ | `Profiles.svelte:84` |
| 0.18 | 删除成员前自动下载全家备份 | ✅ | `Parent.svelte:179-181` 调 `exportAll()` |
| 0.19 | `sync.mjs` 只用 Node 自带模块，整份 JSON 按 rev | ✅ | `server/sync.mjs` |
| 0.20 | 合并：attempts 取大、keyStats 取 n 大 | ✅ | `sync.ts:57,154` |
| 0.21 | 同步时压缩 30 天前的游戏 / perKey | ✅ | `sync.ts:81-95` |
| 0.22 | IP 取 `x-forwarded-for` 第一段 | ✅ | `sync.mjs:127-129` |
| 0.23 | CORS 只放行 GitHub Pages 和 localhost | ✅ | `sync.mjs:24,35` |
| 0.24 | `deploy.sh`：`node:22-alpine` 浮动标签、256m、只拷 sync.mjs 和 Caddyfile、IP 证书 | ✅ | `deploy.sh:12,18`，`Caddyfile` |
| 0.25 | cron 每天 tar 数据目录 | ✅ | `deploy.sh:24` |
| 0.26 | 服务端测试用 Vitest，`npm test` 收集 | ✅ | `vite.config.ts:27` |
| 0.27 | 本机 Node v20.19.5 | ✅ | `node -v` |
| 0.28 | 硬约束沿用 dev-prompt | ✅ | `dev-prompt.md:9-12` |

**需求没写到、但影响设计的事实**（第 4、7 节的方案要据此修改，见 1.8、1.9）：

- **F1 keyStats 是 EMA，不能从 perKey 还原。** `updateKeyStat` 逐个观测按顺序更新 `emaErr/emaMs`，还累计 `confusions`（`adaptive.ts:19-31`）。`perKey` 只有每键的 `{n, err, medianMs}`，没有顺序和 `confusions`（`session.ts:147-169`）。需求 4.1"服务端用 engine 函数按每条记录累加 keyStats"，需要上传**逐个观测**（不是逐键时间回放，只是 `key/err/ms/confusions`）。
- **F2 keyStats 现在连未完成的课也在累加**：每次 `flush()` 都把新观测写进 keyStats（`state.svelte.ts:265-266`）。需求要求"只按已完成记录累加"，会和现在的离线显示略有出入。
- **F3 小考星级要用 `medianMs`，但它不入库。** `starsFor(unit, accuracy, quiz ? medianMs : undefined, …)`（`state.svelte.ts:306-312`），`SessionRec` 没有 `medianMs`。服务端要重算 progress，记录里必须带上 `medianMs`。
- **F4 perKey 的总数等于目标字符数，不是 `targetChars + extraErrors`。** 每个目标字符一次观测（`session.ts:11`），所以已完成课 `Σn = targetChars`、`Σerr = targetChars − firstTryCorrect`。需求 7.2 那条校验要改写。
- **F5 U8–U10 每次随机出题，课程长度不固定。** 键盘课在 `TEXT_MIN=60 ~ TEXT_MAX=120` 之间（`lessons.ts:114-116`），中文课按字数约 target。需求 7.2"targetChars 与课程长度一致"只适用于固定文本的课；随机课只能校验区间。
- **F6 中文课的 wpm/perKey 口径不同**：`ImeLesson` 传 `newObs: []`，不更新 keyStats；`wpm` 按汉字数/5 算，没有意义（因此进步页排除）。防刷速度自洽只对键盘课做，中文课改用 cpm 上限。
- **F7 每日目标现在是"完成 1 节课或练满 10 分钟"**（`goal.ts:33`，`design.md:92`），需求 4.2 写成"完成一节课"。按"保持不变"理解，保留现规则。
- **F8 `scripts/fonts.mjs` 只扫 `src/`**（`fonts.mjs:20`）。后台放在仓库根目录 `admin/` 就天然被排除，不用改脚本。

---

## 1. 需要拍板的决定

每项：推荐 / 理由 / 代价 / 备选。1.1–1.7 对应需求第 1 节；1.8–1.10 是核实代码时发现、需求没覆盖、也要你定的。

### 1.1 后端存储

- **推荐**：SQLite，用 Node 自带 `node:sqlite` 的 `DatabaseSync`，手写 SQL，不用 ORM。镜像锁 **`node:24.x.y-alpine`**（实施时取当时最新补丁版，并记录 digest）；`package.json` 加 `"engines": {"node": ">=24"}`，加 `.nvmrc`（`24`）。开 `journal_mode=WAL`、`busy_timeout=5000`、`foreign_keys=ON`。
- **理由**：零新依赖；单文件、`VACUUM INTO` 能做一致性备份；5000 家庭 / 50 万条的量 SQLite 绰绰有余。选 24 而不是 22：今天是 2026-11，Node 22 已进入维护期（2027-04 停止），24 是活跃 LTS，`node:sqlite` 不用加启动参数。
- **代价**：`DatabaseSync` 是同步的，Dashboard 大查询期间会阻塞上传——要实测 p95 和同期上传延迟（6.2 性能要求），超标再想办法（先加索引，再考虑把重查询挪到 `worker_threads`）。`node:sqlite` 在 24 上仍标为实验/候选稳定，启动会打一条 warning。本机要你升级到 24 才能跑服务端测试。
- **备选**：继续用"每家庭一份 JSON 文件"。不用升级 Node，但 Dashboard 聚合、跨家庭列表、分页排序都得全量读文件，50 万条记录不现实；不推荐。

### 1.2 服务端构建（前后端共用 engine）

- **推荐**：用已装的 Vite 做 SSR 构建：`vite build --ssr server/main.ts --outDir dist-server`，产出一个 `server.mjs`，`node:*` 内置模块保持外部引用。服务端源码用 TS 写（与 engine 同一套类型），`src/engine/*`、`src/content/lessons.ts`、`games.ts` 直接打包进去。`deploy.sh` 只拷 `dist-server/server.mjs`。
- **理由**：口径（进度、星级、熟练度、metrics、时区）只有一份代码；服务端测试仍用 Vitest 直接 import TS，不需要先构建。
- **代价**：多一份 Vite 构建配置（`vite.server.config.ts`，或在现有配置里按 `--mode server` 分支）；服务端代码出错时栈信息指向打包文件（开 sourcemap 解决）。engine 里现在没有 DOM 依赖，但 `content/lessons.ts` 等要确认不引用 Svelte/浏览器 API（实施时由 typecheck + 构建报错保证）。
- **备选**：Node 24 原生剥离 TS 类型，直接 `node server/main.ts` 运行源码。不用打包，但 engine 现有 import 都不带扩展名（如 `'./adaptive'`），Node ESM 不认，要改全部 import 并开 `allowImportingTsExtensions`，改动面大；容器里还得拷整棵 `src/`。

### 1.3 同源部署与域名

- **推荐**：买一个固定域名（如 `kids-typing.<你的域名>`），Caddy 同源托管孩子端 `/`、后台 `/admin/`、接口 `/api/`，旧接口 `/v1/*` 也指过去。登录态用 Cookie。新站 `BASE=/`，Playwright 的 baseURL 改成 `/`。GitHub Pages 旧站发最后一版"搬家页"后，workflow 改为只能手动触发（`workflow_dispatch`），之后 push main 不再覆盖它。
- **理由**：同源后不需要 CORS，Cookie 可用 `SameSite=Lax`，CSRF 只需校验 Origin；IndexedDB 按来源隔离，**域名不变就永远不用再搬家**。
- **代价**：域名每年约几十元，要你买并配 DNS（我不能操作）。
  - 如果用 IP：现有 Caddy 已能签 IP 短期证书，零成本；但换服务器 / 换 IP 就是换来源，所有设备本机数据（含未上传队列）都要再走一次迁移，Cookie 全部失效。
  - 只换路径（`/kids-typing/` → `/`）不换 IndexedDB；换协议、主机、端口才换。GitHub Pages（`yuhui0531.github.io`）到新域名一定是换来源，所以搬家流程（第 8 节）无论如何都要做一次。
- **备选**：先用 IP 上线，域名以后再说。代价就是上面那条"以后还要再搬一次家"。

### 1.4 本机模式

- **推荐**：保留"不登录也能练，数据只在本机"。登录以后才有家庭管理、跨设备、排行榜（本机模式有本机排行）、后台统计。入口：选人页底部"家长登录 / 注册家庭"。
- **理由**：不强迫注册账号，符合儿童数据最小化；离线优先的现有体验不变；回归面最小（现有本机代码路径保持）。
- **代价**：两套数据路径（本机库 vs 家庭库）要分别测；本机 PIN 和家庭 PIN 两套逻辑；以后若要下线本机模式还要再做迁移。
- **备选**：强制登录。代码路径单一，但首次使用门槛高，没网的设备无法开始练；不推荐。

### 1.5 本机数据隔离

- **推荐**：本机模式继续用 `kids-typing` 库。每个登录过的家庭用独立库 `kids-typing-f-<familyId>`，放档案、进度、记录、keyStats、待上传队列 `outbox`、下载游标和"上次选中的成员"。`openDb(name)` 增加库名参数，两类库同一套 schema（DB_VERSION 升到 2，新增 `outbox` store 和记录上的 `clientId/ver` 字段）。
  - 退出或换家庭：先 `flush()`，再 `abort` 进行中的请求、关闭当前库连接、清空 `app` 里全部内存状态，再打开新库。
  - 未上传的记录留在原家庭库里，等这个家庭再次登录时上传。
  - 迁移提示只列 `kids-typing`（本机模式）里的档案。
  - 家庭被删（410）时删除整个 `kids-typing-f-<id>` 库。
- **理由**：按库隔离，不可能因为漏写一个 `where familyId` 把 A 的数据显示给 B；删除家庭 = 删一个库，干净。
- **代价**：同一台设备登过的家庭越多，残留库越多（只在 410 或用户主动"退出并清除本机数据"时删）；`Repo`、`state` 要能在运行中换库。
- **备选**：单库加 `familyId` 字段过滤。改动小，但所有查询和索引都要加 familyId，任何一处遗漏就是越权泄露；退出时清理要逐 store 删除。不推荐。

### 1.6 删除策略（硬删除）

- **推荐**：完全按需求 1.6 执行：
  - 成员：家长（PIN）发起，硬删该成员全部业务数据，`deleted_members` 只留 `(familyId, memberId, deletedAt)`；之后上传该成员一律丢弃、返回 410（设备清本地该成员）；删除前**可选**导出该成员（新增"导出这一个人"），不再自动导出全家。
  - 家庭：家长需要 PIN 状态 + 登录密码 + 输入家庭名；管理员需要输入家庭名 + 原因。立即删除全部会话，设备下次请求收到 410 并删除本机这个家庭的库；账号名立即释放。`deleted_families` 只留 `(familyId, deletedAt)`。
  - 审计只记 id、时间、操作人、原因，不记昵称。
  - Dashboard 累计指标按"现存数据"算，删除后历史数字会变小，写进口径表。
  - 服务器备份保留 14 天；从备份恢复后，启动时自动重放 `deleted_members` / `deleted_families`（这两张表在恢复后的库里可能缺最近的行，所以另外把墓碑追加写一份 `tombstones.log` 文本文件，与备份分开保存，恢复后先重放它）。
- **理由**：儿童数据最小化；硬删除逻辑简单、可验证。
- **代价**：误删无法在线撤销，只能从 14 天内备份手工恢复整库（会连带回滚其他家庭的新数据，所以实际上基本不做）；所以家长端删除要两步确认。
- **备选**：软删除 30 天后再清理。可撤销，但要处处过滤 `deletedAt`、要定时任务，和"最小化"相悖。

### 1.7 时区

- **推荐**：新增 `src/engine/time.ts`，固定 UTC+8，不依赖设备和容器时区：
  ```ts
  export const TZ_OFFSET = 8 * 3600_000; export const DAY = 86400_000;
  export const dayIndex = (ts: number) => Math.floor((ts + TZ_OFFSET) / DAY);
  export const dayStart  = (ts: number) => dayIndex(ts) * DAY - TZ_OFFSET;
  export const weekStart = (ts: number) => dayStart(ts) - ((dayIndex(ts) + 3) % 7) * DAY; // 周一
  export const monthStart = (ts: number) => /* 用 UTC 字段算 ts+8h 所在月的 1 号，再减 8h */;
  export const weekday = (ts: number) => (dayIndex(ts) + 3) % 7; // 0=周一
  export const ymd = (ts: number) => /* 'YYYY-MM-DD'（UTC+8），给 URL / 接口参数用 */;
  ```
  （1970-01-01 是周四，所以 `(dayIndex + 3) % 7 = 0` 是周一。）`goal.ts`、`stats.ts`、`badges.ts`、`Parent.svelte`、`Progress.svelte`、`Badges.svelte` 全部改用它，删掉三份重复的 `dayStart`。查询区间一律 `[from, to)`。练习归属 `startedAt` 所在日，迟到上传按这个回填。
- **理由**：前端、服务端、后台同一个数字；容器默认 UTC，不统一的话排行榜周一会差 8 小时。
- **代价**：不在中国时区的设备，"今天"按北京时间算（如海外用户晚上练习会算到第二天）。需要测"设备时区不是上海"。
- **备选**：按设备本地时区，服务端接受客户端传 `tzOffset`。对海外用户更准，但同一家庭两台设备时区不同时，排行榜和 Dashboard 无法定义"本周"；不推荐。

### 1.8 keyStats 的服务端计算（补充，见 F1、F2）

- **推荐**：每条记录额外上传逐字符观测 `obs: [key, err(0/1), ms|null, confusions[]][]`（和 `perKey` 一起放在单独的 `record_keys` 表，列表和聚合都不读）。服务端在记录**第一次以 `complete=true` 被接受**时，用 engine 的 `applyObservations` 应用一次，并打"已应用"标记；未完成的记录不应用。客户端离线时照旧本地累加用于显示，下次下载时用服务端值覆盖。
- **理由**：只有这样服务端的 EMA 和 `confusions` 才与现有客户端算法一致；"一次已完成记录只应用一次"保证幂等。
- **代价**：每节课多上传约 2–4 KB；中途放弃的课的按键不再计入熟练度（和现在比，keyStats 会略慢一点变化）。这不是"逐键回放防作弊"（不校验时间序列），不违反"不做"清单。
- **备选**：服务端只用 `perKey` 聚合近似更新（`n` 相加，`emaErr` 用加权近似，`confusions` 丢失）。上传量小，但与客户端算法不一致，加练选弱键会漂移，且"常按成 X"提示失效。

### 1.9 记录上补字段（补充，见 F3–F6）

- **推荐**：上传的记录在现有 `SessionRec` 基础上增加 `clientId`（UUID）、`ver`（每次覆盖 +1）、`medianMs`（小考星级要用）。校验规则改写为：`perKey` 的 `Σn = 已打字符数`、`Σerr = Σn − firstTryCorrect`（已完成课 `Σn = targetChars`）；固定文本的课 `targetChars` 必须等于课程长度，随机出题的课（U8–U10）只校验 `[TEXT_MIN, TEXT_MAX]`/中文课字数区间；速度自洽只对键盘课做，中文课用 `cpm` 上限。
- **理由**：不加 `medianMs` 服务端就算不出小考星级；按需求原文校验会把所有正常记录判成异常。
- **代价**：需求 7.2 的两条要按此改写（步骤 2 同步修改 family-prompt 或在本文注明替代）。
- **备选**：小考星级信任客户端上传的 `stars`。字段少，但违反"客户端派生字段一律不信任"。

### 1.10 旧 GitHub Pages 站的处理（补充，见 0.2）

- **推荐**：在现有代码上加一个构建开关 `VITE_MOVED_TO=<新网址>`：有值时顶部显示"我们搬家了"横幅和两步操作说明，保留导出和"开启同步获取同步码"。用它发最后一版到 Pages，然后 workflow 的 `on.push` 删掉，只留 `workflow_dispatch`（CI 的 lint/typecheck/test/e2e 另起一个只跑检查不部署的 job）。
- **理由**：旧站代码和新站同一份，不用维护分支；之后 push 不会把新站构建覆盖到 Pages。
- **代价**：搬家页上的同步功能依赖旧 `/v1` 服务一直在线到迁移窗口结束。
- **备选**：单独留一个 `legacy` 分支给 Pages。互不影响，但修旧站 bug 要两边改。

---

## 2. ER 图（SQLite）

```mermaid
erDiagram
  families ||--o{ logins : has
  families ||--o{ members : has
  members ||--o{ records : has
  records ||--o| record_keys : "perKey + obs"
  members ||--o{ progress : has
  members ||--o{ key_stats : has
  families ||--o{ member_aliases : has
  families ||--o{ legacy_claims : claims
  admins ||--o{ admin_logins : has

  families { text id PK; text name; text account UK; text pw_hash; text pin_hash; text recovery_hash; text status "active|disabled"; int must_change_pw; int temp_pw_until; int created_at; int updated_at }
  logins { text token_hash PK; text family_id FK; int created_at; int expires_at; int pin_until }
  members { text id PK; text family_id FK; text nickname; text avatar; text settings_json; text games_json; text badges_json; int created_at "原始"; int joined_at "加入平台"; int edited_at; int updated_at }
  records { text member_id PK; text client_id PK; text family_id; int ver; text kind; text ref_id; int started_at; int duration_ms; int complete; int target_chars; int first_try_correct; int extra_errors; real accuracy; real cpm; real wpm; int median_ms; int max_combo; int suspicious; int applied; text legacy_key; int received_at; int updated_at }
  record_keys { text member_id PK; text client_id PK; text per_key_json; text obs_json }
  progress { text member_id PK; text lesson_id PK; int stars; real best_accuracy; real best_wpm; int attempts; int fail_streak; int provisional; int first_passed_at; int updated_at }
  key_stats { text member_id PK; text key PK; text stat_json; int updated_at }
  member_aliases { text family_id PK; text old_id PK; text member_id }
  legacy_claims { text code_hash PK; text family_id; int rev; int claimed_at; text result_json }
  admins { text id PK; text user UK; text pw_hash; int must_change_pw; int created_at }
  admin_logins { text token_hash PK; text admin_id FK; int expires_at }
  deleted_members { text family_id; text member_id PK; int deleted_at }
  deleted_families { text family_id PK; int deleted_at }
  limits { text scope PK; text key PK; int fails; int window_start; int locked_until }
  audit { int id PK; int at; text actor_type; text actor_id; text action; text target_type; text target_id; text reason }
```

- 索引：`members(family_id)`、`records(member_id, started_at)`、`records(started_at)`、`records(family_id, started_at)`、`families(created_at)`、`members(joined_at)`、`audit(at)`、`records(suspicious)`（部分索引 `WHERE suspicious=1`）。
- `updated_at` 用于增量下载游标（单调：写入时取 `max(now, 上次+1)`）。
- `limits` 落库，PIN"跨设备累计"重启也不清零；登录 IP 维度计数也放这里，定时清过期行。
- 记录的"有效练习"不建冗余列，查询时用与 `metrics.ts` 同义的 SQL 片段（步骤 2 给出并用同一组夹具测试两边一致）。

## 3. 接口清单（草稿，步骤 2 冻结）

通用：全部 JSON；状态改变的请求必须 `Content-Type: application/json` 且 Origin/Referer 同源（否则 403）；响应 `cache-control: no-store`；错误体 `{error: string}`。401 未登录 / 403 角色或 PIN 不对 / 404 不存在或跨家庭 / 409 冲突 / 410 已删除 / 429 限流。

### 3.1 家庭账户（Cookie `kt_f`，Path=/api）

| 方法 路径 | 请求 | 响应 |
|---|---|---|
| POST /api/auth/register | `{familyName, account, password}` | 201 `{family, recoveryCode}` + Cookie（会话已带 PIN 状态，用于下一步设 PIN、建第一个成员） |
| POST /api/auth/login | `{account, password}` | 200 `{family, mustChangePassword}` |
| POST /api/auth/logout | `{}` | 204 |
| GET /api/me | — | `{family:{id,name,account}, pinSet, pinUntil}` |
| POST /api/auth/password | `{old, new}` | 204，其他会话作废，当前会话轮换 |
| POST /api/auth/recover | `{account, recoveryCode, newPassword}` | 204，全部会话作废，恢复码作废并返回新码 `{recoveryCode}` |
| POST /api/recovery-code | `{}`（PIN） | `{recoveryCode}` |
| PUT /api/pin | `{pin, password?}` | 204。首次设置不需要密码；重置需要 `password` |
| POST /api/pin/verify | `{pin}` | `{pinUntil}`；错 5 次 429 + `lockedUntil` |
| DELETE /api/family | `{password, confirmName}`（PIN） | 204 |

### 3.2 成员与数据

| 方法 路径 | 请求 | 响应 |
|---|---|---|
| POST /api/members | `{id?, nickname?, avatar}`（PIN） | 201 member；超过 8 人 409 |
| PATCH /api/members/:id | `{nickname?, avatar?, settings?, editedAt}`（PIN） | member |
| PATCH /api/members/:id/sound | `{sound, editedAt}`（不要 PIN） | 204 |
| DELETE /api/members/:id | `{}`（PIN） | 204 |
| GET /api/members/:id/export | （PIN） | 该成员的导出 JSON |
| POST /api/sync | `{records:[Rec+clientId+ver+medianMs+obs], members:[{id, games, badges, editedAt}]}`，最多 50 条 | `{accepted:[{memberId,clientId,ver}], dropped:[{clientId,reason}], gone:[memberId], remap:{old:new}}` |
| GET /api/pull?since=<cursor> | — | `{members, progress, keyStats, records(无 perKey/obs), deleted:[memberId], cursor}` |
| GET /api/leaderboard?week=YYYY-MM-DD | 只允许最近 8 周 | `{weekStart, speed:[Row], accuracy:[Row]}`，Row 见第 6 节 |
| POST /api/migrate/import | `{doc, pick:[profileId]}`（PIN） | `{members, remap, imported}`，整批事务 |
| POST /api/migrate/sync-code | `{code, pick?}`（PIN） | 同上；已被别家认领 409；本家重试返回原结果 |

### 3.3 管理后台（Cookie `kt_a`，Path=/api/admin）

| 方法 路径 | 说明 |
|---|---|
| POST /api/admin/login · /logout · /password；GET /api/admin/me | 首次登录（must_change_pw）时除 password、logout、me 外一律 403 |
| GET /api/admin/dashboard?from&to | 全部指标卡 + 图表序列，`asOf` 数据截至时间 |
| GET /api/admin/drill?metric&from&to&page&sort | 下钻列表 `{total, sum?, rows}` |
| GET /api/admin/families?q&status&sort&page；GET /api/admin/families/:id | 列表 / 详情 |
| POST /api/admin/families/:id/disable · /enable | 禁用作废全部会话 |
| POST /api/admin/families/:id/reset-password `{reason}` | `{tempPassword}` 只返回一次，24h |
| DELETE /api/admin/families/:id `{confirmName, reason}` | — |
| GET /api/admin/members?family&q&active&page；GET /api/admin/members/:id | 详情返回与 `/api/pull` 同形状（单成员），供共享展示组件 |
| GET /api/admin/records?family&member&kind&from&to&suspicious&page；GET /api/admin/records/:member/:client | 详情才带 perKey |
| GET /api/admin/audit?action&from&to&page | 只读 |

### 3.4 旧接口

`GET /v1/data`、`GET /v1/health`：迁移窗口内只读（PUT 返回 410"已搬家"）。已认领的码 GET 也返回 410。单独限流（每 IP 每分钟 20 次）。

## 4. 权限矩阵

| 接口组 | 匿名 | 家庭会话 | 家庭会话 + PIN(10 分钟) | 管理员（必须改密码时） | 管理员 |
|---|---|---|---|---|---|
| register / login / recover | ✅ | ✅ | ✅ | — | — |
| logout / me / password | 401 | ✅ | ✅ | — | — |
| pin verify / PUT pin（首次） | 401 | ✅ | ✅ | — | — |
| sync / pull / leaderboard / 成员 sound | 401 | ✅ | ✅ | — | — |
| 成员增删改、家长设置、export、migrate、recovery-code、DELETE family | 401 | 403 | ✅ | — | — |
| /api/admin/login | ✅ | ✅ | ✅ | ✅ | ✅ |
| /api/admin/password · logout · me | 401 | 401 | 401 | ✅ | ✅ |
| /api/admin/* 其余 | 401 | 401 | 401 | 403 | ✅ |

- 家庭接口的 `familyId` 一律取自会话；路径里的 `memberId` 不属于本家庭 → 404。
- 家庭会话每次请求检查家庭状态：禁用 → 401 并清 Cookie；已删除 → 410。
- 管理员和家庭会话互不通用：带家庭 Cookie 访问 `/api/admin/*` 得 401。

## 5. 共享数字表（`src/engine/metrics.ts`）

函数签名（草稿）：
```ts
isEffective(r): boolean          // kind∈{lesson,drill} && !U0 && targetChars>0 && (complete || durationMs>=30000)
isSample(r): boolean             // isEffective && complete && !U0（排行和学习效果另排除 suspicious）
accuracy(rs): number | null      // ΣfirstTryCorrect / ΣtargetChars，样本为空 → null
wpm(rs): number | null           // Σ(wpm×targetChars)/ΣtargetChars，排除 U10
imeCpm(rs): number | null        // 中文课 Σ(cpm×targetChars)/ΣtargetChars（字/分钟）
errorKeys(r): number             // targetChars − firstTryCorrect + extraErrors（只已完成）
unitCleared(unit, progress): boolean  // 非引导、非小考课都 stars≥1（不含待回炉）
activeDays(rs, from, to): Set<number> // dayIndex 集合
practiceTotals(rs) / gameTotals(rs)   // {count, ms}
```

| 数字 | 出现位置 | 时间窗口 | 过滤 | 加权 | 函数 |
|---|---|---|---|---|---|
| 准确率 | 进步页、家长周报、家庭概览、后台成员详情、排行榜、Dashboard | 进步页/周报：近 14 天 vs 前 14 天；排行：本周；Dashboard：所选区间 | isSample，非 suspicious | 按字符 | `accuracy` |
| 速度 WPM | 进步页、家庭概览、排行榜、Dashboard | 本周 / 所选区间 | isSample，非 U10，非 suspicious | 按字符 | `wpm` |
| 最快速度 | 进步页 | 累计 | 非引导、非中文课 | — | `max(progress.bestWpm)`，**改名"最好成绩速度"**，与"速度"区分 |
| 练习次数 / 时长 | 进步页、周报、概览、排行榜副标题、Dashboard | 各页窗口 | isEffective | 求和 | `practiceTotals` |
| 游戏局数 / 时长 | 进步页时间分配、Dashboard | 同上 | kind=game | 求和 | `gameTotals` |
| 活跃日 / 本周练了 N 天 | 进步页、周报、Dashboard 活跃成员 | 自然日 UTC+8 | isEffective | — | `activeDays` |
| 每日目标 | 地图、进步页 | 今天 | **保持现规则**：完成 1 节 lesson 或练习满 10 分钟（练习=非游戏） | — | `goal.today`（不改名，口径表注明它不是"练习时长"） |
| 通关数 | 进步页、周报、概览、后台成员列表"课程进度" | 累计 | 非引导课，含待回炉 | — | `isCleared` 改名 `isOpened`，显示"已打通 N 课"，与"单元达标"区分 |
| 单元达标 | Dashboard、概览 | 截至期末 | `unitCleared`（不含待回炉） | — | `unitCleared` |
| 星星总数 | 进步页 | 累计 | 非引导 | 求和 | `progress.stars` |
| 错键数 | 后台记录详情、进步页 | 单条 / 区间 | 已完成；无 perKey 的旧记录显示"旧版没有保存" | 求和 | `errorKeys` |

- 没样本显示"—"。
- 现有 `avgAccuracy`（按课次平均、只算 lesson）、`played`/`isPractice`（不看 30 秒、不排除 U0）删除，改用上表函数；进步页、周报一起改。
- Dashboard 累计指标按现存数据计算，删除后会变小。

## 6. 排行榜规则

- 范围：本家庭全部成员；记录排除 `suspicious`。
- 周期：`[weekStart(t), weekStart(t)+7d)`，UTC+8。接口 `week` 参数只接受最近 8 周的周一（含本周），其他 400。
- 实时计算，不存快照。"上周冠军" = 对上周区间同样计算的结果（迟到上传会按 startedAt 回填，所以上周结果在周一早上仍可能因为离线设备补传而变化；不做冻结。若要冻结，加一张 8 周快照表——需求没要求，不做）。
- 上榜门槛：本周 `isSample` 次数 ≥ 3 且 ΣtargetChars ≥ 300。速度榜还要求非 U10 样本满足同样门槛（只练中文课的不上速度榜）。
- 没达到：返回 `need: N`（还差几节课；字符数不够时按平均每节课字符数折算，至少 1），显示"再练 N 节课就能上榜"。
- 并列：值四舍五入到显示精度（WPM 整数、准确率整数百分比）后相同则名次相同（1,1,3）。
- Row：`{memberId, nickname, avatar, value|null, rank|null, count, need|null}`。
- 本机模式：同一函数 `leaderboard(records, members, weekStart)` 放在 `src/engine/metrics.ts`，服务端和本机共用。
- 文案：只用"冠军 / 第 2 名 / 第 3 名 / 继续加油"等，不出现"最后"。

## 7. 防刷校验规则（服务端接受每条记录时）

拒绝（`dropped`，不入库）：
1. `memberId` 不属于本家庭：属于已删除成员 → `gone`；属于别的家庭或未知 → 分配新 id（`remap`）后再校验（仅迁移导入路径；普通 sync 中未知成员直接 dropped）。
2. `kind` 非法、`refId` 不是存在的课程 id / `rain:<游戏 id>`、kind 与 refId 不匹配。
3. 数值非有限或越界：`0 ≤ firstTryCorrect ≤ targetChars ≤ 2000`、`0 ≤ durationMs ≤ 3h`、`0 ≤ extraErrors ≤ 10000`、`wpm,cpm ≥ 0`。
4. `startedAt > now + 5min` 或 `< member.created_at − 1 天`（迁移来的成员用原 createdAt）。
5. `|accuracy − firstTryCorrect/targetChars| > 0.01`（targetChars>0 时）。
6. 已完成的固定文本课 `targetChars ≠ 课程长度`；随机课不在区间内（见 1.9）。
7. 版本不比已存的高（幂等：同 ver 视为成功，返回 accepted）。
8. 每成员每小时 > 60 条：整批 429。

保留但标 `suspicious=1`（不进排行、学习效果、Dashboard 学习效果，但计入次数和时长）：
- 同一成员不同局的活跃区间超出重叠容差。出海活动和雨类的旧记录以开始时间与累计用时估算，缺少输入记录的旧邮局汇总不用于判定重叠。
- 键盘课已完成：`|wpm − (targetChars/5)/(durationMs/60000)| / 该值 > 10%`。
- `wpm > 150`，或 `durationMs < targetChars × 40ms`。
- 中文课 `cpm > 200`（字/分钟，初值，实测后调）。
- perKey：`Σn ≠ 已打字符数` 或 `Σerr ≠ Σn − firstTryCorrect`（见 F4）。
- 游戏：`得分/分钟` 超过该游戏理论上限（每个玩法在 `games.ts` 里加 `maxScorePerMin` 常量）。

- 审计：后台家庭列表加"可疑记录数"列和筛选。
- 邮局按开局时的通关档位和分段输入重放确认海星币。旧封面可以从第一键记录输入，已开练且缺少输入证据的旧草稿仍可续写、投递并同步练习统计。
- **已知上限**：家庭共用会话，重放可校验输入和成绩是否一致，无法证明按键由真人完成。

## 8. 页面流程

**孩子端（登录模式）**
1. 打开 → 有家庭会话：记得上次成员且还在 → 地图；否则选人页。无会话：本机模式选人页（底部"家长登录 / 注册家庭"）。
2. 注册：家庭名 + 账号 + 密码 → 设 4 位 PIN → 新增第一个成员（头像 + 可选昵称）→ 显示恢复码（"请抄下来"，确认已抄）→ 若本机有旧档案，弹迁移预览 → 地图。
3. 选人页：点头像开始；"新增"先要 PIN；入口"家长区"。
4. 地图 / 练习页顶栏：当前成员头像（+昵称），点一下 → `flush()` → 选人页。地图加"本周排行"。
5. 结算 → 写本库（记录 + outbox 同一事务）→ 回地图时上传、拉取。
6. 家长区（要 PIN）：周报卡片（每人本周时长、天数、WPM、课程进度，点进只读进步页）→ 成员管理（增、改昵称头像、删、导出一人、排行开关、练习设置）→ 账户（改密码、重新生成恢复码、PIN 重置、删除家庭、退出）→ 迁移（本机档案、同步码）。离线时只读。
7. 登录页：账号密码；"忘记密码"→ 恢复码重置；文案写明"恢复码也丢了请联系管理员"。

**后台 `/admin/`**：登录 → （必须改密码）改密码页 → Dashboard（范围选择、指标卡可点下钻、图表）→ 家庭 / 成员 / 练习记录 / 操作日志 / 账户设置。列表筛选同步到 URL。

## 9. 迁移和切换方案

1. **上线新站**（新域名 `/`），旧 `/v1` 服务和数据目录由新容器只读挂载为 `LEGACY_SYNC_DIR`，同一 Caddy 把 `/v1/*` 路由给新服务。
2. **旧站发搬家版**（1.10），之后 Pages 不再自动更新。
3. **家长操作两步**（写进 README 和搬家页）：旧网址"开启同步"拿到同步码 → 新网址注册/登录 → 家长区输入同步码。
4. **同步码认领**：`sha256(code)` 定位文件；在同一进程里对该码串行（与 `/v1` 写入共用一把按码的串行锁；新服务接管 `/v1` 后旧服务停写，所以只需进程内锁），事务里插入 `legacy_claims(code_hash, family_id, rev, result_json)`；主键冲突 → 若同一家庭返回原结果，否则 409。认领后 `/v1` 对该码返回 410。
5. **合并导入**（本机档案、同步码、导入文件共用）：
   - 预览"这台设备上有 N 个孩子的记录"，可勾选；成员总数会超过 8 时必须先减选。
   - 不调用 `importAll()`。服务端一个事务：建成员（`joined_at=now`，保留原 `createdAt`）、写 `member_aliases(old→new)`、记录按旧四元组 `profileId|startedAt|kind|refId` 去重（存 `legacy_key`）、每条迁移记录分配 `clientId=uuid`、`applied=1`（不重放到 progress/keyStats），progress/keyStats 以快照为起点写入，`deletedProfiles` 里的 id 写进 `deleted_members`。任一失败整体回滚。
   - 客户端收到 remap 后在本家庭库写入同样数据，本机库 `kids-typing` 保持不动（可再次导入，靠去重幂等）。
6. **迁移窗口**：暂定上线后 90 天（你定）。窗口结束前不删旧数据。

## 10. 分阶段计划

| 阶段 | 内容 | 可演示结果 | 测试 |
|---|---|---|---|
| A1 | Node 24 前置（你升级）；`vite.server.config.ts`、`server/main.ts`、SQLite schema 与迁移、HTTP 路由、CSRF/Origin、no-store、可信 IP、限流表、会话、管理员初始化 | `curl` 注册/登录/退出；无 env 不建管理员；重启不覆盖 | Vitest：会话、限流、CSRF、admin 初始化、构建产物能启动 |
| A2 | 家庭、PIN、恢复码、改密码、成员 CRUD、删除家庭/成员、审计 | 接口完成验收 1、2、4、9 的接口部分 | 越权全接口 404 表驱动测试；PIN 403；锁定 |
| A3 | `time.ts`、`metrics.ts` 冻结并替换前端旧口径（先做，B1 依赖）；本机多库、outbox、sync/pull、服务端 progress/keyStats 应用、基本校验（第 7 节拒绝类） | 两个浏览器上下文两台设备各练一节，attempts 和 keyStats 正确累加；换家庭数据隔离 | engine 单测（跨周、跨月、29999/30000ms）；Playwright 多上下文 |
| A4 | 合并导入、同步码认领、`/v1` 只读、搬家页开关 | ⏸ 用真实旧导出文件和真实同步码演示 | 并发认领、两家抢码、回滚 |
| B1 | Progress 拆为取数 + 展示组件；全历史；家长只读视角 | 进步页数字与旧版一致（除口径修正项） | 固定 5 周夹具一致性测试 |
| B2 | 家庭概览（增强现有周报卡片） | 点成员进只读进步页 | 同上夹具 |
| B3 | 排行榜（服务端 + 本机 + 地图入口） | 周一切换、门槛、并列 | engine 单测 + e2e |
| B4 | 可疑标记、频率限制、可疑数统计 | 伪造超速记录被标可疑 | 校验规则表驱动测试 |
| B5 | `admin/` 独立入口：登录、改密码、家庭/成员/记录/日志列表、禁用、重置、删除 | 验收 10、12 | e2e |
| B6 | Dashboard + 下钻 + 造数脚本 + 性能记录 | 验收 11，p95 记录 | 已知数据核对 |
| C | 部署脚本、Caddy、SW denylist、`VACUUM INTO` 备份与恢复演练（本地）、README、design.md 同步、`family-acceptance.md` | 验收 14、15（不上线，上线等你确认） | 全量回归 |

---

## 11. 审查意见与处理

实现过程中做过的审查和据此改动（服务端审查在实现阶段完成，前端审查和后台审查结果追加在下面）：

| 来源 | 意见 | 处理 |
|---|---|---|
| 服务端自审 + 子代理审查 | 旧 `/v1` 在迁移窗口内必须对没认领的码保持可写 | 改为只有已认领的码返回 410 |
| 同上 | 引导课 0-1（1 个字、0 毫秒）和日常加练被长度 / 速度校验误拒 | 长度范围按课型区分；输入法课和引导课不做速度校验 |
| 同上 | 删除家庭后 logins 被一起删，设备拿到 401 而不是 410，本机库清不掉 | logins 保留到会话过期，家庭已删返回 410 |
| 同上 | 临时密码可反复使用 | 登录一次后作废（`temp_until = 0`），`/me` 返回必须改密码 |
| 同上 | 不完整的新版本记录能覆盖完整记录 | 完整记录只接受完整的新版本 |
| 同上 | 重叠时间的记录直接丢弃会丢真实数据 | 改为标可疑（不进进度、不上榜），留 60 秒宽限 |
| 同上 | PIN 可在长期会话上被孩子抢先设置 | 设置 / 重设 PIN 都要登录密码 |
| 同上 | 删除顺序：先删库再写墓碑，中途崩溃会复活 | 先写 `tombstones.log` 再删，启动时重放 |
| 同上 | 认领记录里存了昵称 | 只存 id 映射和计数 |
| 浏览器走查 | 开发代理改写 Host，CSRF 把所有写请求判成跨站 | 代理 `changeOrigin: false` |
| 浏览器走查 | 服务端成员默认 `voice: true`，和本机默认不一致 | 改为 `false` |

和上面各节的差异：

- 3 节：`POST /api/migrate/sync-code` 增加 `preview`（先看再选）；请求头 `x-family-id` 不一致时返回 409（另一个标签页换了家庭）。
- 9 节：旧 IP 的 `/v1` 由新的 Caddy 单独一个站点块继续提供，只放行 `/v1`。
- 10 节：性能测量（B6）和 Playwright 多上下文 / 同源真实 API 的前端用例还没做，见 `family-acceptance.md`。
