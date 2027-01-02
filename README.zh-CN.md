<div align="center">

# ♛ 亲子国际象棋 · Family Chess

**一款零构建、纯浏览器运行的多语言亲子国际象棋游戏 —— 专为父母、孩子与长辈设计，内置 3D 虚拟公主助教与微软神经网络配音、交互式教学对战安全雷达，以及零服务端 WebRTC 直连 + 自动端到端加密中继联机。**

[![原生 JS](https://img.shields.io/badge/技术栈-零框架原生%20JS-f7df1e?style=for-the-badge&logo=javascript&logoColor=222)](js/app.js)
[![多语言](https://img.shields.io/badge/多语言-6国语言自动识别-3b82f6?style=for-the-badge)](js/i18n.js)
[![联机对战](https://img.shields.io/badge/联机-WebRTC直连%20%2B%20E2EE加密中继-8b5cf6?style=for-the-badge)](js/lan.js)

[English](README.md) · [日本語](README.ja.md) · **简体中文**

<br>

![亲子国际象棋 简体中文教学对战](docs/screenshots/hero-zh.png)

</div>

---

## 目录

- [项目简介](#项目简介)
- [界面实机展示](#界面实机展示)
- [各个模块功能详细介绍](#各个模块功能详细介绍)
- [架构设计](#架构设计)
- [目录结构](#目录结构)
- [部署与安装方法](#部署与安装方法)
- [兼容性与隐私安全](#兼容性与隐私安全)

---

## 项目简介

**亲子国际象棋（Family Chess）** 最初是一位爸爸想和儿子一起在电脑上下棋的小项目，后来逐步打磨为一款老少皆宜的完整网页版国际象棋应用 —— **免安装、免注册、无需自建游戏服务端**，打开浏览器即可开局。

### 核心亮点
- **四种模式，全家都能玩**：支持双人同屏、人机练习（入门 / 进阶 / 大师）、教学对战（实时绿格好走法与红格危险预警）、6 位房间号远程/局域网联机。
- **适老适童的大字大屏体验**：棋盘随显示器高度尽量撑满（从 1440×900 笔记本到 2K/4K 大屏无纵向溢出），按钮与字号全面放大，默认护眼**森林配色**，支持棋子中文名称标注与图文走法小课堂。
- **会说话的 3D 虚拟公主助教**：内置 **❄️ 冰雪公主** 与 **🍎 白雪公主** 双形象一键切换，具备 60fps 眼神跟随、实时音频波形口型同步、纯我方视角搞笑点评（6 国语言共 1,014 条文案），并接入 **微软神经网络 TTS** 真人感配音。
- **零服务端联机 + 断网续下 + 加密兜底**：报出 6 位数字房间号即可跨设备直连（也支持断网离线连接码）；局域网内优先 WebRTC UDP 点对点直连（~1ms 延迟），若公网防火墙/对称 NAT 阻断打洞，自动无缝切换为 **ECDH P-256 + AES-256-GCM 端到端加密中继**。
- **浏览器语言自动识别 + 6 国语言**：完整支持简体中文、英语、日语、法语、德语、西班牙语；首次打开自动跟随浏览器语言，也支持 `?lang=` 链接直达与手动切换记忆。

---

## 界面实机展示

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/lan-zh.png" alt="零服务端 6 位房间号联机对战" />
      <br>
      <sub><b>零服务端 6 位房间号联机对战</b> — 局域网直连 1ms 实时测速面板与一键 <code>⇄ 换边重开</code></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/hero-en.png" alt="英文界面与 3D 冰雪公主助教" />
      <br>
      <sub><b>教学模式安全雷达 & ❄️ 冰雪公主</b> — 实时标出 🟢 ★ 好走法与棋子右上角评语图标（英文 UI）</sub>
    </td>
  </tr>
</table>

---

## 各个模块功能详细介绍

### 1. 国际象棋规则引擎（`js/engine.js`）
- 零第三方依赖纯原生 JS 实现完整 FIDE 国际象棋规则：
  - 严格校验将军、牵制（绝对牵制不可暴露己方国王）与合法走法生成。
  - 完整特殊规则：**王车易位（长/短易位）**、**吃过路兵**、**兵的升变弹窗**（可选后 / 车 / 象 / 马）。
  - 完整终局判定：**绝杀**、**逼和（无子可动）**、**三次重复局面**、**50 步无吃子无动兵规则**、**子力不足和棋**、**认输**、**协议和棋**、**超时判负**。
- 已通过国际标准 **Perft** 节点数校验：
  - 标准开局（1–4 层）：`20 / 400 / 8,902 / 197,281`
  - Kiwipete 复杂局面（1–3 层）：`48 / 2,039 / 97,862`
  - 吃过路兵水平牵制测试局面（1–4 层）：`14 / 191 / 2,812 / 43,238`
- 内置完整走子历史栈，支持任意步数**悔棋**与 FEN 局面编码。

### 2. Stockfish 19 WASM 棋力引擎与教学安全雷达（`js/stockfish_adapter.js`, `js/ai.js`, `js/coach.js`）
- **Stockfish 19 单线程轻量版 WASM（仅 1.8 MB，手机浏览器全兼容）**：
  - 进入人机/教学模式后在后台 **Web Worker**（`vendor/stockfish/stockfish-19-lite-single.wasm`）按需懒加载，无需 `COOP/COEP` 或 `SharedArrayBuffer`，全面兼容 iOS Safari、Android Chrome 与微信浏览器；首次加载中或离线时无缝兜底内置纯 JS 引擎（`js/ai.js`）。
  - **4 档快捷预设 + 400–3000 连续 Elo 精细调节**：人机练习与教学对战均支持一键选择 `萌新 600` / `入门 1000` / `进阶 1600` / `大师 2400`，或通过滑块 / `±50` 步进 / 手动输入精确设定 `400–3000 Elo`（`1320–3000` 启用 Stockfish 19 原生 `UCI_Elo` 限力，`400–1319` 采用 MultiPV 温和采样平滑过渡），两种模式独立记忆。
  - **满血 MultiPV-3 走法提示、实时局势胜率条（Eval Bar）、语音提问（`🎤`）与 GPT-6 智能助教**：棋盘左侧内置实时**局势胜率条**（Stockfish 19 精准驱动 + 本地秒出兜底，随棋盘自动翻转，联机模式自动隐藏保公平）；OpenAI 智能助教全面支持最新 **GPT-6 系列模型**（`gpt-6.3-astra`、`gpt-6.2-sol`、`gpt-6.1-terra`、`gpt-6-luna`、`gpt-5.4` 及自定义兼容 ID，配备自定义高级模型下拉菜单）、多轮对话记忆、棋盘 SVG 箭头引导与 **OpenAI Speech-to-Text（`/api/stt`）** 语音提问。
- **教学对战模式（`teach`）与 12 关分步趣味闯关（`js/puzzles.js`）**：
  - 一键切换 **「🎓 自由陪练」**（实时扫描 **🟢 `★` 好走法** 与 **🔴 `⚠️` 危险会被吃** 安全雷达）与 **「🧩 趣味闯关」**—— 内置 4 大章节 × 12 道循序渐进多语言闯关题（一步绝杀、捉双吃子、牵制升变、弃后两步杀与传奇闷杀），支持走错自动撤回、绿色 SVG 提示箭头与本地满星进度存档。
- **棋谱库管理、导入、自定义摆棋、少儿经典名局与随机棋谱（`js/pgn_library.js`, `api/pgn.mjs`）**：
  - 在「对局记录」面板内置完整棋谱工具栏：支持 **粘贴 PGN/FEN、上传多局 `.pgn` 文件、以及一键拉取公开 Lichess Study 教学链接**（`/api/pgn`）；清晰区分 **「🧑 我亲自下的」与「📥 导入 / 棋谱库」** 并支持分类筛选、**精确到秒的开始/结束时间、每步自动保存、`✅ 已下完` / `⏳ 未下完` 状态标记与二次确认一键清空**；新增 **每日对战时间统计与分析（`📊 每日统计`：今日时长、近 7/14/30 天/全部趋势柱状图、连续打卡天数、各模式时长分布、防挂机超时保护以及按天一键跳转查看当天对局）**；内置 **Lichess 胜率损失（Win%-Loss）+ FIDE 对手实力锚定 + Stockfish 19 WASM 精准复盘** 双层 Elo 评估（终局自动由 Stockfish 19 后台升级为 **`⚡ SF19 精评`**，任意历史记录也可一键点击 **`⚡ 精评 Elo`** 校准）；支持本地 **增删改查**（保存、搜索、载入复盘、自动逐步播放、从任意步 `✂ 续下`、编辑、删除、批量导出 `.pgn`）；内置 **可视化 8×8 摆棋编辑器** 自定义教学残局与棋谱；精选 **12 局少儿必看经典名局**；并支持 **一键随机生成**（经典开局 / 激战战术 / 均衡实战）教学棋谱。
- **我方视角走法点评（`js/coach.js`）**：
  - 将每一步评为 5 个档位（`👑/🤩 绝杀神技`、`🌟 精彩绝伦`、`👍 好棋`、`🤔 可以再考虑下`、`😱 不妙呀`），并在落子右上角弹出醒目的纯图标圆形角标。
  - 在人机、教学、联机模式下，全程站在**我方视角**说话 —— 赢棋夸奖、输棋安慰、对手将军/吃子及时预警、对手漏招提醒捡便宜。
  - **AI 助教实时 Token 与美元费用统计**：针对使用了 AI 助教的棋局，自动记录使用的模型、参考单价（支持缓存折扣与自定义模型单价）、输入/输出/总 Token 数量及预估费用（USD），实时显示在右侧助教面板上（可点击展开明细），并同步展示与持久化保存到终局弹窗和「我的棋谱」对应棋局记录中。

### 3. 3D 虚拟公主助教与微软神经网络配音（`js/coach3d.js`, `js/coach_lines.js`, `api/tts.mjs`）
- **纯 CSS 3D 分层公主角色（`js/coach3d.js`）**：
  - 支持 **❄️ 冰雪公主**（默认）与 **🍎 白雪公主** 一键切换。
  - 60fps 跟随鼠标与落子位置转眼注视、自然眨眼、待机呼吸起伏、戳一戳互动彩蛋，以及 7 种情绪动画。
  - 通过 **Web Audio `AnalyserNode`** 实时读取配音波形，驱动嘴巴张合口型同步与动态声波律动条。
- **不打断播报队列 + 后台预取**：
  - 人机快速应手时不会把助教第一句话拦腰截断，自动排队顺畅读完；快速连走时智能跳过积压的过时中间句，并在后台提前预取下一句 MP3 音频。
- **微软神经网络配音 Serverless 接口（`api/tts.mjs`）**：
  - 基于 Vercel Fluid Compute Node.js Function + `msedge-tts` 免费合成微软神经网络语音，配合 **Vercel Edge CDN 7 天缓存**（`s-maxage=604800`）实现秒级回放；支持通过环境变量无缝升级官方 Azure Speech 服务，断网或纯静态托管时自动降级为浏览器自带 `speechSynthesis`。
  - 六国专属宝宝/童声神经网络语音：`zh-CN-YunxiaNeural`（云夏童声）/ `en-US-AnaNeural` / `fr-FR-EloiseNeural` / `ja-JP-NanamiNeural`（童声高音调，配 Azure 时为 `ja-JP-AoiNeural`）/ `de-DE-KatjaNeural`（Azure 为 `de-DE-GiselaNeural`）/ `es-ES-ElviraNeural`（Azure 为 `es-ES-AbrilNeural`）。
  - 通过 `@vercel/functions` 上报自定义监控指标（`tts.requests`、`tts.duration_ms`）。
- **1,014 条防重复搞笑话术库（`js/coach_lines.js`）**：
  - 覆盖 27 种棋局情境 × 5–8 条变体 × 6 国语言，语音合成前自动清洗表情符号，朗读自然不尴尬。

### 4. 零服务端联机对战（`js/lan.js`）
- **6 位数字房间号 + 离线连接码双方案**：
  - 默认「创建房间」生成 6 位数字（如 `433 849`），对方输入数字即可连线开玩；家里断外网时可一键切换「离线连接码模式」，纯局域网复制交换即可对弈。
- **直连优先 + 自动加密中继兜底**：
  - 优先建立 WebRTC DataChannel 点对点直连（家庭 Wi-Fi 延迟约 1ms）。
  - 若跨省公网或公司防火墙导致打洞失败，自动切换为基于 **ECDH P-256 密钥协商 + AES-256-GCM 端到端加密** 的 WSS 中继通道，公共信令节点只能看到密文，安全且稳定。
- **完善的联机实战体验**：
  - **网络状态详情面板**：实时显示传输方式（局域网直连 UDP / 公网直连 / 加密中继）、往返延迟（ms）以及双方地址端口。
  - **心跳保活、断线重连与跨设备接管**：网络抖动、误关刷新页面甚至换另一台设备输入原房间号，都能自动重连并无缝校验恢复棋局。
  - **常驻「⇄ 换边重开」按钮**：联机面板常驻大按钮，随时邀请对方互换黑白重开（0 步或终局直接发送，中途先弹出防误触确认），无需解散重进房间。
  - **防骚扰悔棋限制**：同一局面（`步数|FEN`）悔棋被拒绝 2 次后自动锁定，双方走下一步或开新局后解锁，刷新页面不重置。

### 5. 适老适童大字界面、主题与合成音效（`index.html`, `css/style.css`, `js/pieces.js`, `js/sound.js`, `js/app.js`）
- **全高三栏响应式布局**：
  - 左侧：大号操作按钮（悔棋 / 提示 / 翻转 / 重开 / 和棋 / 认输）→ 自动滚底对局记录 → 状态与棋子走法提示卡。
  - 中间：顶部棋手栏 → 随视口高度撑满的大棋盘（2K 屏达 1000×1000px，整页无多余滚动条）→ 底部棋手栏。
  - 右侧：严格对齐的对局设置卡 → 3D 虚拟公主助教卡。
  - 自动适配平板（`<= 1240px`）与手机（`<= 600px`）窄屏。
- **三套配色主题**：**森林**（默认，清爽护眼）、**原木**（经典温润）、**蔚蓝**（清爽淡雅）。
- **高清矢量 SVG 棋子（`js/pieces.js`）**：支持点击与平滑拖拽落子，可随时开关棋子名称角标（`王 / 后 / 车 / 象 / 马 / 兵`）。
- **零素材 Web Audio 合成音效（`js/sound.js`）**：纯代码实时合成实木落子声、吃子撞击、王车易位双击、将军警报、胜利号角与俏皮助教音效。

### 6. 6 国语言 i18n 与浏览器语言自动识别（`js/i18n.js`）
- 覆盖中、日、英、法、德、西 6 种语言，包含 385 个 UI 词条（100% 键位与占位符对齐）及 1,014 条助教台词。
- **语言加载优先级**：
  1. 网址参数 `?lang=zh|en|ja|fr|de|es`（适合分享指定语言链接）。
  2. 用户手动切换后持久化保存在 `localStorage` 的语言偏好。
  3. 首次访问自动检测浏览器语言（`navigator.languages` / `navigator.language`），不在支持列表内时默认回退英文（`en`）。

---

## 架构设计

### 系统与模块依赖总览

```mermaid
flowchart TD
    UI["浏览器界面 (index.html + css/style.css)"] --> APP["主控制器与状态机 (js/app.js)"]

    subgraph Core["纯浏览器零框架模块"]
        APP --> ENG["FIDE 规则引擎 (js/engine.js)"]
        APP --> AI["Alpha-Beta 搜索 AI (js/ai.js)"]
        APP --> COACH["局面点评与教学安全雷达 (js/coach.js)"]
        APP --> C3D["3D 公主形象与语音队列 (js/coach3d.js)"]
        APP --> LAN["P2P 直连与加密中继 (js/lan.js)"]
        APP --> I18N["6国语言与自动检测 (js/i18n.js)"]
        APP --> SFX["Web Audio 合成音效 (js/sound.js)"]
        APP --> SVG["SVG 棋子渲染 (js/pieces.js)"]
        I18N --> LINES["1,014 条助教话术库 (js/coach_lines.js)"]
        COACH --> AI
        COACH --> ENG
    end

    subgraph Cloud["可选云端与公共信令服务"]
        C3D -- "GET /api/tts?lang&text" --> TTS["Vercel Node.js 云函数 (api/tts.mjs)"]
        TTS -- "7 天边缘 CDN 缓存" --> MSEDGE["微软神经网络 TTS / Azure Speech"]
        C3D -. "离线自动降级" .-> WEBSPEECH["浏览器 Web Speech API"]
        LAN -- "6位房间信令与加密中继" --> MQTT["公共 MQTT over WSS 节点"]
        LAN -- "点对点 UDP/TCP 通道" --> PEER["对手浏览器 (WebRTC)"]
    end
```

### 联机建房与端到端加密中继降级时序

```mermaid
sequenceDiagram
    participant Host as 房主浏览器
    participant MQTT as 公共 MQTT WSS 节点
    participant Guest as 加入方浏览器

    Host->>MQTT: 订阅 6 位数字房间频道
    Guest->>MQTT: 发送加入请求 + WebRTC Offer + ECDH 公钥
    MQTT-->>Host: 转发 Offer 与对方公钥
    Host->>MQTT: 回复 WebRTC Answer + 房主 ECDH 公钥
    MQTT-->>Guest: 转发 Answer 与房主公钥

    par WebRTC 直连打洞优先
        Host<<->>Guest: ICE / STUN 候选地址连通测试
    and 并行协商端到端密钥
        Note over Host,Guest: ECDH P-256 -> HKDF -> AES-256-GCM 会话密钥
    end

    alt 直连成功 (局域网约 1ms / 公网穿透成功)
        Host<<->>Guest: WebRTC DataChannel 直接收发走子、换边、心跳
    else 防火墙或对称 NAT 阻断直连
        Host->>MQTT: 发送 AES-256-GCM 密文数据包
        MQTT-->>Guest: 透传密文 (节点无法解密)
        Guest->>MQTT: 发送 AES-256-GCM 密文数据包
        MQTT-->>Host: 透传密文 (节点无法解密)
    end
```

### 神经网络配音与不打断语音队列流程

```mermaid
flowchart LR
    MOVE["我方 / 对手落子"] --> EVAL["我方视角走法评估 (js/coach.js)"]
    EVAL --> SAN["表情符号清洗"]
    SAN --> Q["FIFO 不打断语音队列 (js/coach3d.js)"]
    Q -- "后台预取下一句" --> API["/api/tts (Vercel CDN 7天缓存)"]
    API -- "MP3 音频流" --> DEC["Web Audio API + AnalyserNode"]
    API -. "网络不可用时" .-> WS["Web Speech API 自动兜底"]
    DEC --> LIP["60fps 口型同步与声波律动条"]
```

---

## 目录结构

```text
chess/
├── index.html                 # 主页面三栏响应式结构与各类弹窗
├── package.json               # /api/tts 运行依赖（Node >= 22, msedge-tts, @vercel/functions）
├── .gitignore                 # 忽略 .vercel、node_modules、.DS_Store、.env
├── .vercelignore              # 部署到 Vercel 时自动忽略 docs/ 与 README 文档
├── api/
│   ├── coach.mjs              # Vercel Serverless 云函数：引擎事实驱动的 OpenAI 智能助教（点评 / 支招讲解 / 提问）
│   └── tts.mjs                # Vercel Serverless 云函数：微软神经网络配音 + 7天缓存 + 指标埋点
├── css/
│   └── style.css              # 适老适童三栏布局、3套配色主题、3D公主骨骼与表情动画
├── js/
│   ├── engine.js              # 完整 FIDE 国际象棋引擎（Perft 校验通过）
│   ├── ai.js                  # Alpha-Beta 剪枝 AI（3难度）与走法提示分析
│   ├── coach.js               # 走法评级、我方视角反应与教学安全雷达
│   ├── coach3d.js             # 3D 公主渲染、眼神跟随、波形口型同步与语音队列
│   ├── coach_lines.js         # 6国语言 × 27种情境共 1,014 条防重复搞笑话术
│   ├── i18n.js                # 6国语言词典（385词条）、浏览器语言自动检测与棋谱格式化
│   ├── lan.js                 # 6位房间号信令、WebRTC 直连、ECDH/AES-256-GCM 加密中继与重连
│   ├── pieces.js              # 高清矢量 SVG 棋子与多语言角标生成
│   ├── sound.js               # Web Audio API 零素材合成音效
│   └── app.js                 # 应用主控、拖拽交互、计时器、联机协议与状态持久化
└── docs/
    └── screenshots/           # 供英/日/中 README 展示的实机高清截图
```

---

## 部署与安装方法

### 方式一：零依赖本地静态运行（最快）

除 `/api/tts` 神经网络配音（会自动降级为浏览器自带语音朗读）外，其余全部功能无需任何依赖即可运行：

```bash
git clone https://github.com/youyubestman/chess.git
cd chess

# 使用 Python 3 启动本地静态服务（macOS / Linux 自带）
python3 -m http.server 8080
# 或使用 Node：
npx serve .
```

打开浏览器访问 `http://localhost:8080` 即可开始下棋。

### 方式二：完整本地开发（含微软神经网络配音）

需要 **Node.js >= 22** 与 [Vercel CLI](https://vercel.com/docs/cli)：

```bash
npm install
npx vercel dev
```

该命令会同时启动前端页面与本地 `/api/tts` 接口，完整体验微软神经网络语音合成。

### 方式三：一键部署到 Vercel（推荐）

#### A. 通过 GitHub 导入部署
1. 将本项目推送到你的 GitHub 仓库。
2. 登录 [Vercel Dashboard](https://vercel.com/new) 导入该仓库。
3. 保持默认配置（Framework Preset 选 **Other**，无需填写 Build Command），点击 **Deploy** 即可上线。

#### B. 通过 CLI 直接部署（不依赖 GitHub）
```bash
npm i -g vercel
vercel login
vercel deploy --prod
```

### 可选环境变量

默认情况下，`/api/tts` 通过 `msedge-tts` 免费调用微软 Edge 神经网络语音。若希望在生产环境接入官方 Azure 语音服务以获取更高 SLA，可在 Vercel 项目设置中配置以下可选变量：

| 变量名 | 是否必填 | 说明 |
| :--- | :---: | :--- |
| `OPENAI_API_KEY` | 可选 | 开启 **OpenAI 智能助教**（`/api/coach`）与语音提问（`/api/stt`）；也支持直接在顶部栏点击 **🔑 AI 密钥** 在本地浏览器一键切换配置 OpenAI 或 DeepSeek（仅存 `localStorage` / `sessionStorage`）。 |
| `DEEPSEEK_API_KEY` | 可选 | 原生开启 **DeepSeek 智能助教**（支持 `deepseek-flash`、`deepseek-v4-pro`、`deepseek-chat`、`deepseek-reasoner`，默认直连 `https://api.deepseek.com`，自动核算 `prompt_cache_hit_tokens` 缓存折扣）。可选覆盖：`DEEPSEEK_MODEL`、`DEEPSEEK_BASE_URL`、`AI_PROVIDER=deepseek`。 |
| `OPENAI_MODEL` | 可选 | `/api/coach` 使用的模型名（默认 `gpt-4o-mini`，支持 `gpt-4.1-mini`、`gpt-4o` 等）。 |
| `OPENAI_BASE_URL` | 可选 | 自定义 OpenAI 兼容接口地址（默认 `https://api.openai.com/v1`）。 |
| `AZURE_SPEECH_KEY` | 可选 | Azure 认知服务语音订阅密钥（与 Region 同时配置后自动切换至官方 REST API） |
| `AZURE_SPEECH_REGION` | 可选 | Azure 语音服务区域（如 `eastus`、`japaneast`、`southeastasia`） |

### 纯静态平台托管（GitHub Pages / Cloudflare Pages / Netlify）

可直接将仓库根目录作为静态站点部署，**无需任何构建步骤**。棋局引擎、AI、教学模式、3D 公主形象、WebRTC 直连与加密中继均在浏览器内 100% 独立运行；缺少 `/api/tts` 时，语音会自动平滑降级为浏览器原生 `speechSynthesis`。

---

## 兼容性与隐私安全

- **支持浏览器**：最新版 Chrome、Edge、Safari、Firefox（覆盖电脑、平板与手机）。
- **隐私友好**：
  - 无需登录、无广告埋点、无任何服务端棋局数据库。
  - 偏好设置与本地残局仅保存在您自己的浏览器中（`localStorage` / `sessionStorage`）。
  - 联机对战优先设备点对点直连；触发公共中继兜底时全程开启 **ECDH P-256 + AES-256-GCM 端到端加密**。

---

<div align="center">
  <sub>献给每一个温馨的亲子对弈时光 ❤️</sub>
</div>
