# 小八打字岛 · 全站前端设计规范

所有页面统一遵循 **“海岛键帽手绘风”**，与标杆页面 [PostOffice.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/PostOffice.svelte)、[Harbor.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Harbor.svelte)、[Wardrobe.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Wardrobe.svelte) 及 [visual-spec-activities.md](file:///Users/ronny/VscodeProjects/kids-typing/docs/visual-spec-activities.md) 保持一致。

---

## 1. 视觉令牌（`src/styles/tokens.css`）

- **墨线与纸面**：主描边 `--ink`（`#2a2838`），粗度 `--bw`（`3px`）；次要文字 `--ink-soft`（`#6b6880`）；底纸 `--paper`（`#fff7e8`）配波点纹理，暖底 `--paper-2`（`#ffebc9`），卡片白 `--card`（`#fffdf8`）。
- **语义与指法色板**：
  - 小指 `--pinky`（`#ff7b6b`）
  - 无名指 / 强调金 `--ring`（`#ffbe2e`）
  - 中指 / 达标绿 `--middle`（`#3fbf84`）
  - 食指 / 主操作蓝 `--index`（`#3a9bef`）
  - 拇指紫 `--thumb`（`#ae95f0`）
  - 海洋底 `--sea`（`#bfe6f2`）、`--sea-2`（`#9fd7ea`）
  - 正确 `--good`（`#2fae6b`）、错误 `--bad`（`#ee4b55`）
- **字体层级**：
  - 标题：`--f-head`（站酷快乐体 `ZCOOL KuaiLe`）
  - 正文：`--f-body`（系统无衬线）
  - 打字字符：`--f-type`（`Andika`）
  - 数字指标：`--f-num`（`Baloo 2`）

---

## 2. 键帽控件与容器原子（`src/styles/primitives.css`）

- **键帽基类 `.cap`**：`3px solid var(--ink)` 描边、圆角 `var(--r)`（`18px`）、`box-shadow: 0 6px 0 var(--ink)`；按钮点击按压下沉 `4px` 并缩短阴影。
- **按钮层级**：
  - 同屏最多一个 `.cap.btn.primary` 主按钮，确保在 `1280×720` 桌面首屏内完整可见。
  - 次要入口统一使用白底 `.cap.btn`（可配 `.pbadge` 或柔色图标底块），禁止在非主按钮上随意堆砌高饱和内联色块。
- **表单与切换控件**：
  - 分段切换（如登录/注册、家长区 Tab、示范速度、排行榜分类、家庭内容筛选）：统一复用 [SegTabs.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/components/SegTabs.svelte)（`mode="tabs" | "group"`、`variant="pills" | "track"`、`size="sm" | "md"`），不要重复手写 `aria-selected` / 方向键切换逻辑。
  - 开关：使用 `.switch`（46×26 圆角轨道 + 墨线圆钮），禁止直接裸露未修饰的 `<select>`、`<input type="range">` 或 `<details>` 充当核心表单。
  - 模态弹窗：统一复用 [ModalSheet.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/components/ModalSheet.svelte)（内置 `.veil.on` + `.cap.sheet` + 标题栏与关闭按钮，`busy` 时禁用关闭，自动支持 `Escape` 与点击遮罩关闭）。
  - 空状态：统一复用 [EmptyState.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/components/EmptyState.svelte)（虚线暖纸底容器 + `<Icon />` 或 `art` 自定义 SVG 插画 + 引导语 + 可选 `action`）。

---

## 3. 图标与插画体系

- **禁止使用系统 Emoji 作为页面主视觉**（如卡片头图、统计卡图标、按钮前导图标、空状态大图）。Emoji 仅可出现在轻量提示语或数据规则定义中。
- **线性功能图标**：统一使用 [Icon.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/components/Icon.svelte)（`24×24` 视口、`2.2` 粗圆头描边、`currentColor`），搭配 `.pbadge`（44×44 圆角方框，底色复用 `.c-sea` / `.c-sun` / `.c-green` / `.c-red` / `.c-violet`）。
- **主题插画徽章**：
  - 出海玩法使用 [ActivityEmblem.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/activities/ActivityEmblem.svelte)
  - 雨滴游戏使用 [GameEmblem.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/components/GameEmblem.svelte)
  - 两者共享 `64×64` 视口、`3px` 墨线与平涂色块规范。

---

## 4. 布局、响应式与作用域约定

- **内容对齐**：内容型页面使用 `.screen.on.content-screen` 配合 `.pagecol`（最大宽度 `--page: 1600px`），[PageHeader.svelte](file:///Users/ronny/VscodeProjects/kids-typing/src/ui/components/PageHeader.svelte) 与正文保持同一左右边界。
- **孩子端视口基线**　练习面向电脑和实体键盘。常用视口为 **1280×720 / 1440×900**，最小窗口宽度为 **1024 CSS 像素**。额外检查 1024×600 下的主操作、关卡和手影。低于 1024 时提示放大，练习暂停，恢复宽度后由孩子手动继续。手机（390×844）与平板（820×1180，包括桌面模式）只展示电脑使用提示，横屏及外接键盘不改变设备限制。提示页不得横向溢出，也不预缓存练习资源。
- **样式作用域**：新页面或重做页面的专属样式一律写在对应 `.svelte` 组件的 `<style>` 中（利用 Svelte 原生 scoped CSS），避免往 [src/app.css](file:///Users/ronny/VscodeProjects/kids-typing/src/app.css) 追加新全局规则；避免使用 `.steps`、`.card`、`.field`、`.bubble`、`.progress` 等已在全局占用的通用类名。
