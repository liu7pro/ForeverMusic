# SPlayer Next · Material You 换肤

对已安装的 **SPlayer Next 1.2.1** 做 Material You（Material Design 3）界面换肤：不改主进程、播放引擎、网络请求与数据库，只向它的 `resources/app.asar` 注入一层独立实现的 Material You 主题（动态取色引擎 + 样式覆盖 + 壁纸取色面板）。

| 深色 · 珊瑚默认主题 | 浅色 · 珊瑚默认主题 |
| --- | --- |
| ![深色首页](docs/preview-dark.png) | ![浅色首页](docs/preview-light.png) |

| Material You 壁纸取色面板 | 设置（Material You 开关 / 卡片） |
| --- | --- |
| ![壁纸取色](docs/preview-seed-picker.png) | ![设置](docs/preview-settings.png) |

---

## 1. 换肤内容

| 模块 | 说明 |
| --- | --- |
| 动态取色引擎 | `theme/material-you.js` 读取 SPlayer 当前主题主色 / 主色容器，使用 CIELAB / CIELCH 生成完整 Material 3 色调方案：`primary / on-primary / primary-container / on-primary-container`、`secondary`、`tertiary`、`error`、`surface / surface-dim / surface-bright`、`surface-container-lowest/low/container/high/highest`、`on-surface / on-surface-variant`、`outline / outline-variant`、`inverse-*`，并映射到 SPlayer 运行时变量 `--s-*`。浅色 / 深色随 SPlayer 外观模式实时切换；跟随 SPlayer 的主题色来源（默认主色 / 自定义主色 / 封面取色）。 |
| 壁纸取色 FAB + Bottom Sheet | 右下角 Material You FAB 打开底部面板，提供 8 组壁纸种子色（珊瑚 / 紫罗兰 / 森林 / 海洋 / 落日 / 玫瑰 / 青柠 / 靛蓝）、跟随 SPlayer 主题色、以及 Chromium `EyeDropper` 屏幕取色（不可用时给出提示）。选择立即生效并持久化到 `localStorage`（键 `material-you:seed`）；打开全局弹窗 / 沉浸播放器时自动隐藏，不遮挡控件。 |
| 色调表面与背景 | 应用背景使用主色 / 第三色低透明度径向光晕 + 中性表面；卡片、面板、侧栏、底部播放栏按 `surface-container-*` 层级着色，替代原来的纯锌灰表面。 |
| 形状系统 | 圆角整体放大到 M3 形状尺度：卡片 / 面板 24–28px、封面 20px、底部悬浮播放栏 28px、侧栏悬浮导航抽屉 28px、弹窗 28px、菜单 16px、按钮 / 开关 / 导航项全圆角。 |
| 导航抽屉 | 侧栏改为悬浮圆角 Material You 导航抽屉；导航项为 46px 药丸，激活项使用 `secondary-container` + `on-secondary-container` 药丸指示器（隐藏原左侧细竖条），悬停 / 按压带状态层与缩放反馈。 |
| 顶栏与搜索栏 | 搜索栏改为 48px 全圆角 M3 Search Bar（`surface-container-high`、聚焦主色描边）；顶栏图标按钮使用圆形状态层；窗口拖拽区域与原有行为不变。 |
| 首页 | 每日推荐 Hero 卡片改为 `primary-container → surface-container → surface-container-high` 的 M3 表达性渐变；四张快捷卡片改为低容器色 + 主色容器图标块 + 悬浮抬升；空状态虚线框改为 24px 圆角。 |
| 按钮 / 标签 / 输入 | `.s-button` 统一药丸 + 600 字重 + 状态层与按压缩放；主按钮使用 `primary`； tonal 按钮使用 `secondary-container`；输入框 / 下拉 / 分段控件保持 SPlayer 原有交互并适配新色调。 |
| 开关 | 所有 `role="switch"` 改为 Material 3 开关：52×32 轨道、未选中 2px 描边 + 16px 滑块、选中 `primary` 填充 + 24px `on-primary` 滑块，带弹性位移动画。 |
| 底部播放栏 | 改为悬浮 28px 圆角 Dock（`surface-container-high` 半透明 + 背景模糊 + 双层阴影 + 1px 描边）；播放进度条内缩到 Dock 顶部；主播放按钮改为 52px 主色填充圆形；其余控制按钮改为 `on-surface-variant` + 主色悬停状态层；封面 16px 圆角。 |
| 弹窗 / 菜单 / 提示 | `role="dialog"` / `alertdialog` 28px 圆角 + `surface-container-high` + 高 Elevation 阴影；菜单 / 列表框 16px 圆角；提示气泡与 Slider 浮层使用 `surface-container-highest`。 |
| 字体与排版 | Windows 优先 `Segoe UI Variable Display / Text`，中文回退 `Microsoft YaHei UI / Microsoft YaHei / Noto Sans SC`；主标题 34px / 700 字重 / 负字距，分区标题 20px / 600。 |
| 沉浸播放器 / 评论 / 歌单弹窗 | 保留 SPlayer 原有封面动态取色沉浸背景与布局，仅继承圆角、字体、弹窗与开关样式；全屏播放器打开时自动隐藏 FAB。 |
| 无障碍与减少动效 | 保留键盘焦点环（2px 主色 outline + 2px offset）；所有新增过渡使用 M3 标准 / 强调缓动；SPlayer 自带的 `data-reduced-motion` 规则继续生效。 |

