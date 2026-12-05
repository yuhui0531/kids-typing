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

## 1. 架构契约

### 1.1 目录

```
src/activities/
  types.ts            Activity 接口、ActivityRun、证据类型（纯 TS，服务端可 import）
  index.ts            ACTIVITIES：所有玩法的 logic 注册表（服务端可 import，禁止 import .svelte）
  views.ts            id → () => import('./<id>/View.svelte')（只给客户端）
  calendar.ts         UTC+8 周键、季节、每周主题轮换（纯函数）
  <id>/logic.ts       该玩法的纯逻辑：build / verify / 内容生成
  <id>/logic.test.ts
  <id>/View.svelte    该玩法的界面（可拆多个组件放同目录）
src/content/packs/    内置内容包（数据文件，按 id 分文件）
src/ui/pages/Harbor.svelte   出海码头（玩法大厅）
src/ui/pages/Activity.svelte 通用玩法外壳：加载 View、护眼计时、暂停/存档、结算
```

新增一个玩法 = 新建 `src/activities/<id>/` + 在 `index.ts`、`views.ts` 各加一行。其他共享文件尽量不碰。

### 1.2 Activity 接口（草图，Round 0 定稿）

```ts
export type ActivityCategory = 'learn' | 'play' | 'create' | 'family';

export interface UnlockCtx {
  /** 当前成员已通关课程等，用现有 progress 推导 */
  cleared(lessonId: string): boolean;
  learnedKeys: readonly string[];
}

export interface Activity<Task = unknown, Evidence = unknown> {
  id: string;                 // kebab-case，同时是记录的 refId
  version: number;            // 逻辑版本，记录里保存，服务端按版本重放
  title: string; icon: string; desc: string;
  category: ActivityCategory;
  unlock(ctx: UnlockCtx): boolean;
  unlockHint: string;         // 未解锁时的说明，如 "通关 3-6 后开放"
  scoring: 'replay' | 'creative' | 'none';
  /** replay 型：同一 seed + params 必须生成同一任务（客户端/服务端共用） */
  build?(seed: number, params: unknown, ctx: { learnedKeys: readonly string[] }): Task;
  /**
   * replay 型：服务端/客户端共用判定。返回 null = 证据不合法（丢弃记录）。
   * chars：有效输入字符数（用于护眼/勤奋/家庭合建贡献），score：玩法内分数。
   */
  verify?(task: Task, evidence: Evidence): { score: number; chars: number; passed: boolean } | null;
  /** creative 型：结构/长度校验 */
  validateCreation?(payload: unknown): boolean;
  coins: { perRun(result: { score: number; passed: boolean }): number; dailyFullCap: number };
  ranked: boolean;            // 是否有"本玩法家庭榜"
}
```

### 1.3 记录与同步

- 新增记录类型 `kind: 'activity'`，`refId = activity.id`，附带 `activityVer`、`seed`、`params`、`payload`（玩法证据或作品），通用列 `payload_json`（服务端迁移一次，以后新玩法不再加列）。
- 服务端 `checkRecord`：`kind === 'activity'` 时按 `refId` 查 `ACTIVITIES`；未知 id / 版本 → 丢弃；replay 型重建任务并 `verify`；creative 型 `validateCreation` + 每成员每日次数上限；时间/时长/重叠判定沿用现有规则。
- 海星币：`coinsFor` 扩展为统一的奖励函数，活动记录按 `coins.perRun` 计，**每个活动每成员每天前 `dailyFullCap` 次全额，之后 20%**（与课程一致的递减思路）。余额仍"按记录推导，不存"。
- 收藏：继续用成员 `badges`，命名空间 `namespace:id`：现有 `own:`、`coral:`、勋章 id；新增 `stamp:`（邮票）、`story:`（故事结局）、`wonder:`（合建奇观）、`card:`（知识图鉴）、`shell:`（贝壳图鉴）、`fish:`（寻宝图鉴）等。服务端白名单命名空间 + 每个命名空间的"凭证校验"函数登记在 activity logic 中（无凭证校验的命名空间只接受由服务端自己发放）。

### 1.4 家庭共享数据（一个通用表）

`family_items(id TEXT PK, family_id, member_id, type TEXT, json TEXT, ver INTEGER, created_at, updated_at, deleted INTEGER)`，随 `/api/sync` 上传、`/api/pull` 增量拉取（复用 pullCursor），客户端 IndexedDB 新 store `familyItems`。
`type` 由活动登记校验函数与大小上限（单条 ≤ 8KB，每家庭每类型条数上限）。用于：家长自定义内容包（`pack`）、作品（`creation`）、纸条（`note`）、接力章节（`relay`）、家庭纪念册（`memory`）。删除用软删除。只有家长 PIN 能写 `pack`；孩子能写自己的 `creation`/`relay`/回信。

### 1.5 活动日历

`calendar.ts`：`weekKey(ymd)`（UTC+8，周一开始，如 `2026-W50`）、`season(ymd)`、`weeklyTheme(weekKey)`（从主题表按周号轮换）、`seasonEvent(ymd)`（季节限定装扮/主题）。全部确定性，无需发版即可轮换。

### 1.6 统一护眼计时

`AppState` 提供 `activeTick(ms)` / 统一休息浮层；Lesson、ImeLesson、Rain、PostOffice、Activity 外壳都上报前台活跃时长；在词尾/小节末/玩法提供的安全点弹出，弹出前自动存档。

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
