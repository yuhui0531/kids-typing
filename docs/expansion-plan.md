# 扩展计划：出海码头与长期玩法（2026-12-06 家长确认，全部开发）

> 一句话：课程教会键位，**出海码头**给本领找用处。学会打字后，打字是写作品、解谜、建家园、和家人合作的手段。
> 本文件是所有开发者（codex / agy）共用的契约。接口名、目录、数据格式以本文为准；需要改契约先在汇报里说明。

## 0. 硬约束（所有玩法）

- 星级、通关、现有课程/挑战/赏金/指法规则不变；已有 `kind: 'lesson' | 'drill' | 'game'` 的服务端校验链路不动。
- 离线优先：单人玩法完全离线；家庭相关部分离线做完自己的，联网合并。
- 每局 1–3 分钟，可中途存档；全部计入统一护眼计时（15 分钟）。
- 不加依赖、不改 package.json；不加图片/音频资源（内联 SVG/CSS、Web Audio 合成）；不接外部 AI；不抄现有商业游戏的名字、角色、关卡、外观。
- 中文文案一句话、短、适合 6–12 岁；动画只用 transform/opacity，尊重 `prefers-reduced-motion` 与 `settings.animations === false`。
- 只做两类计分：**可重放型**（服务端用同一纯函数按 seed+参数+观测重建并判定，才可发海星币、进榜）；**创作型**（不进榜，只按每日次数给少量固定币，服务端只校验长度/结构/次数）。
- 每个玩法自带单元测试（logic 纯函数）；新增服务端逻辑有服务端测试。

## 1. 架构契约（Round 0 已定稿）

### 1.1 目录与登记

```text
src/activities/
  types.ts             活动、证据、通用 View、家庭共享条目及收藏接口
  index.ts             ACTIVITIES、家庭共享类型及收藏注册表，客户端与服务端共用
  views.ts             id → () => import('./<id>/View.svelte')，仅客户端使用
  calendar.ts          UTC+8 周键、季节和主题
  <id>/logic.ts        导出名为 activity 的纯逻辑定义
  <id>/logic.test.ts   玩法逻辑测试
  <id>/View.svelte     玩法界面，可在同目录拆分组件
src/content/packs/     内置内容包，按活动分文件
src/ui/pages/Harbor.svelte    出海码头
src/ui/pages/Activity.svelte  玩法外壳、局时钟、存档、护眼、结算与家庭榜位置
```

新增玩法只需建目录，在 `index.ts` 的 Vite 路径名单加一行，再在 `views.ts` 加一行动态 import。服务端由现有 `build:server` 打包，Vitest 使用同一份注册表。逻辑目录只可引用纯模块，界面和浏览器 API 留在 View。完整示例见 [玩法开发指南](activity-howto.md)。

### 1.2 Activity 接口及生命周期

- `Activity<Task>` 定义 `id`、`version`、展示标题、图标、说明、`category`、`unlock`、`unlockHint`、`scoring`、`coins` 和 `ranked`。类别为 `learn | play | create | family`，码头按类别读取目录。活动、邮局的新档位和毕业按实际通关判断，课程的待回炉进度继续按原规则放行。
- `replay` 包含 `build(seed, params, ctx)` 和 `verify(task, payload, elapsedMs)`。`build` 校验开局参数并构建任务，`verify` 从实际输入重放。返回 `null` 表示记录无效。有效结果为 `{ score, chars, passed }`，`chars` 只计有效输入。默认上限 3 分钟，玩法可用 `durationMs` 声明更短时长。贝壳辨键为已确认的 30 秒例外。
- `creative` 提供 `validateCreation(payload, ctx)`，每日次数上限由 `dailyLimit` 指定，默认为 1。返回相同的结果结构，固定币按是否完成发放。创作型不进入排行榜。纯展示、聚合型使用 `none`，可读取家庭条目而无需上传活动成绩。
- `ActivityContext` 提供 `cleared(id)`、`learnedKeys` 和当前家庭的 `familyItem(id)`。需要跨设备重放的内容用不可变条目或其内容快照。开局可用 `params(ctx, keyStats)` 选择参数，服务端以自己的已学键和家庭内容校验。保留历史重放器可用 `versions`，创作的旧版校验可用 `creativeVersions`。
- `View.svelte` 接收 `task`、`elapsedMs`、`paused`、`checkpoint`、`update(payload, safePoint?)` 和 `finish(payload)`。暂停及恢复沿用原种子、参数和证据。活动页面统一用 IndexedDB 保存每成员每玩法的在局进度，完成后清除对应草稿。View 在到达玩法时间上限时负责交付最后观测。
- `harborPriority(ctx)` 将可玩的任务推荐到码头首屏。已有存档优先，往后是玩法推荐、可用的灯塔或卡包以及随时可玩的任务。Round 0 的可玩入口是贝壳辨键与漂流瓶邮局。
- `suggest(ctx)` 可给课程/加练结算页返回一句建议、按钮和可选的玩法参数。`ctx.confusions` 按本局同一对预期键和首个错键计数。低于 12 个观测或同一对少于 3 次时省略建议。无匹配玩法时，提供已学弱键短练。

