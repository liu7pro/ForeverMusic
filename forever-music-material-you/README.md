# Forever Music · Material You 界面与改名

本目录保存 **Forever Music** 桌面端的 Material You 界面源码、改名 / 清理说明、应用脚本与验证截图。

> 工作区中的客户端已完整改造为 **Forever Music**：目录与可执行文件为 `ForeverMusic\ForeverMusic.exe`，资源管理器中的文件版本信息（ProductName / FileDescription / CompanyName / OriginalFilename / InternalName）与图标均为 ForeverMusic / liu7pro，界面、启动页、图标、关于页、设置页、窗口标题、托盘与主进程可见字符串均已替换；用户数据位于 `%APPDATA%\Forever Music`。

| 首页 · Material You | 全屏设置 · 关于软件 |
| --- | --- |
| ![首页](docs/preview-home.png) | ![关于软件](docs/preview-settings-about.png) |

| 设置 · 配色方案（跟随歌曲封面主题色） | 配色方案 · 绿色种子色 |
| --- | --- |
| ![配色方案](docs/preview-palette.png) | ![绿色配色](docs/preview-palette-green.png) |

| 命令面板 · 圆角搜索框（已修复方框描边） |
| --- |
| ![搜索](docs/preview-search.png) |

---

## 1. 更新内容

