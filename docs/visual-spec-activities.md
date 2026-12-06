# 玩法页视觉规范（出海码头）

家长的硬要求：**新增页面必须好看**。功能对但界面像表单的页面不允许上线。

## 总体风格：海岛港口图鉴

沿用全站的“键帽”玩具风格，参照做得好的页面：小八衣橱（`src/ui/pages/Wardrobe.svelte`）、地图（`src/ui/pages/Map.svelte`）、出海码头（`src/ui/pages/Harbor.svelte`）、玩法外壳（`src/ui/pages/Activity.svelte`）。

- **墨线**：描边统一用 `var(--ink)`（#2a2838），粗 `var(--bw)`（3px）。插画线宽 3–4，圆角端点。
- **键帽阴影**：可点的东西都用 `.cap`，或自己写 `box-shadow: 0 6px 0 var(--ink)`。按下时 `translateY` 并缩短阴影。大面板圆角 22–30px，小件 12–18px。
- **字体**：
  - 标题：`var(--f-head)`（站酷快乐体），`font-weight: 400`。
  - 数字：`var(--f-num)`（Baloo 2）。
  - 孩子要打的字：`var(--f-type)`（Andika），字号 ≥ 36px，是页面视觉焦点。
  - 正文 16–17px；提示 13–14px，用 `var(--ink-soft)`。
- **主题色**：外壳已在祖先元素上设好 `--act-tint`（浅底）和 `--act-deep`（强调色），见 `src/activities/look.ts`。玩法页的主色只能来自这两个变量，再配全站色板：`--paper`、`--card`、`--sea`、`--good`、`--bad`、`--ring`（金）。不要各页自造一套颜色。
- **徽章**：玩法图标统一用 `src/activities/ActivityEmblem.svelte`。

## 必须做到

1. **不用 emoji 当主视觉**。场景、物件、空状态都用内联 SVG 插画，风格同 `ActivityEmblem.svelte`：墨线、平涂、少量高光。emoji 只能出现在小提示文字里。
2. **每个玩法有一个场景**：顶部或左侧有一块用 `--act-tint` 做底的插画舞台，比如沙滩、邮筒、书架、画板，让人一眼看出“这是在哪儿玩”。
3. **HUD 条**：计时、得分、进度做成一排胶囊 chip（白底、2px 墨线、数字用 `--f-num`），放在舞台上方。
4. **打字区是主角**：当前要打的字放大居中；已打对的字母变 `--good` 底色；当前位置有 `--act-deep` 的下划线或闪烁光标。
5. **反馈动效**：答对时弹一下或冒星星，答错时轻摇。只用 `transform`/`opacity`，0.15–0.4s。祖先 `.still`（动画关闭）和 `prefers-reduced-motion` 下必须全部静止。
6. **空状态要有插画**：一张小 SVG 场景、一句孩子能懂的话、一个主按钮。不允许只有一行字。
7. **布局饱满**：游戏区宽 `min(100%, 860px)`，不要缩在页面中间一小块、下面大片空白。双栏在 ≤ 720px 改单栏。
8. **窄屏**：390px 宽无横向滚动，触控目标 ≥ 40px。
9. **列表和条目**（信件、书本、作品、商品）做成有质感的“实物”：信封、书脊、卡片、货架格子，不要做成白色表格行。
10. **按钮**：用现有 `.cap.btn`，主操作加 `.primary`。同屏最多一个主按钮。

## 不允许

- 改玩法逻辑、计分、证据、存档字段（`logic.ts`、`content/packs/`）。只动 `View.svelte` 和玩法目录内的子组件、样式。
- 改共享文件：`src/app.css`、`src/ui/pages/Activity.svelte`、`src/ui/pages/Harbor.svelte`、`src/activities/look.ts`、`src/activities/ActivityEmblem.svelte`。需要共享的东西写在自己玩法目录里。
- 加依赖、图片或字体文件。
- 全局类名撞车：不要用 `.progress`、`.field`、`.bubble`、`.card`、`.drop` 这类 `app.css` 里已有的通用名，玩法内用带前缀的类名。

## 验收

- `npm run lint`（包括 `prettier --check .`）、`npm run typecheck`、`npm test` 全部通过。
- Claude 会在 1180×820 和 390×844 两个尺寸逐页截图审美，不达标会返工。
