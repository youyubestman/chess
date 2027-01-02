# AGENTS.md

Instructions and engineering guardrails for AI coding agents maintaining **Family Chess (`family-chess-web`)**.

---

## 1. Project Overview & Stack Constraints

Family Chess is a **zero-build, pure-browser multilingual chess game** (`zh`, `ja`, `en`, `fr`, `de`, `es`) with a single optional Vercel Serverless Function for Microsoft Neural TTS (`api/tts.mjs`).

### Non-Negotiable Stack Rules
- **No bundler / no frontend build step**: The app must run directly from any static HTTP server (`index.html` + `css/style.css` + `js/*.js`). Do not introduce Webpack, Vite, React, or TypeScript compilation unless explicitly requested.
- **Keep root `package.json` CommonJS**: Do **not** add `"type": "module"` to `package.json`. Browser modules under `js/` use UMD/IIFE exports so they can be `require()`-d directly in Node verification scripts. The serverless function uses explicit `.mjs` (`api/tts.mjs`) for Vercel ESM.
- **Zero-server gameplay**: All game state, AI search, Teaching Mode radar, 3D avatar rendering, WebRTC P2P multiplayer, and E2EE relay fallback run 100% client-side. The only server endpoint is `/api/tts`, and the frontend must continue degrading gracefully to browser `speechSynthesis` when `/api/tts` is unavailable.

---

## 2. Repository Map & Script Load Order

```text
chess/
├── index.html              # 3-column responsive layout & modals
├── package.json            # Node >= 22 deps for /api/tts only (msedge-tts, @vercel/functions)
├── .gitignore              # Ignores .vercel, node_modules/, .DS_Store, .env*, *.log
├── .vercelignore           # Excludes docs/, README*.md, AGENTS.md, node_modules from Vercel deploy
├── api/
│   ├── _security.mjs       # Shared SSRF guard, same-origin/Fetch-Metadata check & burst limiter
│   ├── coach.mjs           # Vercel Node.js Function: Engine-grounded OpenAI Coach (multi-turn Q&A) + metrics
│   ├── pgn.mjs             # Vercel Node.js Function: Strict lichess.org Study/Game PGN importer + metrics
│   ├── stt.mjs             # Vercel Node.js Function: OpenAI Speech-to-Text (gpt-4o-mini-transcribe / whisper-1) + metrics
│   └── tts.mjs             # Vercel Node.js Function: Microsoft Neural TTS + 7d CDN cache + metrics
├── icons/icon.svg          # Custom SVG favicon & PWA app icon
├── manifest.webmanifest    # PWA web app manifest (Add to Home Screen)
├── tests/                  # Zero-dependency regression suite (`npm test`: Perft, i18n, coach, 12 puzzles, PGN library, API security)
├── css/style.css           # Adaptive senior/kid-friendly UI, Eval Bar, PGN Studio, 3 themes, 3D Princess CSS rig
├── js/
│   ├── coach_lines.js      # 1,014 curated funny coach lines (27 flavors × 6 languages)
│   ├── i18n.js             # 6-language UI dictionary (645 keys), browser auto-detect & formatters
│   ├── pieces.js           # Crisp SVG piece generator + localized piece labels
│   ├── sound.js            # Zero-asset Web Audio procedural wood & coach SFX
│   ├── engine.js           # Pure FIDE chess engine (zero DOM dependencies, preserves initialFen)
│   ├── ai.js               # Fast local Minimax + Alpha-Beta AI fallback & hint analyzer
│   ├── stockfish_adapter.js# Lazy Web Worker bridge for Stockfish 19 Lite single-threaded WASM
│   ├── coach.js            # Move evaluator, MY-perspective reactions & Teaching safety radar
│   ├── puzzles.js          # 12 verified progressive Teaching Puzzles (4 chapters × 3 stages × 6 langs)
│   ├── pgn_library.js      # PGN/FEN/multi-game parser, 12 classic teaching games, custom FEN validator & random generator
│   ├── coach3d.js          # 3D Princess avatar (Ice/Snow), gaze tracking, lip-sync & speech queue
│   ├── lan.js              # 6-digit MQTT signaling, WebRTC P2P, ECDH/AES-256-GCM relay, reconnect
│   └── app.js              # Main app controller, Eval Bar, puzzles, PGN Studio CRUD, UI rendering, clocks & LAN protocol
├── vendor/stockfish/       # Stockfish 19 Lite single-threaded WASM (1.8 MB, no COOP/COEP needed)
├── vercel.json             # Immutable Cache-Control + application/wasm headers for /vendor/stockfish/*
├── docs/screenshots/       # Real live screenshots referenced by trilingual READMEs
├── README.md               # Default GitHub README (English)
├── README.ja.md            # Japanese README
└── README.zh-CN.md         # Simplified Chinese README
```

