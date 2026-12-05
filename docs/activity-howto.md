# 出海玩法开发指南

先读 [扩展计划第 1 节](expansion-plan.md)。可直接对照 [贝壳辨键逻辑](../src/activities/shells/logic.ts)、[界面](../src/activities/shells/View.svelte) 和 [服务端测试](../server/app.test.mjs)。

## 新增一个玩法

1. 在 `src/activities/<id>/` 建立 `logic.ts`、`logic.test.ts` 和 `View.svelte`。内容包放在 `src/content/packs/`。
2. 在 `logic.ts` 导出 `activity`，`id` 使用 kebab-case 并与目录名相同。设置类别、解锁条件、短说明、计分方式和奖励。`ActivityContext` 会提供已学键和本家庭内容。
3. 在 `src/activities/index.ts` 的名单加一行 `'./<id>/logic.ts'`，在 `views.ts` 加一行 `'<id>': () => import('./<id>/View.svelte')`。码头分类、锁定提示、结算与同步均走已有入口。
4. View 读取 `task` 和 `checkpoint`，按键或提交后调用 `update` 更新整份观测。安全点接上 `update(payload, true)`，完成调用 `finish(payload)`。`paused` 为真时停止处理输入与任何内部时钟。把局内进度放回 checkpoint，别只放在组件变量里。按键和提交用 `time()` 取活跃毫秒，界面倒计时用 `elapsedMs`。选择节拍或卡包时用 `hold` 停表；切包或切语言用 `restart(params)` 清旧草稿并直接开新局。信箱和接力书的空闲浏览不占码头续玩入口。
5. 需要出现在码头推荐时登记 `harborPriority`。如能解决课程常见错键，登记 `suggest`，返回 `{ text, label, params }`。直达路由会带同一份参数。

## 可重放玩法

把**任务**与**玩家实际输入**分开。`build` 用开局 seed、参数和同一份内容生成题目，`verify` 按观测重算分数、通过状态和输入量。不要把客户端上报的正确次数、分数或完成标记当作证据。将规则、时间窗、题量和 JSON 大小限制放在逻辑层。课程解锁、家庭归属、时间窗和重叠由共享服务端处理。服务端按开局时已通关课程推导报修、杂货铺的参数快照。若一局有观测条数上限，重放器应允许在上限处直接结算。

下面的示意为按一个键分类。正式玩法应校验完整时间线和所有输入，按扩展计划设计成一局可暂停的任务。

```ts
import type { Activity } from '../types';

type Task = { key: string };

export const activity: Activity<Task> = {
  id: 'key-demo',
  version: 1,
  title: '认一认',
  icon: '🐚',
  desc: '按下贝壳上的字母。',
  category: 'learn',
  unlock: (ctx) => ctx.cleared('1-3'),
  unlockHint: '通关 1-3 后开放',
  scoring: 'replay',
  ranked: true,
  params: (ctx) => ctx.learnedKeys.filter((key) => /^[a-z]$/.test(key)).slice(0, 2),
  replay: {
    build(seed, params, ctx) {
      if (!Array.isArray(params) || params.length !== 2 ||
          !params.every((key) => typeof key === 'string' && /^[a-z]$/.test(key) &&
            ctx.learnedKeys.includes(key))) return null;
      return { key: params[seed % params.length] };
    },
    verify(task, evidence, elapsedMs) {
      if (elapsedMs < 80 || typeof evidence !== 'string' || !/^[a-z]$/.test(evidence))
        return null;
      const passed = task.key === evidence;
      return { score: passed ? 10 : 0, chars: passed ? 1 : 0, passed };
    },
  },
  coins: { perRun: ({ passed }) => (passed ? 2 : 0), dailyFullCap: 2 },
};
```

`scoring: 'creative'` 以 `validateCreation(payload, ctx)` 代替 `replay`。校验内容结构、长度和归属，返回 `{ score: 0, chars, passed }`，照常登记固定奖励和 `dailyLimit`。新上传的创作记录只接受服务端当前时间之前 3 天内开局的记录；季节限定商品同样给 3 天离线宽限，并校验物品在购买时上架、成员已通关 3-6。小报按 UTC+8 校验正文日期和开局日期一致，正文至少 30 字，至少包含 12 个去重后的有效字符。跨日续写按保存当天结算，先存故事书再领币。自由画图以本局 ID 绑定新作品，至少着色 4 格才可领币。只展示日历或读取家庭聚合的玩法用 `scoring: 'none'`。