| 需求 | 实现 |
| --- | --- |
| 改名为 Forever Music | 界面侧栏品牌字标、启动页标题 / 版权 / Logo、关于页应用卡、设置页底部版本条、窗口标题、托盘提示、应用图标（`favicon*` / `logo*` / `tray*` / `uninstallerIcon` / `appx` 平铺图 68 张）、安装包元数据（`package.json` `name / productName / desktopName / author / homepage / repository / bugs`）、主进程可见字符串（窗口标题、托盘、UA、MCP 服务名与描述、外部 API 名称、备份文件名、AppUserModelId、更新源）、协议文本、歌词导出水印、任务栏歌词兜底文案全部替换；目录与可执行文件改名为 `ForeverMusic` / `ForeverMusic.exe`；可执行文件版本信息使用 `rcedit` 改写为 `ForeverMusic` / `liu7pro` 并替换图标，资源管理器中不再显示 SPlayer Next / imsyy。 |
| 我喜欢的音乐仅在线 | 移除「本地 / 在线」切换，只保留在线喜欢列表；侧栏「我的歌单」移除本地 / 在线下拉；创建歌单只创建在线歌单；状态默认 `myPlaylistSource = "online"`、`likedPageTab = "online"`。 |
| 去掉 AI 集成 | 从设置定义中删除 `aiIntegrationCategory`，设置侧栏不再出现「AI 集成」。 |
| 去掉桌面歌词 | 删除「桌面歌词」设置分区与字体目标、快捷键 `window.toggleDesktopLyric`（主进程与渲染端定义 / 处理器）、托盘菜单项、播放栏按钮与启动恢复逻辑；主进程 `toggleDesktopLyricWindow` 仅关闭并返回 `false`，`window:isDesktopLyricOpen` 恒返回 `false`；引导页歌词说明去掉桌面歌词文案。 |
| 关于页 | 创作者改为本地静态列表 `liu7pro`、`szyiye`、`cangqiongya`、`weilanlh`（头像打包在应用内 `images/liu7pro.png`、`images/szyiye.png`、`images/cangqiongya.png`、`images/weilanlh.png`，离线可用，标签均为 Creator）；分区标题为「创作者 / Creator」；隐藏「更新 / 更新通道」「特别致谢」「社区与资讯」区块，保留并显示「环境信息」；保留「检查更新」「打开日志」，新增「GitHub 仓库」按钮打开 `https://github.com/liu7pro/ForeverMusic`；更新检查仓库名修正为 `liu7pro/ForeverMusic`（原误写 `Forever Music` 导致 releases.atom 404）；仓库暂无 Release 时不再报错，按「已是最新版本」处理；新增「支持」区块，显示「加入 DomeOS Team 以获得 ForeverMusic 支持 / 点击加入 QQ 群」，点击打开 `https://qm.qq.com/q/YLoryjdH6s`；版本号统一为 1.0.0；版权信息改为 `© 2026 DomeOS Team`；应用英文字体改为 Anthropic Sans（内置 `fonts/AnthropicSans-Romans.woff2`、`fonts/AnthropicSans-Italics.woff2`，字重 300–800，中文回退现有字体）；新增多语言支持：自动（跟随系统语言）、English (United States)、Русский (Россия)、Українська (Україна)、日本語 (日本)、한국어 (대한민국)、中文 (简体)、中文 (繁體)，内置 ru/uk/ja/ko/zh-TW 全套界面文案（1759 条），托盘/任务栏歌词同步本地化，关于页支持区块随语言切换；移除重复的「配色方案」侧栏入口与面板，主题色统一由「外观设置 → 主题与颜色」控制（默认主题色 / 自定义颜色 / 跟随歌曲封面主题色 / 无主题色），Material You 色调引擎改为读取原生主题状态，移除「全局着色」开关并强制关闭；关于软件页左键连续点击应用图标 5 次（2.5 秒内）打开彩蛋链接 `https://www.bilibili.com/video/BV1GJ411x7h7`。 |
| 去掉导入插件 | 删除插件管理页的 `pluginManage` 导入区块，仅保留已安装列表与插件市场入口；空状态提示改为「当前没有已安装的插件」。 |
| 去掉 Orpheus 协议 | 删除设置项 `system.system.registerOrpheusProtocol`（Orpheus 协议唤起）；主进程启动与配置变更时强制 `setOrpheusProtocolRegistered(false)`。 |
| 修复设置下拉框无法展开 | 不再用 `!important` 覆盖全屏设置弹窗的 `z-index`。弹窗内容与遮罩同用应用动态层级（如 302，内容为后绘制兄弟节点位于遮罩之上），设置内的 Select / 下拉浮层打开时获得更高层级（303），因此「界面语言」等下拉框可正常展开并点击选择。 |
| 降低资源占用 | 启动参数启用 `disable-gpu`（软件合成）：实测私有内存约 431MB → 285MB（-34%），CPU 约 31% → 15%（-53%），界面渲染与设置下拉交互正常；`material-you.js` 的 DOM 扫描节流为无弹窗时最多每 500ms 一次；更新检查把 `net::ERR_*` / 超时 / 连接重置等瞬时网络错误也视为良性，不写错误日志。 |
| 清理剩余报错 | 更新检查遇到仓库暂无 Release（`No published versions on GitHub` / 404）时转为 `upToDate`，并过滤 electron-updater 内部 logger 与 `error` 事件中的此类良性错误，不再产生错误日志；移除未使用的 `fonts/logo.woff2` preload 标签，消除渲染进程预加载警告。 |
| 修复设置弹窗卡在加载中 | 设置弹窗通过 `defineAsyncComponent` + `Suspense` 懒加载 `SettingsContent`，其 `__vitePreload` 等待 3 个懒加载 CSS 的 `load` 事件且失败会抛错，异常时弹窗永久停在「加载中」。修复：① 重写 `__vitePreload` 的 CSS 预加载，先绑定 `load/error` 再插入 `<link>` 并加 4s 超时，预加载失败不阻断模块导入，模块导入失败自动重试 2 次；② `material-you.js` 在应用就绪后预热 3 个懒加载 CSS 与 `SettingsContent` 模块；③ 看门狗检测到设置弹窗仅显示「加载中」超过 3.5s 时自动关闭并通过 `window.api.system.openSettings()` 重新打开重试（每次最多一次）。 |
| 配色方案改版 | 移除面板顶部「Material You」字样；「跟随应用主题色」改为「跟随歌曲封面主题色」，运行时优先从 `--s-cover-base` / `--s-cover` 读取歌曲封面颜色并按其色相生成整套 M3 色调；「屏幕取色」改为「自定义颜色」，点击打开系统 `<input type="color">` 取色器并持久化到 `localStorage` 的 `material-you:seed`；实时预览、十六进制色值与状态提示同步更新。 |
| 默认启用下载 | 主进程、渲染端默认配置与设置定义中 `download.enabled` 默认值改为 `true`，运行时通过 Pinia 强制启用。 |
| 关于页与全屏设置 | 设置弹窗为 `100vw × 100vh` 全屏：320px 导航栏（返回按钮、标题、药丸搜索框、药丸导航、底部 Forever Music 版本条）+ 最大宽度 920px 居中内容区 + 右上角旋转关闭按钮 + 整页打开 / 关闭动画；`:has(.w-70 nav)` 首帧兜底与微任务标记避免旧窗口闪现。 |
| 去掉布局模式 | 删除设置定义中的 `appearance.layoutMode`；运行时通过 Pinia 强制 `appearance.layoutMode = "default"`。 |
| 完善动画与修复搜索框 | 路由过渡、导航药丸、Dock 上浮、卡片悬浮、弹窗 / 菜单、全屏设置与配色面板动画均使用 M3 强调缓动并兼容 `prefers-reduced-motion`；删除 `input:focus-visible` 方形 outline，命令面板与设置搜索框改为 999px 药丸 + `focus-within` 圆角主色焦点环。 |
| 移除灵动岛歌词 | 删除设置分区与字体目标、托盘项、快捷键及启动恢复逻辑；主进程关闭灵动岛开关（IPC 恒返回关闭）。 |
| 品牌文件清理 | 移除 `resources/app.asar.material-you.bak`（原始 SPlayer Next 备份）；替换 `resources/app.asar.unpacked/public/appx` 下 68 张 SPlayer Next 平铺图标为 Forever Music 唱片标志；清理 HKCU Start 磁贴缓存中的 `top.imsyy.splayer-next`。 |