### Mandatory `<script>` Load Order in `index.html`
Client scripts communicate via browser globals (`window.Chess*`) and **must** remain loaded in this exact order:
1. `js/coach_lines.js` (`ChessCoachLines`)
2. `js/i18n.js` (`ChessI18n` — reads `ChessCoachLines`)
3. `js/pieces.js` (`ChessPieces`)
4. `js/sound.js` (`ChessSound`)
5. `js/engine.js` (`ChessEngine`)
6. `js/ai.js` (`ChessAI` — uses `ChessEngine`)
7. `js/stockfish_adapter.js` (`ChessStockfish` — lazy Web Worker for Stockfish 19 Lite WASM)
8. `js/coach.js` (`ChessCoach` — uses `ChessEngine`, `ChessAI`, `ChessI18n`)
9. `js/puzzles.js` (`ChessPuzzles` — 12 verified 6-language teaching puzzles)
10. `js/pgn_library.js` (`ChessPGNLibrary` — PGN/FEN parser, 12 classic games, random generator)
11. `js/coach3d.js` (`ChessCoach3D`)
12. `js/lan.js` (`ChessLAN` — reads `ChessI18n`)
13. `js/app.js` (IIFE controller consuming all modules above)

---

## 3. Commands: Dev, Syntax Check & Deploy

```bash
# Static local preview (zero dependencies; voice falls back to Web Speech API)
python3 -m http.server 8080

# Full local dev including /api/tts Microsoft Neural TTS (requires Node >= 22)
npm install
npx vercel dev

# Run full regression suite (syntax check + Perft + 6-lang i18n + coach + API security)
npm test

# Production deployment to Vercel (no GitHub required)
vercel deploy --prod
```

### Optional Environment Variables (`api/coach.mjs`, `api/stt.mjs`, `api/tts.mjs`)
- `OPENAI_API_KEY` / `DEEPSEEK_API_KEY`: Optional (server env or browser BYOK via `localStorage` `family_chess_ai_key_v1`, with 1-click OpenAI / DeepSeek provider switching). Enables the engine-grounded Smart Coach (`/api/coach`: move critique, Hint tactical explanation, interactive Q&A) and kid-friendly Voice Question Input (`/api/stt`: `gpt-4o-mini-transcribe` with automatic `whisper-1` / browser `SpeechRecognition` fallback) **exclusively in `ai` and `teach` modes** (hidden & disabled in `pvp`/`lan` for fair play). Falls back cleanly to built-in local coach when unset.
- `AI_PROVIDER` / `OPENAI_MODEL` / `OPENAI_BASE_URL` / `DEEPSEEK_MODEL` / `DEEPSEEK_BASE_URL` / `OPENAI_STT_MODEL`: Optional. OpenAI defaults to `gpt-6-luna` (`https://api.openai.com/v1`, auto `max_completion_tokens` + `reasoning_effort: "low"` for GPT-6/GPT-5/o-series); DeepSeek defaults to `deepseek-flash` (`https://api.deepseek.com`, native support for `deepseek-flash`, `deepseek-v4-pro`, `deepseek-chat`, `deepseek-reasoner`, plus `prompt_cache_hit_tokens` billing).
- `AZURE_SPEECH_KEY` & `AZURE_SPEECH_REGION`: Optional. When both are set, `/api/tts` uses the official Azure Speech REST API and automatically falls back to free `msedge-tts` on error.