---

## 2. 目录结构

```
splayer-next-material-you/
├─ README.md
├─ theme/
│  ├─ material-you.css      # Material You 视觉层（形状 / 表面 / 组件 / 动效）
│  └─ material-you.js       # 动态取色引擎 + FAB / Bottom Sheet 壁纸取色
├─ scripts/
│  └─ apply.mjs             # 纯 Node 无依赖：向 app.asar 注入 / 更新 / 恢复主题
└─ docs/
   ├─ preview-dark.png
   ├─ preview-light.png
   ├─ preview-seed-picker.png
   └─ preview-settings.png
```

---

## 3. 应用方式

要求：Node.js ≥ 18，Windows / macOS / Linux。**操作前请先完全退出 SPlayer Next**（包括托盘进程）。

```bash
# 方式一：直接指定 SPlayer-Next 安装目录（自动定位 resources/app.asar）
node splayer-next-material-you/scripts/apply.mjs "C:\Users\wslaoliu7a\Desktop\WorkSpace\ForeverMusic\SPlayer-Next"

# 方式二：指定 app.asar 文件
node splayer-next-material-you/scripts/apply.mjs "C:\Program Files\SPlayer-Next\resources\app.asar"

# 方式三：不修改原文件，输出到新的 app.asar
node splayer-next-material-you/scripts/apply.mjs "C:\Program Files\SPlayer-Next" --output "D:\themed-app.asar"

# 恢复原始界面（从 app.asar.material-you.bak 还原）
node splayer-next-material-you/scripts/apply.mjs "C:\Program Files\SPlayer-Next" --restore
```

脚本行为：

1. 首次原地应用时，在 `app.asar` 同目录创建 `app.asar.material-you.bak`（只备份一次原始文件，重复应用不会覆盖备份）。
2. 只修改 `out/renderer/index.html`，并在 `out/renderer/` 下新增 `material-you.css`、`material-you.js`。
3. 重建 ASAR 时保留原有所有条目、`unpacked` 标记、符号链接与目录结构；仅重算被替换 / 新增文件的 `size`、`offset` 与 SHA-256 `integrity`（含 4 MiB 分块）。
4. 支持重复运行以更新主题文件；再次运行脚本时若检测到已有主题会直接替换主题文件与注入标签，不会重复堆积。

> Windows 下如果安装目录在 `C:\Program Files\...`，需要以管理员身份运行终端，或直接对用户目录下的 SPlayer Next 副本应用（本仓库工作区中的 `SPlayer-Next` 副本已应用）。

---

## 4. 实现说明

