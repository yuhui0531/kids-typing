# 虚拟双手优化：现状问题清单与方案

## 一、现状问题清单（已逐条确认根因）

工作区干净（`git status` 只有本任务文档），在 HEAD `6332820` 基础上改。

1. **层级**：`.kb-wrap .k.target:not([data-code='Space'])` 设 `z-index: 3`，高于 `.hands svg` 的 `2`，目标键盖住手指（截图中 F 键压在左食指上）。`.k.target` 还有 `translateY(-5px)` 上浮。空格目标是 `z-index:1`，在手下；旧截图里空格盖手是更早版本的问题，当前规则下所有键帽仍未统一。
2. **指长被拉伸**：`fingerShape.poseAt` 的 `stretch = (reach - pad)/(length - pad)` 沿轴缩放指节，`limitExtension` 允许 1.25 倍；向下排时 `stretch` 可缩到 0.08（手指被压扁）。远距离键靠拉长手指够到。
3. **长宽比失真**：手部 SVG 用 `preserveAspectRatio="none"`，1280×720 时横向放大约 1.5 倍。`poseAt` 在绘图坐标里旋转，屏幕上实际是"旋转+剪切"，转动的手指长度会变、指甲会被斜切。
4. **没有教学演示**：动画只在真实按键（`onPhysicalKey`）后播放。
5. **键帽下压与指尖不同步**：键帽 `.hit` 由 `Lesson` 的 `flash` 在按键瞬间触发，而指尖要 145ms 后才到，键先沉下去、手指后到。
6. **Shift 无组合时序**：Shift 和目标键是两次独立 `press`，没有"先按住 Shift → 敲键 → 一起松开"。
7. **空格拇指**：`fingers.ts` 把空格给左拇指，`Hands.matches` 对拇指忽略左右手，提示时两只拇指一起发亮。要求统一为右拇指。
8. **遮挡**：手不透明，盖住键帽字符；没有局部透明处理。
9. **时序常量**只有 `REACH_MS`/`STROKE_MS` 两段，没有准备/按下/释放分段，缓动写死在函数里。
10. **设置**：profile.settings 没有手部演示/速度/透明度。

## 二、方案

### 技术选型

不换渲染技术、不加依赖。现有手绘 SVG 每根手指是独立路径，并已有"指根固定、向指尖逐渐旋转"的 hinge 变形，足以做刚体式的指骨旋转；上限问题（拉伸、剪切）都在 `poseAt` 和 `handPose` 的数学上，改数学即可，不需要骨骼库/Canvas/3D。**无大改动**。

### 手部模型（engine/fingerReach.ts，纯函数 + 单测）

- 在"等比空间"（x 乘 aspect，使屏幕上横纵等比）里做 IK，渲染时再换回绘图坐标 → 旋转在屏幕上是真正的刚体旋转。
- 每根手指：指根 B、静止指尖 T、长度 L。目标指尖 A。
- 解：手指相对手掌只允许 ① 绕指根转动 `φ ∈ [-FINGER_SWING, +FINGER_SWING]`（约 ±16°，带关节约束）② 屈伸带来的可见长度变化 `s ∈ [0.96, 1.03]`（≤5%）。剩余位移由手掌承担：手掌平移 + 小角度旋转（≤ PALM_TURN 6°，绕腕部点）。
  - 先求手掌转角（按目标横向距离成比例，限幅），再在该转角下求 `v = A - B'`，把 `|v|/L` 与转角钳到约束内得到手指向量 f，手掌平移 `p = A - B' - f`。
  - 近距离键（同排）：φ、s 足够 → 手掌不动；相邻排/远距离：手掌按距离成比例平移，手指只在约束内动。
  > 说明：俯视二维图里，"手指向上一排伸"只能表现为可见长度变长，与"指长变化≤5%"冲突。按本次重点（结构不许拉长）取舍：近距离键左右靠手指转动；上下排主要靠手掌平移，手指只做 ≤5% 的伸/屈。
- 同手多指：手掌按各指 `contact` 加权混合（沿用现有思路），落键手指精确对准；其余手指随手掌刚性移动。另一只手不动。
- 返回 `{ palm: {x, y, angle}, fingers: {kind: {angle, scale}} }`。

### 渲染（fingerShape.ts / Hands.svelte）