---

## 2. 目录结构

```
forever-music-material-you/
├─ README.md
├─ theme/
│  ├─ material-you.css      # Material You 视觉层、全屏设置、配色面板、动画、焦点修复
│  └─ material-you.js       # 动态取色引擎 + 设置集成（配色方案 / 关于页 / 默认值 / 在线列表）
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
node forever-music-material-you/scripts/apply.mjs "C:\Users\wslaoliu7a\Desktop\WorkSpace\ForeverMusic\ForeverMusic"

# 输出到新的 app.asar（不修改原文件）
node forever-music-material-you/scripts/apply.mjs "C:\Users\wslaoliu7a\Desktop\WorkSpace\ForeverMusic\ForeverMusic" --output "D:\themed-app.asar"

# 恢复原始 app.asar（从 app.asar.material-you.bak）
node forever-music-material-you/scripts/apply.mjs "C:\Users\wslaoliu7a\Desktop\WorkSpace\ForeverMusic\ForeverMusic" --restore
```

脚本只修改 `out/renderer/index.html` 并写入 `out/renderer/material-you.css` / `material-you.js`；重建 ASAR 时保留全部原条目、`unpacked` 标记、链接与 SHA-256 `integrity` 重算逻辑。

> 说明：工作区中的 Forever Music 已经完成改名 + 主题注入 + 功能裁剪；本脚本用于更新主题层或恢复到原始客户端。改名涉及的图标、元数据与主进程字符串已直接写入工作区客户端，变更清单见上表。

---

## 4. 版本与验证