玩法改题目生成或判定时递增 `version`，把仍需续玩或离线上传的旧逻辑放进 `versions` 或 `creativeVersions`。对象型参数或证据通过 `evidenceFields[version]` 登记允许存储的字段。共享校验先限制 JSON 深度，再按规范化证据的 UTF-8 字节数限制为 8 KiB。活动外壳记录各段活跃区间，服务端用于重叠判定，并按开局时的进度检查解锁与已学键。题目答案、抽题顺序和故事路径变动时也要保留旧版快照。知识卡、故事、潜水、迷宫和节拍的异常速度可标为 `suspicious`，不计金币、收藏和家庭榜。新奖励版本仅由通过且有奖励的局扣除 `dailyFullCap`，可重放玩法每成员每天共发放最多 60 币。已归档的旧版成绩与奖励保留原算法。

## 家庭共享条目

在逻辑定义上登记 `familyItems`。界面经 `app.saveFamilyItem` 保存，`app.repo.listFamilyItems(type)` 读取该家庭本机已有的条目。离线可以提交；进到新页面或收到同步后用 `app.dataRev` 读取最新状态。使用确定的业务前缀或 UUID 生成 ID，编辑和删除沿用本条 ID。协作章节各用不同 ID。

```ts
// 在 Activity 对象中登记，由服务端检查字符串、权限和配额。
familyItems: {
  relay: {
    access: 'member',
    maxItems: 160,
    validate(value) {
      if (!value || typeof value !== 'object') return false;
      const { thread, text } = value as Record<string, unknown>;
      return typeof thread === 'string' && thread.length > 0 && thread.length <= 80 &&
        typeof text === 'string' && text.trim().length >= 20 && text.length <= 120;
    },
  },
},
```

```ts
await app.saveFamilyItem({
  id: crypto.randomUUID(),
  type: 'relay',
  json: { thread: 'tide-story', text: chapter },
  deleted: false,
});
```

- `access: 'parent'` 在服务端要求有效的家长 PIN，`pack` 始终如此。校验函数可读取 `previous`、`memberId` 和 `familyItem(id)`。所有 JSON 限制 8 KiB 且按 UTF-8 字节计算。
- 活动证据若引用 `pack`，把条目 ID 和版本一起放进参数。需要长期重放的包按新 ID 发布修订或保存经过校验的不可变内容。服务端保留旧版本和已删除卡包的快照，用于校验尚未上传的成绩。客户端先同步共享条目；依赖条目遇到 PIN 失效或配额已满时，暂缓提交对应成绩。自定义包至少 4 题，答案须与输入模式匹配，成绩不参加内置卡包家庭榜。

- 家庭条目按类型索引读取。服务器配额已满时，本机作品仍保留并标为待同步；家长可在家长区用 PIN 清理旧条目，灯塔纪念也需要 PIN 才能删除。
- 纸条不能寄给自己；同一原纸条对同一收件人只收一份回执，单人每日最多 8 局纸条创作。同步返回 PIN 失效时，信箱可重新验证 PIN。

## 收藏

通过 `collections` 登记命名空间。显示名由 `label(id)` 提供。`accepts(id)` 声明允许的收藏 ID。`earn(evidence, result)` 从已重放成果生成 ID，自动发放和补传校验共用这套规则。需要查家庭合建或纪念册时使用 `verifyFamily(id, ctx)`，明确约束日期及数据类型。重复登记同一个命名空间或共享条目类型会在启动时抛错。灯塔只统计已校验的完整记录，本周目标以上周贡献者确定。每周从周六起可点亮，最晚在下一周结束前补点。

## 提交前验证

- 在玩法目录覆盖同 seed 同任务、最低解锁、非法参数、无效/有效观测、暂停后续玩、完成边界及版本兼容。
- 如果发币或发收藏，用服务端测试覆盖真实 `/api/sync` 到 `/api/pull`、伪造完成证据、重复同步、限额以及跨家庭内容边界。创作型另测固定奖励和每日上限。
- 涉及界面时检查锁定文案、键盘操作、离线可用和减弱动画设置。Lazy View 在生产构建中由 PWA 预缓存。
- 本地执行 `npm run lint`、`npm run typecheck`、`npm test`。HTTP 套件在沙箱无法监听时自动用同一处理器和 SQLite 做进程内验证。