### 1.3 记录、奖励与收藏

- 使用 `kind: 'activity'`，`refId` 为玩法 ID。上传沿用现有记录队列，证据为顶层 `activityVer`、`seed`、`params`、`payload`。本机及下载时收进 `activity` 对象，另有服务端重算的 `activityPassed`。至少用整数版本与 uint32 种子，完整证据 JSON 上限 8 KiB。SQLite 只迁移一个 `payload_json` 列。
- 暂停写本机草稿，完成才入 outbox。服务端按活动 ID 和逻辑版本查找，检查实际通关、用时、证据、时间窗与重叠。未知版本或无效内容丢弃。已接受的完成记录不再接受改写。分数、有效字符数和通过状态从重放结果派生。活动有效字数计入勤奋和家庭贡献，课程速度和准确率沿用原样本口径。
- `coinsFor` 和 `coinsForRun` 共用奖励计算，余额继续由记录减去已购装扮。课程与挑战保留原规则。活动每成员每 UTC+8 日按玩法计次，前 `dailyFullCap` 局全额，之后 20% 向下取整。创作另受 `dailyLimit` 硬上限。
- 邮局每天最多前三次送达发币，每次为 `2 × 档位 + 2 × 星级`。邮局新版短/中/长使用 4/5/6 号证据，旧版 1/2/3 仍可续玩与同步。长程瓶在阅读分页处盖章续玩。
- 雨用固定步长重放。新证据 `rain.v = 1` 保存种子、学键和按键时间，重算关数、分数和连击，沿用 `kind: 'game'`。首次或刷新可重放的个人最高分发 3 币。首次到铜、银、金发 3、6、10 币，各雨模式每天合计最多 18 币。旧记录继续保留原成绩与牌面。
- 珊瑚按原规则通过后，每课只发一次 4 币，每天最多三株。
- 收藏保存在成员 `badges['namespace:id']`。原 `own:`、`coral:` 和勋章 ID 保留；`stamp:`、`story:`、`wonder:`、`card:`、`shell:`、`fish:` 预留。活动的 `collections` 可登记命名空间、标签、`earn`、`verify` 和 `verifyFamily`。服务端只信已校验、非可疑的记录和同一家庭的数据。`earn` 在客户端和服务端从当局结果发放，客户端补传前需由 `verify` 或 `verifyFamily` 证明资格。缺少凭证函数的命名空间只能由服务端发放。

### 1.4 家庭共享数据

SQLite 使用 `family_items(id, family_id, member_id, type, json, ver, created_at, updated_at, deleted)`，客户端使用 IndexedDB v4 的 `familyItems`。经 `/api/sync` 的 `familyItems` 上传，通过 `/api/pull` 返回增量和删除墓碑，复用原 pullCursor。服务端分配时间戳；同一 ID 的家庭、作者和类型一经创建即固定。较高版本覆盖较低版本，同版本并发时先入库者生效。协作的独立作品/章节使用不同 ID，已删除 ID 保留为墓碑，恢复内容应使用新 ID。

`activity.familyItems` 通过 `FamilyItemRule` 登记每类型校验、最多条目数和可选字节上限。每条 JSON 的 UTF-8 上限为 8 KiB，条数配额以每家庭每类型的未删除条目计。服务端依家庭会话、所属成员和 PIN 校验，沿用现有全家共用登录的身份模型。家庭会话内的档案由设备选择，成员 ID 用于归属与更新一致性。

