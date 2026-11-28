# 输入法实机验证 · 测试说明

## 打开页面

在项目根目录运行：

```bash
npx vite spike --host
```

终端会打印两个地址：
- 本机：`http://localhost:5173/ime.html`
- 局域网（Windows 电脑、iPad 用）：`http://<这台 mac 的 IP>:5173/ime.html`，确保设备和 mac 在同一 Wi‑Fi。

## 每个环境的步骤

1. 打开页面，**切到中文输入法（中文模式）**。
2. 点一下页面空白处（让窗口获得焦点，但不要点任何文字），状态行应显示"页面有焦点"。
3. 直接敲 `asdf jkl;`。
4. 截图整个页面（含顶部浏览器信息和下方表格）发给我。
5. 按 Esc 清空，**把 Caps Lock 打开**再敲一遍 `asdf`，再截一张。
6. （mac）如果系统设置里"用 Caps Lock 切换中英文"是开着的，按一下 Caps Lock 切换后再敲一遍，截一张。

## 要测的环境

| 环境 | 浏览器 | 输入法 | 截图 |
| --- | --- | --- | --- |
| Windows | Chrome、Edge | 微软拼音 | ☐ |
| Windows | Chrome、Edge | 搜狗 | ☐ |
| mac | Safari、Chrome | 系统拼音 | ☐ |
| iPad + 外接键盘 | Safari | 系统拼音 | ☐ |

## 怎么看结果

- 顶部 `asdf jkl;` 变绿、出现"✅ 全部拿到正确英文字符"：这个环境下不聚焦输入框就能绕过输入法。
- 表格里出现红色行（`Process`、`229`、`Dead`、`Unidentified`、`isComposing`）：输入法拦截了按键，正式版需要暂停并提示切换。
- 灰色斜体行是附带记录的焦点、composition 事件，仅供参考。
