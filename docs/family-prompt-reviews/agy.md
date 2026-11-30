### 严重

1. **[严重] 本机 Node 为 v20.19.5 无法运行 `node:sqlite`，且同步 API 会阻塞事件循环、`tar` 直接热备会损坏 SQLite**
   - **位置**：[family-prompt.md §1.1](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L17) + 本机实测 `node -v` 为 `v20.19.5`、[server/deploy.sh](file:///Users/ronny/VscodeProjects/kids-typing/server/deploy.sh#L17-L26)
   - **问题**：
     1. 提示词一边要求"新增任何依赖先问我"（§0），一边推荐 `node:sqlite`，但本机当前是 `v20.19.5`，编码 AI 通常无权升级宿主机 Node，会直接卡死在服务端单元测试阶段。
     2. `node:sqlite` 的 `DatabaseSync` 是同步阻塞 API，单进程内执行 100 万条记录的 Dashboard 聚合 SQL（百毫秒级）会阻塞所有家庭上传请求；且 Node 22 中该模块仍带 `ExperimentalWarning`（未核实服务器当前具体小版本是否为 22.13+）。
     3. [server/deploy.sh](file:///Users/ronny/VscodeProjects/kids-typing/server/deploy.sh#L25) 用 `tar czf` 直接打包 `/data` 目录，对运行中的 SQLite（尤其是 WAL 模式）直接拷贝极易生成损坏备份。
   - **具体修改建议**：将 §1.1 替换为：
     > 1. **后端存储**：改为 SQLite，不引入 ORM。前提：由我先把本机 Node 升级到 22.13+（若未升级则在方案阶段批准引入 `better-sqlite3`）。开启 WAL 模式，备份脚本从直接 `tar` 改为先用 SQLite 在线备份（`VACUUM INTO` 或 `backup` API）到临时文件再打包。Dashboard 聚合查询若实测会明显阻塞事件循环，再评估独立只读 Worker 或预聚合。

2. **[严重] `Progress.svelte` 实际只加载了近 1–2 周 sessions，与现状陈述及"多处数字完全一致"直接冲突**
   - **位置**：[family-prompt.md §0 第 9 行、§4 第 44 行、§8.5](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L9) + [src/ui/state.svelte.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/state.svelte.ts#L202-L210)、[src/ui/pages/Progress.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Progress.svelte#L46-L78)、[src/ui/pages/Parent.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Parent.svelte#L52)
   - **问题**：
     1. 现状写"`我的进步`……全部从 `sessions` 实时计算"不准确：星星、通关数、最快速度来自 `app.progress`（[Progress.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Progress.svelte#L61-L66)），热力图与手指统计来自 `app.keyStats`（[Progress.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Progress.svelte#L14-L18)）。
     2. 更严重的是 [state.svelte.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/state.svelte.ts#L204-L208) 的 `reload()` 只加载了 `since = weekStart(Date.now()) - 7 * 86400000`（最近 1–2 周）的 `sessions`，而 `Progress.svelte` 直接用它算"一共练了多久"（`totalMin`）、5 周练习日历、连续天数、前两周准确率对比（`prevAcc` 永远为空）；反观 [Parent.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Parent.svelte#L52) 加载的是全量 `listSessions(p.id)`。若不先修这个差异，§8.5 要求的"家庭概览、我的进步、后台成员详情、Dashboard 数字完全一致"必然失败。
   - **具体修改建议**：修正 §0 第 9 行，并补充前置修复要求：
     > - 统计：`我的进步`（`Progress.svelte`）已有 6 个汇总数字、键盘热力图、速度/准确率趋势、手指统计、课程进度、练习日历；家长区（`Parent.svelte`）已有本周周报。其中星星/通关/最快速度来自 `progress`，热力图/手指统计来自 `keyStats`，其余从 `sessions` 实时计算。注意：目前 `state.svelte.ts` `reload()` 仅加载了最近两周的 `sessions`，导致 `Progress.svelte` 的累计时长、5 周日历、连续天数和双周对比与 `Parent.svelte`（全量加载）口径不一致，本次需统一改为全量或由统一统计接口返回。

3. **[严重] "有效练习"推荐口径与游戏、引导课、中文课、短课及未完成记录全面冲突**
   - **位置**：[family-prompt.md §4 第 42 行、§5.2 第 61-62 行、§8.5](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L42) + [src/engine/stats.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/engine/stats.ts#L13)、[src/engine/stats.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/engine/stats.ts#L87-L96)、[src/engine/goal.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/engine/goal.ts#L26)、[src/engine/session.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/engine/session.ts#L158-L164)、[src/ui/state.svelte.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/state.svelte.ts#L270-L286)、[src/ui/state.svelte.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/state.svelte.ts#L388-L403)、[src/ui/pages/Progress.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Progress.svelte#L49-L66)
   - **问题**：
     1. **误把游戏算作有效练习**：`saveGame` 写入 `kind: 'game'`、`targetChars: score`、`accuracy: 1`、`wpm: 0`（[state.svelte.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/state.svelte.ts#L388-L403)）。按 `durationMs ≥ 30s && targetChars > 0`，超过 30 秒的游戏会被算进有效练习，违背现有 `kind !== 'game'` 口径，且会用 `wpm=0, accuracy=1` 污染学习效果均值。
     2. **误杀熟练孩子的完整短课**：60 字符课程熟练孩子 15–25 秒即可打完，`durationMs ≥ 30s` 会导致已完成通关的课不算有效练习。
     3. **未完成记录破坏字符加权准确率**：[session.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/engine/session.ts#L158-L164) 在中途退出时 `targetChars` 存的是整节课长度而非已打字符数，且 [state.svelte.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/state.svelte.ts#L270-L286) 丢弃了 `correctChars`；把未完成记录按 `targetChars` 加权会严重拉低准确率。
     4. **U0 引导课与 U10 中文课混淆**：现有代码在准确率和 WPM 统计中都排除 U0 引导课，且 WPM 排除 U10 中文输入法课（中文课用字/分钟，见 [Progress.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Progress.svelte#L95-L98)）。
     5. **加权方式与现有代码冲突**：现有 [stats.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/engine/stats.ts#L87-L96) 的 `avgAccuracy` 是按课次简单平均，而 §5.2 要求按字符数加权，两者不可能“完全一致”。
   - **具体修改建议**：将 §4 第 42 行替换为明确的分层口径：
     > - **统一口径**（写进代码和文档，Dashboard、家庭页、成员页统一使用）：
     >   - **有效练习**（用于活跃度、练习次数、练习时长）：`kind IN ('lesson', 'drill')` 且排除 U0 引导课，且（`complete = true` 或 `durationMs >= 30000`）且 `targetChars > 0`。游戏（`kind = 'game'`）不计入有效练习和活跃度，但在练习记录列表中可筛选查看。
     >   - **平均准确率**：只统计已完成的非引导课有效练习（`complete = true`），按字符数加权：`SUM(firstTryCorrect) / SUM(targetChars)`（同步替换 `stats.ts` 现有的按课次平均 `avgAccuracy`）。
     >   - **平均 WPM**：只统计已完成的非引导、非中文（非 U10 IME）课程/加练，按有效时长加权：`SUM(targetChars / 5) / SUM(durationMs / 60000)`（或在会话中补充保存 `correctChars`）。

4. **[严重] 同源部署下 `vite-plugin-pwa` 的 Service Worker 会劫持 `/admin/` 和 `/api/*`**
   - **位置**：[family-prompt.md §1.2、§5.3 第 80 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L18) + [vite.config.ts](file:///Users/ronny/VscodeProjects/kids-typing/vite.config.ts#L12-L27)
   - **问题**：[vite.config.ts](file:///Users/ronny/VscodeProjects/kids-typing/vite.config.ts#L26) 开启了 `VitePWA` 且 `workbox` 未设置 `navigateFallbackDenylist` 和后台资源排除规则。同源部署后：
     1. 浏览器访问 `/admin/` 或直接导航到 `/api/*` 时，孩子端 Service Worker 会触发默认 `navigateFallback` 返回孩子端 `index.html`，后台直接打不开。
     2. `globPatterns: ['**/*.{js,css,html,svg,woff2}']` 会把后台打包产物一并预缓存到孩子端浏览器。
   - **具体修改建议**：在 §1.2 中补充：
     > 同源部署时，必须配置孩子端 `vite-plugin-pwa` 的 `workbox`：`navigateFallbackDenylist: [/^\/api\//, /^\/admin(\/|$)/]`、`globIgnores: ['admin/**']`，且 `/api/*` 走 `NetworkOnly` 绝不进 SW 缓存；后台入口（`/admin/`）不注册孩子端 Service Worker。

5. **[严重] 服务端测试工具写错：`server/sync.test.mjs` 是 Vitest 用例而非 `node --test`，按提示词写会破坏 `npm test`**
   - **位置**：[family-prompt.md §8 第 100 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L100) + [server/sync.test.mjs](file:///Users/ronny/VscodeProjects/kids-typing/server/sync.test.mjs#L1)、[vite.config.ts](file:///Users/ronny/VscodeProjects/kids-typing/vite.config.ts#L29)、[package.json](file:///Users/ronny/VscodeProjects/kids-typing/package.json#L13)
   - **问题**：[server/sync.test.mjs](file:///Users/ronny/VscodeProjects/kids-typing/server/sync.test.mjs#L1) 实际导入的是 `vitest`（`import { ... } from 'vitest'`），且 [vite.config.ts](file:///Users/ronny/VscodeProjects/kids-typing/vite.config.ts#L29) 已将 `server/**/*.test.mjs` 纳入 `vitest run`。若按提示词用 `node:test` 写服务端测试并放进 `server/**/*.test.mjs`，执行 `npm test`（`vitest run`）会直接报错失败。
   - **具体修改建议**：将 §8 第 100 行中的“服务端用 `node --test` 写测试（参照 `server/sync.test.mjs`）”改为：
     > 服务端继续用 Vitest 写测试（参照 `server/sync.test.mjs`，纳入 `npm test` 一并运行；若改用 `node --test`，须从 `vite.config.ts` 的 `test.include` 中排除 `server/` 并单独接入 `npm test`）。

6. **[严重] 现有 IP 提取直接信任 `X-Forwarded-For` 第一项，登录防爆破与每 IP 限流可被客户端伪造 Header 直接绕过**
   - **位置**：[family-prompt.md §7 第 93 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L93) + [server/sync.mjs](file:///Users/ronny/VscodeProjects/kids-typing/server/sync.mjs#L124-L126)、[server/Caddyfile](file:///Users/ronny/VscodeProjects/kids-typing/server/Caddyfile#L16)
   - **问题**：[server/sync.mjs](file:///Users/ronny/VscodeProjects/kids-typing/server/sync.mjs#L124-L126) 取 `x-forwarded-for` 逗号分隔的第 0 项。Caddy 默认会把真实客户端 IP 追加到已有 `X-Forwarded-For` 末尾，攻击者只要每次请求伪造不同的 `X-Forwarded-For` 头部，就能彻底绕过“账号 + IP”登录锁、每分钟限流和每日注册限制。
   - **具体修改建议**：在 §7 第 93 行补充：
     > 注意修复现有 `server/sync.mjs` 取 `x-forwarded-for` 第一项可被客户端伪造的漏洞：在 Caddyfile 中强制覆盖可信头（`header_up X-Real-IP {remote_host}`），后端仅读取该可信头（直连测试时回退 `req.socket.remoteAddress`）；同时对登录/PIN 失败做**纯账号/纯家庭维度**与**账号+IP**双维度限流（防止多 IP 撞单个账号/PIN）。

7. **[严重] PIN 权限边界自相矛盾，且缺少服务端 PIN 授权校验机制**
   - **位置**：[family-prompt.md §3 第 33、36 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L33) + [src/ui/pages/Profiles.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Profiles.svelte#L84-L86)、[src/ui/pages/Parent.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Parent.svelte#L436-L453)
   - **问题**：
     1. §3 第 33 行说“新增、编辑、删除……沿用 `Profiles.svelte`”，但现有 [Profiles.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Profiles.svelte#L84-L86) 里“新增档案”完全无 PIN 门禁，且根本没有“编辑”和“删除”（删除在 [Parent.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Parent.svelte#L436-L453)，编辑功能目前不存在）。
     2. 这与 §3 第 36 行“进入家长区，以及在其中新增/删除成员、改密码、改设置时，都要验证家长 PIN”冲突。
     3. 提示词未规定服务端如何校验 PIN：若仅前端拦截而不做服务端校验（如校验 PIN 后在服务端会话记录短期 `parentUnlockedUntil` 或发放独立短期家长令牌），直接调用新增/删除成员、改设置接口即可绕过 PIN。
   - **具体修改建议**：修改 §3 第 33、36 行：
     > - 成员选择页沿用 `Profiles.svelte`（复用其头像组件和卡片样式），仅用于选择/切换成员；新增、编辑（昵称/头像）、删除成员统一收口在家长区（登录模式下，`Profiles.svelte` 不再放无 PIN 的“+ 新的小伙伴”按钮，或者点击时先触发家长 PIN 验证）。
     > - **PIN 门槛**：PIN 校验必须在服务端生效——验证成功后在当前家庭会话上写入短期家长解锁态（如 15 分钟，支持手动锁定），服务端对新增/编辑/删除成员、改家庭密码、改成员家长设置等写接口强制校验该解锁态，未解锁返回 403。

8. **[严重] 离线增量上传漏掉中途暂停覆写、`games/badges/settings` 同步、下行拉取及登出后的跨家庭数据隔离**
   - **位置**：[family-prompt.md §1.4、§6 第 84 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L20) + [src/store/db.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/store/db.ts#L10-L34)、[src/ui/pages/Lesson.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Lesson.svelte#L131-L158)、[src/ui/state.svelte.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/state.svelte.ts#L233-L236)、[src/ui/state.svelte.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/state.svelte.ts#L383-L387)、[src/store/sync.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/store/sync.ts#L137-L155)
   - **问题**：
     1. **中途保存覆写**：[Lesson.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Lesson.svelte#L131-L158) 在暂停/`pagehide` 时会写入 `complete: false` 的记录，完成结算时以**同一四元组**更新。服务端若按幂等键简单 `INSERT OR IGNORE`，最终完成成绩会被丢弃；必须按 `complete` 优先、`durationMs` 更大做 `UPSERT`。
     2. **遗漏 Profile 附加字段**：[db.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/store/db.ts#L17-L33) 中 `games`（游戏最好成绩）、`badges`（勋章）、`settings`（如练习页开关音效）都挂在 `Profile` 上，§1.4 只提了 `sessions / progress / keyStats`，离线破纪录/得勋章会丢失。
     3. **只写了上行没写下行**：多设备共用同一家庭账号时，何时从服务端拉取最新成员列表、进度、勋章、逐键统计，以及离线队列遇 404（成员已被另一台设备删除）如何丢弃而不死循环，均未定义。
     4. **退出登录数据串号风险**：本机 IndexedDB 目前没有 `familyId` 隔离。若 A 家庭退出后登录 B 家庭，未清理或隔离的本地缓存会被 §6 的“发现本机档案”逻辑误上传到 B 家庭，造成跨家庭隐私泄露。
   - **具体修改建议**：在 §1.4 补充：
     > - 增量上传需覆盖 `sessions`（同一四元组按 `complete` 优先、`durationMs` 更大做 UPSERT）、`progress`、`keyStats` 以及成员的 `games / badges / settings`（均按现有合并规则在服务端合并）；同时定义登录启动/联网/切回成员选择页时的**下行拉取**策略，离线队列收到 404/410（成员已删）时自动丢弃对应任务。
     > - 登录态本地缓存必须绑定 `familyId`（或退出登录时清空云端缓存、与本机模式分区存储），严禁退出 A 家庭后登录 B 家庭时触发数据误迁移。

9. **[严重] Dashboard 核心指标存在 4 处口径歧义与下钻不一致**
   - **位置**：[family-prompt.md §5.2 第 54-67 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L54-L67) + [src/engine/progress.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/engine/progress.ts#L54)、[src/engine/progress.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/engine/progress.ts#L76-L78)、[src/content/badges.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/content/badges.ts#L136-L148)
   - **问题**：
     1. **禁用家庭统计范围不统一**：仅“平均成员数”写了排除已禁用家庭，累计家庭数、活跃/非活跃家庭数、成员总数未写是否排除；若口径不一致，公式与列表下钻条数必不相等。
     2. **“非活跃家庭数 = 家庭总数 − 活跃家庭数”在历史时间范围下失真**：若筛选“上个月”，本月新注册的家庭也被算入累计“家庭总数”，会错误计为“上个月非活跃家庭”。
     3. **“各单元至少一星通关的成员数”歧义**：未明确是指该单元**任意 1 课 ≥1 星**，还是**全部非小考课均 ≥1 星**（对照 [badges.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/content/badges.ts#L144-L146) 的“小岛通关”口径），以及 U0 引导课和 `provisional`（待回炉，0 星但 `isCleared=true`）怎么算。
     4. **DAU / WAU / MAU 与顶部时间选择器的关系未说明**：是固定以“今天”为基准（不随时间范围变化），还是以所选时间范围结束日为基准。
   - **具体修改建议**：在 §5.2 表格下方补充口径说明：
     > - **禁用家庭口径**：所有活跃/非活跃/平均成员数均排除已禁用家庭；“累计家庭数”展示总数并注明其中已禁用数（或全部统一排除并在页面顶部明示），确保每张卡片下钻后的列表筛选条件与 SQL 完全一致。
     > - **非活跃家庭口径**：`非活跃家庭数 = 截至所选时间范围结束时已注册的启用家庭数 − 期间活跃家庭数`。
     > - **课程完成情况**：按 U1–U10 统计，定义与现有小岛通关一致（或明确写死：“该单元全部非小考课均获得 ≥1 星的成员数”，不含 U0 和待回炉）。
     > - **DAU / WAU / MAU**：以所选时间范围的**结束日期**所在自然日/自然周/自然月为基准（默认选今日/近 7 天/近 30 天时即为当前 DAU/WAU/MAU）。

---

### 重要

10. **[重要] 事实错误：现有家长 PIN 已经是加盐 SHA-256，并非“无盐 SHA-256”**
    - **位置**：[family-prompt.md §0 第 10 行、§3 第 36 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L10) + [src/store/repo.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/store/repo.ts#L231-L245)
    - **问题**：[repo.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/store/repo.ts#L231-L245) 实际已用 `crypto.randomUUID()` 生成随机盐并存 `${salt}:${sha256(salt + pin)}`。问题在于单轮 SHA-256 是快速哈希（1 万种 4 位组合毫秒级穷举），而非“无盐”。另外浏览器原生 Web Crypto 没有 `scrypt`，本机模式若换慢哈希只能用 `PBKDF2`。
    - **具体修改建议**：
      - §0 第 10 行改为：`家长 PIN：4 位数字，存在本机 meta.parentPinHash，格式为 salt:sha256(salt + pin)（repo.ts setPin/checkPin）。虽已加盐，但单轮 SHA-256 仍可被毫秒级离线穷举。`
      - §3 第 36 行末句改为：`本机模式下保留现有的本地 PIN（可选升级为 Web Crypto PBKDF2，并兼容校验旧格式哈希，本地防误触即可）。`

11. **[重要] “已登录直接进成员选择页”与“刷新后仍记住上次选的成员”内部直接矛盾**
    - **位置**：[family-prompt.md §2 第 29 行、§3 第 34 行、§8.3 第 104 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L29) + [src/ui/state.svelte.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/state.svelte.ts#L65)
    - **问题**：§2 第 29 行要求“已登录设备打开后直接进入成员选择页”，而 §3 第 34 行和 §8.3 要求“自动记住这台设备上次选的成员”、“刷新后仍记住上次选的成员”。两者对冷启动/刷新后的落地页定义冲突。
    - **具体修改建议**：明确二选一，例如将 §2 第 29 行与 §3 第 34 行统一为：
      > 已登录设备打开/刷新后，若本机记录的“上次选中的成员”仍存在，直接进入该成员的地图页（顶部头像可一键切回成员选择页）；若无记录或该成员已被删除，则进入成员选择页（都不再显示登录页）。

12. **[重要] `src/engine/stats.ts` 不能被 Node 后端直接共用，且全站日期工具均为本地时区而非 `Asia/Shanghai`**
    - **位置**：[family-prompt.md §1.6、§4 第 44 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L22) + [src/engine/stats.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/engine/stats.ts#L2-L11)、[src/engine/goal.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/engine/goal.ts#L12-L23)、[src/content/badges.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/content/badges.ts#L38-L42)、[src/ui/pages/Parent.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Parent.svelte#L66)、[tsconfig.json](file:///Users/ronny/VscodeProjects/kids-typing/tsconfig.json#L5)、[server/deploy.sh](file:///Users/ronny/VscodeProjects/kids-typing/server/deploy.sh#L18)
    - **问题**：
      1. 后端由 Docker 直接 `node /app/sync.mjs` 运行，无 TS 编译步；而 `src/engine/stats.ts` 是无扩展名 bundler 风格 TS（[tsconfig.json](file:///Users/ronny/VscodeProjects/kids-typing/tsconfig.json#L5)），Node 无法直接 import。
      2. 现有 [stats.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/engine/stats.ts#L7-L11)、[goal.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/engine/goal.ts#L12-L23)、[badges.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/content/badges.ts#L38-L42) 全用运行环境的本地时区（`setHours(0,0,0,0)`），而 Docker `node:22-alpine` 和 GitHub Actions `ubuntu-latest` 默认是 UTC，直接导致前后端和 CI 测试日期差 8 小时。
    - **具体修改建议**：
      - §1.6 补充：`同步改造前端 src/engine/goal.ts、stats.ts、content/badges.ts 和后端的日期工具函数，统一按固定 UTC+8（Asia/Shanghai，无夏令时）计算自然日/周/月，不依赖运行机器时区。`
      - §4 第 44 行改为：`登录模式下，家庭概览、成员进步页和后台成员详情统一读取后端同一套统计接口（或将共享统计公式抽为纯 JS 模块供前端打包和后端直接运行，并用同一组跨端一致性测试覆盖）。`

13. **[重要] 后台代码若放进 `src/` 会被 `scripts/fonts.mjs` 扫入孩子端字体，且 `Progress.svelte` 与全局状态和卡通 CSS 强耦合**
    - **位置**：[family-prompt.md §5.3 第 75、80 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L75) + [scripts/fonts.mjs](file:///Users/ronny/VscodeProjects/kids-typing/scripts/fonts.mjs#L19-L28)、[package.json](file:///Users/ronny/VscodeProjects/kids-typing/package.json#L13)、[src/ui/pages/Progress.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Progress.svelte#L9)
    - **问题**：
      1. [scripts/fonts.mjs](file:///Users/ronny/VscodeProjects/kids-typing/scripts/fonts.mjs#L20-L26) 会扫描 `src/` 下所有 `.svelte/.ts` 的中文字符并检查 `src/fonts.css`，若管理后台放进 `src/` 且不排除，要么 `npm test` 报错，要么把后台大量管理文案字形塞进孩子端站酷快乐体子集。
      2. [Progress.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Progress.svelte#L14-L78) 直接读写全局单例 `app` 并依赖全局卡通样式类名（`cap`、`pcard2`、`pbadge`），既不能直接给后台“无卡通样式”复用，也不能给家长区直接查看其他成员（会污染 `app.profile`）。
    - **具体修改建议**：在 §5.3 第 75、80 行补充：
      > 先将 `Progress.svelte` 拆为无全局状态依赖的纯展示组件（通过 props 传入统计数据与 `theme` 或仅复用其统计计算和 SVG 子图组件），供孩子端、家长视角和后台成员详情复用；后台源码放在独立目录（或更新 `scripts/fonts.mjs` 排除 `src/admin/`），确保不会污染孩子端 `src/fonts.css` 字体子集。

14. **[重要] 迁移方案遗漏 4 个关键边界：超 8 成员上限、旧同步码读取与部署覆盖、重复上传/同名冲突、导入备份语义**
    - **位置**：[family-prompt.md §3 第 37 行、§6 第 84-87 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L84-L87) + [src/store/repo.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/store/repo.ts#L38)、[src/store/repo.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/store/repo.ts#L161-L172)、[src/ui/pages/Parent.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Parent.svelte#L167-L182)、[server/deploy.sh](file:///Users/ronny/VscodeProjects/kids-typing/server/deploy.sh#L15-L22)
    - **问题**：
      1. 本机档案数 + 云端已有成员数 > 8（§3 上限）时如何处理未说明。
      2. [server/deploy.sh](file:///Users/ronny/VscodeProjects/kids-typing/server/deploy.sh#L15) 部署时会 `docker rm -f kt-sync kt-caddy` 覆盖旧容器；“迁移完成前不删旧同步服务”与“新服务导入旧同步码 JSON”的共存架构（新后端只读挂载旧 `/opt/kids-typing-sync/data` 目录，还是双容器共存于不同路径）未说明。
      3. 旧同步码导入缺少防撞码限流与“同一同步码已被迁移”的提示。
      4. [Parent.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Parent.svelte#L167-L172) 的导入备份会 `clear()` 整库替换；在登录新网址导入旧备份时，若不改为合并上传，会覆盖本地待同步状态；且成员硬删除前是否还执行 [Parent.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Parent.svelte#L181) 的自动导出备份，以及备份被再次导入后的处理未说明。
    - **具体修改建议**：在 §6 补充：
      > - 迁移合并若超出单家庭 8 人上限，让家长勾选要导入的成员（最多补足到 8 人），或拒绝并明确提示先删减。
      > - 新服务端以只读方式挂载旧同步数据目录（如 `LEGACY_SYNC_DIR`），提供带 IP 限流的 `POST /api/migrate/sync-code` 接口按旧规则 `sha256(code).json` 读取并幂等导入，同时保留原 `/v1/data` 只读或旧同步服务直至迁移窗口结束。
      > - 登录状态下“导入备份文件”改为解析校验后走增量合并上传，绝不覆盖云端其他成员数据；硬删除成员前可继续下载一份本地 JSON 备份，若后续重新导入该成员，视为新建成员分配新 ID。

15. **[重要] 同源部署切换未说明对 `VITE_BASE`、GitHub Pages workflow、裸 IP 风险和 Playwright 配置的影响**
    - **位置**：[family-prompt.md §0 第 7、11 行、§1.2](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L7) + [vite.config.ts](file:///Users/ronny/VscodeProjects/kids-typing/vite.config.ts#L9)、[.github/workflows/deploy.yml](file:///Users/ronny/VscodeProjects/kids-typing/.github/workflows/deploy.yml#L36-L51)、[playwright.config.ts](file:///Users/ronny/VscodeProjects/kids-typing/playwright.config.ts#L7-L10)、[src/store/sync.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/store/sync.ts#L8)、[server/Caddyfile](file:///Users/ronny/VscodeProjects/kids-typing/server/Caddyfile#L1-L17)
    - **问题**：
      1. 当前 [vite.config.ts](file:///Users/ronny/VscodeProjects/kids-typing/vite.config.ts#L9) 默认 `base: '/kids-typing/'`，[playwright.config.ts](file:///Users/ronny/VscodeProjects/kids-typing/playwright.config.ts#L7) 写死 `/kids-typing/`，[.github/workflows/deploy.yml](file:///Users/ronny/VscodeProjects/kids-typing/.github/workflows/deploy.yml#L36-L51) 每次 push `main` 仍会部署到 GitHub Pages。切到服务器同源托管后，`base` 是否改为 `/`、GitHub Pages 是停用还是保留为“旧版导出迁移页”，未交代。
      2. 若继续用无域名裸 IP（目前硬编码在 [sync.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/store/sync.ts#L8)）托管前端，一旦将来换服务器 IP，**全部用户的浏览器来源变化会导致 PWA 与本机 IndexedDB 不可见**（见 [docs/design.md](file:///Users/ronny/VscodeProjects/kids-typing/docs/design.md#L271)），且 Let's Encrypt IP 证书仅 6 天有效期，续签容错极低。
    - **具体修改建议**：在 §1.2 明确要求方案回答三件事：
      > 方案里需明确：(a) 强烈建议绑定固定域名（说明裸 IP 换机导致 PWA/IndexedDB 失效及 6 天证书续签风险）；(b) 新部署的 `BASE` 路径（推荐根路径 `/` + `/admin/` + `/api/`）以及对 `playwright.config.ts` 的调整；(c) 现有 `.github/workflows/deploy.yml` 与 GitHub Pages 的处置方式（如在旧站保留导出备份入口并提示迁移）。

16. **[重要] 安全细节存在 4 处缺口：改密/重置未作废会话、初始 PIN 与忘记 PIN、CSRF 缺 Origin、家庭 Cookie 调管理接口状态码**
    - **位置**：[family-prompt.md §2 第 27-28 行、§3 第 36 行、§5.1 第 50 行、§5.3 第 74 行、§7 第 94-95 行、§8.6 第 107 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L27)
    - **问题**：
      1. **修改密码 / 管理员重置密码未要求作废旧会话**：仅“禁用家庭”写了作废所有会话，但重置密码或修改密码若不作废其他设备的 30 天长会话，已泄露设备仍可长期操作。
      2. **未定义“首次设 PIN”与“忘记 PIN”**：新家庭注册后没有 PIN，首次创建孩子需不需要 PIN、首次设置 PIN 是否需验证家庭登录密码、家长忘记 PIN 后能否用家庭登录密码重置，均缺失。
      3. **CSRF 校验 `Origin` 边界不严**：同源请求若缺失 `Origin` 头（部分隐私设置或非浏览器客户端）是放行还是拒绝未说明；只做“校验 `Origin`”不够明确。
      4. **状态码逻辑微冲突**：§5.1 说家庭与管理员用不同 Cookie，§8.6 又要求“家庭会话访问 `/api/admin/*` 返回 403”。对 `/api/admin/*` 而言，无有效管理员 Cookie 统一返回 401 更合理（避免管理后台鉴权去解析家庭 Cookie），仅已登录管理员未改初始密码时返回 403。
    - **具体修改建议**：
      - §2 & §5.3 补充：`修改密码时作废该家庭除当前会话外的全部会话；管理员重置家庭密码时作废该家庭的全部会话。家长忘记 PIN 时，可在家长区通过输入家庭登录密码重置 PIN。`
      - §7 第 95 行改为：`有 Cookie 的状态变更请求（POST/PUT/PATCH/DELETE）统一要求 Content-Type: application/json，并严格校验 Origin（缺失 Origin 时退而校验同源 Referer，两者均缺失或非同源直接拒绝 403）。`
      - §8.6 中“家庭会话访问 `/api/admin/*` 返回 403”改为“返回 401（或明确约定检测到仅含家庭 Cookie 时返回 403）”。

17. **[重要] 练习页目前无成员头像/昵称展示，且练习中一键切换成员缺少进度保存与未起名兼容**
    - **位置**：[family-prompt.md §3 第 35 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L35) + [src/ui/components/StatsBar.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/components/StatsBar.svelte#L28-L38)、[src/ui/pages/Lesson.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Lesson.svelte#L267-L288)、[src/ui/pages/ImeLesson.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/ImeLesson.svelte#L46-L80)、[src/ui/pages/Profiles.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Profiles.svelte#L56)
    - **问题**：目前只有 [Map.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Map.svelte#L56-L58) 显示成员头像昵称，[StatsBar.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/components/StatsBar.svelte#L28-L38)（被 `Lesson.svelte` 和 `ImeLesson.svelte` 共用）没有该入口。此外在练习进行中点击切换成员，如果不先执行类似 `back()` 的 `await flush()`，正在打的进度会丢失甚至误记到新成员名下；且成员昵称是可选的（[Profiles.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Profiles.svelte#L56)），空昵称时应只显示头像。
    - **具体修改建议**：将 §3 第 35 行补充为：
      > 练习页（`StatsBar.svelte`，含英文课、加练和中文课 `ImeLesson.svelte`）、地图页始终显示当前成员的头像（有昵称时同时显示昵称），点一下就能切回成员选择页（切换不需要 PIN）。在练习页中途点击切换时，先完成当前会话 `flush()` 保存后再切换，避免丢数据或错写到新成员。

18. **[重要] 30 天压缩问题定位偏差，且 100 万条带 `perKey` 记录在 256MB 内存容器下有 OOM 风险**
    - **位置**：[family-prompt.md §0 第 12 行、§5.2 第 69 行、§5.3 第 76 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L12) + [src/store/sync.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/store/sync.ts#L89-L94)、[server/deploy.sh](file:///Users/ronny/VscodeProjects/kids-typing/server/deploy.sh#L18)
    - **问题**：30 天压缩（[sync.ts](file:///Users/ronny/VscodeProjects/kids-typing/src/store/sync.ts#L89-L94)）是为了解决“单份 JSON 同步不超过 5MB”的权宜设计；改成 SQLite 增量上传后，服务端不再需要沿用该压缩。真正要处理的是：(a) 迁移自旧同步码的历史记录已缺失 30 天前游戏记录和 `perKey`，详情页须兼容空 `perKey`；(b) 100 万条 `sessions` 若全部保留 `perKey` JSON（单条约 300–500B，总计约 400–500MB），在 [server/deploy.sh](file:///Users/ronny/VscodeProjects/kids-typing/server/deploy.sh#L18) 仅 `--memory 256m` 的容器里，列表查询若不避免读取 `perKey` 列极易 OOM。
    - **具体修改建议**：将 §0 第 12 行改为：
      > - 历史数据压缩：旧版同步（`sync.ts` `compactSessions`）会删掉 30 天前的游戏记录并清空 30 天前记录的 `perKey`。改为服务端关系库后不再对新数据做压缩，但需注意：(1) 从旧同步码迁移来的记录可能无 `perKey`，后台详情页需正常展示空态；(2) `perKey` 字段体量较大，列表查询和聚合 SQL 不得读取 `perKey` 列（或拆到独立详情列/表按单条懒加载），并按实际数据量评估容器内存上限（当前仅 256MB）。

---

### 建议

19. **[建议] 编码阶段（6 个子阶段）中间缺少 ⏸ 停点，且 E2E 联调环境与验收项有缺口**
    - **位置**：[family-prompt.md §8 第 100-112 行、§9 第 116-121 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L100-L121) + [playwright.config.ts](file:///Users/ronny/VscodeProjects/kids-typing/playwright.config.ts#L8-L13)、[docs/design.md](file:///Users/ronny/VscodeProjects/kids-typing/docs/design.md#L132)
    - **问题**：
      1. §9 第 3 步把 6 个开发阶段一口气跑完无停点，中途一旦架构或交互跑偏返工成本高。
      2. 现有 [playwright.config.ts](file:///Users/ronny/VscodeProjects/kids-typing/playwright.config.ts#L8-L13) 只启动 `vite preview`，未启动后端服务也未配置 `/api` 代理，不指明会导致 E2E 无法联调。
      3. §8.11 写了回归“手机横屏”，但现有视觉规范 [docs/design.md](file:///Users/ronny/VscodeProjects/kids-typing/docs/design.md#L132) 是桌面 1280×800 和平板横屏 1024×768；同时 §8 漏了**本机档案迁移、旧同步码迁移、操作日志记录与不可篡改、A/B 家庭同设备切换登出隔离**这 4 个高风险验收项。
    - **具体修改建议**：
      - §9 第 3 步拆出至少两个 ⏸ 停点（例如：“服务端数据模型与认证 + 家庭成员 + 上传迁移完成并测试通过 ⏸” → “家庭统计 + 管理后台 + Dashboard 完成 ⏸”）。
      - §8 明确说明扩展 `playwright.config.ts` 以同时拉起测试用临时 SQLite 后端与前端代理；将“手机横屏”校对为“平板横屏（1024×768）”，并补入上述 4 项验收场景。

20. **[建议] 家长区“新增家庭概览”与现有“这周练得怎样”周报重叠，应明确是在原卡片上增强**
    - **位置**：[family-prompt.md §4 第 43 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L43) + [src/ui/pages/Parent.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Parent.svelte#L498-L564)
    - **问题**：[Parent.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Parent.svelte#L498-L564) 已经完整实现了每个孩子的本周天数、分钟数、柱状图、准确率、通关数和家长建议。提示词说“新增‘家庭概览’”容易让 AI 再写一张重复卡片。
    - **具体修改建议**：将 §4 第 43 行改为：
      > 扩展家长区现有的“这周练得怎样”周报卡片作为家庭概览：补充展示每个成员的本周平均 WPM，点击任意成员卡片可进入该成员的「我的进步」页（家长只读视角，返回仍回到家长区），不要另做两套重复统计卡片或详情页。

21. **[建议] Dashboard 范围与 100 万条压测目标偏重，且 §0 建议补充必读 `design.md` 2.2 节**
    - **位置**：[family-prompt.md §0 第 7 行、§5.2 第 65、69 行](file:///Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md#L65) + [docs/design.md](file:///Users/ronny/VscodeProjects/kids-typing/docs/design.md#L63-L73)
    - **问题**：
      1. 指标计算规则（准确率、WPM/CPM、星级、中文课单位）写在 [docs/design.md 2.2 节](file:///Users/ronny/VscodeProjects/kids-typing/docs/design.md#L63-L73)，§0 第 7 行漏列了 2.2 节。
      2. §5.2 一次要求 6 组多维度自绘 SVG 图表 + 2 个动态列表 + 全部日期与卡片下钻严格对齐，并造 1 万家庭 / 100 万条记录压测（远超现服务 `MAX_FAMILIES = 2000` 与 256MB 容器定位），执行周期和出错面偏大。
    - **具体修改建议**：
      - §0 第 7 行改为：`先读第 2.1、2.2、3.4、3.5、3.5.1 节`。
      - §5.2 压测规模调整为更贴合单机 SQLite 的 `2000 家庭 / 20 万条记录`（500ms 内），首期图表精简为 4 张核心图（家庭/成员增长、活跃趋势、练习次数与时长趋势、WPM/准确率趋势）+ 家庭规模分布，下钻聚焦在顶层指标卡与核心趋势图。
