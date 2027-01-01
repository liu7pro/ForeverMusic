# Forever Music · Material You 界面与改名

本目录保存 **Forever Music** 桌面端的 Material You 界面源码、改名/清理说明、应用脚本与验证截图。

> 工作区中的客户端已完整改造为 **Forever Music**：目录与可执行文件改名为 `Forever Music` / `Forever Music.exe`，界面、启动页、图标、协议文案、关于页、设置页、窗口标题、托盘与主进程可见字符串均已替换，界面上不再出现原品牌痕迹；用户数据目录已迁移到 `%APPDATA%\Forever Music`。

| 首页 · Material You | 全屏设置 · 关于软件 |
| --- | --- |
| ![首页](docs/preview-home.png) | ![关于软件](docs/preview-settings-about.png) |

| 设置 · 配色方案（壁纸取色） | 配色方案 · 绿色种子色 |
| --- | --- |
| ![配色方案](docs/preview-palette.png) | ![绿色配色](docs/preview-palette-green.png) |

| 命令面板 · 圆角搜索框（已修复方框描边） |
| --- |
| ![搜索](docs/preview-search.png) |

---

## 1. 本次更新内容

| 需求 | 实现 |
| --- | --- |
| 改名为 Forever Music | 界面侧栏品牌字标、启动页标题/版权/Logo、关于页应用卡、设置页底部版本条、窗口标题、托盘提示、应用图标（`favicon*` / `logo*` / `tray*` / `uninstallerIcon`）、安装包元数据（`package.json` `name / productName / desktopName / author / homepage / repository / bugs`）、主进程可见字符串（窗口标题、托盘、UA、MCP 服务名与描述、外部 API 名称、备份文件名、AppUserModelId、更新源）、协议文本、歌词导出水印、桌面歌词 / 灵动岛 / 任务栏歌词兜底文案全部替换；工作区目录与可执行文件改名为 `Forever Music` / `Forever Music.exe`；用户数据从旧目录复制迁移到 `%APPDATA%\Forever Music`。 |
| 配色移入设置 | 移除主界面右下角的悬浮配色 FAB 与 Bottom Sheet；在设置侧栏「外观设置」之后新增「配色方案」入口，提供 8 组壁纸种子色、跟随应用主题色、`EyeDropper` 屏幕取色、实时预览卡片与十六进制色值、当前状态提示；选择立即生效并持久化到 `localStorage` 的 `material-you:seed`。 |
| 关于页创作者 | `getContributors` 改为返回本地创作者 `liu7pro`（头像打包在应用内 `images/liu7pro.png`，离线可用）；关于页分区标题改为「创作者 / Creator」；隐藏「特别致谢」「社区与资讯」「环境信息」三个区块，仅保留应用信息、更新设置与创作者卡片。 |
| 去掉布局模式 | 从设置定义中删除 `appearance.layoutMode` 的「布局模式」选项；运行时通过 Pinia 强制 `appearance.layoutMode = "default"`，即使旧配置里保存过其他值也不会生效。 |
| 完善动画 | 路由过渡（`route-fade` / `route-slide` / `route-zoom`）改为 M3 强调缓动 + 位移/缩放；导航激活药丸弹入动画；侧栏 / 设置导航切换动画；底部播放 Dock 上浮入场；卡片悬浮抬升与图标旋转；弹窗 / 菜单缩放淡入淡出；全屏设置整页上滑缩放 + 关闭淡出；配色面板入场与色块选中动画；主题换色时表面 / 卡片 / 按钮 / 开关颜色平滑过渡；保留 `data-reduced-motion` 与 `prefers-reduced-motion` 降级。 |
| 修复图片中的方框 | 删除 `input:focus-visible` 的方形 outline；命令面板与设置页搜索框改为 999px 药丸容器 + `focus-within` 圆角主色焦点环，输入框自身不再出现方框描边。 |
| 设置全屏布局 | 设置弹窗改为 `100vw × 100vh` 全屏覆盖、无圆角、无边框；左侧 320px Material You 导航栏（返回按钮、品牌标题、药丸搜索框、药丸导航项、底部 Forever Music 版本条），右侧内容区最大宽度 920px 居中、留白 44/56/72px；右上角圆形关闭按钮悬停旋转；整页打开/关闭带缩放位移动画。 |
| 移除灵动岛歌词 | 从设置分类移除 `dynamicIslandSection` 与字体配置的 `dynamicIsland` 目标；删除托盘菜单灵动岛项、快捷键 `window.toggleDynamicIsland`（主进程与渲染端定义/处理器）、启动时恢复灵动岛窗口逻辑；主进程 `toggleDynamicIslandWindow` 改为仅关闭并返回 `false`，`window:isDynamicIslandOpen` 恒返回 `false`；引导页歌词说明去掉灵动岛文案。设置 15 个分类逐页扫描「灵动岛 / Dynamic Island」全部 clean。 |
| 修复设置弹窗闪烁 | 全屏设置样式增加 `:has(.w-70 nav)` 首帧兜底选择器（不依赖 JS 属性），同时在 MutationObserver 微任务中同步标记 `data-fm-settings`，保证弹窗插入后、浏览器首次绘制前就处于全屏样式；实测首帧即 1280×800（动画缩放中）、圆角 0、`transform: none`，不再闪现旧居中弹窗。 |
| 品牌痕迹清理 | 设置 15 个分类逐页扫描旧品牌关键词可见文本全部为 clean；首页、全屏播放器可见文本同样 clean；窗口标题为 `Forever Music`。 |