- `poseAt(angle, scale, aspect)`：在等比空间绕指根旋转，只在指节段做 ≤5% 伸缩，指腹和指甲刚体旋转（指甲 transform 也走等比空间）。
- 手掌 `<g>` 加旋转（等比空间）。
- 测试：对所有约束范围内的姿态，渲染出的轮廓弧长变化 ≤5%。

### 敲击时序（常量集中在 fingerReach.ts）

`STROKE = { prepare, reach, press, release, back }` + 缓动函数常量。
- 准备：指尖微抬；移向：到目标上方；按下：落键，`down` 0→1；释放：`down` 1→0；回位。
- `strokePosition` 返回 `{x, y, contact, down}`，`down` 直接驱动键帽 `--press`（同一 rAF 帧写入 style），键帽下压不再由 `flash` 触发 → 同帧。
- `hold`：按下段后保持时长（Shift 用）。`scale`：时间倍率（演示用）。
- 中断：新动作从当前位置出发（沿用 `strokePosition` 接续），每指一个 stroke。

### Shift

- 字符需要 Shift：对侧小指按 Shift（`keyFor` 已有）。
- 演示：Shift stroke 先开始，目标 stroke 在 Shift 落下后开始，Shift 的 `hold` 延到目标键释放，然后一起抬起回位。
- 真实输入：Shift keydown 时启动"锁存"stroke（hold=∞），下一个非修饰键 stroke 开始时把 hold 收到与其释放对齐；超时 `SHIFT_LATCH_MS` 自动释放。

### 空格

`fingers.ts` 新增常量 `SPACE_THUMB: Hand = 'R'`，空格映射到右拇指；`matches` 对拇指也比较左右手。

### 演示（Hands.demo / Lesson）

- `Hands.demo(code, shift?)`：从基准位出发，按上面时序（倍率 `DEMO_SPEED[slow|mid|fast]`）敲一次再回位。演示 stroke 标记 `demo`，`whenHome` 不等待演示。
- `Lesson`：`phase==='run'`、提示亮起、设置开启、用户 `DEMO_DELAY_MS` 未按键时演示；每 `DEMO_REPEAT_MS` 重复。只调用 `Hands`，不碰 `session`。
- 任意真实按键 → `press()` 先 `cancelDemo()`（演示中的手指从当前位置回位，不跳变），再播放真实反馈。
- 演示中状态：键盘上方显示"看小手示范"小标签；手指箭头弧线虚线流动。

### 透明度 / 遮挡

- 每只手外层 `<g mask>`：mask = 全幅 `HAND_OPACITY`（默认 0.75，可设置）+ 目标键矩形处降到 `HAND_OVER_KEY_OPACITY`（0.5）。矩形由实时测量的键帽矩形换算，带淡入，避免闪烁；整只手不改透明度。
- 负责敲击的手指：填充用该指分区色（`--pinky/--ring/...`），轮廓线加粗。

### 引导

- 目标键：分区色背景 + 粗描边环，不上浮、不提层级。
- 方向提示：手指离目标较远时，从静止指尖到目标键中心画一条淡色虚线弧 + 箭头（同排近键不画）。
- 状态区分：待输入（键高亮+手指高亮+指尖轻点动画）、正确（键帽下压+绿色闪）、错误（错键红色抖动，目标引导保留）、演示（标签 + 流动虚线）。

### 设置

`profile.settings.handDemo?: boolean`（默认开）、`demoSpeed?: 'slow'|'mid'|'fast'`（默认 slow）、`handOpacity?: number`（默认 0.75）。家长区每个档案下加开关、速度三选一、透明度滑块。`setAlwaysHint` 泛化为 `setSettings(id, patch)`。

### 层级

- 删除 `.k.target` 的 `z-index` 与 `translateY`；所有 `.k` 不设 z-index（或统一 0）；`.hands svg` z-index 提到 5。`.kb-wrap` 已 `isolation: isolate`。

### 改动文件

`engine/fingers.ts(+test)`、`engine/fingerReach.ts(+test)`、`ui/components/fingerShape.ts(+test)`、`ui/components/Hands.svelte`、`ui/components/Keyboard.svelte`、`app.css`、`ui/pages/Lesson.svelte`、`ui/pages/Parent.svelte`、`ui/state.svelte.ts`、`store/db.ts`。

### 对练习/计分的影响

`session.press`、计分、统计路径不改；演示只调 `Hands`。`whenHome` 语义保持（只等真实按键动画）。`homeOf(' ')` 会从 `f` 变为 `j`（空格改右手），检查调用处影响。
