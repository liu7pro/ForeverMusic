# ForeverMusic

ForeverMusic 是一个从零实现的第三方网易云音乐桌面客户端，基于 **Electron + React + TypeScript + Vite**，仅面向 **Windows** 桌面端。
它在视觉上参考 Android Material Design 3 的配色体系、间距节奏、圆角、阴影层级、状态层与动效曲线，但所有界面、组件、图标与歌词舞台均为独立设计与实现。

- 目标：**尽量降低内存 / CPU 占用**，同时保留克制、细腻的 Material 质感
- 默认：内置一套完整的**原创离线演示数据源**（26 首程序化合成的原创音轨、18 张原创 SVG 封面、完整逐字歌词），开箱即可演示全部页面与交互
- 可替换：UI 只依赖 `MusicAdapter` 接口，可在设置里一键切换到自建的 **NeteaseCloudMusicApiEnhanced** 真实接口
- 歌词是核心模块：解析、时间轴、请求降级与重试、同步滚动、逐字 / 逐行填充、翻译 / 罗马音、边界状态全部独立封装并有自动化测试

---

## 1. 功能清单

| 页面 / 能力 | 说明 |
| --- | --- |
| 推荐首页 `/home` | 日期问候、今日精选 Hero（播放全部 / 查看歌单）、风格速览、四张推荐歌单、新歌速递 |
| 搜索 `/search` | 热门搜索、最近搜索（可删除 / 清空）、按风格浏览、输入防抖即搜、`/` 聚焦、`Esc` 清空、防抖进度条、结果类型标签页（全部 / 单曲 / 歌单 / 歌手）与标签筛选（流行 / 民谣 / 独立 / 电子 / R&B / 日系 / 英文） |
| 歌单详情 `/playlist/:id` | 精选歌单与我的歌单共用；播放全部、收藏歌单、歌曲表格；我的歌单支持重命名、删除、添加歌曲（可搜索多选）、单曲移除 |
| 收藏 `/favorites` | 我喜欢的音乐（红心收藏、取消喜欢）、我的歌单（新建歌单卡片、拼贴封面、编辑 / 删除、播放） |
| 播放页 `/player` | 沉浸式动态专辑色调背景、黑胶唱片、歌曲信息、喜欢 / 添加到歌单、歌词预览卡片、完整播放控制条、快捷键 |
| 歌词页 `/lyrics` | 左侧歌曲信息 + 精简控制，右侧完整歌词舞台（逐行 / 逐字、翻译、罗马音、模糊渐变遮罩、手动滚动回中） |
| 播放队列 `/queue` + 侧边队列 Sheet | 队列摘要、正在播放、接下来播放、清空待播、单曲移除、模式提示 |
| 登录入口 `/login` | 模拟扫码登录（带过期倒计时与刷新）、手机号登录（校验 + 演示账号填入）、已登录账号页与退出登录；本地演示账号不会连接真实网易云账号 |
| 播放控制 | 播放 / 暂停、上一首 / 下一首、进度拖动 seek、音量滑块、静音、随机播放、列表循环 / 单曲循环 / 关闭循环、播完自动下一首 |
| 歌单管理 | 新建、重命名、删除、添加歌曲、移除歌曲、喜欢 / 取消喜欢、添加到多个歌单（支持在弹窗内直接新建并添加） |
| 其他 | 浅色 / 深色主题、全局 Toast、右键 / 更多菜单、设置对话框（切换数据源、外观、运行信息）、空状态 / 骨架屏 / 错误重试 |

桌面端专属能力（Windows）：

- 无边框窗口 + 自绘 Material 风格标题栏：最小化、最大化 / 还原、关闭，双击标题栏切换最大化，窗口状态与主进程实时同步
- 系统托盘：显示主窗口、播放 / 暂停、上一首、下一首、退出；关闭按钮默认**隐藏到托盘**，音乐继续播放，托盘菜单「退出 ForeverMusic」才会真正退出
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