| 类型 | 默认内容 | 权限 | 数量上限 |
| --- | --- | --- | --- |
| `pack` | `{ title, cards }` | 家长 PIN | 24 |
| `creation` | `{ text }` | 所属成员 | 120 |
| `note` | `{ text, replyTo? }` | 家长发纸条，成员可引用已有纸条回信 | 120 |
| `relay` | `{ thread, text }` | 所属成员 | 160 |
| `memory` | `{ title }` | 所属成员 | 80 |

玩法可在本目录收紧相应类型的数据校验和配额。已有类型的多个开发者须先约定同一 schema，尤其是 `creation`。发表自定义内容包须使用有效的家长 PIN 会话，离线产生的待上传项会保留至验证 PIN 后重传。服务端返回每条的版本、权威条目或拒绝原因。

### 1.5 活动日历与周榜缓存

`weekKey(ymd)` 取 UTC+8 的 ISO 周键，周一开始，跨年按 ISO 周年归属。比如 `2026-12-07` 为 `2026-W50`。`season(ymd)` 按自然月份取四季。`weeklyTheme(weekKey)` 按周号轮换 12 套主题。`seasonEvent(ymd)` 返回季节主题与限定商品 ID，供后续季节活动调用。

周榜将最近八周成功结果按家庭 ID 和 ISO 周键写入该家庭 IndexedDB，离线显示最近刷新时间，恢复联网后自动刷新。

### 1.6 统一护眼计时

`AppState.activeTick(ms)` 汇总同一成员在本次应用会话中实际开练的前台时间。中途切换课程、活动、雨或邮局会继续累计。准备、暂停、前后台切换间隙以及已经显示的休息层不计入。课程和邮局的记录计时继续使用原计分口径。

各页面在词尾、可暂停的小节或 `update(..., true)` 后调用 `AppState.restAt(save, resume)`。达到 15 分钟后先暂停并等待存档成功，再由 App 显示同一个休息层。点「休息好了」后归零。页面刷新或切换成员会开始新的计时会话。

## 2. 改进现有体验（Round 0）

1. 毕业（通关最后一课）后，地图主按钮与结算主按钮变为"出海码头"，首屏给一个可接着做的任务（本周合建贡献 / 今日卡包 / 未完成存档）。码头在通关 3-6 后就可从地图进入（未解锁的玩法显示解锁条件）。
2. 统一护眼计时（见 1.6）。
3. 漂流瓶邮局按进度分档：通关 3-6 → 短瓶（纯小写+拼音，约 1 分钟）；6-4 → 中瓶；10-4 → 长程瓶；可手动选已解锁的档；长程瓶分段盖章续玩。
4. 海星币扩展：邮局送达（按星级+档位）、雨类破纪录/奖牌、修补珊瑚纳入统一奖励函数，均有每日上限。
5. 雨类：所有模式开放连击与音阶；锁定目标显著高亮；入门档（第 1–2 关）常显答案、只有漏掉才扣心。
6. 结算页加一条可执行建议（如"D 有 3 次按成 S，试试 30 秒辨键"），按钮直达贝壳辨键或弱键短练；样本少时不显示。
7. 衣橱"心愿装扮"：可选一件，显示还差多少币和最快的赚币方式；地图衣橱入口显示心愿进度。
8. 周榜离线缓存：按家庭+周缓存上次结果，显示"更新于 xx:xx"，联网后刷新。

## 3. 玩法清单（Round 1 全部开发）

