# 任务：按设计文档开发儿童打字练习网页 MVP

## 依据
- 唯一需求来源：`docs/design.md`（v0.3）。动手前先通读全文，尤其是第 2 节（产品，其中 2.6 节是界面视觉规范）、第 3 节（技术）、第 4 节的 MVP 清单，以及第 5 节已确认的决定。
- 界面参考：`design/prototype.html`，可以用浏览器打开操作。视觉、文案和交互都以它为准。
- 文档里没写的细节，选最简单、可行的做法，并在提交说明里写一句"假设：……"。会改变产品行为的问题，停下来问我。
- 只做 MVP。P1、P2 的功能一律不做，也不要为它们预留抽象。

## 硬约束
- 技术栈固定为：Vite + TypeScript（strict）+ Svelte 5 + `idb` + `vite-plugin-pwa` + Vitest + fake-indexeddb + Playwright。除此之外，任何新依赖都要先问我。
- `src/engine/` 是纯逻辑，不能 import DOM、Svelte、store、audio。
- 打字过程中不做任何 I/O。只在结算、暂停、页面隐藏（visibilitychange 为 hidden）、pagehide 这四个时机写入 IndexedDB。
- 英文课只在 `window` 上监听 keydown，不聚焦任何可编辑元素。
- 所有面向孩子的文案都用一句话的短中文。
- 键盘、双手图、热力图、地图、头像都用自绘 SVG。
- 部署目标是 GitHub Pages：Vite 的 `base` 设为仓库名，可配置。
- 未经我同意，不得创建远程仓库、push 或发布。

## 开发阶段
每个阶段结束都要满足：`npm run lint && npm run typecheck && npm test` 全部通过，然后提交一次 commit。标 ⏸ 的阶段结束后要停下来等我确认，再进入下一阶段。

### 阶段 0：输入法实机验证 ⏸
- 写一个独立的 `spike/ime.html`，不依赖任何框架。页面不聚焦任何元素，在 `window` 上监听 keydown，实时列出每次按键的 `key`、`code`、`isComposing`、`keyCode`、`repeat`、`getModifierState('CapsLock')`，并在页面上标出疑似输入法拦截的按键（`Process`、229、`Dead`、`Unidentified`）。
- 告诉我如何在本机和局域网访问它（`npx vite --host`）。
- 写一份测试说明，让我在以下环境里开着中文输入法敲 `asdf jkl;`，然后把结果截图给你：
  - Windows 上的微软拼音、搜狗
  - mac 上的系统拼音
  - iPad 接外接键盘
- 收到结果后，在 `docs/design.md` 的 3.3 节记录验证结论，并据此确定输入法的处理方式。

### 阶段 1：工程骨架 + engine
- 初始化项目，配置 ESLint、Prettier 和 npm scripts。
- 实现以下模块：
  - `engine/fingers.ts`：每个键对应哪根手指，区分 Win 和 mac 的底排。
  - `engine/session.ts`：按错就停；累计乱按次数；Shift 字符；结束判定；第一次按 Backspace 时给出提示事件。
  - `engine/scoring.ts`：准确率、WPM、CPM、星级，严格按照 2.2 节的定义计算。
  - `engine/progress.ts`：85%/90% 的通过门槛；连续失败 3 次后加练，并标记为"待回炉"；小考不阻塞后续课程；重练时保留最佳成绩。
  - `engine/adaptive.ts`：EMA 错误率权重，只从已学过的键里选题。
  - `engine/mastery.ts`：根据熟练度给出提示强弱的三档。
- 单元测试覆盖设计文档 3.8 节列出的 engine 部分。

### 阶段 2：课程内容 ⏸
- 在 `content/` 中定义 U0–U3 的课程。素材以拼音音节为主，英文单词为辅；每节课 60–120 个字符，并穿插基准键的往返练习（例如 `fdf`、`jkj`）。
- 编写 `scripts/check-content.ts`：校验每节课的素材只包含已学过的键，且数量足够。把它接入 `npm test`。
- 列出每节课的素材样例给我过目。

### 阶段 3：input + store
- `input/keyboard.ts`：处理 repeat、修饰键、Process/229、Dead、Unidentified、Caps Lock、失焦、visibilitychange；对空格、Tab、Backspace、`'`、`/` 调用 preventDefault。
- `store/db.ts`、`store/repo.ts`：按 3.5 节的 schema 实现；包括 persist()、versionchange 和 blocked 的处理、自动快照（保留 3 份）、导出/导入 JSON（导入前先校验）、家长 PIN（只存哈希）。
- 用构造事件和 fake-indexeddb 编写测试。

### 阶段 4：UI ⏸
- 视觉和交互以 `design/prototype.html` 及 `docs/design.md` 2.6 节为准：配色、键帽风格、小八、字体、浮层文案都直接沿用，不要另起风格。
- 组件：Keyboard（同时承担热力图）、Hands、TextLine、StatsBar、Stars、GoalRing。
- 页面：Profiles、Map、Lesson、Result、Progress、Parent。
- 练习页按 3.6 节的布局实现：音效和语音的开关在页面上可见；全屏可选；暂停时遮罩显示"点这里继续"；连击动画；每次累计练习 15 分钟提醒休息；每节课开场的 3 秒坐姿提醒；"手指回家"动画。
- 首次使用流程：选头像（名字可选）→ U0 引导 → 课程地图。
- 音效使用 Web Audio，在用户点击时 resume 并播一段静音。
- 动画只改 `transform` 和 `opacity`。给出 `npm run dev` 的访问方式，让我在 1280×800 和平板横屏两种尺寸下试用。

### 阶段 5：游戏 + 每日目标 + PWA
- 字母雨游戏：只出已学过的键；每局最长 3 分钟；连续玩 2 局后，温和提示去上课。
- 每日目标：完成 1 节课或练满 10 分钟；首页显示"本周练了 N 天"。
- PWA：用 `autoUpdate` 静默更新；首屏不依赖任何外网资源；断网后刷新页面仍可练习。
- 字体：把 Andika、Baloo 2、站酷快乐体按实际用到的字符做子集，打包到本地，不使用 Google Fonts 链接。

### 阶段 6：测试收尾 + 部署准备 ⏸
- Playwright 冒烟测试：新建档案 → 完成 1-1 → 地图显示星级 → 刷新后数据仍在。
- 在 `docs/manual-test.md` 中写好 3.8 节的手工测试矩阵，每项都要有勾选框。
- 添加 `.github/workflows/deploy.yml`，构建后部署到 GitHub Pages。只写文件，不推送。
- README 写明：本地运行、测试、部署，以及"必须始终使用同一个网址访问"的原因。

## 完成标准
- 第 4 节 MVP 清单逐项可演示。交付时附一张对照表：清单项 → 实现位置 → 验证方式。
- 孩子独立从 U0 走到 U3 小考的全过程中，不需要任何键盘以外的操作求助。我会亲自让孩子试用。
- 每个阶段汇报时只写三件事：做了什么、未做或未验证什么、需要我决定什么。
