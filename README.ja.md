<div align="center">

# ♛ 親子チェス · Family Chess

**ビルド不要・ブラウザだけで完結する多言語チェスゲーム。親子やシニア世代でも見やすく遊べる大画面UI、Microsoft Neural TTS対応の3Dプリンセスコーチ、インタラクティブなレッスンモード、そしてサーバーレスWebRTC P2P＋自動E2EEリレー通信対戦を搭載しています。**

[![Vanilla JS](https://img.shields.io/badge/技術スタック-ゼロフレームワーク%20Vanilla%20JS-f7df1e?style=for-the-badge&logo=javascript&logoColor=222)](js/app.js)
[![Languages](https://img.shields.io/badge/多言語対応-6言語-3b82f6?style=for-the-badge)](js/i18n.js)
[![Multiplayer](https://img.shields.io/badge/通信対戦-WebRTC%20P2P%20%2B%20E2EEリレー-8b5cf6?style=for-the-badge)](js/lan.js)

[English](README.md) · **日本語** · [简体中文](README.zh-CN.md)

<br>

![親子チェス 日本語レッスンモード](docs/screenshots/hero-ja.png)

</div>

---

## 目次

- [プロジェクト概要](#プロジェクト概要)
- [画面ギャラリー](#画面ギャラリー)
- [各モジュール機能詳細](#各モジュール機能詳細)
- [アーキテクチャ設計](#アーキテクチャ設計)
- [ディレクトリ構成](#ディレクトリ構成)
- [ローカル起動・デプロイ方法](#ローカル起動デプロイ方法)
- [対応ブラウザとプライバシー](#対応ブラウザとプライバシー)

---

## プロジェクト概要

**親子チェス（Family Chess）** は、親子で楽しくチェスを学ぶために生まれた純ブラウザ製チェスアプリです。**アプリのインストールも、会員登録も、専用ゲームサーバーも不要**で、URLを開くだけですぐに対局できます。

### 主な特長
- **開いてすぐ遊べる4つのモード**：二人対戦（同画面）、CPU練習（3段階）、レッスンモード（好手・危険マスをリアルタイム可視化）、6桁ルーム番号での通信対戦に対応。
- **子どもにもシニアにも見やすい設計**：ノートPC（1440px）から2K/4K大型モニターまで画面いっぱいに広がるチェス盤、大きく押しやすいボタン・文字サイズ、目に優しい**森林（Forest）**デフォルト配色、駒名ラベル表示、図解入りルール教室を搭載。
- **しゃべる3Dプリンセスコーチ**：**❄️ アイスプリンセス** と **🍎 白雪姫** をワンクリックで切替可能。60fpsの視線追従、Web Audio音声波形によるリアルタイムリップシンク、6言語1,014パターンのユニークな応援セリフ、そして自然な **Microsoft Neural TTS** 読み上げに対応。
- **サーバーレス通信対戦＆自動暗号化フォールバック**：6桁の数字を入力するだけでLAN／インターネット対戦が可能。まずは超低遅延（家庭内LANで約1ms）のWebRTC P2P直結を試み、厳しいNATやファイアウォールで直結できない場合のみ **ECDH P-256 + AES-256-GCM 終端間暗号化リレー** へ自動切替します。
- **ブラウザ言語自動判定＆6言語対応**：日本語・英語・中国語（簡体字）・フランス語・ドイツ語・スペイン語の6言語を完全サポート。初回アクセス時にブラウザ設定言語を自動判定し、`?lang=` パラメータや手動切替の保存にも対応します。

---

## 画面ギャラリー

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/hero-en.png" alt="英語レッスンモード＆3Dアイスプリンセス" />
      <br>
      <sub><b>レッスンモード＆❄️ アイスプリンセス</b> — 緑の好手マーカー（★）と駒右上アイコン評価（英語UI表示）</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/lan-en.png" alt="6桁ルーム番号 P2P通信対戦" />
      <br>
      <sub><b>ゼロサーバー6桁ルーム通信対戦</b> — リアルタイムUDP遅延パネルとワンクリック<code>⇄ 先後交代</code></sub>
    </td>
  </tr>
</table>

---

## 各モジュール機能詳細

### 1. FIDE準拠チェスエンジン（`js/engine.js`）
- 外部ライブラリ不使用の純JS実装で、国際チェス連盟（FIDE）の公式ルールを完全再現：
  - ピンや王手放置を厳密にチェックする合法手生成。
  - 特殊ルール：**キャスリング（キング側・クイーン側）**、**アンパッサン**、**ポーン昇格（プロモーション）** 選択モーダル（`Q / R / B / N`）。
  - 終局判定：**チェックメイト**、**ステイルメイト**、**同形三復**、**50手ルール**、**戦力不足引き分け**、**投了**、**合意引き分け**、**時間切れ**。
- 標準 **Perft** テストで正確性を検証済み：
  - 初期局面（深さ1〜4）：`20 / 400 / 8,902 / 197,281`
  - Kiwipete（深さ1〜3）：`48 / 2,039 / 97,862`
  - アンパッサン水平ピン局面（深さ1〜4）：`14 / 191 / 2,812 / 43,238`
- 棋譜履歴スタックにより、任意の「待った（Undo）」やFENシリアライズに対応。

### 2. Stockfish 19 WASM AIエンジン＆レッスン安全レーダー（`js/stockfish_adapter.js`, `js/ai.js`, `js/coach.js`）
- **Stockfish 19 軽量シングルスレッド WASM（1.8 MB・スマホ完全対応）**：
  - バックグラウンドの **Web Worker**（`vendor/stockfish/stockfish-19-lite-single.wasm`）でオンデマンド読み込み。`COOP/COEP` や `SharedArrayBuffer` 不要で iOS Safari・Android Chrome でも動作し、読込中やオフライン時は内蔵 JS エンジン（`js/ai.js`）へ自動フォールバック。
  - **4段階プリセット＋400〜3000 Elo の細かい強さ調整**：CPU練習・レッスン対戦ともに `初心 600` / `入門 1000` / `中級 1600` / `達人 2400` のワンクリック切替に加え、スライダーや数値入力で `400〜3000 Elo` を自在に設定可能（`1320〜3000` は Stockfish 19 ネイティブ `UCI_Elo` 制限、`400〜1319` は MultiPV 穏やかサンプリング）。
  - **フルパワー MultiPV-3 ヒント・リアルタイム形勢バー（Eval Bar）・音声質問（`🎤`）・GPT-6 スマートコーチ**：盤面左側にリアルタイム**形勢バー**（Stockfish 19 連携＋ローカル即応フォールバック、盤面反転連動、通信対戦時は自動非表示）を搭載。OpenAI スマートコーチは最新の **GPT-6** シリーズ（`gpt-6.3-astra` / `gpt-6.2-sol` / `gpt-6.1-terra` / `gpt-6-luna` / `gpt-5.4`＋カスタム ID・リッチ選択メニュー）、複数ターン記憶、盤面 SVG ガイド矢印、**OpenAI Speech-to-Text（`/api/stt`）** 音声質問に対応。
- **レッスン対戦モード（`teach`）＆ 全12問ステップ問題（`js/puzzles.js`）**：
  - **「🎓 フリー練習」**（穏やかなレッスン AI ＋ **🟢 `★` いい手** / **🔴 `⚠️` 危険マス** 安全レーダー）と **「🧩 ステップ問題」**（1手詰み・フォーク・ピン＆昇格・2手コンボ／スマザードメイトの全12問×6言語、ミス自動戻し・緑SVG矢印ヒント・進捗保存付き）をワンクリック切替。
- **棋譜ライブラリ・インポート・カスタム盤面エディタ・名局集＆ランダム生成（`js/pgn_library.js`, `api/pgn.mjs`）**：
  - 「対局記録」パネルから **PGN/FEN 貼り付け・`.pgn` ファイル読込・公開 Lichess Study URL 取得（`/api/pgn`）** に対応。**「🧑 自分の対局」と「📥 読込・棋譜庫」** の区別・フィルタ、**秒単位の開始/終了時刻・一手ごとの自動保存・対局完了バッジ（`✅ 終局済み` / `⏳ 対局中`）・二段階確認の全消去**、さらに **毎日の対局時間統計＆分析（`📊 毎日統計`：今日の練習時間、直近7/14/30日・全期間グラフ、連続記録、モード別割合、日別対局ジャンプ）** を完備。さらに **Lichess 勝率損失（Win%-Loss）＋対戦相手 Elo アンカー＋Stockfish 19 WASM 精密評価（終局時自動アップグレード＆各記録の `⚡ SF19 精密評価` ボタン）** による高精度な双方 Elo 推定を搭載。保存・検索・編集・削除・自動再生・任意局面から再開（`✂ ここから指す`）・一括 `.pgn` 出力、ビジュアル **8×8 盤面エディタ**、子ども向け **名局 12 選**、ワンクリック **ランダム棋譜生成** も統合。
- **自分目線の評価コーチ（`js/coach.js`）**：
  - 毎手を5段階（`👑/🤩 妙手`、`🌟 ナイス`、`👍 いい手`、`🤔 もう一考`、`😱 ピンチ`）で評価し、駒の右上に大きく見やすいアイコンバッジを表示。
  - CPU・レッスン・通信対戦では常に**プレイヤー側の視点**で応援・注意喚起を行います。
  - **リアルタイム AI Token・USD 費用トラッカー**：AI コーチを利用した対局ごとに使用モデル・単価（キャッシュ割引・カスタム単価対応）・入力/出力/合計 Token 数と推定費用（USD）を自動集計し、コーチパネルにリアルタイム表示（クリックで明細展開）。終局モーダルと「自分の棋譜」の各記録にも自動保存・表示されます。

### 3. 3Dプリンセスバーチャルコーチ＆Neural TTS（`js/coach3d.js`, `js/coach_lines.js`, `api/tts.mjs`）
- **純CSSレイヤー3Dアバター（`js/coach3d.js`）**：
  - **❄️ アイスプリンセス**（デフォルト）と **🍎 白雪姫** をワンクリック切替。
  - 60fpsのカーソル＆盤面視線追従、自然なまばたき、待機アニメーション、つつき反応、7種類の感情モーションを搭載。
  - **Web Audio `AnalyserNode`** で再生音声の波形をリアルタイム解析し、口パク＆音量バーを同期駆動。
- **途切れない音声キュー＆先行プリフェッチ**：
  - 前のセリフを途中でぶつ切りにせず順次再生。連続操作時は古い中間セリフを自動間引きし、次の音声MP3をバックグラウンドで先行取得します。
- **Microsoft Neural TTS サーバーレスAPI（`api/tts.mjs`）**：
  - Vercel Fluid Compute Node.js Function + `msedge-tts` で自然なニューラル音声を合成し、**Vercel Edge CDNに7日間キャッシュ**（`s-maxage=604800`）。環境変数設定で公式 Azure Speech API へも自動アップグレードでき、オフライン時はブラウザ標準 `speechSynthesis` へフォールバックします。
  - 各言語の子ども・ベビー調ニューラル音声：`zh-CN-YunxiaNeural` / `en-US-AnaNeural` / `fr-FR-EloiseNeural` / `ja-JP-NanamiNeural`（子どもピッチ調整・Azure設定時は `ja-JP-AoiNeural`）/ `de-DE-KatjaNeural`（Azure `de-DE-GiselaNeural`）/ `es-ES-ElviraNeural`（Azure `es-ES-AbrilNeural`）。
- **全1,014パターンの応援セリフ（`js/coach_lines.js`）**：
  - 27シチュエーション × 5〜8バリエーション × 6言語。読み上げ前に絵文字を自動除去して自然な発話を実現。

### 4. ゼロサーバー通信対戦（`js/lan.js`）
- **6桁ルーム番号ペアリング＋完全オフライン接続コード**：
  - 部屋作成で6桁の数字を発行し、相手が入力するだけで接続完了。ネット未接続のローカルWi-Fi環境向けに、手動コピペ型のオフライン接続コード（`CHESS-O` / `CHESS-A`）も備えています。
- **WebRTC直結優先＋自動E2EE暗号化リレー**：
  - まずはSTUN経由のWebRTC DataChannel直結（同一Wi-Fiなら約1ms）を試行。
  - 対称NATやファイアウォールで直結できない環境では、自動的に **ECDH P-256 鍵交換 + AES-256-GCM 終端間暗号化** によるWSSリレーへ切り替わり、中継サーバーから対局内容が読まれることはありません。
- **充実の対局サポート機能**：
  - **接続品質パネル**：通信経路（LAN直結 UDP / P2P直結 / 暗号化リレー）、RTT遅延（ms）、双方エンドポイントを表示。
  - **自動再接続＆別端末引き継ぎ**：回線瞬断やリロード、さらには別デバイスからの同一ルーム再参加でも棋譜を自動同期。
  - **常駐「⇄ 先後交代」ボタン**：部屋を解散せずワンクリックで白黒を交換して再戦可能（0手目・終局時は即送信、対局中は誤操作防止の確認ダイアログ付き）。
  - **待った連打防止**：同一局面（`手数|FEN`）で「待った」が2回拒否されると、次の手が指されるまでその局面では再申請できないよう自動ロックします。

### 5. 親子・シニア向けアダプティブUI、テーマ＆効果音（`index.html`, `css/style.css`, `js/pieces.js`, `js/sound.js`, `js/app.js`）
- **画面高さフィット3カラムレイアウト**：1440×900のノートPCから2560×1300の2K大画面まで縦スクロールなしで盤面を最大限に大きく表示。タブレット・スマホにもレスポンシブ対応。
- **3種類の盤面テーマ**：**森林（デフォルト）**、**木目**、**蒼空**。
- **高精細SVG駒（`js/pieces.js`）**：クリック移動＆なめらかなドラッグ＆ドロップ操作、日本語・英語などの駒名ラベル表示切替に対応。
- **Web Audio 合成効果音（`js/sound.js`）**：外部音源ファイル不要で、木の駒音・駒取り・キャスリング・王手警告・勝利ファンファーレ・コーチ効果音をすべてリアルタイム合成。

### 6. 6言語i18n＆ブラウザ言語自動判定（`js/i18n.js`）
- 6言語（`zh`, `ja`, `en`, `fr`, `de`, `es`）の385 UIキー＋1,014コーチセリフを100%整合管理。
- **言語決定の優先順位**：
  1. URLクエリ `?lang=ja|en|zh|fr|de|es`
  2. `localStorage` に保存されたユーザーの手動選択
  3. ブラウザ言語（`navigator.languages` / `navigator.language`）の自動検出（未対応言語は英語 `en` へフォールバック）

---

## アーキテクチャ設計

### システム全体構成

```mermaid
flowchart TD
    UI["ブラウザUI (index.html + css/style.css)"] --> APP["アプリ制御・状態管理 (js/app.js)"]

    subgraph Core["クライアント完結・純Vanilla JSモジュール"]
        APP --> ENG["FIDEチェスエンジン (js/engine.js)"]
        APP --> AI["ミニマックスαβ探索AI (js/ai.js)"]
        APP --> COACH["局面評価・安全レーダー (js/coach.js)"]
        APP --> C3D["3Dアバター＆音声キュー (js/coach3d.js)"]
        APP --> LAN["WebRTC P2P＆E2EEリレー (js/lan.js)"]
        APP --> I18N["6言語i18n＆自動検出 (js/i18n.js)"]
        APP --> SFX["Web Audio 効果音合成 (js/sound.js)"]
        APP --> SVG["SVG駒レンダラー (js/pieces.js)"]
        I18N --> LINES["1,014 コーチセリフ集 (js/coach_lines.js)"]
        COACH --> AI
        COACH --> ENG
    end

    subgraph Cloud["オプション連携サービス"]
        C3D -- "GET /api/tts?lang&text" --> TTS["Vercel Node.js Function (api/tts.mjs)"]
        TTS -- "7日間 Edge CDNキャッシュ" --> MSEDGE["Microsoft Neural TTS / Azure Speech"]
        C3D -. "オフライン時の自動代替" .-> WEBSPEECH["ブラウザ Web Speech API"]
        LAN -- "6桁シグナリング＆暗号化リレー" --> MQTT["公開 MQTT over WSS ブローカー"]
        LAN -- "UDP/TCP 直接通信" --> PEER["相手ブラウザ (WebRTC)"]
    end
```

### 通信対戦・暗号化リレー自動切替シーケンス

```mermaid
sequenceDiagram
    participant Host as ホスト側ブラウザ
    participant MQTT as 公開 MQTT WSS ブローカー
    participant Guest as ゲスト側ブラウザ

    Host->>MQTT: 6桁ルームトピックを購読
    Guest->>MQTT: 参加通知 + WebRTC Offer + ECDH公開鍵を送信
    MQTT-->>Host: Offerと公開鍵を配信
    Host->>MQTT: WebRTC Answer + ホストECDH公開鍵を返信
    MQTT-->>Guest: Answerと公開鍵を配信

    par WebRTC P2P 直結試行
        Host<<->>Guest: ICE / STUN 経路確立
    and 暗号鍵の並列導出
        Note over Host,Guest: ECDH P-256 -> HKDF -> AES-256-GCM 共通鍵生成
    end

    alt P2P直結に成功 (LAN約1ms / 通常回線)
        Host<<->>Guest: WebRTC DataChannel で直接対局通信
    else 厳しいNAT・FWで直結不可
        Host->>MQTT: AES-256-GCM 暗号化フレーム送信
        MQTT-->>Guest: 暗号文のまま転送
        Guest->>MQTT: AES-256-GCM 暗号化フレーム送信
        MQTT-->>Host: 暗号文のまま転送
    end
```

### Neural TTS ＆ 途切れない音声再生パイプライン

```mermaid
flowchart LR
    MOVE["プレイヤー／AIの着手"] --> EVAL["自分目線評価 (js/coach.js)"]
    EVAL --> SAN["絵文字・記号サニタイズ"]
    SAN --> Q["FIFO音声キュー (js/coach3d.js)"]
    Q -- "次のセリフを先行取得" --> API["/api/tts (Vercel CDN 7日キャッシュ)"]
    API -- "MP3音声データ" --> DEC["Web Audio API + AnalyserNode"]
    API -. "オフライン時" .-> WS["Web Speech API フォールバック"]
    DEC --> LIP["60fps リップシンク＆音量バー駆動"]
```

---

## ディレクトリ構成

```text
chess/
├── index.html                 # レスポンシブ3カラムHTML＆各種モーダル
├── package.json               # /api/tts 用依存関係 (Node >= 22, msedge-tts, @vercel/functions)
├── .gitignore                 # .vercel / node_modules / .DS_Store / .env を除外
├── .vercelignore              # docs/ や README をVercel配信バンドルから除外
├── api/
│   ├── coach.mjs              # Vercel Function: エンジン事実ベースの OpenAI スマートコーチ（解説・ヒント・Q&A）
│   └── tts.mjs                # Vercel Function: Microsoft Neural TTS＋CDNキャッシュ＋メトリクス
├── css/
│   └── style.css              # 3カラム大画面UI、3テーマ、3Dプリンセスアニメーション定義
├── js/
│   ├── engine.js              # FIDE準拠チェスエンジン（Perft検証済み）
│   ├── ai.js                  # ミニマックス＋αβ探索AI（3段階）＆ヒント解析
│   ├── coach.js               # 局面評価・自分目線コメント判定・レッスン安全レーダー
│   ├── coach3d.js             # 3Dプリンセス描画・視線追従・リップシンク・音声キュー
│   ├── coach_lines.js         # 6言語×27シチュエーション計1,014パターンのセリフ集
│   ├── i18n.js                # 6言語辞書（385キー）・ブラウザ自動判定・棋譜フォーマット
│   ├── lan.js                 # 6桁MQTTシグナリング・WebRTC P2P・ECDH/AES-256-GCMリレー
│   ├── pieces.js              # SVGチェス駒＆多言語駒名ラベル生成
│   ├── sound.js               # Web Audio API 効果音シンセサイザー
│   └── app.js                 # メインコントローラー・ドラッグ操作・対局時計・通信プロトコル
└── docs/
    └── screenshots/           # 多言語・通信対戦のスクリーンショット一式
```

---

## ローカル起動・デプロイ方法

### 方法 1：依存ゼロでローカル起動（静的サーバー）

`/api/tts` 以外の全機能（音声はブラウザ標準の Web Speech API へ自動フォールバック）がそのまま動作します。

```bash
git clone https://github.com/youyubestman/chess.git
cd chess

# Python 3（macOS / Linux 標準搭載）
python3 -m http.server 8080
# または Node.js がある場合：
npx serve .
```

ブラウザで `http://localhost:8080` を開いてプレイできます。

### 方法 2：Neural TTS 込みでローカル開発

**Node.js >= 22** と [Vercel CLI](https://vercel.com/docs/cli) を使用します。

```bash
npm install
npx vercel dev
```

フロントエンドと `/api/tts` が同時に立ち上がり、本番と同じ Microsoft Neural TTS 音声を確認できます。

### 方法 3：Vercel へデプロイ（おすすめ）

#### A. GitHub 連携でワンクリック公開
1. 本リポジトリを GitHub にプッシュします。
2. [Vercel Dashboard](https://vercel.com/new) でリポジトリをインポートします。
3. ビルドコマンドは空のまま（Framework Preset: **Other**）で **Deploy** をクリックします。

#### B. CLI で直接デプロイ（GitHub 不要）
```bash
npm i -g vercel
vercel login
vercel deploy --prod
```

### オプション環境変数

デフォルトでは `msedge-tts` 経由で無料の Microsoft Neural 音声を利用します。商用 SLA が必要な場合は Vercel の環境変数に以下を設定すると自動的に公式 Azure Speech REST API へ切り替わります。

| 変数名 | 必須 | 説明 |
| :--- | :---: | :--- |
| `OPENAI_API_KEY` | 任意 | **OpenAI スマートコーチ**（`/api/coach`）および音声入力（`/api/stt`）を有効化。上部バーの **🔑 AIキー** からブラウザ上で OpenAI / DeepSeek をワンクリック切替して設定することも可能です。 |
| `DEEPSEEK_API_KEY` | 任意 | **DeepSeek スマートコーチ**（`deepseek-flash` / `deepseek-v4-pro` / `deepseek-chat` / `deepseek-reasoner`、`https://api.deepseek.com`、`prompt_cache_hit_tokens` キャッシュ割引対応）を有効化。任意設定：`DEEPSEEK_MODEL` / `DEEPSEEK_BASE_URL` / `AI_PROVIDER=deepseek`。 |
| `OPENAI_MODEL` | 任意 | `/api/coach` で使うモデル名（デフォルト：`gpt-4o-mini`）。 |
| `OPENAI_BASE_URL` | 任意 | OpenAI互換APIのベースURL（デフォルト：`https://api.openai.com/v1`）。 |
| `AZURE_SPEECH_KEY` | 任意 | Azure Speech サブスクリプションキー |
| `AZURE_SPEECH_REGION` | 任意 | Azure Speech リージョン（例：`japaneast`, `eastus`） |

### 静的ホスティング（GitHub Pages / Cloudflare Pages / Netlify）

ビルド工程なしでそのまま公開できます。チェスエンジン・AI・レッスンモード・3Dアバター・WebRTC通信対戦・暗号化リレーはすべてブラウザ側で完結し、`/api/tts` が無い環境では自動的にブラウザ音声読み上げへフォールバックします。

---

## 対応ブラウザとプライバシー

- **対応ブラウザ**：最新版の Chrome / Edge / Safari / Firefox（PC・タブレット・スマートフォン対応）。
- **プライバシー設計**：
  - アカウント登録・トラッキング・外部データベース保存は一切ありません。
  - 設定やローカル中断棋譜はブラウザ内（`localStorage` / `sessionStorage`）のみに保存されます。
  - 通信対戦は原則 P2P 直接通信を使用し、リレー経由時も **ECDH P-256 + AES-256-GCM** で終端間暗号化されます。

---

<div align="center">
  <sub>親子で楽しむチェスの時間に ❤️</sub>
</div>
