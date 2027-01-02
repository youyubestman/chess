<div align="center">

# ♛ Family Chess · Play Together

**A zero-build, pure-browser multilingual chess game crafted for parents, kids, and seniors — featuring a 3D animated Princess Coach with Microsoft Neural TTS, interactive Teaching Mode, and zero-server WebRTC P2P multiplayer with automatic E2EE relay fallback.**

[![Vanilla JS](https://img.shields.io/badge/Stack-Zero--Framework%20Vanilla%20JS-f7df1e?style=for-the-badge&logo=javascript&logoColor=222)](js/app.js)
[![Languages](https://img.shields.io/badge/i18n-6%20Languages-3b82f6?style=for-the-badge)](js/i18n.js)
[![Multiplayer](https://img.shields.io/badge/Multiplayer-WebRTC%20P2P%20%2B%20E2EE%20Relay-8b5cf6?style=for-the-badge)](js/lan.js)

**English** · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

<br>

![Family Chess English Coaching Mode](docs/screenshots/hero-en.png)

</div>

---

## Table of Contents

- [Project Overview](#project-overview)
- [Visual Tour](#visual-tour)
- [Module-by-Module Features](#module-by-module-features)
- [Architecture Design](#architecture-design)
- [Directory Structure](#directory-structure)
- [Local Setup & Deployment](#local-setup--deployment)
- [Browser Support & Privacy](#browser-support--privacy)

---

## Project Overview

**Family Chess** started as a simple father-and-son weekend project and grew into a complete, joyful chess playground that runs directly in any modern browser — with **no app install, no user accounts, and no backend game server**.

### Why It Stands Out
- **Zero Friction, Instant Play**: Open a link and play immediately — locally on one screen, against a 3-level AI, in guided Teaching Mode, or across devices via a 6-digit room code.
- **Built for Kids & Seniors**: Full-height adaptive board (scales cleanly from 1440px laptops to 2K/4K desktop monitors), oversized high-contrast buttons and fonts, soothing **Forest** default palette, optional piece name badges, and an interactive illustrated Rules Guide.
- **Playful 3D Princess Coach**: Choose between **❄️ Ice Princess** and **🍎 Snow Princess**, complete with 60 fps gaze tracking, real-time audio-waveform lip-sync, MY-perspective funny commentary (1,014 curated lines across 6 languages), and warm **Microsoft Neural TTS** voice acting.
- **Resilient Zero-Server Multiplayer**: Pairs over a 6-digit room code (or offline copy-paste codes with zero internet access), prioritizes ultra-low-latency WebRTC UDP P2P (~1 ms on LAN), and automatically falls back to **ECDH P-256 + AES-256-GCM end-to-end encrypted** relay over WSS if strict NAT/firewalls block hole-punching.
- **Global & Automatic i18n**: Supports **English, Japanese, Simplified Chinese, French, German, and Spanish** — automatically matching your browser language on first visit, with `?lang=` URL overrides and persistent manual selection.

---

## Visual Tour

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/hero-ja.png" alt="Teaching Mode Good & Danger Radar" />
      <br>
      <sub><b>Teaching Mode Safety Radar & 🍎 Snow Princess</b> — Live 🟢 ★ Good Moves & 🔴 ⚠️ Danger Squares (shown in Japanese)</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/lan-en.png" alt="Zero-Server WebRTC P2P Multiplayer" />
      <br>
      <sub><b>Zero-Server 6-Digit Room Multiplayer</b> — Live UDP P2P latency diagnostics & one-click <code>⇄ Swap Sides</code></sub>
    </td>
  </tr>
</table>

---

## Module-by-Module Features

### 1. Core FIDE Chess Engine (`js/engine.js`)
- Complete FIDE rule implementation with zero external chess library dependencies:
  - Legal move generation with strict pin and check validation.
  - Special moves: **King/Queen-side Castling**, **En Passant**, and interactive **Pawn Promotion** modal (`Q / R / B / N`).
  - Complete end-of-game detection: **Checkmate**, **Stalemate**, **Threefold Repetition**, **50-Move Rule**, **Insufficient Material**, **Resignation**, **Agreed Draw**, and **Flag Fall (Timeout)**.
- Verified against standard **Perft** benchmarks:
  - Starting position (depths 1–4): `20 / 400 / 8,902 / 197,281`
  - Kiwipete (depths 1–3): `48 / 2,039 / 97,862`
  - En Passant horizontal pin position (depths 1–4): `14 / 191 / 2,812 / 43,238`
- Full move history stack supporting instant multi-step **Undo** and FEN serialization.

### 2. Stockfish 19 WASM AI Engine & Interactive Teaching Mode (`js/stockfish_adapter.js`, `js/ai.js`, `js/coach.js`)
- **Stockfish 19 Lite Single-Threaded WASM (1.8 MB, Mobile-Ready)**:
  - Lazy-loaded inside a background **Web Worker** (`vendor/stockfish/stockfish-19-lite-single.wasm`) with zero `COOP/COEP` or `SharedArrayBuffer` requirement — works smoothly on desktop, iOS Safari, Android Chrome, and WeChat WebViews, with automatic instant fallback to the built-in Minimax Alpha-Beta JS engine (`js/ai.js`).
  - **4 Quick Presets + Continuous `400–3000 Elo` Fine-Tuning**: Choose `Novice (600)`, `Easy (1000)`, `Medium (1600)`, or `Master (2400)` in one click — or drag/step/type any exact Elo from `400` to `3000` (Stockfish 19 native `UCI_LimitStrength` + `UCI_Elo` from `1320–3000`, plus human-like MultiPV calibration for `400–1319`), saved independently for `vs AI` and `Coaching` modes.
  - **Full-Strength MultiPV-3 Hints, Live Eval Bar, Voice Q&A (`🎤`) & GPT-6 Smart Coach**: Includes a real-time vertical **Evaluation Bar** (Stockfish 19 + instant local fallback, auto-flipping with the board, hidden in Online mode for fair play), **OpenAI Smart Coach** supporting the latest **GPT-6** lineup (`gpt-6.3-astra`, `gpt-6.2-sol`, `gpt-6.1-terra`, `gpt-6-luna`, `gpt-5.4`, or custom compatible IDs via a rich custom dropdown), multi-turn memory, SVG guide arrows, and hands-free **OpenAI Speech-to-Text** (`/api/stt`).
- **Teaching Match Mode (`Coaching`) & 12 Step-by-Step Puzzles (`js/puzzles.js`)**:
  - Switch between **🎓 Free Coach** (gentle Teaching Bot + real-time **🟢 `★` Good Moves** & **🔴 `⚠️` Danger Squares** safety radar) and **🧩 Puzzles** — 12 progressive 6-language training stages across 4 chapters (*Mate in 1*, *Forks & Wins*, *Pins & Promotion*, and *2-Move Combos* including Queen Sacrifice & Smothered Mate) with auto-undo on mistakes, green SVG hint arrows, and saved star progress.
- **PGN Game Library, Import, Custom Board Studio, Classics & Random Generator (`js/pgn_library.js`, `api/pgn.mjs`)**:
  - Directly from the **Move History** toolbar: **Import** pasted PGN/FEN, upload multi-game `.pgn` files, or pull public **Lichess Study / Game** links via `/api/pgn`; **Save, Search, Filter (`🧑 Played by Me` vs `📥 Imported / Library`), Load, Auto-Play, Branch (`✂ Play from here`), Edit, Export, Delete, and 2-Step Clear All** personal records in `localStorage` with **second-level timestamps, live auto-save, completion badges (`✅ Finished` / `⏳ In Progress`), Daily Play-Time Statistics & Analysis (`📊 Daily Stats` — today's duration, 7d/14d/30d/all bar chart, practice streaks, mode breakdown, idle-gap guard, and click-to-filter games by date), and two-tier Win%-Loss + FIDE opponent-anchored Performance Elo** (instant 2-ply tactical estimate upgraded automatically at Game Over—or on-demand via **`⚡ SF19 Review`**—by full-strength **Stockfish 19 WASM**); **Design custom lessons** with a visual 8×8 click-to-place Board Setup Editor; browse **12 curated classic kids-teaching masterpieces** (Opera Game, Légal's Mate, Fried Liver, Réti 11-move double-check, Immortal Game, etc.); or **Generate random games** (`Classic Opening` / `Sharp Tactics` / `Balanced Sim`) in one click.
- **MY-Perspective Move Evaluator (`js/coach.js`)**:
  - Rates each move into 5 tiers (`Brilliant 👑/🤩`, `Excellent 🌟`, `Good 👍`, `Inaccuracy 🤔`, `Blunder 😱`) with an oversized icon-only circular badge at the piece's top-right corner.
  - In `vs AI`, `Coaching`, and `Online` modes, commentary stays strictly from **your own perspective** — celebrating your wins, warning on opponent checks/captures, cheering when the opponent blunders, and offering warm encouragement on defeat.
  - **Live AI Token & USD Cost Tracker**: Automatically records model(s), unit price (with cached-input discount & optional custom-model USD/1M pricing), input/output/total tokens, and estimated USD spend for every AI-coached game — shown live right on the Coach panel (expandable for full breakdown), summarized at Game Over, and persisted onto each saved record in **My Games**.

### 3. 3D Animated Virtual Princess Coach & Neural TTS (`js/coach3d.js`, `js/coach_lines.js`, `api/tts.mjs`)
- **Pure-CSS Layered 3D Avatar (`js/coach3d.js`)**:
  - Two switchable personas: **❄️ Ice Princess** (default) and **🍎 Snow Princess**, toggled with one click.
  - Smooth 60 fps cursor & board gaze tracking, natural eye blinking, breathing idle motion, interactive poke reactions, and 7 mood animations (`brilliant`, `excellent`, `good`, `inaccuracy`, `blunder`, `poke`, `idle`).
  - Real-time **Web Audio `AnalyserNode` lip-sync** driving mouth shape and live audio equalizer bars directly from the synthesized voice waveform.
- **Non-Interrupting Speech Queue with Prefetch**:
  - Never cuts off sentence #1 mid-word when an AI reply arrives moments later — queues incoming lines cleanly, drops stale middle items under rapid clicks, and pre-fetches the next MP3 in the background.
- **Microsoft Neural TTS Serverless API (`api/tts.mjs`)**:
  - Powered by Vercel Fluid Compute Node.js Functions + `msedge-tts` with **7-day Vercel Edge CDN caching** (`Cache-Control: public, s-maxage=604800`), optional official Azure Speech upgrade (`AZURE_SPEECH_KEY` / `AZURE_SPEECH_REGION`), and automatic offline fallback to browser `speechSynthesis`.
  - Dedicated cute child / baby neural voice per language:
    - `en`: `en-US-AnaNeural` · `zh`: `zh-CN-YunxiaNeural` · `fr`: `fr-FR-EloiseNeural` · `ja`: `ja-JP-NanamiNeural` (child-pitched / Azure `ja-JP-AoiNeural`) · `de`: `de-DE-KatjaNeural` (child-pitched / Azure `de-DE-GiselaNeural`) · `es`: `es-ES-ElviraNeural` (child-pitched / Azure `es-ES-AbrilNeural`).
  - Emits Vercel Custom Metrics (`tts.requests`, `tts.duration_ms`) via `@vercel/functions`.
- **1,014 Handcrafted Dialogue Lines (`js/coach_lines.js`)**:
  - 27 situational flavors × 5–8 non-repeating variants × 6 languages, with emoji-aware speech sanitization so the voice reads naturally without pronouncing raw symbols.

### 4. Zero-Server P2P Multiplayer (`js/lan.js`)
- **6-Digit Room Pairing + Offline SDP Mode**:
  - Create a room in one click to get a spoken-friendly 6-digit code (`173 400`); the other device types those 6 digits to connect across LAN or the public internet.
  - Includes an **Offline Manual Code** fallback (`CHESS-O` / `CHESS-A` compressed SDP exchange) that works on an air-gapped Wi-Fi router with zero internet access.
- **Direct-First WebRTC + Automatic E2EE Relay Fallback**:
  - Always attempts direct WebRTC DataChannel (UDP/TCP) first via STUN hole-punching (~1 ms latency on home Wi-Fi).
  - If corporate firewalls or Symmetric NAT block direct P2P, seamlessly upgrades to an **end-to-end encrypted WSS relay** using ephemeral **ECDH P-256** key exchange and **AES-256-GCM** message encryption so public MQTT brokers only ever see opaque ciphertext.
- **Production Multiplayer UX**:
  - **Live Network Diagnostics Panel**: Shows transport type (`LAN Direct · UDP` / `P2P Direct` / `Encrypted Relay`), real-time RTT ping, and local/remote endpoints.
  - **Heartbeat, Auto-Reconnect & Cross-Device Takeover**: Survives Wi-Fi hiccups, browser refreshes, and even rejoining the same room from a different device with automatic move-log reconciliation.
  - **One-Click `⇄ Swap Sides`**: Permanent button in the connected panel (plus end-of-game swap) to trade White & Black without recreating the room — instant request at move 0 / game over, confirmation prompt mid-game.
  - **Anti-Spam Undo Limit**: After 2 undo declines at the exact same board position (`ply|FEN`), undo locks for that position until the next move or a new game (persisted across reloads in `sessionStorage`).

### 5. Adaptive Senior- & Kid-Friendly UI, Themes & Audio (`index.html`, `css/style.css`, `js/pieces.js`, `js/sound.js`, `js/app.js`)
- **Full-Height 3-Column Adaptive Layout**:
  - Left column: Oversized Action Buttons → Auto-Scrolling Move History → Live Status & Piece Rule Tip Card.
  - Center stage: Top Player Bar → Full-Height Chessboard (`clamp` + `100vh` sizing up to 1500px; ~1000×1000px on 2K monitors with zero vertical scrollbar) → Bottom Player Bar.
  - Right column: Pixel-Aligned Settings Card → 3D Animated Princess Coach Card.
  - Responsive breakpoints down to tablets (`<= 1240px`) and mobile phones (`<= 600px`).
- **3 Curated Board Themes**: **Forest** (default, calming tournament green), **Wood** (classic walnut), and **Ocean** (cool slate blue).
- **Custom Crisp SVG Pieces (`js/pieces.js`)**: High-contrast vector chess pieces with toggleable localized piece-name badges (`K / Q / R / B / N / P` or `王 / 后 / 车 / 象 / 马 / 兵`) and smooth click + pointer drag-and-drop animations.
- **Synthesized Web Audio SFX (`js/sound.js`)**: Zero external audio files — procedural wood-on-wood piece clacks, capture thuds, castling double-taps, check alerts, victory fanfares, and playful cartoon coach chimes.
- **Interactive Rules Guide**: Built-in visual handbook covering all 6 piece movement patterns and the 4 special rules (Castling, En Passant, Promotion, Check/Stalemate).

### 6. 6-Language i18n with Browser Auto-Detection (`js/i18n.js`)
- Full UI + move notation + game reason + hint + coach parity across **6 languages**: `en`, `zh`, `ja`, `fr`, `de`, `es` (385 UI keys × 6 languages + 1,014 coach lines).
- **Smart Language Resolution Priority**:
  1. URL query parameter (`?lang=en|zh|ja|fr|de|es`) for shareable localized links.
  2. User's explicit selection saved in `localStorage`.
  3. Automatic browser language detection (`navigator.languages` / `navigator.language`), falling back to `en` for unsupported locales.

---

## Architecture Design

### System & Module Overview

```mermaid
flowchart TD
    UI["Browser UI (index.html + css/style.css)"] --> APP["App Controller & State Machine (js/app.js)"]

    subgraph Core["Client-Side Pure Vanilla JS Modules"]
        APP --> ENG["FIDE Chess Engine (js/engine.js)"]
        APP --> AI["Minimax Alpha-Beta AI (js/ai.js)"]
        APP --> COACH["Move Evaluator & Teaching Radar (js/coach.js)"]
        APP --> C3D["3D Avatar & Voice Queue (js/coach3d.js)"]
        APP --> LAN["P2P & E2EE Relay Transport (js/lan.js)"]
        APP --> I18N["6-Lang i18n & Auto-Detect (js/i18n.js)"]
        APP --> SFX["Web Audio Synthesizer (js/sound.js)"]
        APP --> SVG["Vector Pieces (js/pieces.js)"]
        I18N --> LINES["1,014 Coach Lines (js/coach_lines.js)"]
        COACH --> AI
        COACH --> ENG
    end

    subgraph Cloud["Optional Cloud & P2P Services"]
        C3D -- "GET /api/tts?lang&text" --> TTS["Vercel Fluid Compute Function (api/tts.mjs)"]
        TTS -- "7-Day Edge Cache" --> MSEDGE["Microsoft Neural TTS / Azure Speech"]
        C3D -. "Offline Fallback" .-> WEBSPEECH["Browser Web Speech API"]
        LAN -- "6-Digit Signaling & Fallback" --> MQTT["Public MQTT over WSS Brokers"]
        LAN -- "Direct UDP/TCP DataChannel" --> PEER["Peer Browser (WebRTC)"]
    end
```

### Multiplayer Connection & E2EE Relay Fallback

```mermaid
sequenceDiagram
    participant Host as Host Browser
    participant MQTT as Public MQTT WSS Broker
    participant Guest as Guest Browser

    Host->>MQTT: Subscribe room topic (6-digit code)
    Guest->>MQTT: Publish join + WebRTC Offer + ECDH PubKey
    MQTT-->>Host: Deliver Offer + Guest PubKey
    Host->>MQTT: Publish WebRTC Answer + Host ECDH PubKey
    MQTT-->>Guest: Deliver Answer + Host PubKey

    par Direct-First WebRTC Hole Punching
        Host<<->>Guest: ICE / STUN Connectivity Checks
    and Standby E2EE Key Derivation
        Note over Host,Guest: ECDH P-256 -> HKDF -> AES-256-GCM Session Key
    end

    alt Direct P2P Succeeds (Typical LAN ~1 ms / Open NAT)
        Host<<->>Guest: WebRTC DataChannel (Moves, Sync, Swap, Heartbeat)
    else Strict NAT / Firewall Blocks Direct P2P
        Host->>MQTT: AES-256-GCM Ciphertext Frame
        MQTT-->>Guest: Forward Opaque Ciphertext
        Guest->>MQTT: AES-256-GCM Ciphertext Frame
        MQTT-->>Host: Forward Opaque Ciphertext
    end
```

### Neural TTS & Non-Interrupting Voice Queue Pipeline

```mermaid
flowchart LR
    MOVE["Player / AI Move"] --> EVAL["MY-Perspective Evaluator (js/coach.js)"]
    EVAL --> SAN["Emoji & Symbol Sanitizer"]
    SAN --> Q["FIFO Speech Queue (js/coach3d.js)"]
    Q -- "Prefetch Next Line" --> API["/api/tts (Vercel Edge CDN 7d Cache)"]
    API -- "MP3 Audio Stream" --> DEC["Web Audio API + AnalyserNode"]
    API -. "Network Unavailable" .-> WS["Web Speech API Fallback"]
    DEC --> LIP["60fps Avatar Lip-Sync & Equalizer"]
```

### Key Architectural Choices

| Area | Choice | Why |
| :--- | :--- | :--- |
| **Frontend Stack** | Zero-framework Vanilla JS + CSS Custom Properties | Instant page load, zero bundler/build step, runs from any static host or local file server. |
| **Multiplayer** | WebRTC Direct-First + ECDH/AES-256-GCM WSS Relay | Zero game server to operate; ~1 ms LAN latency when direct, still works behind strict mobile/corporate NATs with end-to-end encryption. |
| **Voice Synthesis** | Vercel Serverless `/api/tts` + 7-day CDN Cache + Web Speech fallback | Natural Microsoft Neural voices for free with edge caching, while remaining 100% playable offline or on static-only hosts. |
| **State Resilience** | `localStorage` prefs + `sessionStorage` LAN reconnect & undo limits | Preserves games across refreshes, auto-migrates theme defaults, and enforces anti-spam undo limits cleanly. |

---

## Directory Structure

```text
chess/
├── index.html                 # Main responsive 3-column HTML shell & modals
├── package.json               # Node >= 22 dependencies for /api/tts (msedge-tts, @vercel/functions)
├── .gitignore                 # Excludes .vercel, node_modules, .DS_Store, .env
├── .vercelignore              # Keeps docs/ & README files out of Vercel production bundles
├── api/
│   ├── coach.mjs              # Vercel Node.js Function: Engine-grounded OpenAI Chess Coach (move critique, hints, Q&A)
│   └── tts.mjs                # Vercel Node.js Function: Microsoft Neural TTS + CDN caching + metrics
├── css/
│   └── style.css              # Responsive 3-column layout, 3 themes, 3D Princess CSS rig & animations
├── js/
│   ├── engine.js              # Complete FIDE rules chess engine (Perft verified)
│   ├── ai.js                  # Minimax + Alpha-Beta AI (3 levels) & hint analyzer
│   ├── coach.js               # Move evaluator, MY-perspective reactions & Teaching safety radar
│   ├── coach3d.js             # 3D Princess avatar rig, gaze tracking, Web Audio lip-sync & speech queue
│   ├── coach_lines.js         # 1,014 curated funny coach lines (27 flavors × 6 languages)
│   ├── i18n.js                # 6-language dictionary (385 keys), browser auto-detect & move formatters
│   ├── lan.js                 # 6-digit MQTT signaling, WebRTC P2P, ECDH/AES-256-GCM relay & reconnect
│   ├── pieces.js              # Crisp SVG chess piece generator with localized name badges
│   ├── sound.js               # Zero-asset Web Audio procedural sound & cartoon coach SFX
│   └── app.js                 # Main controller, drag/click interactions, clocks, LAN protocol & UI sync
└── docs/
    └── screenshots/           # Live application screenshots for EN / JA / ZH-CN READMEs
```

---

## Local Setup & Deployment

### Option 1: Quick Local Static Preview (Zero Dependencies)

Everything except `/api/tts` (which automatically falls back to browser Web Speech) works out of the box with any static HTTP server:

```bash
git clone https://github.com/youyubestman/chess.git
cd chess

# Python 3 (built-in on macOS/Linux)
python3 -m http.server 8080
# or with Node:
npx serve .
```

Open `http://localhost:8080` in your browser.

### Option 2: Full Local Development (with Microsoft Neural TTS)

Requires **Node.js >= 22** and the [Vercel CLI](https://vercel.com/docs/cli):

```bash
npm install
npx vercel dev
```

This runs both the static frontend and the local `/api/tts` serverless function so you get the full Microsoft Neural TTS experience locally.

### Option 3: Deploy to Vercel (Recommended)

#### A. One-Click via GitHub
1. Push this repository to GitHub.
2. Import the repository in the [Vercel Dashboard](https://vercel.com/new).
3. Keep default settings (Framework Preset: **Other**, no build command required) and click **Deploy**.

#### B. Direct CLI Deploy (No GitHub Required)
```bash
npm i -g vercel
vercel login
vercel deploy --prod
```

### Optional Environment Variables

By default, `/api/tts` uses Microsoft's free Edge Neural TTS voices via `msedge-tts`. For higher SLA or commercial production workloads, you can optionally configure official Azure Cognitive Services Speech in Vercel Project Settings:

| Variable | Required | Description |
| :--- | :---: | :--- |
| `OPENAI_API_KEY` | Optional | Enables the **OpenAI Smart Chess Coach** (`/api/coach`) & **Voice Input** (`/api/stt`). Users can also configure their own OpenAI or DeepSeek key locally in the browser via the **🔑 AI Key** button in the top bar (BYOK, stored only in `localStorage` / `sessionStorage`). |
| `DEEPSEEK_API_KEY` | Optional | Enables native **DeepSeek Smart Chess Coach** (`deepseek-flash`, `deepseek-v4-pro`, `deepseek-chat`, `deepseek-reasoner` via `https://api.deepseek.com`, with `prompt_cache_hit_tokens` billing). Optional overrides: `DEEPSEEK_MODEL`, `DEEPSEEK_BASE_URL`, `AI_PROVIDER=deepseek`. |
| `OPENAI_MODEL` | Optional | OpenAI model ID for `/api/coach` (default: `gpt-4o-mini`; supports `gpt-4.1-mini`, `gpt-4o`, etc.). |
| `OPENAI_BASE_URL` | Optional | Custom OpenAI-compatible API base URL (default: `https://api.openai.com/v1`). |
| `AZURE_SPEECH_KEY` | Optional | Azure Speech subscription key. When paired with `AZURE_SPEECH_REGION`, `/api/tts` switches automatically to the official Azure Speech REST API. |
| `AZURE_SPEECH_REGION` | Optional | Azure Speech region (e.g., `eastus`, `japaneast`, `southeastasia`). |

### Static-Only Hosting (GitHub Pages / Cloudflare Pages / Netlify)

You can deploy the repository root directly to any static host with **zero build step**. The chess engine, AI, Teaching Mode, 3D Princess avatar, WebRTC P2P multiplayer, and E2EE relay all run 100% client-side; voice output automatically falls back to the browser's built-in `speechSynthesis` when `/api/tts` is absent.

---

## Browser Support & Privacy

- **Supported Browsers**: Latest Chrome, Edge, Safari, and Firefox on desktop, tablet, and mobile.
- **Privacy First**:
  - Zero analytics trackers, zero logins, zero game database.
  - Game settings and local saves stay strictly in your browser (`localStorage` / `sessionStorage`).
  - Online multiplayer uses direct peer-to-peer WebRTC whenever possible and **ECDH P-256 + AES-256-GCM end-to-end encryption** whenever falling back to public WSS relay brokers.

---

<div align="center">
  <sub>Made with ❤️ for family chess nights</sub>
</div>