# 4. 歌词与数据层测试（44 个用例）
npm test

# 5. 仅构建产物后启动 Electron
npm start
```

> 仓库内 `.npmrc` 预置了 Electron 与 electron-builder 二进制的国内镜像，便于网络受限环境安装；如你的网络可直接访问官方源，可删除 `.npmrc` 或自行替换镜像。
> 纯前端预览（无需 Electron 窗口）可执行 `npm run build:renderer && npm run dev:renderer`，或使用 `vite preview`。

### Windows 打包

```bash
# 一次产出 NSIS 安装包 + portable 免安装版（推荐在 Windows 上执行）
npm run dist

# 只产出 NSIS 安装包
npm run dist:nsis

# 只产出 portable 免安装版
npm run dist:portable

# 只产出未打包的 win-unpacked 目录（可用于快速检查打包内容）
npm run dist:dir
```

产物输出到 `release/`：

| 目标 | 产物文件名 | 说明 |
| --- | --- | --- |
| NSIS | `ForeverMusic-Setup-1.0.0-x64.exe` | 非静默安装向导，可选择安装目录，创建桌面与开始菜单快捷方式 |
| portable | `ForeverMusic-Portable-1.0.0-x64.exe` | 免安装单文件，双击即可运行 |

说明：

- `win.target` 仅包含 `nsis` 与 `portable`（x64），不包含 macOS / Linux 构建目标；`package.json` 的 `build` 字段中也没有 `mac` / `linux` 配置。
- NSIS 与 portable 的最终封装在 **Windows 主机**上最稳妥；在 Linux 上交叉构建 NSIS 需要 Wine。本项目在无图形界面的 Linux 沙箱中已实际跑通 `electron-builder --win --dir`（生成 `release/win-unpacked` 并校验了 `app.asar` 与 `resources/build/{tray.ico,icon.ico}`），最终安装包请在 Windows 上执行 `npm run dist`。
- 未配置代码签名证书时 electron-builder 会跳过签名；正式分发可自行配置 `CSC_LINK` / `CSC_KEY_PASSWORD` 或 `win.signtoolOptions`。
- 应用图标：`build/icon.ico`（应用与安装器）、`build/tray.ico`（托盘），均为多尺寸 ICO。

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
  - `getHome()`、`search(query)`、`getPlaylist(id)`、`getSongById(id)`、`getSongsByIds(ids)`、`getAllSongs()`、`getStreamUrl(songId)`、`getLyricProviders()`、`hotSearches`
- 适配器工厂：[src/renderer/src/data/adapter.ts](src/renderer/src/data/adapter.ts)
- 默认 Mock：[src/renderer/src/data/mock/mockAdapter.ts](src/renderer/src/data/mock/mockAdapter.ts)
- 真实接口：[src/renderer/src/data/netease/neteaseAdapter.ts](src/renderer/src/data/netease/neteaseAdapter.ts)
- 切换方式：
  1. 应用左下角「设置」→ 数据源选择「本地演示数据 / 网易云 API Enhanced」，填入 API 地址（默认 `http://127.0.0.1:3000`），保存后自动重新载入；
  2. 或直接写入 `localStorage`：`forever-music:adapter` = `mock` / `netease`，`forever-music:api-base` = API 地址；
  3. 或在构建时指定环境变量：`VITE_ADAPTER=netease`、`VITE_API_BASE=http://127.0.0.1:3000`。

### 3.2 真实接口适配（NeteaseCloudMusicApiEnhanced 风格）

