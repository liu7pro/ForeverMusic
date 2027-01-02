# ForeverMusic

> 在线主页（GitHub Pages）：[https://liu7pro.github.io/ForeverMusic/](https://liu7pro.github.io/ForeverMusic/) —— Forever Music · Material You 版介绍页
>
> **下载安装**：[GitHub Releases · v1.0.0](https://github.com/liu7pro/ForeverMusic/releases/tag/v1.0.0) —— Windows x64 安装包 `ForeverMusic-Setup-1.0.0-x64.exe`

ForeverMusic 是一个从零实现的第三方网易云音乐桌面客户端，基于 **Electron + React + TypeScript + Vite**，仅面向 **Windows** 桌面端。
它在视觉上参考 Android Material Design 3 的配色体系、间距节奏、圆角、阴影层级、状态层与动效曲线，但所有界面、组件、图标与歌词舞台均为独立设计与实现。

- 目标：**尽量降低内存 / CPU 占用**，同时保留克制、细腻的 Material 质感
- 默认：内置一套完整的**原创离线演示数据源**（26 首程序化合成的原创音轨、18 张原创 SVG 封面、完整逐字歌词），开箱即可演示全部页面与交互
- 可替换：UI 只依赖 `MusicAdapter` 接口，可在设置里一键切换到自建的 **NeteaseCloudMusicApiEnhanced** 真实接口
- 歌词是核心模块：解析、时间轴、请求降级与重试、同步滚动、逐字 / 逐行填充、翻译 / 罗马音、边界状态全部独立封装并有自动化测试

> **本次更新（Forever Music 改名 + Material You 界面完善）**：工作区客户端已完整改名为 **Forever Music**（目录/可执行文件/图标/元数据/界面/主进程可见文案全部替换，界面无原品牌痕迹）；配色方案移入全屏设置，关于页创作者改为 `liu7pro`、`szyiye`、`cangqiongya`、`weilanlh`，移除布局模式，完善全局动画并修复搜索框方框描边；版本号统一为 1.0.0，英文字体改为 Anthropic Sans，版权信息改为 `© 2026 DomeOS Team`；移除灵动岛歌词与桌面歌词、AI 集成、导入插件、更新渠道、Orpheus 协议开关；我喜欢的音乐与我的歌单仅保留在线；配色面板支持跟随歌曲封面主题色与自定义颜色；默认启用下载；修复全屏设置中下拉框无法展开的问题。主题源码、应用脚本、预览截图与变更清单见 [`forever-music-material-you/`](forever-music-material-you/README.md)，详细说明见第 14 节。
>
> **v1.0.0 发布**：完成 Material You 界面重排、手机竖屏 430×880 响应式布局、全屏播放页四种布局（经典 / 全屏封面 / 全屏歌词 / AM 风格）适配、封面模式点赞 / 分享 / 均衡器、迷你播放栏点赞按钮、窗口控制按钮固定右上角且歌词页可用、播放状态栏位置与侧边栏长期展开设置、Anthropic Sans 界面字体（歌词保持原字体）、7 语言界面，以及毛玻璃 / 模糊与渲染性能优化。

---

## 1. 功能清单

| 页面 / 能力 | 说明 |
| --- | --- |
| 推荐首页 `/home` | 日期问候、今日精选 Hero（播放全部 / 查看歌单）、风格速览、四张推荐歌单、新歌速递 |
| 搜索 `/search` | 热门搜索、最近搜索（可删除 / 清空）、按风格浏览、输入防抖即搜、`/` 聚焦、`Esc` 清空、防抖进度条、结果类型标签页（全部 / 单曲 / 歌单 / 歌手）与标签筛选（流行 / 民谣 / 独立 / 电子 / R&B / 日系 / 英文） |
| 歌单详情 `/playlist/:id` | 精选歌单与我的歌单共用；播放全部、收藏歌单、歌曲表格；我的歌单支持重命名、删除、添加歌曲（可搜索多选）、单曲移除 |
| 收藏 `/favorites` | 我喜欢的音乐（红心收藏、取消喜欢）、我的歌单（新建歌单卡片、拼贴封面、编辑 / 删除、播放） |
| 播放页 `/player` | 沉浸式动态专辑色调背景、黑胶唱片、歌曲信息、喜欢 / 添加到歌单、歌词预览卡片、完整播放控制条、快捷键 |
| 歌词页 `/lyrics` | 左侧歌曲信息 + 精简控制，右侧完整歌词舞台（逐行 / 逐字、翻译、罗马音、TTML、模糊渐变遮罩、手动滚动回中、多版本校验与自动平移徽标）；统一返回入口：返回按钮、`Esc`、自绘标题栏返回、鼠标侧键 / 后退手势与浏览器历史后退均可退出，回到进入前页面与滚动位置且播放不中断，沉浸层整树卸载不留遮罩 |
| 播放队列 `/queue` + 侧边队列 Sheet | 队列摘要、正在播放、接下来播放、清空待播、单曲移除、模式提示；侧边队列提供「打开歌词页」入口 |
| 多平台音源 | 可插拔 provider 框架（搜索 / 歌曲详情 / 播放地址 / 歌词 / 音质映射 / 可用性探测与降级）：网易云走真实 API Enhanced；QQ 音乐 / 酷狗音乐为明确标注的模拟 provider（不编造接口路径）；设置中可切换「多源聚合」并实时探测各源，搜索结果按来源展示徽标 |
| 下载与磁盘缓存 | 歌曲下载到系统「下载/ForeverMusic」目录；音频与歌词写入主进程磁盘缓存（LRU + 容量 / 保留天数上限，设置中展示统计并支持一键清空）；再次播放优先命中本地缓存 |
| 登录入口 `/login` | 真实数据源下接入扫码登录（`/login/qr/key → /login/qr/create(qrimg=true) → 轮询 /login/qr/check` 800/801/802/803）、手机号密码登录（`/login/cellphone`）、手机号验证码登录（`/captcha/sent → /captcha/verify → /login/cellphone?captcha=`）、邮箱登录（`/login?email=`）、游客登录（`/register/anonimous`，读取 Set-Cookie 匿名会话）；登录态校验 `/login/status`、刷新 `/login/refresh`、退出 `/logout`，Cookie 仅保存在本机，已登录时每 20 分钟自动刷新；真实登录服务不可用时自动回退演示登录。默认本地演示数据源下为模拟扫码 / 验证码 / 邮箱 / 游客体验 |
| 播放控制 | 播放 / 暂停、上一首 / 下一首、进度拖动 seek、音量滑块、静音、随机播放、列表循环 / 单曲循环 / 关闭循环、播完自动下一首 |
| 歌单管理 | 新建、重命名、删除、添加歌曲、移除歌曲、喜欢 / 取消喜欢、添加到多个歌单（支持在弹窗内直接新建并添加） |
| 设置（对照 SPlayer-Next） | 分组式设置对话框（数据源与音源 / 播放行为 / 歌词显示 / 外观主题 / 缓存与下载 / 系统与窗口 / 快捷键 / 关于与更新）：音源切换与探测、默认音质、默认音量 / 循环模式 / 启动自动播放、翻译与罗马音开关、歌词字号 / 自动跟随 / 点击跳转 / 时间偏移、浅色 / 深色 / 跟随系统、减少动效、自动缓存开关、下载音质、分项清空缓存、关闭到托盘、快捷键开关与步长、版本与检查更新、恢复默认设置 |
| 其他 | 全局 Toast、右键 / 更多菜单、空状态 / 骨架屏 / 错误重试 |

桌面端专属能力（Windows）：

- 无边框窗口 + 自绘 Material 风格标题栏：最小化、最大化 / 还原、关闭，双击标题栏切换最大化，窗口状态与主进程实时同步
- 系统托盘：显示主窗口、播放 / 暂停、上一首、下一首、退出；关闭按钮默认**隐藏到托盘**（可在「设置 → 系统与窗口」关闭，改为直接退出），音乐继续播放，托盘菜单「退出 ForeverMusic」才会真正退出
- 仅保留 Windows 打包配置：**NSIS 安装包** 与 **portable 免安装版** 各一个（x64）
- 字体回退、本地路径与图标资源均按 Windows 行为适配（见第 6 节）

---

## 2. 快速开始

环境要求：**Node.js ≥ 20**（实测 Node 22.23.4）、npm ≥ 10，Windows 10 / 11 x64。

```bash
# 1. 安装依赖
npm install

# 2. 开发模式（同时启动 Vite 与 Electron，Windows 下可用）
npm run dev

# 3. 类型检查 + 构建（renderer 与 Electron 主进程 / preload）
npm run build

# 4. 歌词、音源、设置与数据层测试（140 个用例）
npm test

# 5. 仅构建产物后启动 Electron
npm start
```

> 仓库内 `.npmrc` 预置了 Electron 与 electron-builder 二进制的国内镜像，便于网络受限环境安装；如你的网络可直接访问官方源，可删除 `.npmrc` 或自行替换镜像。
> 纯前端预览（无需 Electron 窗口）可执行 `npm run build:renderer && npm run dev:renderer`，或使用 `vite preview`。

### Windows 打包

```bash
# 一次产出 NSIS 安装包 + portable 免安装版（Windows 原生或 Linux 交叉构建均可）
npm run dist

# 只产出 NSIS 安装包
npm run dist:nsis

# 只产出 portable 免安装版
npm run dist:portable

# 只产出未打包的 win-unpacked 目录（可用于快速检查打包内容）
npm run dist:dir
```

当前已发布的 Windows x64 安装包见 GitHub Releases（如需免安装版可执行 `npm run dist:portable` 自行构建）：

| 目标 | 产物路径 | 实际大小 | SHA-256 |
| --- | --- | --- | --- |
| NSIS 安装包 | `ForeverMusic-Setup-1.0.0-x64.exe`（[GitHub Releases](https://github.com/liu7pro/ForeverMusic/releases/tag/v1.0.0) 附件） | 123,534,983 字节（约 117.81 MiB） | `5df9beded21350b982590005e8368518239e6243f5f98806e217cdde68062be3` |

说明：

- `win.target` 仅包含 `nsis` 与 `portable`（x64），不包含 macOS / Linux 构建目标；`package.json` 的 `build` 字段中也没有 `mac` / `linux` 配置。
- **Linux 无 Wine 交叉构建适配**：electron-builder 默认在 Linux 上通过 Wine 运行中间安装器来释放卸载器；本项目的 `scripts/patch-builder.mjs` 在打包前为 `app-builder-lib` 打一个幂等补丁，使 Linux 上改用 electron-builder 自带的纯 JS `UninstallerReader` 直接从 NSIS 中间产物提取卸载器（Windows 原生构建行为不变）。因此 `npm run dist` 在本 Linux 无图形沙箱中已完整执行成功（退出码 0），无需系统 Wine；`publish: null` 与 `--publish never` 同时避免了 CI 环境存在 `GH_TOKEN` 时的隐式发布 / 更新元数据异常。
- 未配置代码签名证书时 electron-builder 会跳过签名（日志中的 “no code signing certificate configured, signing is skipped” 为正常提示）；正式分发可自行配置 `CSC_LINK` / `CSC_KEY_PASSWORD` 或 `win.signtoolOptions`。
- 应用图标：`build/icon.ico`（应用与安装器）、`build/tray.ico`（托盘），均为多尺寸 ICO。
- 已执行的基础完整性检查（详见第 10 节）：7-Zip 对两个 EXE 的内嵌 NSIS 归档及 `app-64.7z` 解包校验全部通过（`7zz t`）；Setup 内含 `$R0/Uninstall ForeverMusic.exe`；Setup 与 portable 内嵌的 `app.asar`、`ForeverMusic.exe` 与 `release/win-unpacked` 哈希完全一致；PE 头、图标组、版本信息、manifest 执行级别与运行时资源均已核验。

---

## 3. 演示数据源与可替换数据层

### 3.1 数据层解耦

```
UI (pages / components / lyrics)
        │  只依赖 MusicAdapter 接口
        ▼
getMusicAdapter()  ──►  MockMusicAdapter（默认，离线原创演示数据）
        │
        └────────────►  NeteaseAdapter（真实接口，需自建 API 服务）
```

- 统一接口定义：[src/renderer/src/data/types.ts](src/renderer/src/data/types.ts)
  - `getHome()`、`search(query)`、`getPlaylist(id)`、`getSongById(id)`、`getSongsByIds(ids)`、`getAllSongs()`、`getStreamUrl(songId, quality?)`、`getLyricProviders()`、`hotSearches`
  - 真实源诊断与登录扩展：`getLastStreamReport()`、`getLastStreamMeta()`、`demoFallbackActive`、`getFallbackReason()`、`auth?: MusicAuthAdapter`（二维码 / 手机号 / 状态 / 刷新 / 退出）
- 适配器工厂：[src/renderer/src/data/adapter.ts](src/renderer/src/data/adapter.ts)
- 默认 Mock：[src/renderer/src/data/mock/mockAdapter.ts](src/renderer/src/data/mock/mockAdapter.ts)
- 真实接口：[src/renderer/src/data/netease/neteaseAdapter.ts](src/renderer/src/data/netease/neteaseAdapter.ts)
- 切换方式：
  1. 应用左下角「设置 → 数据源与音源」→ 选择「本地演示数据 / 网易云 API Enhanced / 多源聚合」，填入 API 地址（默认 `http://127.0.0.1:3000`），保存后自动重新载入；同一分组中可选择默认音质并探测各音源可用性；
  2. 或直接写入 `localStorage`：`forever-music:adapter` = `mock` / `netease`，`forever-music:api-base` = API 地址；
  3. 或在构建时指定环境变量：`VITE_ADAPTER=netease`、`VITE_API_BASE=http://127.0.0.1:3000`。

### 3.2 真实接口适配（对齐 SPlayer-Next 的用法 + api-enhanced 路由）

`NeteaseAdapter` 以 [SPlayer-Next](https://github.com/imsyy/SPlayer) 的实际接口用法为准、以 [neteasecloudmusicapienhanced/api-enhanced](https://github.com/neteasecloudmusicapienhanced/api-enhanced) 的 REST 路由为传输层（二者路径与参数均经过逐项核对；接口细节参考但代码全部独立实现）：

| 能力 | 请求路径与参数（按调用顺序） | 失败降级 / 回退 |
| --- | --- | --- |
| 推荐首页 | `/personalized?limit=8`、`/personalized/newsong?limit=12` | 新歌失败仅隐藏新歌区域；推荐失败自动切换内置演示数据 |
| 搜索 | 按类型分别请求：`/cloudsearch?keywords=&type=1&limit=30&offset=0&total=true`（单曲）、`type=100&limit=12`（歌手）、`type=1000&limit=12`（歌单） | `/cloudsearch` 返回 400/404 时按类型回退 `/search?keywords=&type=&limit=&offset=0&total=true`；服务级失败自动切换演示数据 |
| 歌单详情 | `/playlist/detail?id=` → 曲目被截断时 `/playlist/track/all?id=&limit=1000&offset=0` → 仍缺失的 `trackIds` 用 `/song/detail?ids=` 每批 200 补全 | 404 保持空态；服务级失败自动切换演示数据 |
| 歌曲详情 | `/song/detail?ids=id1,id2`（每批 200，结果写入内存缓存）；内置 `s-xxx` 演示 ID 直接走演示库 | 服务级失败自动切换演示数据 |
| 播放地址 | 默认音质 `hq` → `/song/url/v1?id=&level=exhigh`，按音质降级链逐级尝试（`hi-res: hires→lossless→exhigh→higher→standard`，`hq: exhigh→higher→standard`，`sq: higher→standard`，`lq: standard`，`lossless: lossless→exhigh→higher→standard`）；最后用旧版 `/song/url?id=&br=<999000/320000/192000/128000>` 兜底 | 与 SPlayer-Next 一致：`url` 非空即可用并转为 HTTPS，`freeTrialInfo != null` 标记试听片段，`expi` 秒级有效期换算为 `refreshAt`；无 `url` 且 `fee=1/4` 为 VIP / 付费受限；业务码 301 视为鉴权失败；**鉴权失效 / 空地址 / 地址过期恢复**：先调用 `/login/refresh` 刷新 Cookie，失败时用 `/login/status` 校验会话，确认后重新取链一次（失效则清理本地 Cookie 并提示重新登录）；成功地址按 `refreshAt` 写入内存 LRU 缓存并支持强制重取；服务级失败自动切换演示数据，内置演示曲目回退本地演示音源；每次解析的逐源报告保存在 `getLastStreamReport()` |
| 歌词 | `/lyric/new?id=`（api-enhanced 内部转换为上游 `/api/song/lyric/v1`，`cp:false, tv/lv/rv/kv/yv/ytv/yrv:0`）→ `/lyric?id=`（上游 `/api/song/lyric`，`tv/lv/rv/kv:-1, _nmclfl:1`）→ 最低优先级 `demo-fallback`（仅内置演示曲库种子）；多源模式下还会在命中后于 2.5s 预算内收集后续候选版本做校验与选优 | 由歌词服务统一执行优先级、单源超时 / 重试、业务码校验、空壳降级、总预算 14s 与逐源报告；支持 TTML 主歌词、版本校验与 ≤10s 自动平移、逐字版本优先；远程全部失败且非演示曲目时返回错误态，不隐式退回 mock |
| 登录 | 二维码：`/login/qr/key?timestamp=` → `/login/qr/create?key=&qrimg=true&timestamp=` → 轮询 `/login/qr/check?key=&timestamp=`（800/801/802/803）→ `/login/status?timestamp=`；手机号密码：`/login/cellphone?phone=&password=&countrycode=86&timestamp=`；验证码：`/captcha/sent?phone=&ctcode=86&timestamp=` → `/captcha/verify?phone=&captcha=&ctcode=&timestamp=` → `/login/cellphone?phone=&captcha=&countrycode=&timestamp=`；邮箱：`/login?email=&password=&timestamp=`；游客：`/register/anonimous?timestamp=`（读取响应 Set-Cookie）；刷新 `/login/refresh?timestamp=`；退出 `/logout?timestamp=` | 各登录成功响应保存 Cookie（`localStorage` 键 `forever-music:netease-cookie`，游客匿名 Cookie 为 `MUSIC_A`），后续请求自动追加 `cookie=` 参数；`/login/status` 识别游客会话；登录后每 20 分钟自动刷新（页面重新可见且超过 10 分钟也会补刷）；二维码 / 验证码 / 邮箱 / 游客接口失败时自动切换为演示登录并提示 |

- **自动回退内置演示数据**：浏览类接口（首页 / 搜索 / 歌单 / 歌曲详情 / 全部歌曲）与音源解析遇到服务级失败（网络错误、超时、5xx、401/403/429、无可用响应）时，`NeteaseAdapter` 会自动切到 `MockMusicAdapter` 并广播 `forever-music:demo-fallback` 事件，界面弹出一次不打断操作的提示；切歌、队列、歌词流程继续可用。仅「试听片段 / VIP / 版权受限」这类业务受限不会误切演示数据，而是给出明确提示。
- **歌词缓存**：按 `(解析 schema 版本, 数据源 scope, songId)` 缓存「原始响应 + 解析结果」，新鲜期 7 天、LRU 上限 48 条 / 512KiB；过期条目保留为旧缓存，远程重新请求失败时自动兜底展示（徽标显示「旧缓存兜底」），手动重试会清除该歌曲缓存后重新请求。
- **关于参考文章**：`https://blog.csdn.net/qq_31889029/article/details/110070766` 可正常访问，但为 2020 年的旧资料，内容是直接调用 `music.163.com` 网页端接口（如 `/api/search/get/web`、`/api/song/detail/?id=&ids=[id]`、`/api/playlist/detail`、`/api/song/lyric?id=&lv=1&kv=1&tv=-1`），且未涉及登录与播放地址；该文的旧路径不适用于 api-enhanced 服务与 SPlayer-Next 的现行用法。因此实现以 api-enhanced 端点文档与 SPlayer-Next 模块的实际参数为准，仅保留其「多参数一次性拉取歌词（lv/kv/tv）」的语义（已由 api-enhanced 的 `/lyric`、`/lyric/new` 内部处理）。
- 在 Electron 中请求通过 `preload` 暴露的受限 IPC 代理（`net.fetchJson`）发出，主进程校验来源、协议、路径与响应体大小，避免跨域与任意网络访问；纯浏览器预览时退化为同源 `fetch`（可能受 CORS 限制）。
- 真实接口依赖你自己部署并启动的 API 服务与登录态（部分歌曲需要 Cookie）；接口变动时只需调整 `NeteaseAdapter` 的字段映射。
- 真实适配器首次在「设置」里切换后会重新载入应用并按新数据源初始化队列；如接口不可用，会自动回退到内置演示数据而不是卡在错误页。

### 3.3 多平台音源 Provider 框架

`src/renderer/src/data/providers/` 提供可插拔的多源架构，UI 仍只依赖既有 `MusicAdapter` 接口，不改变 Material You 页面结构与交互：

- **统一契约**（[types.ts](src/renderer/src/data/providers/types.ts)）：`MusicSourceProvider` 定义 `search`、`getSong / getSongs`、`getStreamUrl`、`getLyricProviders`、`qualityMap / qualityNote`、`capabilities`、`canResolveId`、`probe` 与可选浏览能力；结果携带 `source / sourceLabel / simulated` 来源元数据。
- **注册表**（[registry.ts](src/renderer/src/data/providers/registry.ts)）：按 `priority` 降序维护 provider；`probeAll()` 并发探测并把超时 / 异常转为结构化结果；`resolveStream()` 只向 `canResolveId` 命中的 provider 依次解析并输出逐源报告；`getLyricProviders(songId?)` 按歌曲来源裁剪歌词源并按优先级汇总。
- **网易云真实源**（[neteaseProvider.ts](src/renderer/src/data/providers/neteaseProvider.ts)）：把 `NeteaseAdapter` 适配到统一契约，音质映射为 `lq→standard / sq→higher / hq→exhigh / lossless→lossless / hi-res→hires`，复用其全部接口链与自动回退演示数据逻辑。
- **QQ / 酷狗占位 provider**（[simulated.ts](src/renderer/src/data/providers/simulated.ts)）：由于缺少可靠的第三方接口依据，**不编造任何接口路径、也不发起网络请求**；仅以带平台前缀的 ID（`qq-s-001` / `kugou-s-001`）映射内置演示曲库，`simulated=true`、标签「QQ 音乐 · 模拟源 / 酷狗音乐 · 模拟源」，`qualityMap` 为占位 token 并在 UI 中明确标注；后续接入真实接口时只需替换实现类。
- **多源聚合**（[multiAdapter.ts](src/renderer/src/data/providers/multiAdapter.ts)）：设置中新增「多源聚合」数据源；搜索并发请求所有 provider、按优先级合并并隔离单源失败；歌曲 / 播放地址按前缀精确路由；首页与歌单代理主源；歌词按来源裁剪并开启多版本校验；`supportsMultiVersionLyrics=true`。
- **界面接入**：设置对话框展示已注册 provider、能力 / 音质映射与「探测可用性」结果；多源搜索的歌曲 / 歌手 / 歌单显示来源徽标（模拟源为暖色徽标并在 `title` 中标注未接入真实接口）。

### 3.4 离线演示数据

- 26 首原创曲目（`s-001` ~ `s-026`）：封面、专辑、歌手、歌单、热门搜索词全部为原创虚构内容，不涉及任何真实歌曲版权。
- 26 条 MP3 演示音轨位于 `src/renderer/public/audio/`，由 [scripts/generate-audio.mjs](scripts/generate-audio.mjs) 使用程序化合成分层音色（铺底、贝斯、琶音、铃音旋律、轻量鼓组）离线生成，每首时长与 mock 数据中的 `duration` 对齐（约 2:10 ~ 2:50）。
- 18 张 SVG 封面位于 `src/renderer/public/covers/`，由 [scripts/generate-covers.mjs](scripts/generate-covers.mjs) 生成（矢量插画 + 颗粒质感，完全离线可用）。
- 演示歌词种子位于 [src/renderer/src/data/mock/lyricSeeds.ts](src/renderer/src/data/mock/lyricSeeds.ts)，由 `lyricCodec.ts` 在运行时编码成与真实接口一致的 `LRC / YRC / tlyric / romalrc` 原始字符串，因此**演示模式也会完整经过解析、合并与时间轴模块**。

重新生成资源（可选）：

```bash
node scripts/generate-audio.mjs --force   # 重新合成 26 条演示音轨
node scripts/generate-covers.mjs          # 重新生成 18 张 SVG 封面
```

### 3.5 演示用特殊曲目（建议验收时逐一点开歌词页）

| 曲目 | 位置 | 演示的状态 |
| --- | --- | --- |
| 《月が溶ける夜》`s-012` | 搜索 / 每日精选 / 城市夜行 | 逐字歌词 + 翻译 + 罗马音，全 16 行 |
| 《Autumn Radio》`s-014` | 周末慢拍 / 搜索 | 主接口 404 → 自动降级旧版接口，徽标「已降级 · 旧版歌词接口」，逐行歌词 + 翻译 |
| 《玻璃海》`s-007` | 每日精选 / 专注时刻 / 搜索 | 纯音乐「纯音乐，请欣赏」 |
| 《候鸟》`s-024` | 搜索「候鸟」/ 我的喜欢中可添加 | 暂无歌词 |
| 《雾中信号》`s-025` | 搜索「雾中信号」 | 首次加载主 / 备接口 4 次尝试全部失败 → 错误态；点击「重新加载」手动重试成功（逐字歌词） |
| 《晚风经过你》`s-001` | 默认每日精选第一首 | 中文逐字 + 英文翻译，约 12 秒进入第一行歌词 |

> 提示：`s-025` 的故障是演示用的确定性逻辑（非手动重试时主 / 备接口均失败；用户在错误页点击「重新加载」后主接口恢复），用于展示「重试耗尽 → 降级 → 手动重试成功」的完整路径。

---

## 4. 歌词模块（重点）

### 4.1 目录与职责

```
src/shared/sources/chain.ts       通用多源优先级解析链（优先级排序、重试、超时、总预算、取消、逐源报告）
src/shared/lyrics/                 ← 与 UI / 数据源完全解耦的纯逻辑（可单测）
  types.ts                         RawLyricPayload / LyricLine / LyricWord / LyricFrame / ParsedLyrics
  parse.ts                         YRC / QRC / TTML / 增强 LRC / 标准 LRC / klyric 解析、翻译 / 罗马音对齐、状态判定
  ttml.ts                          TTML 独立解析器（行 / 逐字时间、内嵌翻译 / 罗马音、背景人声剔除）
  verify.ts                        歌词版本校验与自动平移（文本相似度、偏移中位数估计、≤10s 平移、多版本选优）
  timeline.ts                      findActiveLineIndex / resolveLyricFrame / progressBetween 等时间轴纯函数
  service.ts                       fetchLyrics：按优先级多源、超时、指数退避重试、业务码校验、空壳降级、取消、逐源日志、多版本候选收集
  audioClock.ts                    AudioClock：以音频时钟为准的外推、硬对齐 / 死区软校正、暂停冻结、倍速与 epoch
  cache.ts                         歌词 LRU 缓存（原始 + 解析结果、7 天新鲜期、旧缓存兜底、schema / scope 隔离、磁盘恢复 hydrate）
src/renderer/src/lyrics/           ← 渲染与交互
  useLyrics.ts                     加载状态机 + 全局歌词缓存 + 旧缓存兜底 + 切歌重置 + 手动重试（manualRetry）
  LyricsPanel.tsx                  状态分发 + 徽标（逐字 / 逐行 / 翻译 / 罗马音 / 已降级 / 缓存命中 / 旧缓存兜底）
  LyricsStage.tsx                  时间轴绘制（rAF 30fps + player.getLyricTimeMs）、逐行平滑滚动、手动滚动与自动回中、点击行 seek
  LyricLineView.tsx                单行歌词：逐字 span / 逐行文本、翻译、罗马音、时间标记
  LyricsStates.tsx                 加载骨架、错误重试（含逐源尝试轨迹）、纯音乐、暂无歌词、未同步歌词
src/renderer/src/styles/lyrics.css 歌词舞台、遮罩、状态与响应式样式
tests/lyrics-*.test.ts             解析 / 时间轴 / 服务 / 缓存 / 音频时钟 / Mock 适配器全链路测试
```

### 4.2 数据获取 → 解析 → 同步 → 高亮 → 边界

1. **数据获取（`service.ts` + 适配器 `getLyricProviders()`）**
   - 适配器按 `priority` 降序返回数据源：演示源 `mock-new(100) → mock-legacy(60)`；网易云源 `netease-new(100) → netease-legacy(60) → demo-fallback(10)`（演示源显式最低优先级，仅当内置曲库存在该歌曲歌词种子时命中，否则快速 404，不会掩盖真实源失败）。
   - 每个数据源默认重试 1 次（共 2 次尝试）：单次超时由 `provider.timeoutMs` 覆盖（网易云新版 5s / 旧版 4s / 演示源 1.2s；mock 3s / 2.5s），失败后按 `280ms → 560ms` 指数退避；`404 / 400` 视为不可重试立即降级；业务码非 200/0、无主歌词的空壳响应（只有翻译 / 罗马音）会记录并继续降级，若全部为空壳则按「无歌词」成功返回（仅 `yrc/qrc/lrc/klyric` 或显式 `pureMusic/noLyric` 视为有效载荷）。
   - 返回结构化结果：`ok / payload / providerId / providerLabel / degraded / attempts[] / providers[]（每源命中、尝试次数、耗时、错误）/ totalMs` 或结构化失败；整条链受 `totalTimeoutMs`（`useLyrics` 使用 14s）预算约束，外部 `AbortSignal` 取消时立即终止，不再重试或降级。
   - `useLyrics` 在切歌时立刻切换到新歌曲的 loading 快照、abort 上一首的在途请求，并丢弃过期响应；成功后把「原始响应 + 解析结果」写入 `LyricsCache`（新鲜期 7 天，LRU 上限 48 条 / 512KiB，键含数据源 scope 与解析 schema 版本），并异步持久化到主进程磁盘缓存；应用启动时从磁盘恢复到内存（`hydrate`，schema 不匹配自动丢弃，过期条目仍保留作旧缓存兜底），播放页预览与歌词页共享缓存，来回切歌 / 重启后均可秒开。请求失败或解析异常时若存在过期旧缓存，则展示旧缓存并标记 `stale`（徽标「旧缓存兜底」）；手动重试会清除内存 + 磁盘缓存、透传 `manualRetry=true` 后重新请求。
   - **多版本歌词校验与自动平移**（仅多源聚合模式启用，`verifyVersions=true`）：命中首个歌词源后，在额外 2.5s 预算内继续收集后续来源的候选版本（候选源不重试，避免拖慢展示）；`useLyrics` 解析每个候选后调用 `selectBestLyricVersion`：以文本 bigram 相似度做一对一匹配，命中比例 < 38% 或时间残差不一致判为不同版本并拒绝；同版本但整体偏移在 80ms~10s 内则自动平移对齐（行与逐字同步平移，不小于 0），超过 10s 视为不同版本；在通过校验的版本中按「逐字时间轴 > 翻译 / 罗马音完整度 > 格式与行数」选优。徽标展示「已校验 N 个版本」「已对齐时间 ±x.xxs」。
   - 降级徽标与错误态的 `title` / 逐源轨迹展示每个源的命中、错误信息与耗时，便于定位是超时、网络错误还是版权 / 无歌词。

2. **解析与对齐（`parse.ts` + `ttml.ts` + `verify.ts`）**
   - 主歌词优先级：**YRC（逐字）→ QRC（逐字，支持 XML `LyricContent` 包装与相对偏移）→ TTML（逐字 / 逐行，支持 `<p>`/`<span>` 的 `begin/end/dur`、`ttm:role="x-translation" / "x-roman"` 内嵌翻译与罗马音、剔除 `x-bg` 背景人声）→ 增强 LRC（`<mm:ss.xx>` 逐字标签）→ 标准 LRC（逐行）→ klyric（最后备选，支持时间轴 / 纯文本）**；高优先级格式无效时自动落到低优先级。TTML 时间支持 `hh:mm:ss.mmm` / `mm:ss.mmm` / `12.5s` / `1500ms` 等格式，解析器不依赖 DOM。
   - 时间戳支持 `mm:ss`、`mm:ss.x`、`mm:ss.xx`、`mm:ss.xxx`、`hh:mm:ss.xx`；支持一行多时间戳、元数据标签、`[offset:N]` 偏移（正值延后，负值不低于 0）。
   - 逐字结束时间：行内由下一个字决定，行尾由下一行起点决定；最后一行按显式 duration 或 5 秒默认兜底；乱序 / 超界逐字会被夹紧到行内，不会产生负时长。
   - 翻译与罗马音（对齐 SPlayer-Next）：同时存在时优先带时间戳的 `ytlrc` / `yromalrc`，缺失或为空时回退 `tlyric` / `romalrc`；与主歌词按最近时间戳一对一匹配（容差 900ms），避免同一句翻译被重复匹配。YRC 行起点与翻译行起点通常差几十毫秒，该容差专门覆盖此场景。
   - 文档状态：`synced`（有时间轴）、`unsynced`（纯文本无时间轴）、`instrumental`（`pureMusic` 或「纯音乐，请欣赏」「此歌曲为没有填词的纯音乐」等标记，布尔 / 数字 / 字符串均兼容）、`empty`（`noLyric` / 「暂无歌词」占位行 / 无有效内容）；时间轴占位行会被过滤，混合正式歌词时只移除占位行；解析器不会抛异常，脏数据只记入 `warnings`。

3. **时间轴与音频时钟（`timeline.ts` + `audioClock.ts` + `store/player.ts`）**
   - `findActiveLineIndex(lines, timeMs)`：二分查找最后一个 `start <= t` 的行；`-1` 表示前奏尚未开始。
   - `resolveLyricFrame`：返回 `activeIndex / activeWordIndex / lineProgress / wordProgress / beforeFirst / afterLast`。
   - 边界：前奏、行间空白、字间空白、零时长逐字（到达起点即 100%）、最后一行结束后保持末行、重复时间戳取最后一个起点。
   - **时钟同步与漂移校正**：`PlayerEngine` 内置 `AudioClock`，以 `performance.now()` 在两次音频采样之间平滑外推歌词时间，并用音频事件（`play / pause / playing / waiting / stalled / timeupdate / seeking / seeked / ratechange / loadedmetadata / ended / error`）校正：
     - 正常播放的 `timeupdate` 采样只做死区（24ms）内忽略、死区内软校正（增益 0.32），避免逐字进度抖动；
     - `seek`、恢复播放、倍速变化、卡顿恢复（`waiting/stalled`）或偏差超过 180ms 时硬对齐并递增 epoch，歌词舞台据此重置逐字状态；
     - 暂停 / 缓冲时冻结时钟，恢复后续接；`playbackRate` 参与外推，支持 `1× / 1.25× / 1.5× / 0.75×` 切换（播放页与歌词页均有倍速胶囊按钮）；
     - `LyricsStage` 与逐字进度全部读取 `player.getLyricTimeMs()`，`getCurrentTime()` 仍返回音频元素真实时间用于进度条。

4. **同步滚动与高亮（`LyricsStage.tsx` + `LyricLineView.tsx`）**
   - applemusic-like-lyrics 同类效果：
     - 逐行平滑滚动：自定义 `requestAnimationFrame` + `easeOutCubic` 缓动（约 680ms），在激活行变化时将当前行滚动到视口约 42% 的视觉中心；支持 `prefers-reduced-motion`。
     - 当前行放大高亮：`scale(1.11)`、不透明度 1、主文字亮色；非当前行柔和降透明度，翻译 / 罗马音同步提亮。
     - 逐字卡拉 OK：每个词元是独立的 `.lyric-word` span，JavaScript 每帧只写 CSS 变量 `--wp`（百分比），由 `linear-gradient + background-clip: text` 完成「已唱亮色 / 未唱暗色」的连续推进；逐行歌词使用 `--p` 整行推进。
     - 模糊 / 渐变遮蔽：视口上下应用 `mask-image` 渐隐，叠加带 `backdrop-filter: blur()` 的上下遮罩层，形成真正的边缘模糊与渐隐。
   - 性能：只在播放中运行 rAF 循环并限制在约 30fps；行切换才触发 React 重渲染，逐字 / 逐行进度直接写 DOM 样式属性；暂停时仅在 seek / 状态变化时一次绘制；页面隐藏或切到后台时浏览器自动节流。
   - 交互：
     - 点击任意歌词行 → `player.seek((line.start - 全局偏移) / 1000)` 并回到当前行（可在设置中关闭点击跳转）；
     - 滚轮 / 触摸 / 拖动 / 键盘（PageUp、PageDown、方向键、Home、End）→ 进入手动浏览：暂停自动跟随，底部出现「回到当前」按钮；**停止操作 4.2 秒后自动平滑回到当前行**，也可立即点击按钮回中；设置中可关闭「自动滚动跟随」；
     - 容器尺寸变化（窗口缩放）时自动保持当前行居中；
     - 「设置 → 歌词显示」支持显示 / 隐藏翻译与罗马音、字号小 / 中 / 大、点击跳转开关、自动跟随开关与 ±1000ms 时间偏移（叠加在自动对齐之后）。
   - 切歌重置：`useLyrics` 按 `songId` 管理状态；`LyricsStage` 以 `songId + 格式 + 行数` 作为 key 重新挂载，滚动位置、手动浏览标记、计时器、逐字变量、缓存中的旧歌词全部重置，不会出现「新歌配旧词」。
   - 退出歌词页：返回按钮、`Esc`（有侧栏 / 弹窗 / 菜单时先关闭浮层）、自绘标题栏返回、鼠标侧键 / 后退手势（主进程 `app-command` → IPC `navigation:back`）以及浏览器历史后退统一走路由返回栈；回到进入前页面与滚动位置（异步内容用 `ResizeObserver` 重试恢复），播放持续不中断；`App` 以条件渲染整树替换外壳与沉浸层，歌词覆盖层为卸载而非隐藏，不残留遮罩。

### 4.3 歌词测试与校验入口

```bash
npm test          # 全部 140 个用例
npm run test:lyrics
```

- `tests/lyrics-parse.test.ts`：时间戳格式、标准 LRC（多时间戳 / 元数据 / offset / 空行 / CRLF）、增强 LRC、YRC、QRC + 实体解码、逐字夹紧、翻译 / 罗马音一对一容差对齐、`ytlrc/yromalrc` 优先与回退、YRC 无效降级 LRC、klyric 最后备选、时间轴占位行过滤、纯音乐 / 无歌词 / 未同步 / 空输入、负 offset、脏数据不抛错。
- `tests/lyrics-timeline.test.ts`：前奏、精确行边界、行间空白、字间空白、零时长字、最后一行结束、重复时间戳、畸形数值防御。
- `tests/lyrics-service.test.ts`：主源成功、指数退避重试成功、404 不可重试立即降级、重试耗尽降级、超时（含不响应 signal 的 Provider）、超时后重试成功、请求中取消、退避等待中取消、预先取消、全部失败、业务码失败、空壳响应降级与全空返回、纯音乐 / 无歌词不降级、无数据源、`manualRetry` 上下文透传、逐源报告与总预算。
- `tests/lyrics-audio-clock.test.ts`：音频时钟外推、死区忽略、软校正收敛、硬对齐与 epoch 递增、暂停 / 缓冲冻结、seek / 倍速 / 回退对齐、非有限值防御。
- `tests/lyrics-cache.test.ts`：原始 + 解析结果同存、scope / schema 隔离、7 天新鲜期与过期旧缓存保留、`getStale` 旧缓存兜底、LRU 条目与字符上限、覆盖写入不重复计字符、schema 不匹配清理、统计计数、磁盘恢复 `hydrate`（新鲜 / 过期 / schema 不匹配 / 容量约束）。
- `tests/lyrics-ttml-verify.test.ts`：TTML 时间格式、逐字 / 内嵌翻译 / 罗马音 / `x-bg` 剔除、无逐字时间退化逐行、主格式优先级、文本归一化与相似度、版本校验（同版本 / 平移 / 不同版本 / 超 10s 上限）、`shiftParsedLyrics` 夹紧与 `timeShiftMs`、多版本选优、`fetchLyrics verifyVersions` 候选收集与预算（关闭时仍命中即返回）。
- `tests/lyrics-mock-adapter.test.ts`：全部 26 个歌词种子的编解码闭环（时间递增、逐字不越行、翻译 / 罗马音标记一致）、旧版仅 LRC、纯音乐 / 无歌词、Mock 适配器完整请求链（主成功 / 404 降级 / 故障曲目重试耗尽后手动成功 / 未知曲目）、搜索与歌单接口冒烟。
- `tests/sources-chain.test.ts`：通用多源解析链的优先级排序、重试与退避、404 不重试、空结果降级、超时、总预算、外部取消、空候选、单源覆盖配置。
- `tests/providers.test.ts`：模拟第三方 provider 契约与零网络请求、ProviderRegistry 排序 / 探测超时结构化 / 逐源流解析降级、NeteaseSourceProvider 来源标注与音质映射、MultiSourceAdapter 聚合搜索失败隔离 / 按 ID 路由 / 歌词来源裁剪 / 演示回退、内置 provider 列表。
- `tests/media-store.test.ts`：磁盘音频缓存写入 / 读取 / 跨实例恢复、LRU 字节与条目上限、文件丢失 / 索引损坏降级、保留天数清理；歌词缓存持久化 / 字符与条目上限 / 过期清理；下载文件名清洗、路径穿越防护、重名编号。
- `tests/netease-sources.test.ts`：音质映射与默认 `hq→exhigh`、降级链顺序、`url/freeTrialInfo/fee/expi` 分类、`/song/url/v1` 逐级降级与旧 `/song/url` 兜底、试听 / VIP 提示、演示曲目与演示数据自动回退、`/cloudsearch` 分类型请求与 `/search` 回退、`/song/detail` 缓存、歌单 `detail→track/all→song/detail` 补全、歌词 `new→legacy→demo-fallback` 优先级、二维码 / 手机号 / 邮箱 / 验证码 / 游客 / 状态 / 刷新 / 退出登录与 Cookie / Set-Cookie 传递、播放地址鉴权失效恢复（`/login/refresh` + `/login/status` + 一次重试）、内存地址缓存与 `forceRefresh`、业务码 301、登录态自动保活。
- `tests/settings.test.ts`：设置 sanitize（非法枚举 / 类型回退默认值、音量与歌词偏移夹取、偏移 10ms 取整、倍速步长枚举校验）、`updateSettings` 合并 / 订阅通知 / 无变化不通知、`resetSettings` 恢复默认与取消订阅。

---

## 5. 工程结构

```
.
├─ electron/                     Electron 主进程（TypeScript → dist-electron/）
│  ├─ main.ts                    无边框窗口、标题栏 IPC、托盘、受限网络代理、缓存 / 下载 IPC
│  ├─ mediaStore.ts              磁盘媒体缓存核心（音频 LRU / 歌词 JSON / 下载保存，可单测）
│  └─ preload.ts                 contextBridge 白名单 API（不暴露 ipcRenderer / require / process）
├─ src/
│  ├─ shared/
│  │  ├─ sources/chain.ts        通用多源优先级解析链（音源 / 可复用）
│  │  └─ lyrics/                 歌词领域纯逻辑：types / parse / ttml / verify / timeline / service / audioClock / cache
│  └─ renderer/
│     ├─ index.html              生产构建注入 CSP
│     ├─ public/
│     │  ├─ audio/               26 条原创合成 MP3
│     │  ├─ covers/              18 张原创 SVG 封面
│     │  └─ favicon.svg
│     └─ src/
│        ├─ main.tsx / App.tsx   入口、路由外壳、TitleBar / 托盘指令 / 磁盘歌词恢复接入
│        ├─ data/                数据层：types、adapter 工厂、mock、netease、providers（registry / netease / simulated / multi）
│        ├─ lyrics/              歌词加载 Hook、舞台、行组件、状态组件、多版本校验结果展示
│        ├─ store/               player.ts（单例播放引擎 + usePlayer + 磁盘音频缓存）、library.tsx（本地音乐库 / 主题）、
│        │                       settings.ts（分组偏好存储、sanitize、useSettings）
│        ├─ components/          Icon、TitleBar、NavRail、PlayerDock、SongTable、Overlays（菜单 / 弹窗）、
│        │                       SettingsDialog（8 组设置面板）、QueueSheet、Immersive（背景 + TransportBar）、Slider、Modal 等
│        ├─ pages/               Home / Search / Playlist / Favorites / Queue / Player / Lyrics / Login
│        ├─ lib/                 router、format、toast、palette、publicAsset、mediaCache（缓存 / 下载桥）、usePlaybackHotkeys
│        └─ styles/              tokens / base / layout / components / pages / lyrics / immersive
├─ tests/                        歌词、音源、Provider、磁盘缓存与数据层测试（node:test + tsx）
├─ scripts/
│  ├─ dev.mjs                    无额外依赖的开发启动脚本（Vite + tsc + Electron）
│  ├─ patch-builder.mjs          Linux 交叉打包补丁：用纯 JS 提取 NSIS 卸载器，无需 Wine
│  ├─ generate-audio.mjs         程序化生成演示音轨
│  └─ generate-covers.mjs        生成 SVG 封面
├─ release/                      实际产出的 Windows 安装包（NSIS + portable）
├─ build/
│  ├─ icon.ico                   应用 / 安装器图标（256…16 多尺寸）
│  └─ tray.ico                   托盘图标（64…16 多尺寸）
├─ package.json                  脚本、依赖与 Windows-only electron-builder 配置
├─ vite.config.ts                renderer 构建、生产 CSP 注入
├─ tsconfig.json                 renderer + shared + tests 类型检查
└─ tsconfig.electron.json        Electron 主进程 / preload 构建（CommonJS）
```

### 依赖精简

运行时不需要任何第三方 Node 模块：`react` / `react-dom` 由 Vite 打进单文件 renderer bundle（gzip 后约 160 KB，CSS 约 22 KB），主进程只使用 Electron 与 Node 内置模块；因此 `react` 与 `react-dom` 也被放在 `devDependencies`，`app.asar` 不再携带 `node_modules`。项目没有 UI 框架、图标库、状态管理库、路由库、歌词库或动画库，图标（`Icon.tsx`）、路由（`lib/router.ts`）、Toast、弹窗、滑块、播放引擎、TTML 解析、歌词版本校验、磁盘缓存与歌词舞台均为自研。

---

## 6. Windows 适配细节（本次补充需求）

- **仅 Windows 打包**：`package.json → build` 只保留 `win`（`nsis` + `portable`，x64）、`nsis`、`portable` 与公共项；删除了所有 macOS / Linux 目标配置。`dist` / `dist:nsis` / `dist:portable` 均在打包前执行 `scripts/patch-builder.mjs` 并带 `--publish never`；`build.publish` 显式设为 `null`，即使 CI 注入了 `GH_TOKEN` 也不会触发隐式发布或更新元数据异常。`release/` 已实际产出 `ForeverMusic-Setup-1.0.0-x64.exe` 与 `ForeverMusic-Portable-1.0.0-x64.exe`。
- **无边框窗口与标题栏**：`BrowserWindow({ frame: false, thickFrame: true, roundedCorners: true })`；`TitleBar.tsx` 左侧品牌区为 `-webkit-app-region: drag` 可拖动区域，双击切换最大化 / 还原；右侧是最小化、最大化（还原）、关闭按钮，调用 preload 暴露的 `window.*` 白名单 IPC；主进程在 `maximize / unmaximize / restore / ready-to-show` 时通过 `window:state` 推送状态，图标随最大化状态切换；沉浸式播放页 / 歌词页使用深色标题栏。
- **托盘**：主进程创建 `Tray`（`build/tray.ico`，打包后位于 `resources/build/tray.ico`），菜单含「显示 ForeverMusic」「播放 / 暂停」「上一首」「下一首」「退出 ForeverMusic」；播放指令通过 `player:command` 发给渲染进程（`App.tsx` 订阅后调用播放引擎）；单击 / 双击托盘图标显示并聚焦主窗口。`close` 事件在非退出且 `closeToTray` 偏好为 true 时隐藏窗口到托盘；在「设置 → 系统与窗口」关闭该开关后（渲染层通过 `window:set-close-to-tray` IPC 同步），关闭窗口会正常退出应用，`before-quit` 才放行真正退出。
- **字体回退**：
  - 正文 / UI：`Segoe UI Variable Text → Segoe UI → Microsoft YaHei UI → Microsoft YaHei → Noto Sans CJK SC → Noto Sans SC → PingFang SC → system-ui`
  - 展示标题 / 歌词：`Source Han Serif SC → Noto Serif CJK SC → STZhongsong → Songti SC → SimSun → STSong → Georgia`
  - 等宽：`Cascadia Mono → Consolas → SFMono-Regular → JetBrains Mono`
  - SVG 封面内嵌字体同样包含 `SimSun` 回退，未安装 Noto 字体的 Windows 机器也能正常渲染中文标题。
- **本地路径处理**：
  - 生产环境主进程用 `path.join(__dirname, '..', 'dist', 'renderer', 'index.html')` + `loadFile()` 加载，天然兼容 Windows 盘符与反斜杠；
  - 渲染进程 `publicAsset()` 基于 Vite 的相对 `base: './'`（如 `./audio/s-001.mp3`、`./covers/...`），避免 `file:///C:/audio/...` 这类指向磁盘根目录的经典错误；路由使用 Hash 模式，`file://` 下无需服务端回退；
  - IPC 来源校验使用 `fileURLToPath()` + `path.relative()` 判断调用页是否位于 `dist/renderer` 目录内，正确处理 `file:///C:/...`（不再手工截取 URL pathname）；
  - 图标资源解析统一走 `resourcePath()`：开发环境 `项目/build/`，打包后 `process.resourcesPath/build/`（由 `extraResources` 复制，不依赖 asar 内的可执行文件加载限制）。

---

## 7. 安全与 IPC 设计

- `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webSecurity: true`、`spellcheck: false`、生产构建 `devTools: false`、`backgroundThrottling: true`。
- `preload.ts` 只通过 `contextBridge.exposeInMainWorld('foreverMusic', …)` 暴露冻结对象：
  - `platform / versions`
  - `net.fetchJson({ base, path, timeoutMs })`（受限 JSON 代理）
  - `app.getInfo()`
  - `window.{minimize,toggleMaximize,close,isMaximized,setCloseToTray,onStateChange}`
  - `player.onCommand(callback)`（仅回调 `'toggle' | 'next' | 'prev'`）
  - `navigation.{onBack,onForward}(callback)`（主进程捕获鼠标侧键 / 触控板前进后退 `app-command` 后转发）
  - `cache.{stats,audioGet,audioPut,audioRemove,audioClear,lyricsGetAll,lyricsPut,lyricsDelete,lyricsClear,clear}`（媒体磁盘缓存白名单 IPC）
  - `downloads.save({ url, fileName })`（歌曲下载到系统下载目录，文件名在主进程清洗）
- 所有 `ipcMain.handle` 均先校验 `event.senderFrame.url`（开发服务器或 `dist/renderer` 内的 `file://` 页面），不受信任的调用直接拒绝。
- 网络代理只允许 `http/https`、`GET`、无凭据 URL、绝对路径且不含 `..`，禁止跳出 API 源；响应体上限 8MB，超时上限 15s；`net.fetchJson` 会把上游 `Set-Cookie` 以 `setCookie` 数组返回给渲染层（供游客登录等接口保存匿名会话），不会向渲染进程暴露任意文件系统访问或通用 `ipcRenderer`。
- 媒体缓存 / 下载 IPC 的媒体地址同样受限：只允许 `http/https`（无凭据，限制响应体 100MB / 下载 200MB，超时 60s）、`data:` 或应用自带相对资源 `audio/`、`covers/`；本地相对资源会经 `path.relative` 校验必须位于 `dist/renderer` 内，拒绝 `..` 与任意本地路径；下载文件名清洗 Windows 保留字符与路径分隔符，重名自动编号。
- 禁止 `window.open` 与站外导航（外链交给系统浏览器），阻止 `will-attach-webview`，启用单实例锁。
- 生产 HTML 通过 Vite 构建插件注入严格 CSP：`script-src 'self'`、`object-src 'none'`、`frame-src 'none'`、`connect-src` 仅允许本地与自建 API；开发模式不注入内联脚本限制，以兼容 React Refresh。
- 渲染进程内所有外部数据（接口响应 / localStorage）都按类型校验后使用；React 默认转义文本，无 `dangerouslySetInnerHTML`。

---

## 8. 内存与 CPU 优化说明

- **单窗口、单 Audio 元素**：整个应用只创建一个 `HTMLAudioElement`，全局唯一 `PlayerEngine` 单例管理队列与音频事件。
- **外部 Store + 精准订阅**：播放状态使用 `useSyncExternalStore`；进度更新（约 4Hz 的 `timeupdate`）只让订阅进度 / 时间的小组件重渲染，不会重渲染页面与列表。
- **歌词渲染绕开 React 高频更新**：激活行变化才触发 React 渲染；逐字 / 逐行进度通过 rAF（约 30fps）直接写 `--wp` / `--p` CSS 变量；暂停时不跑 rAF；播放页与歌词页通过 LRU 缓存避免重复请求。
- **GPU 友好动效**：滚动使用 `transform` / `scrollTop` 与轻量 `backdrop-filter`，不使用持续运行的大型 canvas / WebGL；`prefers-reduced-motion` 与「设置 → 外观主题 → 减少动效」下自动关闭动画；托盘隐藏窗口时 `backgroundThrottling` 允许 Chromium 节流 rAF。
- **体积精简**：无第三方 UI / 图标 / 动画 / 路由 / 状态库；音频与封面全部本地化（无需运行时下载）；26 条演示音轨合计约 26MB；renderer JS gzip ≈ 160KB、CSS ≈ 22KB。
- **列表与图片**：封面 SVG 体积小（每张 2~4KB）；非首屏图片 `loading="lazy" decoding="async"`；歌词内存缓存上限 48 条 / 原始与解析文本合计 512KiB（7 天新鲜期，过期旧缓存同样受 LRU 约束），防止长时间使用后内存膨胀。
- **磁盘缓存策略**（主进程 `MediaStore`）：
  - 音频缓存：`userData/media-cache/audio/`，按 key（数据源 scope + 歌曲）保存原始字节；默认上限 **256MB / 200 条**，超出按最近访问时间 LRU 淘汰，30 天未访问自动清理；单文件超过总预算直接拒绝；播放命中后生成 Blob URL（切换 / 清空队列时 `revokeObjectURL`），未命中时播放原地址并在后台写入缓存。
  - 歌词缓存：`userData/media-cache/lyrics-cache.json`，持久化「原始文本 + 解析结果」；默认上限 **96 条 / 1MiB / 30 天未访问清理**，写入时按最后更新时间淘汰最旧条目；启动时恢复到内存 `LyricsCache`（schema 版本不匹配丢弃，过期条目保留作旧缓存兜底）。
  - 下载：保存到系统「下载/ForeverMusic」目录，文件名清洗非法字符并自动追加 `(1)` 序号；设置面板展示缓存统计，提供「自动缓存播放过的音频」开关与「清空音频缓存 / 清空歌词缓存 / 清空媒体缓存」分项清理；下载音质可独立于播放音质设置。

---

## 9. 本地数据与默认值

- `localStorage` 键 `forever-music:library:v1`：红心歌曲、我的歌单、最近搜索、登录状态、主题（`light` / `dark` / `system`）；首次打开会预置「深夜循环 / 通勤耳机 / 周末慢拍」三个歌单与 6 首喜欢的歌曲。
- `forever-music:settings:v1`：分组设置偏好（音质、默认音量 / 循环模式 / 启动自动播放、歌词翻译 / 罗马音 / 字号 / 跟随 / 点击跳转 / 时间偏移、减少动效、自动缓存、下载音质、关闭到托盘、快捷键开关 / 步长）；读取时逐项校验，非法值回退默认。
- `forever-music:adapter` / `forever-music:api-base`：数据源配置。
- `forever-music:netease-cookie`：真实网易云登录成功后保存的 Cookie（扫码 / 手机号 / 邮箱 / 游客匿名 `MUSIC_A`；后续接口通过 `cookie=` 参数携带；退出登录或登录态失效时清理）。
- `userData/media-cache/`：主进程磁盘媒体缓存（`audio/` 音频文件、`audio-index.json`、`lyrics-cache.json`）；容量上限与清理策略见第 8 节，可在「设置 → 缓存与下载」查看统计并分项清空。
- 系统下载目录 `Downloads/ForeverMusic/`：通过「更多菜单 / 播放页下载按钮」下载的歌曲文件保存位置。
- 初始播放队列来自当前数据源的「每日精选」，启动后默认加载但**不自动播放**（可在「设置 → 播放行为 → 启动时自动播放」开启）；在搜索、歌单、收藏等任意列表点击歌曲会以该列表作为队列并开始播放。
- 清空本地数据：在开发者工具中清除 localStorage，或删除用户数据目录中的 Local Storage 与 `media-cache`；设置对话框「关于与更新 → 恢复默认设置」可恢复全部设置默认值（数据源回到本地演示、主题回到浅色，保存后生效）。

---

## 10. 已知边界与验收提示

1. **登录分两种模式**：默认「本地演示数据」下为演示登录（模拟扫码 + 过期倒计时、手机号密码 / 验证码、邮箱格式校验、游客体验）；切换到「网易云 API Enhanced」或「多源聚合」后启用真实登录（扫码、手机号密码 / 验证码 `/captcha/sent → /captcha/verify → /login/cellphone?captcha=`、邮箱 `/login?email=`、游客 `/register/anonimous` + Set-Cookie 匿名会话；状态 `/login/status`、刷新 `/login/refresh`、退出 `/logout`；登录后每 20 分钟自动刷新）。真实登录接口不可用时自动回退演示登录并提示。扫码二维码图片由 api-enhanced 的 `qrimg=true` 返回，而不是本地自行绘制。
2. **默认演示音轨是程序化合成音乐**（非真实人声歌曲），用于离线演示播放、进度、队列与歌词时间轴；需要真实内容时在设置中切换到 `NeteaseAdapter` / 多源聚合并启动 api-enhanced 服务。
3. **歌词故障演示**：`s-025 雾中信号` 首次加载必失败，用于验收「错误态 + 手动重试恢复」，重试后正常显示逐字歌词。
4. **与 SPlayer-Next 的对齐范围说明**（目标：Material You 版 SPlayer-Next；代码全部独立实现，不复制上游源码）：
   - **本轮已补齐**：
     - 多平台音源 provider 框架：统一契约 + 注册表 + 音质映射 + 可用性探测 + 逐源降级报告；网易云真实接口 provider；QQ / 酷狗模拟 provider（明确标注、零真实网络、不编造接口路径）；「多源聚合」数据源、设置内探测面板与搜索结果来源徽标。
     - 多平台歌词：TTML 解析（逐字 / 行级时间、内嵌翻译 / 罗马音、背景人声剔除）；歌词版本校验与自动平移（文本相似度 + 偏移中位数 + ≤10s 上限）；多版本候选收集与选优（逐字 > 翻译 / 罗马音 > 格式与行数），徽标展示校验与对齐结果。
     - 官方播放地址鉴权恢复：业务码 301 / 401 / 403 或空地址 / 地址过期时，先 `/login/refresh` 刷新 Cookie，失败时 `/login/status` 确认会话，再重新取链一次；失效时清理本地 Cookie 并给出明确提示；成功地址按 `refreshAt` 写入内存 LRU 地址缓存，支持强制重取。
     - 下载与磁盘缓存：主进程 `MediaStore` 音频磁盘 LRU（256MB / 200 条 / 30 天）、歌词 JSON 缓存（96 条 / 1MiB / 30 天）与启动恢复；歌曲下载到系统下载目录（安全文件名 + 重名编号）；设置内缓存统计、自动缓存开关、下载音质与分项清空；播放前优先命中本地音频缓存。
     - 登录方式：邮箱、短信验证码（发送 / 校验 / 登录）、游客匿名 Cookie、登录态每 20 分钟自动刷新与恢复校验。
     - 分组设置体系：在原有数据源 / 外观 / 缓存 / 关于的基础上补齐播放行为、歌词显示、系统与窗口、快捷键、关于与更新等 8 个分组与关键开关，并逐项接入真实行为（详见第 12 节）。
     - 原生音频引擎：完成可行性评估，结论为暂不引入（见第 11 节）。
   - **已对齐的基础行为**：音质档位映射（`lq→standard, sq→higher, hq→exhigh, lossless→lossless, hi-res→hires`）与默认 `hq`；`url / freeTrialInfo / fee / expi` 播放地址分类；`/cloudsearch` 按 `type=1/100/1000` 分别请求与 `/search` 回退；`/song/detail?ids=` 批量详情；歌单 `detail → track/all → song/detail` 补全；`/lyric/new`（上游 `/api/song/lyric/v1`）→ `/lyric`（上游 `/api/song/lyric`）的请求顺序与参数语义；主歌词 YRC 优先、翻译 `ytlrc` 优先、罗马音 `yromalrc` 优先；歌词 7 天缓存 + 失败沿用旧缓存；多源优先级探测、逐源命中 / 耗时报告；音频时钟同步、漂移校正、seek / 暂停 / 倍速处理；登录端点顺序、`timestamp`、Cookie 传递；真实源不可用时自动退回内置演示数据且界面 / 歌词流程不中断。
   - **仍存在的差距（后续可按需扩展）**：
     - 第三方平台真实接口：QQ 音乐 / 酷狗缺少可靠的公开接口依据，当前 provider 仅以平台前缀映射内置演示曲库作为结构与探测占位；接入真实接口时需要替换 `SimulatedPlatformProvider` 并在合法授权下补充接口实现，且跨平台歌曲匹配 / 跨平台歌词候选需要额外元数据服务。
     - 插件体系与自建流媒体服务器（SPlayer-Next 的插件音源、WebDAV / 流媒体曲库）尚未实现；当前音源仅网易云官方 + 内置演示 + 模拟占位。
     - 歌词高级能力：TTML 覆盖歌词（按歌曲元数据搜索第三方 TTML）、本地歌词库、手动匹配、繁体 ↔ 简体归一化比较尚未实现；TTML 目前作为 provider 返回的主歌词格式之一解析。
     - 官方下载接口 `/song/download/url`、下载进度 / 断点续传 / 离线下载管理页尚未实现；当前下载为单次解析地址后保存，缓存为后台写穿式 LRU。
     - 搜索范围仍为单曲 / 歌手 / 歌单三类，不含专辑、MV、歌词、用户、电台等独立结果页。
     - 设置方面尚未实现：自定义强调色 / 背景图 / 字体、桌面歌词、自定义歌词源顺序与本地歌词导入、开机自启、系统媒体控制（SMTC / MPRIS）与全局媒体键、在线自动更新源；详见第 12 节对照表。
     - 登录不支持邮箱验证码 / 修改密码 / 多账号切换；自动刷新依赖渲染层 20 分钟定时器（窗口隐藏时可能被 Chromium 节流，播放地址恢复时会兜底校验）；手机号密码登录将密码发送给自建 api-enhanced 服务端由服务端完成 MD5（api-enhanced 文档同时支持 `password` 与 `md5_password`，二者等价），未在客户端预计算 `md5_password`。
5. **NSIS / portable 构建环境与完整性**：本仓库在无图形界面的 Linux 沙箱中已完整执行 `npm run dist`（退出码 0，最终产物已包含本轮全部扩展、设置体系与修复改动），产出 `release/ForeverMusic-Setup-1.0.0-x64.exe`（128,240,017 字节，SHA-256 `da87e8cc…f33774`）与 `release/ForeverMusic-Portable-1.0.0-x64.exe`（119,358,762 字节，SHA-256 `08fb0d45…164d90`），`release/` 仅保留这两个 EXE。基础完整性检查结果：
   - 7-Zip `7zz t` 对两个 EXE 的内嵌 NSIS 归档测试通过（Setup 11 个条目 / 127,609,216 字节载荷，portable 4 个条目 / 118,992,098 字节载荷）；解包出的 `$PLUGINSDIR/app-64.7z` 再次 `7zz t` 通过（各 77 个文件、解压后 367,850,134 字节），三份 `resources/app.asar`（Setup 载荷、portable 载荷、`win-unpacked`）SHA-256 完全一致（`929467ad99d5c47183c99ceb33405cf94f9615d0ca3e37c8ad98e4a1b64bf4cf`，27,958,218 字节，仅含 `dist/`、`dist-electron/`、`package.json`，无 `node_modules`，包含最终 renderer bundle `index-DD89Sz-H.js`、`style-DOyplmGi.css` 与 `dist-electron/mediaStore.js`），三份 `ForeverMusic.exe` 哈希一致（`0d377d683cb4960b55c21890ed5dd7b9d76b6d3902b9ec3188645010b67682a9`）。
   - Setup 载荷内含可用的 `$R0/Uninstall ForeverMusic.exe`（186,213 字节，i386 PE，含图标与版本信息）；Setup 与 portable 均通过 PE 校验：i386 GUI 子系统、内嵌 7 个图标 + 图标组、`ProductName=ForeverMusic`、`FileVersion=1.0.0`、manifest `requestedExecutionLevel="asInvoker"`，overlay 分别为完整 NSIS 数据区。
   - 未在真实 Windows 桌面上双击运行安装器 / 应用（沙箱无 Windows 环境且 32 位执行被禁用），因此以上为静态与归档级完整性验证；代码签名未配置（electron-builder 已跳过签名）。

---

## 11. 原生音频引擎可行性评估结论

**结论：本轮不引入原生音频引擎（WASAPI / 独占输出 / 自研解码器），继续使用单一 `HTMLAudioElement` + 主进程磁盘缓存。**

评估要点：

- **构建与分发成本**：Electron 原生插件需要针对每个 Electron ABI / 架构编译 N-API 或 NAN 二进制；本仓库当前在 Linux 无 Wine / 无 MSVC 工具链的环境中交叉产出 Windows x64 安装包，无法编译 Windows 原生模块，强行引入会破坏现有的 `npm run dist` 交叉打包链路，还需要在 `asarUnpack`、签名、自动更新与杀毒软件误报上额外处理。
- **稳定性与安全**：原生解码 / 音频设备驱动崩溃会直接导致整个应用进程退出，而 Chromium 的媒体栈在进程隔离、设备切换、蓝牙 / 睡眠唤醒等场景已有成熟处理；当前单窗口单音频元素的 CPU / 内存占用已较低（见第 8 节），没有必须依赖原生引擎的性能瓶颈。
- **需求覆盖**：现有方案已支持精确 seek、`AudioClock` 歌词时钟外推与硬 / 软校正、倍速、卡顿冻结、切歌 token 防竞态、磁盘音频缓存秒开；SPlayer-Next 使用原生音频引擎带来的独占输出 / 声卡独占 / 无缝衔接等高级特性并非本阶段核心验收目标。
- **后续可演进路径**：若未来明确需要独占输出或无损直通，可把音频输出抽象为 `AudioOutput` 接口，在 Windows 端以可选原生插件（如基于 miniaudio / WASAPI 的 N-API 模块）替换 `HTMLAudioElement`，并在插件缺失时自动回退当前实现；当前 `PlayerEngine` 的事件、时钟与缓存层已与该输出细节解耦，可在不重写歌词与 UI 的前提下平滑替换。

---

## 12. 设置体系：与 SPlayer-Next 的对照与补齐

设置采用左侧分组导航 + 右侧可滚动面板（Material You 圆角 / 药丸分段控件 / 开关 / 滑块），所有偏好持久化到 `localStorage` 的 `forever-music:settings:v1`，主题仍存于音乐库状态；「保存并应用」统一写入，数据源变更时自动重载应用。

| 分组 | SPlayer-Next 中的典型选项 | ForeverMusic 已实现（本轮补齐后） | 仍存在的差异 / 未实现项 |
| --- | --- | --- | --- |
| 数据源与音源 | 多音源（网易云 / 第三方）、音源优先级与回退、音质选择、自定义源脚本 | 本地演示 / 网易云 API Enhanced / 多源聚合三选一、API 地址校验、多源 Provider 列表与「探测可用性」（真实源延迟 / 模拟源可用 / 不可用或回退状态）、默认音质（LQ / SQ / HQ / 无损 / Hi-Res，映射网易云 `level` 并逐级降级） | 第三方平台真实接口（QQ / 酷狗当前为模拟占位）、插件 / 自定义脚本音源、本地音乐扫描、WebDAV / 流媒体曲库 |
| 播放行为 | 播放模式、音量、自动播放、输出设备、淡入淡出、进度记忆 | 默认音量（0~100%，保存同时应用到当前播放）、默认循环模式（关闭 / 列表 / 单曲）、启动时自动播放默认队列（默认关闭）、保存后立即同步播放器 | 音频输出设备选择、淡入淡出、跨会话播放进度记忆、全局媒体键 / 系统媒体控制 |
| 歌词显示 | 歌词源优先级、翻译 / 罗马音、字号、对齐、桌面歌词、歌词搜索 | 显示翻译开关、显示罗马音开关、字号小 / 中 / 大、播放时自动滚动跟随开关、点击歌词跳转开关、歌词时间偏移 ±1000ms（100ms 步进 + 归零）；全部实时作用于歌词页与播放页预览 | 桌面歌词悬浮窗、自定义歌词源顺序 / 禁用单个源、外部歌词导入 / 手动匹配、自定义歌词字体 |
| 外观主题 | 浅色 / 深色 / 跟随系统、主题色、背景图、字体、动画 | 浅色 / 深色 / 跟随系统（监听 `prefers-color-scheme` 实时切换并持久化）、减少动效（叠加系统 reduced-motion，缩短全部过渡与循环动画） | 自定义强调色 / 动态取色色板、自定义背景图 / 模糊度、自定义字体与界面密度 |
| 缓存与下载 | 缓存目录 / 上限、清理缓存、下载路径 / 音质、下载管理 | 音频 / 歌词缓存统计与容量说明、「自动缓存播放过的音频」开关、独立「下载音质」、清空音频缓存 / 清空歌词缓存 / 清空媒体缓存；主进程仍按 256MB / 200 条 / 30 天与 96 条 / 1MiB / 30 天 LRU 约束 | 缓存目录自定义、缓存上限可视化调整、下载队列 / 断点续传 / 下载管理页、官方 `/song/download/url` 接口 |
| 系统与窗口 | 关闭到托盘、开机自启、托盘菜单、窗口行为 | 「关闭主窗口时最小化到系统托盘」开关（通过 `window:set-close-to-tray` IPC 同步主进程，同步影响标题栏关闭按钮提示与 `window-all-closed` 退出逻辑）、托盘菜单与窗口行为说明卡片 | 开机自启（`app.setLoginItemSettings`）、最小化到托盘 / 启动时隐藏、系统媒体控制（SMTC）、任务栏缩略图工具栏 |
| 快捷键 | 自定义全局快捷键、播放 / 歌词 / 导航快捷键列表 | 「启用播放控制快捷键」开关、快进 / 快退步长（5 / 10 / 15 秒）、完整快捷键说明表（空格、←/→、Esc、`/`、`Ctrl+K`、歌词点击）；弹窗 / 侧栏 / 输入框内不抢占事件 | 自定义按键绑定录制、系统级全局快捷键、单独配置首/下一首/音量快捷键 |
| 关于与更新 | 版本、QQ 群 / 仓库链接、检查更新、更新通道 | 动态读取 `app.getInfo()` 版本与运行环境（Electron 版本 / 平台）、本地「检查更新」结果提示（明确未接入在线更新源）、数据存储与更新方式说明、「恢复默认设置」（恢复默认数据源 / 主题 / 全部偏好，保存后生效） | 在线更新源 / 自动下载安装 / 更新通道切换、外部链接与日志目录入口 |

---

## 13. 无头浏览器验收矩阵与修复记录

除 `npm test`（140 个用例）与 `npm run typecheck` / `npm run build` 外，本轮使用 Puppeteer + Chrome（headless，伪造 Electron preload 桥与网络拦截）对全部页面与交互进行了系统验收，最终 **7 个套件共 243 项断言全部通过**：

| 套件 | 断言数 | 覆盖重点 |
| --- | --- | --- |
| `smoke` | 84 | 1440×900 / 1024×720 / 820×720 下首页、搜索、收藏、歌单、队列、登录、播放页、歌词页、设置弹窗的渲染、无横向溢出、无 console / 页面错误与失败请求 |
| `qa-playback` | 24 | 单例音频播放 / 暂停 / 切歌 / 上一首（>3 秒重置）、进度条点击 seek、seek 到结尾停止 / 再播放、单曲循环 / 列表循环、音量静音与音量 0 恢复、快捷键空格 / ← / →、托盘播放指令、音频加载失败错误态与重试 |
| `qa-lyrics` | 21 | 歌词六种状态（加载骨架、逐字、逐行 + 旧版降级、纯音乐、暂无歌词、未同步纯文本）与全部源失败错误态 + 重试成功；点击歌词跳转、逐字进度 CSS 变量、手动滚动 / 回到当前 / 4.2 秒自动回中；歌词页 ESC 分层（侧栏 / 弹窗 / 退出）与播放页预览 |
| `qa-pages` | 62 | 空态（收藏 / 队列 / 沉浸页 / 搜索无结果 / 歌单）、加载骨架、损坏 localStorage 恢复、歌单 CRUD + 歌曲菜单全操作、搜索防抖 / 最近搜索 / 标签筛选 / `/` / Esc、滚动位置恢复、侧键返回与前进、窗口按钮与双击最大化、托盘指令、演示登录全流程与持久化、主题切换持久化、浏览器预览模式，以及 1024~480 五档宽度的全页面溢出与设置弹窗适配 |
| `qa-sources` | 19 | 设置数据源校验 / 切换重载 / 网络失败自动回退演示数据与提示、多源 Provider 列表与探测（成功 / 失败）、多源搜索来源标注（含「网易云音乐 · 演示回退」与 QQ/酷狗模拟源）、模拟源与远程歌曲播放、远程地址失败错误态、音频磁盘缓存写入与 Blob 命中、缓存统计与清空、歌曲下载成功 / 失败提示与播放页下载入口 |
| `qa-login-live` | 12 | 模拟网易云 API 下的真实适配器登录：Cookie 会话恢复、801→802→803 扫码登录、密码业务错误不离线回退、手机号密码 / 验证码 / 邮箱 Set-Cookie / 游客登录、退出清除 Cookie；真实登录服务不可用（扫码 / 手机号）自动回退演示登录 |
| `qa-settings` | 21 | 8 个设置分组；关闭到托盘 IPC 同步与标题栏提示；默认音量 / 循环 / 启动自动播放刷新后生效；歌词翻译 / 罗马音 / 字号 / 跟随 / 点击跳转 / 时间偏移逐项验证；快捷键步长与开关；跟随系统深浅色实时切换与减少动效；版本 / 检查更新 / 恢复默认；播放音质 `hires` 与下载音质 `lossless` 请求参数；自动缓存开关与分项清理缓存 |

测试中发现并修复的问题：

1. **歌曲更多菜单点击后整页白屏**：`SongMenuPopover` 在 `if (!request) return null` 之后才调用 `useState`，打开菜单时触发 React Hooks 顺序错误（#310）。已将 `downloading` 状态移到条件返回之前，菜单全部操作恢复。
2. **音量拖到 0 后无法取消静音**：`toggleMute` 在 `volume=0` 且 `muted=true` 时只清除静音标记但音量仍为 0。已记录最近一次可听音量并在取消静音时恢复。
3. **播放页无法按 Esc 返回**：歌词页支持 Esc 退出但播放页未接入。已补充与歌词页一致的 Esc 返回及弹层优先保护，并恢复原页面滚动位置。
4. **真实模式退出登录后被自动重新登回**：`LoginPage` 的 `/login/status` 恢复副作用依赖 `user`，退出时与异步 `/logout` 清 Cookie 竞态。已改为仅在进入页面 / 数据源变化时恢复一次。
5. **鼠标侧键前进无效**：应用内返回使用 `location.replace` 以保持历史栈精简，会丢失浏览器前进条目。已新增独立 `forwardStack` 与 `goForward()`，返回后可通过侧键前进并再次返回。
6. **封面加载失败后切歌不恢复**：`Cover` 的失败状态未随 `src` 重置，坏封面会一直沿用占位。已按 `src` 重置失败状态。
7. **首页数据源提示与空推荐处理不准确**：真实源回退时仍硬编码提示「本地演示数据源」；接口返回但无横幅时骨架屏永不结束。已按数据源 / 回退状态显示对应提示，仅在演示模式或回退时显示提示，并为无横幅补充空态与重试。
8. **用户歌单 / 添加歌曲加载失败无错误态**：用户歌单曲目加载失败仍显示「歌单里还没有歌曲」，添加歌曲弹窗失败无重试。已补充错误空态与重新加载按钮。
9. **多源模式下网易云回退数据被误标为真实来源**：网易云真实源自动回退内置演示数据时，搜索结果仍带「网易云音乐」且 `simulated=false`。现标记为「网易云音乐 · 演示回退」且 `simulated=true`，与 QQ / 酷狗模拟源一样明确提示。
10. **1024 宽度底部播放条缺失音量 / 静音控件（历史样式）**：核对 901~1440px 各宽度后确认可完整容纳音量区，已移除隐藏规则，1024×720 下静音 / 音量 / 歌词 / 队列 / 展开按钮均可用。
11. **设置体系缺少分组与开关**：按第 12 节补齐 8 个分组与全部关键开关，保持 Material You 视觉并接入实际播放 / 歌词 / 缓存 / 系统 / 快捷键行为。

明确未在沙箱中验证的部分：

- **真实 Windows 10/11 安装与运行**：未在 Windows 桌面双击运行 NSIS / portable 与验证真实无边框窗口、系统托盘点击 / 右键菜单、最小化 / 关闭到托盘的真实拦截行为；仅完成渲染层伪桥测试、主进程 IPC 代码与逻辑检查及安装包归档 / 哈希完整性校验。
- **真实网易云账号登录**：未使用真实账号扫码 / 手机号 / 邮箱 / 游客登录真实 NeteaseCloudMusicApiEnhanced 服务；身份认证协议流程、错误分支与回退逻辑通过内置模拟 API 验证，Cookie 持久化与刷新链路有单测覆盖。
- **真实第三方平台（QQ 音乐 / 酷狗）接口**：当前为明确标注的模拟 provider 占位，无真实请求。
- **在线自动更新**：未接入更新源，「检查更新」仅返回本地版本说明。
- **音频输出设备 / 原生引擎**：未引入，见第 11 节。

---

## 14. Forever Music 改名与 Material You 界面完善（本次新增）

工作区客户端已完整改造为 **Forever Music**：目录与可执行文件改名为 `ForeverMusic\ForeverMusic.exe`，用户数据位于 `%APPDATA%\Forever Music`，界面、启动页、图标、关于页、设置页、窗口标题、托盘、协议文案、歌词水印与主进程可见字符串全部替换，设置分类与首页 / 全屏播放器可见文本均不再出现旧品牌痕迹。

| 本次改动 | 说明 |
| --- | --- |
| 改名与元数据 | 目录 / 可执行文件为 `ForeverMusic\ForeverMusic.exe`；使用 `rcedit` 将文件版本信息改写为 `ForeverMusic` / `liu7pro` 并替换为 Forever Music 图标，资源管理器中不再显示 SPlayer Next / imsyy；`package.json` 为 `forever-music` / `Forever Music` / `com.liu7pro.forevermusic`，`app-update.yml` 指向 `liu7pro/ForeverMusic`；`appx` 平铺图标 68 张全部替换为 Forever Music 唱片标志。 |
| 配色移入设置 | 移除主界面悬浮配色 FAB 与 Bottom Sheet；在设置侧栏「外观设置」后新增「配色方案」页：8 组壁纸种子色、**跟随歌曲封面主题色**（读取歌曲封面主色相生成整套 M3 色调）、**自定义颜色**（系统取色器，持久化到 `material-you:seed`）、实时预览与十六进制色值、状态提示；移除面板顶部「Material You」字样。 |
| 关于页 | 创作者改为本地静态列表 `liu7pro`、`szyiye`、`cangqiongya`、`weilanlh`（头像本地打包，标签均为 Creator）；分区标题为「创作者 / Creator」；隐藏「更新 / 更新通道」「特别致谢」「社区与资讯」区块，保留并显示「环境信息」，保留「检查更新」「打开日志」并新增「GitHub 仓库」按钮（打开 `https://github.com/liu7pro/ForeverMusic`）；新增「支持」区块，显示「加入 DomeOS Team 以获得 ForeverMusic 支持 / 点击加入 QQ 群」，点击打开 `https://qm.qq.com/q/YLoryjdH6s`；版本号统一为 1.0.0；版权信息改为 `© 2026 DomeOS Team`；英文字体改为 Anthropic Sans（内置 `fonts/AnthropicSans-Romans.woff2`、`fonts/AnthropicSans-Italics.woff2`）；新增多语言支持：自动（跟随系统语言）、English (United States)、Русский (Россия)、Українська (Україна)、日本語 (日本)、한국어 (대한민국)、中文 (简体)、中文 (繁體)，内置 ru/uk/ja/ko/zh-TW 全套界面文案（1759 条），托盘/任务栏歌词同步本地化，关于页支持区块随语言切换；移除重复的「配色方案」侧栏入口与面板，主题色统一由「外观设置 → 主题与颜色」控制（默认主题色 / 自定义颜色 / 跟随歌曲封面主题色 / 无主题色），Material You 色调引擎改为读取原生主题状态，移除「全局着色」开关并强制关闭；关于软件页左键连续点击应用图标 5 次（2.5 秒内）打开彩蛋链接 `https://www.bilibili.com/video/BV1GJ411x7h7`。 |
| 去掉布局模式 | 删除设置定义中的 `appearance.layoutMode`「布局模式」项；运行时通过 Pinia 强制 `layoutMode = "default"`，旧配置中的其他值不生效。 |
| 完善动画 | 路由 `route-fade / slide / zoom` 改为 M3 强调缓动 + 位移/缩放；导航药丸弹入、Dock 上浮、卡片悬浮与图标旋转、弹窗/菜单缩放、全屏设置整页滑入/淡出、配色面板与色块选中动画、主题换色时表面与控件颜色平滑过渡；兼容 `data-reduced-motion` 与 `prefers-reduced-motion`。 |
| 修复搜索框方框 | 去掉 `input:focus-visible` 方形 outline；命令面板与设置搜索框改为 999px 药丸 + `focus-within` 圆角主色焦点环。 |
| 全屏设置 | 设置弹窗改为 100vw × 100vh 全屏：320px 导航栏（返回按钮、标题、药丸搜索框、药丸导航、Forever Music 版本条）+ 最大宽度 920px 居中内容区 + 右上角旋转关闭按钮 + 整页打开/关闭动画；通过 `:has(.w-70 nav)` 首帧兜底与微任务标记消除旧窗口闪现。 |
| 修复下拉框无法展开 | 不再用 `!important` 覆盖设置弹窗 `z-index`（原 1000 盖住弹窗浮层，或 300 被遮罩 302 盖住导致点击穿透）。保留应用动态层级：弹窗内容与遮罩同为 302（内容在后绘制），内部 Select 浮层获得 303，位于弹窗之上，界面语言等下拉框可正常展开并点击。 |
| 修复设置弹窗卡在加载中 | 重写 `__vitePreload`：CSS 预加载先绑定 `load/error` 再插入 `<link>` 并加 4s 超时，预加载失败不阻断模块导入，模块导入失败自动重试 2 次；`material-you.js` 在应用就绪后预热设置弹窗的 3 个懒加载 CSS 与 `SettingsContent` 模块，并增加看门狗（弹窗仅显示「加载中」超过 3.5s 时自动关闭并重新打开重试）。同时把更新检查仓库名从误写的 `Forever Music` 修正为 `liu7pro/ForeverMusic`。 |
| 降低资源占用 | 启动参数启用 `disable-gpu`（软件合成）：实测私有内存约 431MB → 285MB（-34%），CPU 约 31% → 15%（-53%），界面渲染与设置下拉交互正常；`material-you.js` 的 DOM 扫描节流为无弹窗时最多每 500ms 一次；更新检查把 `net::ERR_*` / 超时 / 连接重置等瞬时网络错误也视为良性，不写错误日志。 |
| 清理剩余报错 | 更新检查遇到仓库暂无 Release（`No published versions on GitHub` / 404）时转为 `upToDate`，并过滤 electron-updater 内部 logger 与 `error` 事件中的此类良性错误，不再写入错误日志；移除未使用的 `logo.woff2` preload，消除渲染进程预加载警告。 |
| 仅在线内容 | 「我喜欢的音乐」只保留「在线」标签页；侧栏「我的歌单」移除本地/在线下拉；创建歌单只创建在线歌单；状态默认 `myPlaylistSource = "online"`、`likedPageTab = "online"`。 |
| 移除不需要的功能 | 删除「AI 集成」设置分类；删除「桌面歌词」设置分区、字体目标、快捷键、托盘项、播放栏按钮与启动恢复逻辑（主进程开关恒关闭）；删除「导入插件」区块；删除「Orpheus 协议」开关并禁用协议注册；引导页歌词说明去掉桌面歌词文案。 |
| 默认启用下载 | 主进程、渲染端默认配置与设置定义中 `download.enabled` 默认值均为 `true`，运行时强制启用。 |
| 品牌痕迹清理 | 移除原 `app.asar` 备份文件与旧版 SPlayer Next 平铺图标；清理当前用户注册表 Start 磁贴缓存与旧版用户快捷方式；旧安装目录 `C:\Program Files\SPlayer-Next`、系统卸载项及公共桌面/开始菜单快捷方式因需要管理员权限，已在 README 中列出清理方式。 |

源码与预览截图见 [`forever-music-material-you/`](forever-music-material-you/README.md)：

| 首页 | 关于软件（全屏设置） |
| --- | --- |
| ![首页](forever-music-material-you/docs/preview-home.png) | ![关于](forever-music-material-you/docs/preview-settings-about.png) |

| 配色方案（设置内） | 绿色种子色 | 命令面板搜索框 |
| --- | --- | --- |
| ![配色](forever-music-material-you/docs/preview-palette.png) | ![绿色配色](forever-music-material-you/docs/preview-palette-green.png) | ![搜索](forever-music-material-you/docs/preview-search.png) |

工作区路径：`C:\Users\wslaoliu7a\Desktop\WorkSpace\ForeverMusic\ForeverMusic\ForeverMusic.exe`；`resources/app.asar` 为 20,045,312 字节（SHA-256 `80181ac3377a21102d81cb8fee811f14f9d9c4ca2cb4a19acb5b4b0cd6d2304a`），`ForeverMusic.exe` SHA-256 `56a98bf6ab15dcc057c7674c84acf074b07dbfc339e95429ecfec27769bf54be`。`C:\Program Files` 下的旧安装副本与 HKLM 卸载项因无管理员权限未改动，请直接运行工作区中的 `ForeverMusic\ForeverMusic.exe`。