---

## 2. 目录结构

```
forever-music-material-you/
├─ README.md
├─ theme/
│  ├─ material-you.css      # Material You 视觉层、全屏设置、配色面板、动画、焦点修复
│  └─ material-you.js       # 动态取色引擎 + 设置集成（配色方案 / 关于页清理 / 布局模式强制默认）
├─ scripts/
│  └─ apply.mjs             # 纯 Node 无依赖：应用 / 更新 / 恢复主题层
└─ docs/
   ├─ preview-home.png
   ├─ preview-settings-about.png
   ├─ preview-palette.png
   ├─ preview-palette-green.png
   └─ preview-search.png
```

---

## 3. 应用 / 恢复主题层

要求 Node.js ≥ 18，操作前请完全退出 Forever Music。

```bash
# 对工作区客户端应用 / 更新主题层
node forever-music-material-you/scripts/apply.mjs "C:\Users\wslaoliu7a\Desktop\WorkSpace\ForeverMusic\Forever Music"

# 输出到新的 app.asar（不修改原文件）
node forever-music-material-you/scripts/apply.mjs "C:\Users\wslaoliu7a\Desktop\WorkSpace\ForeverMusic\Forever Music" --output "D:\themed-app.asar"

# 恢复原始 app.asar（从 app.asar.material-you.bak）
node forever-music-material-you/scripts/apply.mjs "C:\Users\wslaoliu7a\Desktop\WorkSpace\ForeverMusic\Forever Music" --restore
```

脚本只修改 `out/renderer/index.html` 并写入 `out/renderer/material-you.css` / `material-you.js`；重建 ASAR 时保留全部原条目、`unpacked` 标记、链接与 SHA-256 `integrity` 重算逻辑。

> 说明：工作区中的 Forever Music 已经完成改名 + 主题注入；本脚本用于更新主题层或恢复到原始客户端。改名涉及的图标、元数据与主进程字符串已直接写入工作区客户端，变更清单见上表。

---

## 4. 版本与验证

- 客户端：**Forever Music 1.2.1**（基于本地 1.2.1 客户端改造，Electron Windows x64）
- 目录：`C:\Users\wslaoliu7a\Desktop\WorkSpace\ForeverMusic\Forever Music\Forever Music.exe`
- 改造后 `resources/app.asar`：19,229,305 字节，SHA-256 `686c477edb11a263679777f731f4785ab9566631f4bf253eb70381ad82baa55d`
- 原始备份 `resources/app.asar.material-you.bak`：19,678,931 字节，SHA-256 `80333f8566d3cb17c09100f293ebd1cf5782df9f3c2bfe1adbef9d6502fd5eba`
- 可执行文件 `Forever Music.exe`：SHA-256 `80b4547215d135328b69f4fe45e3204dade46c6597ef3a9587d197b7993a4223`
- 已实际启动验证：改名后的客户端冷启动正常、用户数据迁移成功；全屏设置与返回按钮；配色方案入口、8 组种子色切换、跟随主题色、屏幕取色按钮、实时预览色值；关于页仅显示创作者 `liu7pro`；外观设置中不再出现「布局模式」；命令面板搜索框为药丸圆角且无方形焦点框；全屏播放器、设置 15 个分类与首页可见文本均无旧品牌痕迹。
- 图标：`out/renderer/icons/` 与 `resources/app.asar.unpacked/public/icons/` 下的 `favicon*`、`logo*`、`tray/tray*` 已替换为 Forever Music 唱片圆环标志；`uninstallerIcon.ico` 同步替换。
- 说明：`C:\Program Files` 下的旧安装副本因当前进程无管理员权限未改动；请运行工作区中的 `Forever Music\Forever Music.exe`。上游代码许可保持 AGPL-3.0。