`NeteaseAdapter` 按 [neteasecloudmusicapienhanced/api-enhanced](https://github.com/neteasecloudmusicapienhanced/api-enhanced) 的接口形态实现，端点如下：

| 能力 | 主端点 | 降级 / 回退 |
| --- | --- | --- |
| 推荐首页 | `/personalized?limit=8`、`/personalized/newsong?limit=12` | 新歌接口失败时仅隐藏新歌区域，不阻塞首页 |
| 搜索 | `/cloudsearch?keywords=...&type=1018&limit=30` | `/search?...` |
| 歌单详情 | `/playlist/detail?id=...` | 曲目不全时再取 `/playlist/track/all?id=...&limit=200` |
| 歌曲详情 | `/song/detail?ids=...` | — |
| 播放地址 | `/song/url/v1?id=...&level=standard` | `/song/url?id=...` |
| 歌词 | `/lyric/new?id=...` | `/lyric?id=...`（由歌词服务统一处理重试与降级） |

- 在 Electron 中请求通过 `preload` 暴露的受限 IPC 代理（`net.fetchJson`）发出，主进程校验来源、协议、路径与响应体大小，避免跨域与任意网络访问；纯浏览器预览时退化为同源 `fetch`（可能受 CORS 限制）。
- 真实接口依赖你自己部署并启动的 API 服务与登录态（部分歌曲需要 Cookie）；接口变动时只需调整 `NeteaseAdapter` 的字段映射。
- 真实适配器首次在「设置」里切换后会重新载入应用并按新数据源初始化队列；如接口不可用，首页会展示错误与重试。

### 3.3 离线演示数据

- 26 首原创曲目（`s-001` ~ `s-026`）：封面、专辑、歌手、歌单、热门搜索词全部为原创虚构内容，不涉及任何真实歌曲版权。
- 26 条 MP3 演示音轨位于 `src/renderer/public/audio/`，由 [scripts/generate-audio.mjs](scripts/generate-audio.mjs) 使用程序化合成分层音色（铺底、贝斯、琶音、铃音旋律、轻量鼓组）离线生成，每首时长与 mock 数据中的 `duration` 对齐（约 2:10 ~ 2:50）。
- 18 张 SVG 封面位于 `src/renderer/public/covers/`，由 [scripts/generate-covers.mjs](scripts/generate-covers.mjs) 生成（矢量插画 + 颗粒质感，完全离线可用）。
- 演示歌词种子位于 [src/renderer/src/data/mock/lyricSeeds.ts](src/renderer/src/data/mock/lyricSeeds.ts)，由 `lyricCodec.ts` 在运行时编码成与真实接口一致的 `LRC / YRC / tlyric / romalrc` 原始字符串，因此**演示模式也会完整经过解析、合并与时间轴模块**。

重新生成资源（可选）：

```bash
node scripts/generate-audio.mjs --force   # 重新合成 26 条演示音轨
node scripts/generate-covers.mjs          # 重新生成 18 张 SVG 封面
```

### 3.4 演示用特殊曲目（建议验收时逐一点开歌词页）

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
src/shared/lyrics/                 ← 与 UI / 数据源完全解耦的纯逻辑（可单测）
  types.ts                         RawLyricPayload / LyricLine / LyricWord / LyricFrame / ParsedLyrics
  parse.ts                         YRC / QRC / 增强 LRC / 标准 LRC 解析、翻译 / 罗马音对齐、状态判定
  timeline.ts                      findActiveLineIndex / resolveLyricFrame / progressBetween 等时间轴纯函数
  service.ts                       fetchLyrics：超时、指数退避重试、数据源降级、取消、结构化尝试日志
src/renderer/src/lyrics/           ← 渲染与交互
  useLyrics.ts                     加载状态机 + LRU 缓存 + 切歌重置 + 手动重试（manualRetry）
  LyricsPanel.tsx                  状态分发 + 元信息徽标（逐字 / 逐行 / 翻译 / 罗马音 / 已降级）
  LyricsStage.tsx                  时间轴绘制（rAF 30fps）、逐行平滑滚动、手动滚动与自动回中、点击行 seek
  LyricLineView.tsx                单行歌词：逐字 span / 逐行文本、翻译、罗马音、时间标记
  LyricsStates.tsx                 加载骨架、错误重试、纯音乐、暂无歌词、未同步歌词
src/renderer/src/styles/lyrics.css 歌词舞台、遮罩、状态与响应式样式
tests/lyrics-*.test.ts             解析 / 时间轴 / 服务 / Mock 适配器全链路测试
```

### 4.2 数据获取 → 解析 → 同步 → 高亮 → 边界

1. **数据获取（`service.ts` + 适配器 `getLyricProviders()`）**
   - 适配器按优先级返回数据源：主接口（新版逐字歌词）→ 旧版接口（备用）。
   - 每个数据源默认重试 1 次（共 2 次尝试）：单次超时 6s，失败后按 `280ms → 560ms` 指数退避；`404 / 400` 视为不可重试立即降级；空壳响应（无文本且无 `pureMusic/noLyric` 标记）会尝试下一个源，若全部为空则按「无歌词」成功返回。
   - 返回结构化结果：`ok / payload / providerId / providerLabel / degraded / attempts[] / totalMs` 或结构化失败；外部 `AbortSignal` 取消时立即终止，不再重试或降级。
   - `useLyrics` 在切歌时立刻切换到新歌曲的 loading 快照、abort 上一首的在途请求，并丢弃过期响应；成功后写入上限 24 条的 LRU 缓存（播放页预览与歌词页共享，返回上一首不再闪烁）。手动重试会传递 `manualRetry=true` 给数据源。

2. **解析与对齐（`parse.ts`）**
   - 主歌词优先级：**YRC（逐字）→ QRC（逐字，支持 XML `LyricContent` 包装与相对偏移）→ 增强 LRC（`<mm:ss.xx>` 逐字标签）→ 标准 LRC（逐行）**；高优先级格式无效时自动落到低优先级。
   - 时间戳支持 `mm:ss`、`mm:ss.x`、`mm:ss.xx`、`mm:ss.xxx`、`hh:mm:ss.xx`；支持一行多时间戳、元数据标签、`[offset:N]` 偏移（正值延后，负值不低于 0）。
   - 逐字结束时间：行内由下一个字决定，行尾由下一行起点决定；最后一行按显式 duration 或 5 秒默认兜底；乱序 / 超界逐字会被夹紧到行内，不会产生负时长。
   - 翻译与罗马音：优先 `tlyric` / `romalrc`，缺失时回退 `ytlrc` / `yromalrc`；与主歌词按最近时间戳一对一匹配（容差 900ms），避免同一句翻译被重复匹配。YRC 行起点与翻译行起点通常差几十毫秒，该容差专门覆盖此场景。
   - 文档状态：`synced`（有时间轴）、`unsynced`（纯文本无时间轴）、`instrumental`（`pureMusic` 或「纯音乐，请欣赏」标记）、`empty`（`noLyric` 或无任何有效内容）；解析器不会抛异常，脏数据只记入 `warnings`。

3. **时间轴（`timeline.ts`）**
   - `findActiveLineIndex(lines, timeMs)`：二分查找最后一个 `start <= t` 的行；`-1` 表示前奏尚未开始。
   - `resolveLyricFrame`：返回 `activeIndex / activeWordIndex / lineProgress / wordProgress / beforeFirst / afterLast`。
   - 边界：前奏、行间空白、字间空白、零时长逐字（到达起点即 100%）、最后一行结束后保持末行、重复时间戳取最后一个起点。

4. **同步滚动与高亮（`LyricsStage.tsx` + `LyricLineView.tsx`）**
   - applemusic-like-lyrics 同类效果：
     - 逐行平滑滚动：自定义 `requestAnimationFrame` + `easeOutCubic` 缓动（约 680ms），在激活行变化时将当前行滚动到视口约 42% 的视觉中心；支持 `prefers-reduced-motion`。
     - 当前行放大高亮：`scale(1.11)`、不透明度 1、主文字亮色；非当前行柔和降透明度，翻译 / 罗马音同步提亮。
     - 逐字卡拉 OK：每个词元是独立的 `.lyric-word` span，JavaScript 每帧只写 CSS 变量 `--wp`（百分比），由 `linear-gradient + background-clip: text` 完成「已唱亮色 / 未唱暗色」的连续推进；逐行歌词使用 `--p` 整行推进。
     - 模糊 / 渐变遮蔽：视口上下应用 `mask-image` 渐隐，叠加带 `backdrop-filter: blur()` 的上下遮罩层，形成真正的边缘模糊与渐隐。
   - 性能：只在播放中运行 rAF 循环并限制在约 30fps；行切换才触发 React 重渲染，逐字 / 逐行进度直接写 DOM 样式属性；暂停时仅在 seek / 状态变化时绘制一次；页面隐藏或切到后台时浏览器自动节流。
   - 交互：
     - 点击任意歌词行 → `player.seek(line.start / 1000)` 并回到当前行；
     - 滚轮 / 触摸 / 拖动 / 键盘（PageUp、PageDown、方向键、Home、End）→ 进入手动浏览：暂停自动跟随，底部出现「回到当前」按钮；**停止操作 4.2 秒后自动平滑回到当前行**，也可立即点击按钮回中；
     - 容器尺寸变化（窗口缩放）时自动保持当前行居中。
   - 切歌重置：`useLyrics` 按 `songId` 管理状态；`LyricsStage` 以 `songId + 格式 + 行数` 作为 key 重新挂载，滚动位置、手动浏览标记、计时器、逐字变量、缓存中的旧歌词全部重置，不会出现「新歌配旧词」。

### 4.3 歌词测试与校验入口

```bash
npm test          # 全部 44 个用例
npm run test:lyrics
```

- `tests/lyrics-parse.test.ts`：时间戳格式、标准 LRC（多时间戳 / 元数据 / offset / 空行 / CRLF）、增强 LRC、YRC、QRC + 实体解码、逐字夹紧、翻译 / 罗马音一对一容差对齐、ytlrc 回退、YRC 无效降级 LRC、纯音乐 / 无歌词 / 未同步 / 空输入、负 offset、脏数据不抛错。
- `tests/lyrics-timeline.test.ts`：前奏、精确行边界、行间空白、字间空白、零时长字、最后一行结束、重复时间戳、畸形数值防御。
- `tests/lyrics-service.test.ts`：主源成功、指数退避重试成功、404 不可重试立即降级、重试耗尽降级、超时（含不响应 signal 的 Provider）、超时后重试成功、请求中取消、退避等待中取消、预先取消、全部失败、空壳响应降级与全空返回、纯音乐 / 无歌词不降级、无数据源、`manualRetry` 上下文透传。
- `tests/lyrics-mock-adapter.test.ts`：全部 26 个歌词种子的编解码闭环（时间递增、逐字不越行、翻译 / 罗马音标记一致）、旧版仅 LRC、纯音乐 / 无歌词、Mock 适配器完整请求链（主成功 / 404 降级 / 故障曲目重试耗尽后手动成功 / 未知曲目）、搜索与歌单接口冒烟。

---

## 5. 工程结构

```
.
├─ electron/                     Electron 主进程（TypeScript → dist-electron/）
│  ├─ main.ts                    无边框窗口、标题栏 IPC、托盘、受限网络代理、安全策略
│  └─ preload.ts                 contextBridge 白名单 API（不暴露 ipcRenderer / require / process）
├─ src/
│  ├─ shared/lyrics/             歌词领域纯逻辑：types / parse / timeline / service
│  └─ renderer/
│     ├─ index.html              生产构建注入 CSP
│     ├─ public/
│     │  ├─ audio/               26 条原创合成 MP3
│     │  ├─ covers/              18 张原创 SVG 封面
│     │  └─ favicon.svg
│     └─ src/
│        ├─ main.tsx / App.tsx   入口、路由外壳、TitleBar / 托盘指令接入
│        ├─ data/                数据层：types、adapter 工厂、mock、netease
│        ├─ lyrics/              歌词加载 Hook、舞台、行组件、状态组件
│        ├─ store/               player.ts（单例播放引擎 + usePlayer）、library.tsx（本地音乐库）
│        ├─ components/          Icon、TitleBar、NavRail、PlayerDock、SongTable、Overlays、
│        │                       QueueSheet、Immersive（背景 + TransportBar）、Slider、Modal 等
│        ├─ pages/               Home / Search / Playlist / Favorites / Queue / Player / Lyrics / Login
│        ├─ lib/                 router、format、toast、palette、publicAsset、usePlaybackHotkeys
│        └─ styles/              tokens / base / layout / components / pages / lyrics / immersive
├─ tests/                        歌词与数据层测试（node:test + tsx）
├─ scripts/
│  ├─ dev.mjs                    无额外依赖的开发启动脚本（Vite + tsc + Electron）
│  ├─ generate-audio.mjs         程序化生成演示音轨
│  └─ generate-covers.mjs        生成 SVG 封面
├─ build/
│  ├─ icon.ico                   应用 / 安装器图标（256…16 多尺寸）
│  └─ tray.ico                   托盘图标（64…16 多尺寸）
├─ package.json                  脚本、依赖与 Windows-only electron-builder 配置
├─ vite.config.ts                renderer 构建、生产 CSP 注入
├─ tsconfig.json                 renderer + shared + tests 类型检查
└─ tsconfig.electron.json        Electron 主进程 / preload 构建（CommonJS）
```

### 依赖精简

运行时不需要任何第三方 Node 模块：`react` / `react-dom` 由 Vite 打进单文件 renderer bundle（gzip 后约 128 KB，CSS 约 20 KB），主进程只使用 Electron 与 Node 内置模块；因此 `react` 与 `react-dom` 也被放在 `devDependencies`，`app.asar` 不再携带 `node_modules`。项目没有 UI 框架、图标库、状态管理库、路由库、歌词库或动画库，图标（`Icon.tsx`）、路由（`lib/router.ts`）、Toast、弹窗、滑块、播放引擎与歌词舞台均为自研。

---

## 6. Windows 适配细节（本次补充需求）

- **仅 Windows 打包**：`package.json → build` 只保留 `win`（`nsis` + `portable`，x64）、`nsis`、`portable` 与公共项；删除了所有 macOS / Linux 目标配置。`dist` / `dist:nsis` / `dist:portable` 均带 `--publish never`，避免 CI 环境被隐式发布检查阻断。
- **无边框窗口与标题栏**：`BrowserWindow({ frame: false, thickFrame: true, roundedCorners: true })`；`TitleBar.tsx` 左侧品牌区为 `-webkit-app-region: drag` 可拖动区域，双击切换最大化 / 还原；右侧是最小化、最大化（还原）、关闭按钮，调用 preload 暴露的 `window.*` 白名单 IPC；主进程在 `maximize / unmaximize / restore / ready-to-show` 时通过 `window:state` 推送状态，图标随最大化状态切换；沉浸式播放页 / 歌词页使用深色标题栏。
- **托盘**：主进程创建 `Tray`（`build/tray.ico`，打包后位于 `resources/build/tray.ico`），菜单含「显示 ForeverMusic」「播放 / 暂停」「上一首」「下一首」「退出 ForeverMusic」；播放指令通过 `player:command` 发给渲染进程（`App.tsx` 订阅后调用播放引擎）；单击 / 双击托盘图标显示并聚焦主窗口。`close` 事件在非退出状态下隐藏窗口到托盘，`before-quit` 才放行真正退出。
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
  - `window.{minimize,toggleMaximize,close,isMaximized,onStateChange}`
  - `player.onCommand(callback)`（仅回调 `'toggle' | 'next' | 'prev'`）
- 所有 `ipcMain.handle` 均先校验 `event.senderFrame.url`（开发服务器或 `dist/renderer` 内的 `file://` 页面），不受信任的调用直接拒绝。
- 网络代理只允许 `http/https`、`GET`、无凭据 URL、绝对路径且不含 `..`，禁止跳出 API 源；响应体上限 8MB，超时上限 15s；不会向渲染进程暴露任意文件系统访问或通用 `ipcRenderer`。
- 禁止 `window.open` 与站外导航（外链交给系统浏览器），阻止 `will-attach-webview`，启用单实例锁。
- 生产 HTML 通过 Vite 构建插件注入严格 CSP：`script-src 'self'`、`object-src 'none'`、`frame-src 'none'`、`connect-src` 仅允许本地与自建 API；开发模式不注入内联脚本限制，以兼容 React Refresh。
- 渲染进程内所有外部数据（接口响应 / localStorage）都按类型校验后使用；React 默认转义文本，无 `dangerouslySetInnerHTML`。

---

## 8. 内存与 CPU 优化说明

- **单窗口、单 Audio 元素**：整个应用只创建一个 `HTMLAudioElement`，全局唯一 `PlayerEngine` 单例管理队列与音频事件。
- **外部 Store + 精准订阅**：播放状态使用 `useSyncExternalStore`；进度更新（约 4Hz 的 `timeupdate`）只让订阅进度 / 时间的小组件重渲染，不会重渲染页面与列表。
- **歌词渲染绕开 React 高频更新**：激活行变化才触发 React 渲染；逐字 / 逐行进度通过 rAF（约 30fps）直接写 `--wp` / `--p` CSS 变量；暂停时不跑 rAF；播放页与歌词页通过 LRU 缓存避免重复请求。
- **GPU 友好动效**：滚动使用 `transform` / `scrollTop` 与轻量 `backdrop-filter`，不使用持续运行的大型 canvas / WebGL；`prefers-reduced-motion` 下自动关闭动画；托盘隐藏窗口时 `backgroundThrottling` 允许 Chromium 节流 rAF。
- **体积精简**：无第三方 UI / 图标 / 动画 / 路由 / 状态库；音频与封面全部本地化（无需运行时下载）；26 条演示音轨合计约 26MB；renderer JS gzip ≈ 128KB。
- **列表与图片**：封面 SVG 体积小（每张 2~4KB）；非首屏图片 `loading="lazy" decoding="async"`；歌词缓存上限 24 条，防止长时间使用后内存膨胀。

---

## 9. 本地数据与默认值

- `localStorage` 键 `forever-music:library:v1`：红心歌曲、我的歌单、最近搜索、登录状态、主题；首次打开会预置「深夜循环 / 通勤耳机 / 周末慢拍」三个歌单与 6 首喜欢的歌曲。
- `forever-music:adapter` / `forever-music:api-base`：数据源配置。
- 初始播放队列来自当前数据源的「每日精选」，启动后加载但**不自动播放**；在搜索、歌单、收藏等任意列表点击歌曲会以该列表作为队列并开始播放。
- 清空本地数据：在开发者工具中清除 localStorage，或删除用户数据目录中的 Local Storage。

---

## 10. 已知边界与验收提示

1. **登录为演示功能**：不连接真实网易云账号，扫码为模拟二维码（带过期倒计时与刷新），手机号仅做格式校验；所有状态仅保存在本机。
2. **默认演示音轨是程序化合成音乐**（非真实人声歌曲），用于离线演示播放、进度、队列与歌词时间轴；需要真实内容时在设置中切换到 `NeteaseAdapter` 并启动 api-enhanced 服务。
3. **歌词故障演示**：`s-025 雾中信号` 首次加载必失败，用于验收「错误态 + 手动重试恢复」，重试后正常显示逐字歌词。
4. **NSIS / portable 构建环境**：`npm run dist` 请优先在 Windows 上执行；Linux 交叉构建 NSIS 需要 Wine。本仓库在 Linux 无图形沙箱中已完成：`npm install`、`npm run build`、`npm test`（44/44 通过）、`vite preview` 下的无头浏览器逐页与交互验收（含 1440×900、1024×720 与模拟 Windows 标题栏 / 托盘指令桥），以及 `electron-builder --win --dir` 的 Windows 目录打包校验；未在真实 Windows 桌面上运行最终安装包。