| id | 名称 | 类别 | 计分 | 解锁 | 要点 |
|---|---|---|---|---|---|
| `lighthouse` | 全家合建灯塔 | family | 聚合 | 3-6 | 每周全家目标（按活跃人数缩放），所有有效练习字数按人折算贡献，每人每日贡献上限；周末点亮当周奇观，`wonder:<weekKey>` 进家庭纪念册；奇观 SVG 随进度分段搭建；主题按 `weeklyTheme` 轮换（12 套）。不新增写接口：进度由同步下来的记录聚合，纪念册写 `family_items(memory)` |
| `seasons` | 季节活动 | family | — | 3-6 | 日历驱动：每季一个主题（海报横幅、码头装饰、1 件限定装扮可用海星币买，季末下架但已买保留）；SHOP 增加 `season` 字段与可售窗口 |
| `notes` | 家庭纸条 | family | creative | 3-6 | 家长（PIN）或家人写纸条给某个孩子，孩子把纸条内容打一遍（或回一句）才算"拆开"，拆开得 `stamp:note-*` 邮票；模板一键改字 |
| `relay` | 接力故事册 | family | creative | 6-4 | 一人写开头，家人轮流续写一段（每段 20–120 字），装订成册可翻看；并发写同一页时各存一页 |
| `cards` | 知识卡包闯关 | learn | replay | 3-6（中文卡包需 IME 课） | 60–90 秒一局：古诗下一句、成语、英语单词拼写、百科判断（打"对/错"或 y/n）；内置小学分级卡包（`src/content/packs/`）；家长在家长区粘贴课文/生词/单词表一键生成卡包（`family_items(pack)`，服务端按包内容+seed 重放）；答对点亮 `card:` 图鉴 |
| `shells` | 贝壳辨键 | learn | replay | 1-3 | 用本人 keyStats/confusions 选最易混的两键（样本少用课程键），30 秒把贝壳按键分类到两个盒子；收齐一盒得 `shell:` 图鉴；结算页建议直达 |
| `repair` | 港口报修 | learn | replay | 5-1 | 看故障牌录入设备编号和状态（数字、大写、标点、对侧 Shift），修好一台港口设施亮灯；设备×故障×编号模板生成，按已学键过滤 |
| `grocery` | 潮汐杂货铺 | play | replay | 4-1 | 顾客订单→打品名和数量（英文或拼音按解锁）→装袋；连续服务涨口碑，口碑解锁新货架；商品表×订单约束生成 |
| `dive` | 海底寻宝 | play | replay | 2-7 | 2 分钟下潜：打词给潜艇充氧，礁石/墨水用新键或弱键词破障，开宝箱得 `fish:` 图鉴；随机事件表（洋流、双倍珍珠）数据驱动；按错漏氧不乱扣 |
| `beat` | 潮汐节拍乐队 | play | replay | 1-7 | 跟节拍（慢/中/快）打已学键词，判定窗宽松（±300ms，慢拍不算错，只看稳），解锁乐器音色（Web Audio 合成）；评分看节奏稳定度 |
| `maze` | 小八走迷宫 | play | replay | 4-1 | 打 `go 3`、`turn left`、`jump`、`repeat 2 { … }` 等 3–6 个极简指令控制小八在网格岛捡星星；种子生成可解迷宫，难度随关递增；自由画图模式（creative）可保存图案；实时语法提示 |
| `paper` | 群岛小报 / 故事卡片 | create | creative | 6-4 | 每日三词命题（词库组合），写 30–150 字（中/英），选边框和贴纸排成带邮戳卡片，存进个人故事书，可分享到家庭墙（`family_items(creation)`）、可打印；每日首篇 10 币 |
| `story` | 海岛电台故事 | play | replay | 6-4 | 分支剧情：读短场景，从候选动词提示中打出行动（如"点亮灯塔"/"open the door"）推进，多结局，结局记 `story:` 收藏；剧本为数据文件（状态图 × 事件模板），首发 3 个剧本 |
| `reef` | 珊瑚礁画卷 | — | — | 已有 | 勋章页的珊瑚改为按岛分区、会生长的 SVG 海底礁景（`coral:` 数据不变），修好一株即可看到变化 |

## 4. 开发编排

- **Round 0（codex，主工作区）**：第 1 节架构契约落地（types/index/views/calendar、Harbor、Activity 外壳、`kind: 'activity'` 服务端链路与 `payload_json` 迁移、`family_items` 表与同步、统一奖励函数、徽章命名空间白名单、统一护眼计时）+ 第 2 节 8 项改进 + 一个最小示例玩法 `shells`（验证整条链路）。
- **Round 1（4 个独立 git worktree 并行）**：
  - A（codex）：`lighthouse`、`seasons`、`notes`、`relay`
  - B（agy）：`cards`、`repair`、`grocery`
  - C（codex）：`dive`、`beat`、`maze`
  - D（agy）：`paper`、`story`、`reef`
  各自只在自己的 `src/activities/<id>/`、`src/content/packs/` 新文件里工作，共享文件只做登记一行或极小改动，并在汇报中列出。
- **合并后**：Claude + agy 交叉审查 → codex 修复 → 全量 lint/typecheck/test/e2e → 浏览器验收 → 征得家长同意再发布（含服务端部署）。