---

## 4. Critical Engineering Invariants & Pitfalls

### 4.1 Cache Busting
- **Always bump `?v=...` query strings in `index.html`** whenever modifying `css/style.css` or any file in `js/`. Browser and CDN caching will otherwise serve stale assets.

### 4.2 Chess Engine Purity & Perft Verification (`js/engine.js`)
- Keep `js/engine.js` 100% pure logic with zero `window`/`document` access so it runs identically in Node and browsers.
- Any change to move generation, pins, castling, en passant, promotion, or draw detection **must** preserve standard Perft counts:
  - Starting position (depths 1–4): `20 / 400 / 8,902 / 197,281`
  - Kiwipete (`r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1`, depths 1–3): `48 / 2,039 / 97,862`
  - Position 3 En Passant horizontal pin (`8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1`, depths 1–4): `14 / 191 / 2,812 / 43,238`

### 4.3 6-Language i18n Parity (`js/i18n.js`, `js/coach_lines.js`)
- Supported locales are strictly `['zh', 'ja', 'en', 'fr', 'de', 'es']`.
- Every new UI key added to `MESSAGES.zh` **must** be added to all 6 locales with **identical `{placeholder}` tokens**, and every `data-i18n*` attribute in `index.html` or `t('key')` / `tr('key')` call in JS must resolve to a defined key.
- Every new coach flavor added to `js/coach_lines.js` must exist across all 6 languages.
- Preserve language resolution order in `js/app.js`:
  1. `?lang=` URL parameter (non-destructive visit override)
  2. Explicit user selection persisted in `localStorage` (`langUserChosen: true`)
  3. Automatic browser language detection via `ChessI18n.detectBrowserLang()` (`navigator.languages` → `navigator.language` → `'en'` fallback)

### 4.4 Virtual Princess Coach & Neural TTS (`js/coach.js`, `js/coach3d.js`, `api/tts.mjs`)
- **MY-perspective rule**: In `ai`, `teach`, and `lan` modes, the coach must speak exclusively from the local player's perspective (never cheer the opponent's capture/checkmate as if the user played it; stay quiet on opponent's ordinary quiet moves).
- **Intentional UI removals — do not re-add**:
  - No "secret tip" / `#coach-tip` box inside the coach card.
  - Top-right piece evaluation badge (`.piece-coach-badge`) is **icon-only** (no text label).
- **Non-interrupting speech queue**: Never call `clearCoachEval()` or `stopCoachSpeech()` inside `commitMove()`. Doing so aborts in-flight `/api/tts` audio requests mid-sentence when the AI responds ~420 ms later. Only interrupt speech on new game, undo, language switch, coach toggle off, or direct avatar poke.
- **`api/tts.mjs` safety rules**:
  - **Always XML-escape text (`escapeXml(text)`)** before passing to `msedge-tts` (`_SSMLTemplate` does not escape `<`, `>`, `&`).
  - **Always call `tts.close()` in `finally`** so serverless invocations never hang on open WebSockets.
  - Preserve `Cache-Control: public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400` and Vercel Custom Metrics (`tts.requests`, `tts.duration_ms` via `@vercel/functions`).