### 4.1 注入点

`theme/material-you.css` 与 `theme/material-you.js` 被放入 `app.asar` 的 `out/renderer/`，并在 `out/renderer/index.html` 的 `</head>` 前注入：

```html
<!-- material-you:start -->
<link rel="stylesheet" href="./material-you.css" />
<script defer src="./material-you.js"></script>
<!-- material-you:end -->
```

- CSS 通过 `!important` 覆盖 SPlayer 的运行时变量与 UnoCSS 工具类；同时保留 SPlayer 自身的布局、滚动、路由、快捷键、歌词、音频、托盘、更新等全部逻辑。
- JS 只操作 DOM 与 `localStorage`（`material-you:seed`），不访问网络、不修改主进程 IPC；通过 `MutationObserver` 监听 `<html>` 的 `style / class / data-appearance-style` 变化，在 SPlayer 切换主题或封面取色后自动重算整套 M3 色调。
- 所有颜色计算在本地完成：sRGB → 线性 RGB → XYZ(D65) → CIELAB → LCH；按 M3 音调（tone 0–100）生成色板，并在 CIELAB 色域边界内二分裁剪到 sRGB。

### 4.2 动态取色与 SPlayer 主题的关系

- 默认（未选择壁纸种子色）：从 SPlayer 当前生效的 `--s-primary` / `--s-primary-container` 提取色相，保持与 SPlayer 设置中的「主题模式」「主题色来源（默认 / 自定义 / 封面取色）」一致。
- 选择了壁纸种子色：使用该种子色的色相生成 Material You 色板，浅色 / 深色仍跟随 SPlayer 外观模式；点击「跟随 SPlayer 主题色」清除种子色并恢复跟随。
- 生成的主色、容器色、中性表面色会同时写入 `--s-*`（供 SPlayer 原有组件使用）与 `--my-*`（供主题样式使用）。

### 4.3 版本与验证

- 验证对象：SPlayer Next **1.2.1**（`package.json` `splayer-next@1.2.1`，Electron 应用，Windows x64）。
- 原始 `resources/app.asar`：19,678,931 字节，SHA-256 `80333f8566d3cb17c09100f293ebd1cf5782df9f3c2bfe1adbef9d6502fd5eba`。
- 应用主题后 `resources/app.asar`：19,714,632 字节，SHA-256 `67c38f21eaa0b8006db4350a8b3645139c9096edb68287b76fc449e8435f1df3`（首次应用；重复应用会因注入标签空白归一化小 2 字节，功能一致）。
- 已在 Windows 桌面实际启动验证：冷启动加载主题、深色 / 浅色切换、跟随 SPlayer 主题色、8 组壁纸种子色切换、屏幕取色按钮、全局设置弹窗（Material You 开关 / 卡片）、完整播放器与评论 / 添加到歌单弹窗、侧栏导航切换、底部 Dock、FAB 在弹窗 / 全屏播放器下自动隐藏。
- 说明：SPlayer Next 是上游项目（AGPL-3.0）；本目录仅为本地界面换肤层，不包含或修改上游源码，不改变其功能与网络行为。如果上游版本更新导致 `app.asar` 布局变化（例如 `out/renderer/index.html` 不再存在），脚本会报错中止，不会破坏原文件（已有 `.bak` 备份）。

---

## 5. 常见问题

- **应用后界面没变化？** 确认完全退出了 SPlayer Next（任务管理器结束 `SPlayer-Next.exe` 所有进程，包括托盘 / 子进程）后重新启动。
- **想恢复原版 UI？** 运行 `--restore`，或手动用 `app.asar.material-you.bak` 覆盖 `app.asar`。
- **Program Files 写入被拒绝？** 使用管理员终端，或把整个 SPlayer-Next 目录复制到用户目录后再应用。
- **如何改默认主题色？** 点击右下角 Material You FAB 选择色块；或在 SPlayer 设置 → 外观设置 → 主题色来源中选择自定义 / 封面取色，主题会跟随其色相。