- 客户端：**Forever Music 1.0.0**（基于本地客户端改造，Electron Windows x64）
- 目录：`C:\Users\wslaoliu7a\Desktop\WorkSpace\ForeverMusic\ForeverMusic\ForeverMusic.exe`
- `resources/app.asar`：20,045,312 字节，SHA-256 `80181ac3377a21102d81cb8fee811f14f9d9c4ca2cb4a19acb5b4b0cd6d2304a`
- `ForeverMusic.exe`：SHA-256 `84010bba9feddeb49ed2eeef807a31d4e2c4dadc497f8262a4ed404a99990036`
- 已实际启动验证（Electron CDP 实测）：
  - 「我喜欢的音乐」仅显示「在线」标签，无「本地」；侧栏无「本地歌单」；状态默认在线。
  - 设置侧栏 14 个分类：常规设置、外观设置、配色方案、播放设置、歌词设置、外部歌词、快捷键配置、网络与服务、媒体源配置、下载配置、本地与缓存、插件管理、其他设置、关于软件；无「AI 集成」。
  - 外部歌词页无「桌面歌词」；其他设置页无「Orpheus」；插件管理页无「导入插件」。
  - 关于软件页可见文本为「关于软件 / Forever Music / v1.0.0 / 检查更新 / 打开日志 / GitHub 仓库 / 创作者 / liu7pro / szyiye / cangqiongya / weilanlh」，隐藏区块含「更新 / 特别致谢 / 社区与资讯」，并显示「环境信息」。
  - 配色方案页无「Material You」字样，按钮为「跟随歌曲封面主题色」「自定义颜色」；自定义颜色 `#3366FF` 立即生效并写入 `material-you:seed`，跟随歌曲封面后清除种子并读取封面主色（实测封面粉色生成 `255 179 176` 主色）。
  - 全屏设置弹窗 `z-index: 302`，内部下拉浮层 `z-index: 303` 且位于弹窗之上；「界面语言」下拉正常展开显示「简体中文 / English」并可点击。
  - 设置弹窗预热：启动后 `<head>` 中已注入 `SButton-g28x14Wt.css`、`SRadioGroup-p9VqzmQQ.css`、`chevron-left-DiXE_qpe.css`；实测点击「全局设置」约 0.9s 内进入全屏设置（含菜单点击与轮询），无「加载中」停留；更新检查日志不再请求 `Forever%20Music`，改为 `liu7pro/ForeverMusic`。
  - `download.enabled = true`、`layoutMode = "default"`、`registerOrpheusProtocol = false`、`myPlaylistSource = "online"`、`likedPageTab = "online"`。
  - 可见文本扫描无 SPlayer / imsyy 痕迹。
  - 更新状态实测 `phase = "upToDate"`、`error = null`；重启后主进程日志无 `[error]` / `[warn]`，渲染进程控制台无错误或警告。
- 图标：`out/renderer/icons/` 与 `resources/app.asar.unpacked/public/icons/` 下的 `favicon*`、`logo*`、`tray/tray*`、`uninstallerIcon.ico` 与 `public/appx` 下 68 张平铺图均已替换为 Forever Music 唱片圆环标志。
- 仍存在的 SPlayer Next 系统级残留（当前进程无管理员权限，未删除）：
  - `C:\Program Files\SPlayer-Next\`（含 `SPlayer-Next.exe`，版本信息仍为 SPlayer-Next / imsyy，原始 `resources\app.asar` 与卸载程序）
  - `HKLM\Software\Microsoft\Windows\CurrentVersion\Uninstall\top.imsyy.splayer-next`（显示名 SPlayer Next，链接 splayer-next.imsyy.top）
  - `C:\Users\Public\Desktop\SPlayer Next.lnk` 与 `C:\ProgramData\Microsoft\Windows\Start Menu\Programs\SPlayer Next.lnk`
  - `%APPDATA%\SPlayer-Next`（旧版用户数据 / 缓存）
  - 以管理员身份运行 `"C:\Program Files\SPlayer-Next\Uninstall SPlayer-Next.exe" /allusers /S` 可一并清理上述安装目录、卸载项与公共快捷方式。
- 说明：`C:\Program Files\ForeverMusic` 为早期 ForeverMusic 1.0.0 安装副本（已为 ForeverMusic 品牌，非 SPlayer Next），公共桌面 / 开始菜单的 `ForeverMusic.lnk` 指向该副本；用户桌面与开始菜单的 `ForeverMusic.lnk` 已指向工作区最新版。上游代码许可保持 AGPL-3.0。