### 4.5 Zero-Server Multiplayer & Protocol (`js/lan.js`, `js/app.js`)
- Maintain direct-first WebRTC DataChannel with automatic fallback to **ECDH P-256 + AES-256-GCM** encrypted MQTT-over-WSS relay, plus offline manual SDP code exchange (`CHESS-O` / `CHESS-A`).
- Preserve in-match **`⇄ Swap Sides` (`rematch_swap`)**: instant request at move 0 or game over; confirmation modal mid-game; auto-resolve if both sides request simultaneously.
- Preserve **anti-spam undo limit** (`MAX_LAN_UNDO_DECLINES = 2`): keyed by `${history.length}|${engine.toFEN()}`, persisted in `sessionStorage`, enforced on both requester UI (`#btn-undo` disabled) and receiver handler (silent auto-reject after 2 declines at the same position), reset on next move or new game.
- Preserve `hostColor` inside `buildSyncPayload()` so cross-device reconnects after a color swap stay synchronized.

### 4.6 Adaptive Senior/Kid-Friendly Layout & Theme Migration (`css/style.css`, `js/app.js`)
- Default theme is **`forest`** (`THEME_PREF_VERSION = 2` in `js/app.js`). If changing defaults in the future, bump `THEME_PREF_VERSION` carefully rather than breaking explicit user choices.
- Match settings (`#btn-mode-picker`, `#btn-difficulty-picker` + `#difficulty-popover` with 4 presets & continuous `400–3000 Elo` fine-tuning, `#btn-color-picker`, `#btn-timer-picker`, `#toggle-zh-labels`, `#toggle-auto-flip`) and utility actions (`#btn-theme-picker` visual board theme dropdown, `#btn-lang-picker`, `#btn-coach-ai-settings`, `#btn-sound`, `#btn-guide`) all use unified custom floating popovers (`.top-menu-btn` + `.top-menu-popover`) on a single row inside `.top-bar`, freeing `.right-panel` for the 3D Coach (plus slim standalone `#teach-options` in `teach` mode or `#lan-options` in `lan` mode). Keep `.top-bar` strictly single-row on both `1440×900` and `2560×1300` across all 6 languages, wrapping gracefully below `1240px`. Keep `.setting-group` and `.segmented` CSS intact for `#lan-modal`.
- Player name inputs use `em`-based sizing (`calcInputWidthCss`) so resizing between laptop and 2K/4K screens never clips long names like `Teaching Bot (Friendly)` or `教学电脑（温和陪练）`.
- Keep both **`1440×900`** (laptop) and **`2560×1300`** (2K desktop) free of horizontal overflow and free of vertical clipping (`#player-bar-bottom` must fit within viewport height while keeping the board as tall as possible).

---

## 5. Coding & Documentation Conventions

- Use `'use strict';` at the top of every JS file.
- Export pure/testable modules via UMD pattern:
  ```js
  if (typeof module !== 'undefined' && module.exports) module.exports = ExportedAPI;
  global.ExportedAPI = ExportedAPI;
  ```
- Keep `README.md` (EN, default), `README.ja.md` (JA), and `README.zh-CN.md` (ZH-CN) synchronized whenever adding user-facing features, changing architecture, or adding environment variables.
- Never commit secrets, `.vercel/`, `node_modules/`, or `.env*` files.

---

## 6. Verification Checklist Before Finishing a Task

- [ ] `node --check` passes on every modified `.js` / `.mjs` file.
- [ ] Cache-busting `?v=` bumped in `index.html` for every modified CSS/JS asset.
- [ ] If i18n keys or coach lines changed: 100% key and `{placeholder}` parity verified across all 6 languages (`zh`, `ja`, `en`, `fr`, `de`, `es`).
- [ ] If `js/engine.js` changed: Perft benchmarks verified.
- [ ] If `css/style.css` or layout changed: visually verified at both `1440×900` and `2560×1300` with zero console errors and zero overflow/clipping.
- [ ] If `js/lan.js` or LAN protocol changed: verified live across two connected browser tabs (move sync, swap sides, undo/decline, or reconnect as applicable).
- [ ] If user-facing features or setup changed: `README.md`, `README.ja.md`, and `README.zh-CN.md` updated accordingly.
