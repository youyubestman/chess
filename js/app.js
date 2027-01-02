(function () {
  'use strict';

  const STORAGE_PREFS_KEY = 'family_chess_prefs_v1';
  const STORAGE_AI_KEY = 'family_chess_ai_key_v1';
  const STORAGE_GAME_KEY = 'family_chess_game_v1';
  const STORAGE_PUZZLES_KEY = 'family_chess_puzzles_v1';
  const STORAGE_PGN_RECORDS_KEY = 'family_chess_pgn_records_v1';
  const STORAGE_LAN_SESSION_KEY = 'family_chess_lan_session_v1';
  const DEFAULT_AI_PROVIDER = 'openai';
  const DEFAULT_AI_MODEL = 'gpt-6-luna';
  const AI_PROVIDERS = {
    openai: {
      id: 'openai',
      name: 'OpenAI',
      ico: '🤖',
      defaultModel: 'gpt-6-luna',
      defaultBaseUrl: 'https://api.openai.com/v1',
    },
    deepseek: {
      id: 'deepseek',
      name: 'DeepSeek',
      ico: '🐋',
      defaultModel: 'deepseek-flash',
      defaultBaseUrl: 'https://api.deepseek.com',
    },
  };
  const AI_MODEL_CATALOG = [
    { id: 'gpt-6.3-astra', provider: 'openai', name: 'GPT-6.3 Astra', ico: '👑', tagKey: 'aiModelTagFlagship', badgeClass: 'badge-flagship' },
    { id: 'gpt-6.2-sol', provider: 'openai', name: 'GPT-6.2 Sol', ico: '⚡', tagKey: 'aiModelTagBalanced', badgeClass: 'badge-balanced' },
    { id: 'gpt-6.1-terra', provider: 'openai', name: 'GPT-6.1 Terra', ico: '🚀', tagKey: 'aiModelTagFast', badgeClass: 'badge-fast' },
    { id: 'gpt-6-luna', provider: 'openai', name: 'GPT-6 Luna', ico: '💨', tagKey: 'aiModelTagUltra', badgeClass: 'badge-ultra' },
    { id: 'gpt-5.4', provider: 'openai', name: 'GPT-5.4', ico: '🔷', tagKey: 'aiModelTagCompat', badgeClass: 'badge-compat' },
    { id: 'deepseek-flash', provider: 'deepseek', name: 'DeepSeek Flash', ico: '🐋', tagKey: 'aiModelTagUltra', badgeClass: 'badge-ultra' },
    { id: 'deepseek-v4-pro', provider: 'deepseek', name: 'DeepSeek V4 Pro', ico: '🧠', tagKey: 'aiModelTagFlagship', badgeClass: 'badge-flagship' },
    { id: 'deepseek-chat', provider: 'deepseek', name: 'DeepSeek Chat', ico: '💬', tagKey: 'aiModelTagCompat', badgeClass: 'badge-compat' },
    { id: 'deepseek-reasoner', provider: 'deepseek', name: 'DeepSeek Reasoner', ico: '🔮', tagKey: 'aiModelTagBalanced', badgeClass: 'badge-balanced' },
  ];
  const LAN_SESSION_TTL_MS = 30 * 60 * 1000;
  const MAX_RECONNECT_ATTEMPTS = 12;
  const RECONNECT_BACKOFF_MS = [500, 1500, 2500, 4000, 5000, 6000];

  const t = (key, params) => ChessI18n.t(key, params);

  const LEVEL_KEYS = {
    novice: 'levelFullNovice',
    easy: 'levelFullEasy',
    medium: 'levelFullMedium',
    hard: 'levelFullHard',
  };

  const SHORT_LEVEL_KEYS = {
    novice: 'levelNovice',
    easy: 'levelEasy',
    medium: 'levelMedium',
    hard: 'levelHard',
  };

  const VALID_BOT_LEVELS = ['novice', 'easy', 'medium', 'hard'];
  const ELO_MIN = 400;
  const ELO_MAX = 3000;
  const ELO_STEP = 50;
  const PRESET_ELO = {
    novice: 600,
    easy: 1000,
    medium: 1600,
    hard: 2400,
  };

  const SPEECH_LOCALE_MAP = {
    zh: 'zh-CN',
    ja: 'ja-JP',
    en: 'en-US',
    fr: 'fr-FR',
    de: 'de-DE',
    es: 'es-ES',
  };

  const QUICK_PROMPT_KEYS = {
    next: 'coachQuickNextPrompt',
    danger: 'coachQuickDangerPrompt',
    last: 'coachQuickLastPrompt',
    plan: 'coachQuickPlanPrompt',
  };

  function clampElo(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return PRESET_ELO.medium;
    return Math.max(ELO_MIN, Math.min(ELO_MAX, Math.round(n)));
  }

  function presetToElo(level) {
    return PRESET_ELO[String(level || '').toLowerCase()] || PRESET_ELO.medium;
  }

  function eloToPreset(elo) {
    const e = clampElo(elo);
    if (e === PRESET_ELO.novice) return 'novice';
    if (e === PRESET_ELO.easy) return 'easy';
    if (e === PRESET_ELO.medium) return 'medium';
    if (e === PRESET_ELO.hard) return 'hard';
    return null;
  }

  const state = {
    engine: new ChessEngine(),
    lang: ChessI18n.detectBrowserLang(),
    langUserChosen: false,
    mode: 'pvp', // 'pvp' | 'ai' | 'teach' | 'lan'
    aiLevel: 'medium', // kept synced with aiElo for backward compat
    teachLevel: 'novice', // kept synced with teachElo for backward compat
    aiElo: 1600, // 400..3000 Elo
    teachElo: 600, // 400..3000 Elo
    humanColor: 'w', // used in 'ai' and 'teach' modes
    flipped: false,
    autoFlip: false,
    showZhLabels: true,
    coachEnabled: true,
    coachVoiceEnabled: true,
    coachPersona: 'ice', // 'ice' (冰雪公主) | 'snow' (白雪公主)
    coachEval: null,
    coachCustomReply: null, // { text, tier, badgeText } for AI Q&A / smart hint explanations
    coachAiStatus: 'unknown', // 'unknown' | 'enabled' | 'disabled'
    coachAiServerEnabled: false,
    coachAiServerModel: '',
    coachAiServerProvider: 'openai',
    coachAiProvider: DEFAULT_AI_PROVIDER,
    coachAiProviders: {
      openai: { apiKey: '', model: '', baseUrl: '', customInPrice: '', customOutPrice: '' },
      deepseek: { apiKey: '', model: '', baseUrl: '', customInPrice: '', customOutPrice: '' },
    },
    coachAiLocal: { provider: DEFAULT_AI_PROVIDER, apiKey: '', model: '', baseUrl: '', customInPrice: '', customOutPrice: '' },
    coachAiSessionOnly: false,
    coachAiModel: '',
    aiProviderDraft: DEFAULT_AI_PROVIDER,
    aiDraftsByProvider: null,
    aiModelDraft: DEFAULT_AI_MODEL,
    coachAiThinking: false,
    coachAiBackoffUntil: 0,
    coachAiSeq: 0,
    coachToken: 0,
    coachPokeCount: 0,
    coachChatHistory: [], // last 6 Q&A turns [{ role, text }]
    coachVisuals: { arrows: [], squares: [] }, // SVG arrows & highlights extracted from AI coach reply
    gameAiUsage:
      typeof ChessCoach !== 'undefined' && ChessCoach.createEmptyAiUsage
        ? ChessCoach.createEmptyAiUsage()
        : { calls: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0, costUsd: 0, primaryModel: '', models: {}, estimated: false },
    coachUsageExpanded: false,
    coachUsagePulseTimer: null,
    sfEvalCache: { fen: '', cp: null, bestMove: null },
    evalBar: { scoreType: 'cp', scoreValue: 0, fen: '', source: 'local' }, // always White's perspective
    puzzle: {
      active: false,
      index: 0,
      stepIndex: 0,
      solvedIds: [],
      status: 'playing', // 'playing' | 'replying' | 'wrong' | 'solved'
      feedbackKey: '',
      feedbackTone: '',
      hintText: '',
      wrongTimer: null,
      replyTimer: null,
    },
    reviewPly: null, // null = live game; 0..history.length-1 = historical replay ply
    reviewCache: { sig: '', engine: null },
    replayPlayTimer: null,
    gameOrigin: 'self', // 'self' | 'import' | 'classic' | 'custom' | 'random'
    gameStartedAt: null,
    gameEndedAt: null,
    gameActiveMs: 0,
    gameLastActivityAt: null,
    gameDailyActiveMs: {},
    liveEloCache: { sig: '', data: null },
    eloSfToken: 0,
    autoSavedGameSig: '',
    pgn: {
      records: [],
      tab: 'records',
      search: '',
      originFilter: 'all', // 'all' | 'self' | 'external'
      dateFilter: '', // optional YYYY-MM-DD filter jumped from Daily Stats
      statsRange: '7d', // '7d' | '14d' | '30d' | 'all'
      statsIncludeExternal: false,
      statsSelectedDate: '',
      classicCategory: 'all',
      classicEloCache: Object.create(null),
      classicEloBackfillTimer: null,
      refiningRecordId: null,
      refineProgress: null,
      randomStyle: 'opening',
      activeId: null,
      activeTitle: '',
      editingId: null,
      customResult: '*',
      setupOpen: false,
      setupBoard: Array.from({ length: 8 }, () => Array(8).fill(null)),
      setupTurn: 'w',
      setupBrush: { color: 'w', type: 'q' }, // null = eraser
    },
    voiceInput: {
      active: false,
      transcribing: false,
      mode: null, // 'media' | 'speech'
      recorder: null,
      stream: null,
      chunks: [],
      mimeType: '',
      recognition: null,
      startedAt: 0,
      timerId: null,
      autoStopId: null,
      cancelled: false,
    },
    soundEnabled: true,
    theme: 'forest',
    playerNames: { w: '', b: '' },

    // Interactive board selection
    selected: null, // { row, col }
    legalTargets: [], // moves from selected square
    teachSafetyMap: null, // Map<"r,c", { level, reason }> in 'teach' mode
    hintMove: null, // { from, to, text }
    pendingPromotion: null, // { from, to, color }
    aiThinking: false,
    aiRequestToken: 0,
    gameOverShown: false,

    // Clock
    timeMinutes: 0, // 0 = unlimited
    remainingMs: { w: 0, b: 0 },
    clockInterval: null,
    lastClockTick: 0,

    // Pointer drag state
    drag: null,

    // LAN peer-to-peer match state
    lan: {
      conn: null,
      method: 'room', // 'room' (6位数字房间号) | 'manual' (离线连接码)
      roomCode: '',
      lastRoomCode: '',
      phase: 'idle', // idle | hosting | joining | connected | reconnecting | disconnected
      isHost: false,
      ready: false,
      everConnected: false,
      reconnecting: false,
      reconnectAttempt: 0,
      reconnectTimer: null,
      myColor: 'w',
      hostColorPref: 'w',
      myName: '',
      peerName: '',
      pendingOut: null, // request I sent, awaiting reply
      pendingIn: null, // request from peer, awaiting my reply
      pendingOutPosKey: '', // board position key when outgoing request was sent
      pendingInPosKey: '', // board position key when incoming request arrived
      undoDeclinedCounts: Object.create(null), // posKey -> count of my undo requests declined here
      peerUndoDeclinedCounts: Object.create(null), // posKey -> count of peer undo requests I declined here
      overdueMs: 0,
      unstable: false,
      resumable: false,
      resumeOnConnect: false,
      connectTimer: null,
      netStats: null,
      netStatsTimer: null,
    },
  };

  // DOM references
  const dom = {
    evalBar: document.getElementById('eval-bar'),
    evalBarFill: document.getElementById('eval-bar-fill'),
    evalBarLabelTop: document.getElementById('eval-bar-label-top'),
    evalBarLabelBottom: document.getElementById('eval-bar-label-bottom'),
    boardGrid: document.getElementById('board-grid'),
    boardArrowsLayer: document.getElementById('board-arrows-layer'),
    animLayer: document.getElementById('anim-layer'),
    dragGhost: document.getElementById('drag-ghost'),

    barTop: document.getElementById('player-bar-top'),
    barBottom: document.getElementById('player-bar-bottom'),
    avatarTop: document.getElementById('avatar-top'),
    avatarBottom: document.getElementById('avatar-bottom'),
    nameTop: document.getElementById('name-top'),
    nameBottom: document.getElementById('name-bottom'),
    sideBadgeTop: document.getElementById('side-badge-top'),
    sideBadgeBottom: document.getElementById('side-badge-bottom'),
    turnPillTop: document.getElementById('turn-pill-top'),
    turnPillBottom: document.getElementById('turn-pill-bottom'),
    capturedTop: document.getElementById('captured-top'),
    capturedBottom: document.getElementById('captured-bottom'),
    clockTop: document.getElementById('clock-top'),
    clockBottom: document.getElementById('clock-bottom'),

    statusCard: document.getElementById('status-card'),
    statusTitle: document.getElementById('status-title'),
    statusTip: document.getElementById('status-tip'),
    roundCounter: document.getElementById('round-counter'),

    coachCard: document.getElementById('coach-card'),
    coachStageRow: document.getElementById('coach-stage-row'),
    coach3dStage: document.getElementById('coach-3d-stage'),
    coachPersonaSwitcher: document.getElementById('coach-persona-switcher'),
    coachQuickPrompts: document.getElementById('coach-quick-prompts'),
    coachAiBadge: document.getElementById('coach-ai-badge'),
    coachMoodPill: document.getElementById('coach-mood-pill'),
    coachSpeechBubble: document.getElementById('coach-speech-bubble'),
    coachComment: document.getElementById('coach-comment'),
    coachAskForm: document.getElementById('coach-ask-form'),
    btnCoachAiSettings: document.getElementById('btn-coach-ai-settings'),
    btnCoachMic: document.getElementById('btn-coach-mic'),
    coachMicIcon: document.getElementById('coach-mic-icon'),
    coachMicLabel: document.getElementById('coach-mic-label'),
    coachAskInput: document.getElementById('coach-ask-input'),
    btnCoachAsk: document.getElementById('btn-coach-ask'),
    coachUsageWrap: document.getElementById('coach-usage-wrap'),
    coachUsageBar: document.getElementById('coach-usage-bar'),
    coachUsageModel: document.getElementById('coach-usage-model'),
    coachUsageTokens: document.getElementById('coach-usage-tokens'),
    coachUsageCost: document.getElementById('coach-usage-cost'),
    coachUsageDetails: document.getElementById('coach-usage-details'),
    aiSettingsModal: document.getElementById('ai-settings-modal'),
    btnAiSettingsClose: document.getElementById('btn-ai-settings-close'),
    aiProviderTabs: document.getElementById('ai-provider-tabs'),
    aiKeyFieldLabel: document.getElementById('ai-key-field-label'),
    aiKeyInput: document.getElementById('ai-key-input'),
    btnAiToggleKey: document.getElementById('btn-ai-toggle-key'),
    aiModelPickerWrap: document.getElementById('ai-model-picker-wrap'),
    btnAiModelPicker: document.getElementById('btn-ai-model-picker'),
    aiModelTriggerIco: document.getElementById('ai-model-trigger-ico'),
    aiModelTriggerName: document.getElementById('ai-model-trigger-name'),
    aiModelTriggerId: document.getElementById('ai-model-trigger-id'),
    aiModelTriggerBadge: document.getElementById('ai-model-trigger-badge'),
    aiModelPopover: document.getElementById('ai-model-popover'),
    aiModelCustomInput: document.getElementById('ai-model-custom-input'),
    aiPriceHint: document.getElementById('ai-price-hint'),
    aiCustomPriceRow: document.getElementById('ai-custom-price-row'),
    aiCustomInPrice: document.getElementById('ai-custom-in-price'),
    aiCustomOutPrice: document.getElementById('ai-custom-out-price'),
    aiBaseUrlInput: document.getElementById('ai-baseurl-input'),
    aiSessionOnly: document.getElementById('ai-session-only'),
    aiSettingsStatus: document.getElementById('ai-settings-status'),
    btnAiClear: document.getElementById('btn-ai-clear'),
    btnAiTest: document.getElementById('btn-ai-test'),
    btnAiSave: document.getElementById('btn-ai-save'),
    btnCoachVoice: document.getElementById('btn-coach-voice'),
    coachVoiceIcon: document.getElementById('coach-voice-icon'),
    coachVoiceLabel: document.getElementById('coach-voice-label'),
    btnCoachReplay: document.getElementById('btn-coach-replay'),
    toggleCoach: document.getElementById('toggle-coach'),

    modePickerWrap: document.getElementById('mode-picker-wrap'),
    btnModePicker: document.getElementById('btn-mode-picker'),
    modePickerIcon: document.getElementById('mode-picker-icon'),
    modePickerLabel: document.getElementById('mode-picker-label'),
    modePopover: document.getElementById('mode-popover'),
    teachOptions: document.getElementById('teach-options'),
    btnTeachFree: document.getElementById('btn-teach-free'),
    btnTeachPuzzles: document.getElementById('btn-teach-puzzles'),
    teachPuzzleTabCount: document.getElementById('teach-puzzle-tab-count'),
    teachRadarView: document.getElementById('teach-radar-view'),
    teachPuzzleView: document.getElementById('teach-puzzle-view'),
    puzzleChapterBadge: document.getElementById('puzzle-chapter-badge'),
    puzzleTitle: document.getElementById('puzzle-title'),
    puzzleProgressPill: document.getElementById('puzzle-progress-pill'),
    puzzleStageDots: document.getElementById('puzzle-stage-dots'),
    puzzleGoalLine: document.getElementById('puzzle-goal-line'),
    btnPuzzleHint: document.getElementById('btn-puzzle-hint'),
    btnPuzzleRetry: document.getElementById('btn-puzzle-retry'),
    btnPuzzleNext: document.getElementById('btn-puzzle-next'),
    teachStatusLine: document.getElementById('teach-status-line'),
    aiOptions: document.getElementById('ai-options'),
    difficultyPickerWrap: document.getElementById('difficulty-picker-wrap'),
    btnDifficultyPicker: document.getElementById('btn-difficulty-picker'),
    difficultyPickerLabel: document.getElementById('difficulty-picker-label'),
    difficultyPopover: document.getElementById('difficulty-popover'),
    difficultyPresets: document.getElementById('difficulty-presets'),
    eloTierBadge: document.getElementById('elo-tier-badge'),
    btnEloDown: document.getElementById('btn-elo-down'),
    btnEloUp: document.getElementById('btn-elo-up'),
    eloNumberInput: document.getElementById('elo-number-input'),
    eloSlider: document.getElementById('elo-slider'),
    eloDescLine: document.getElementById('elo-desc-line'),
    colorPickerWrap: document.getElementById('color-picker-wrap'),
    btnColorPicker: document.getElementById('btn-color-picker'),
    humanColorIcon: document.getElementById('human-color-icon'),
    colorPickerLabel: document.getElementById('color-picker-label'),
    colorPopover: document.getElementById('color-popover'),
    timerPickerWrap: document.getElementById('timer-picker-wrap'),
    btnTimerPicker: document.getElementById('btn-timer-picker'),
    timerPickerLabel: document.getElementById('timer-picker-label'),
    timerPopover: document.getElementById('timer-popover'),
    themePickerWrap: document.getElementById('theme-picker-wrap'),
    btnThemePicker: document.getElementById('btn-theme-picker'),
    themePickerSwatch: document.getElementById('theme-picker-swatch'),
    themePickerLabel: document.getElementById('theme-picker-label'),
    themePopover: document.getElementById('theme-popover'),
    langPickerWrap: document.getElementById('lang-picker-wrap'),
    btnLangPicker: document.getElementById('btn-lang-picker'),
    langPickerLabel: document.getElementById('lang-picker-label'),
    langPopover: document.getElementById('lang-popover'),
    toggleZhLabels: document.getElementById('toggle-zh-labels'),
    zhLabelsWrap: document.getElementById('zh-labels-wrap'),
    toggleAutoFlip: document.getElementById('toggle-auto-flip'),
    autoFlipWrap: document.getElementById('auto-flip-wrap'),

    btnUndo: document.getElementById('btn-undo'),
    btnHint: document.getElementById('btn-hint'),
    btnFlip: document.getElementById('btn-flip'),
    btnRestart: document.getElementById('btn-restart'),
    btnDraw: document.getElementById('btn-draw'),
    btnResign: document.getElementById('btn-resign'),
    btnSound: document.getElementById('btn-sound'),
    soundIcon: document.getElementById('sound-icon'),
    soundLabel: document.getElementById('sound-label'),
    btnGuide: document.getElementById('btn-guide'),

    moveHistory: document.getElementById('move-history'),
    gameOriginPill: document.getElementById('game-origin-pill'),
    btnHistoryStats: document.getElementById('btn-history-stats'),
    moveCountBadge: document.getElementById('move-count-badge'),
    btnHistoryImport: document.getElementById('btn-history-import'),
    btnHistoryLibrary: document.getElementById('btn-history-library'),
    pgnSavedBadge: document.getElementById('pgn-saved-badge'),
    btnHistoryRandom: document.getElementById('btn-history-random'),
    btnHistorySave: document.getElementById('btn-history-save'),
    btnCopyPgn: document.getElementById('btn-copy-pgn'),
    pgnActiveBanner: document.getElementById('pgn-active-banner'),
    pgnActiveTitle: document.getElementById('pgn-active-title'),
    historyEloPill: document.getElementById('history-elo-pill'),
    btnPgnActiveEdit: document.getElementById('btn-pgn-active-edit'),
    historyReplayBar: document.getElementById('history-replay-bar'),
    btnReplayStart: document.getElementById('btn-replay-start'),
    btnReplayPrev: document.getElementById('btn-replay-prev'),
    btnReplayPlay: document.getElementById('btn-replay-play'),
    btnReplayNext: document.getElementById('btn-replay-next'),
    btnReplayLive: document.getElementById('btn-replay-live'),
    btnReplayBranch: document.getElementById('btn-replay-branch'),
    replayStatusPill: document.getElementById('replay-status-pill'),

    pgnModal: document.getElementById('pgn-modal'),
    btnPgnModalClose: document.getElementById('btn-pgn-modal-close'),
    pgnTabRecordsCount: document.getElementById('pgn-tab-records-count'),
    pgnPanelRecords: document.getElementById('pgn-panel-records'),
    pgnPanelStats: document.getElementById('pgn-panel-stats'),
    pgnPanelClassics: document.getElementById('pgn-panel-classics'),
    pgnPanelImport: document.getElementById('pgn-panel-import'),
    pgnPanelCustom: document.getElementById('pgn-panel-custom'),
    pgnSearchInput: document.getElementById('pgn-search-input'),
    pgnOriginFilters: document.getElementById('pgn-origin-filters'),
    pgnDateFilterBanner: document.getElementById('pgn-date-filter-banner'),
    pgnDateFilterLabel: document.getElementById('pgn-date-filter-label'),
    btnPgnClearDate: document.getElementById('btn-pgn-clear-date'),
    statsRangeChips: document.getElementById('stats-range-chips'),
    statsIncludeExternal: document.getElementById('stats-include-external'),
    statsKpiGrid: document.getElementById('stats-kpi-grid'),
    statsChartCard: document.getElementById('stats-chart-card'),
    statsModeCard: document.getElementById('stats-mode-card'),
    statsDailySection: document.getElementById('stats-daily-section'),
    btnPgnSaveCurrent: document.getElementById('btn-pgn-save-current'),
    btnPgnNewCustom: document.getElementById('btn-pgn-new-custom'),
    btnPgnExportAll: document.getElementById('btn-pgn-export-all'),
    btnPgnClearAll: document.getElementById('btn-pgn-clear-all'),
    pgnRecordsList: document.getElementById('pgn-records-list'),
    pgnClassicCats: document.getElementById('pgn-classic-cats'),
    pgnClassicsList: document.getElementById('pgn-classics-list'),
    btnPgnGotoImport: document.getElementById('btn-pgn-goto-import'),
    pgnLichessUrl: document.getElementById('pgn-lichess-url'),
    btnPgnFetchLichess: document.getElementById('btn-pgn-fetch-lichess'),
    pgnFileInput: document.getElementById('pgn-file-input'),
    btnPgnPickFile: document.getElementById('btn-pgn-pick-file'),
    pgnImportText: document.getElementById('pgn-import-text'),
    pgnImportStatus: document.getElementById('pgn-import-status'),
    btnPgnImportLoad: document.getElementById('btn-pgn-import-load'),
    btnPgnImportSave: document.getElementById('btn-pgn-import-save'),
    pgnRandomStyles: document.getElementById('pgn-random-styles'),
    btnPgnGenRandom: document.getElementById('btn-pgn-gen-random'),
    pgnCustomModeTag: document.getElementById('pgn-custom-mode-tag'),
    btnPgnCustomReset: document.getElementById('btn-pgn-custom-reset'),
    pgnCustomTitle: document.getElementById('pgn-custom-title'),
    pgnCustomResultGroup: document.getElementById('pgn-custom-result-group'),
    pgnCustomWhite: document.getElementById('pgn-custom-white'),
    pgnCustomBlack: document.getElementById('pgn-custom-black'),
    pgnCustomNote: document.getElementById('pgn-custom-note'),
    pgnCustomFen: document.getElementById('pgn-custom-fen'),
    btnPgnGrabBoard: document.getElementById('btn-pgn-grab-board'),
    btnPgnToggleSetup: document.getElementById('btn-pgn-toggle-setup'),
    pgnBoardSetupWrap: document.getElementById('pgn-board-setup-wrap'),
    pgnSetupGrid: document.getElementById('pgn-setup-grid'),
    pgnSetupPalette: document.getElementById('pgn-setup-palette'),
    pgnSetupTurnGroup: document.getElementById('pgn-setup-turn-group'),
    btnSetupStandard: document.getElementById('btn-setup-standard'),
    btnSetupKings: document.getElementById('btn-setup-kings'),
    btnSetupClear: document.getElementById('btn-setup-clear'),
    pgnCustomMoves: document.getElementById('pgn-custom-moves'),
    btnPgnGrabMoves: document.getElementById('btn-pgn-grab-moves'),
    pgnCustomStatus: document.getElementById('pgn-custom-status'),
    btnPgnCustomLoad: document.getElementById('btn-pgn-custom-load'),
    btnPgnCustomSave: document.getElementById('btn-pgn-custom-save'),

    promoModal: document.getElementById('promotion-modal'),
    promoChoices: document.getElementById('promotion-choices'),
    promoCancel: document.getElementById('promo-cancel'),

    gameoverModal: document.getElementById('gameover-modal'),
    gameoverEmoji: document.getElementById('gameover-emoji'),
    gameoverTitle: document.getElementById('gameover-title'),
    gameoverReason: document.getElementById('gameover-reason'),
    gameoverStats: document.getElementById('gameover-stats'),
    gameoverEloPanel: document.getElementById('gameover-elo-panel'),
    gameoverAiUsage: document.getElementById('gameover-ai-usage'),
    gameoverArchiveNote: document.getElementById('gameover-archive-note'),
    btnGameoverReview: document.getElementById('btn-gameover-review'),
    btnGameoverAgain: document.getElementById('btn-gameover-again'),

    confirmModal: document.getElementById('confirm-modal'),
    confirmTitle: document.getElementById('confirm-title'),
    confirmMessage: document.getElementById('confirm-message'),
    btnConfirmCancel: document.getElementById('btn-confirm-cancel'),
    btnConfirmOk: document.getElementById('btn-confirm-ok'),

    guideModal: document.getElementById('guide-modal'),
    guidePiecesGrid: document.getElementById('guide-pieces-grid'),
    btnGuideClose: document.getElementById('btn-guide-close'),
    btnGuideOk: document.getElementById('btn-guide-ok'),

    lanOptions: document.getElementById('lan-options'),
    lanDot: document.getElementById('lan-dot'),
    lanStatusText: document.getElementById('lan-status-text'),
    btnLanConnect: document.getElementById('btn-lan-connect'),
    btnLanRetry: document.getElementById('btn-lan-retry'),
    btnLanSwap: document.getElementById('btn-lan-swap'),
    btnLanDisconnect: document.getElementById('btn-lan-disconnect'),
    lanPending: document.getElementById('lan-pending'),
    lanPendingText: document.getElementById('lan-pending-text'),
    btnLanCancelReq: document.getElementById('btn-lan-cancel-req'),
    lanNetPanel: document.getElementById('lan-net-panel'),
    lanNetRoute: document.getElementById('lan-net-route'),
    lanNetRtt: document.getElementById('lan-net-rtt'),
    lanNetLocal: document.getElementById('lan-net-local'),
    lanNetRemote: document.getElementById('lan-net-remote'),
    lanNetLocalLabel: document.getElementById('lan-net-local-label'),
    lanNetRemoteLabel: document.getElementById('lan-net-remote-label'),
    lanNetNote: document.getElementById('lan-net-note'),

    lanModal: document.getElementById('lan-modal'),
    lanSubtitle: document.getElementById('lan-subtitle'),
    btnLanClose: document.getElementById('btn-lan-close'),
    btnLanBack: document.getElementById('btn-lan-back'),
    btnLanDone: document.getElementById('btn-lan-done'),
    lanError: document.getElementById('lan-error'),
    lanViewChoose: document.getElementById('lan-view-choose'),
    lanViewRoomHost: document.getElementById('lan-view-room-host'),
    lanViewRoomGuest: document.getElementById('lan-view-room-guest'),
    lanViewHost: document.getElementById('lan-view-host'),
    lanViewGuest: document.getElementById('lan-view-guest'),
    lanQuickPanel: document.getElementById('lan-quick-panel'),
    lanManualPanel: document.getElementById('lan-manual-panel'),
    btnLanToggleMethod: document.getElementById('btn-lan-toggle-method'),
    lanNameInput: document.getElementById('lan-name-input'),
    lanColorGroup: document.getElementById('lan-color-group'),
    lanColorSwitcher: document.getElementById('lan-color-switcher'),
    lanResumeWrap: document.getElementById('lan-resume-wrap'),
    lanResume: document.getElementById('lan-resume'),
    lanResumeText: document.getElementById('lan-resume-text'),
    lanTimerNote: document.getElementById('lan-timer-note'),
    btnLanRoomCreate: document.getElementById('btn-lan-room-create'),
    lanRoomCodeIn: document.getElementById('lan-room-code-in'),
    btnLanRoomJoin: document.getElementById('btn-lan-room-join'),
    lanRoomCodeOut: document.getElementById('lan-room-code-out'),
    btnCopyRoomCode: document.getElementById('btn-copy-room-code'),
    btnShareRoomCode: document.getElementById('btn-share-room-code'),
    lanRoomHostStatus: document.getElementById('lan-room-host-status'),
    lanRoomJoiningCode: document.getElementById('lan-room-joining-code'),
    lanRoomGuestStatus: document.getElementById('lan-room-guest-status'),
    btnLanCreate: document.getElementById('btn-lan-create'),
    btnLanJoin: document.getElementById('btn-lan-join'),
    lanInviteOut: document.getElementById('lan-invite-out'),
    btnCopyInvite: document.getElementById('btn-copy-invite'),
    btnShareInvite: document.getElementById('btn-share-invite'),
    lanAnswerIn: document.getElementById('lan-answer-in'),
    btnPasteAnswer: document.getElementById('btn-paste-answer'),
    btnLanHostConnect: document.getElementById('btn-lan-host-connect'),
    lanHostStatus: document.getElementById('lan-host-status'),
    lanInviteIn: document.getElementById('lan-invite-in'),
    btnPasteInvite: document.getElementById('btn-paste-invite'),
    btnLanGenAnswer: document.getElementById('btn-lan-gen-answer'),
    lanGuestStep2: document.getElementById('lan-guest-step2'),
    lanAnswerOut: document.getElementById('lan-answer-out'),
    btnCopyAnswer: document.getElementById('btn-copy-answer'),
    btnShareAnswer: document.getElementById('btn-share-answer'),
    lanGuestStatus: document.getElementById('lan-guest-status'),

    requestModal: document.getElementById('request-modal'),
    requestTitle: document.getElementById('request-title'),
    requestMessage: document.getElementById('request-message'),
    btnRequestAccept: document.getElementById('btn-request-accept'),
    btnRequestDecline: document.getElementById('btn-request-decline'),

    btnGameoverSwap: document.getElementById('btn-gameover-swap'),
    toast: document.getElementById('toast'),
  };

  let confirmCallback = null;

  // =========================================================
  // 持久化读写
  // =========================================================
  const THEME_PREF_VERSION = 2;

  function getUrlLangOverride() {
    try {
      if (typeof window === 'undefined' || !window.location || !window.location.search) return null;
      const raw = new URLSearchParams(window.location.search).get('lang');
      return ChessI18n.matchSupportedLang(raw);
    } catch (_) {
      return null;
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(
        STORAGE_PREFS_KEY,
        JSON.stringify({
          lang: state.lang,
          langUserChosen: state.langUserChosen,
          theme: state.theme,
          themeVersion: THEME_PREF_VERSION,
          soundEnabled: state.soundEnabled,
          showZhLabels: state.showZhLabels,
          coachEnabled: state.coachEnabled,
          coachVoiceEnabled: state.coachVoiceEnabled,
          coachPersona: state.coachPersona,
          autoFlip: state.autoFlip,
          playerNames: state.playerNames,
          lanName: state.lan.myName,
          lanColorPref: state.lan.hostColorPref,
        })
      );
    } catch (_) {}
  }

  function loadPrefs() {
    state.lang = ChessI18n.detectBrowserLang();
    state.langUserChosen = false;
    try {
      const raw = localStorage.getItem(STORAGE_PREFS_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        if (
          data.lang &&
          (data.langUserChosen === true ||
            (typeof data.langUserChosen === 'undefined' && data.lang !== 'zh'))
        ) {
          state.lang = ChessI18n.normalizeLang(data.lang);
          state.langUserChosen = true;
        }
        if (
          data.themeVersion >= THEME_PREF_VERSION &&
          data.theme &&
          ['wood', 'forest', 'ocean'].includes(data.theme)
        ) {
          state.theme = data.theme;
        }
        if (typeof data.soundEnabled === 'boolean') state.soundEnabled = data.soundEnabled;
        if (typeof data.showZhLabels === 'boolean') state.showZhLabels = data.showZhLabels;
        if (typeof data.coachEnabled === 'boolean') state.coachEnabled = data.coachEnabled;
        if (typeof data.coachVoiceEnabled === 'boolean') state.coachVoiceEnabled = data.coachVoiceEnabled;
        if (data.coachPersona === 'ice' || data.coachPersona === 'snow') {
          state.coachPersona = data.coachPersona;
        }
        if (typeof data.autoFlip === 'boolean') state.autoFlip = data.autoFlip;
        if (data.playerNames && typeof data.playerNames.w === 'string' && typeof data.playerNames.b === 'string') {
          state.playerNames = {
            w: ChessI18n.isDefaultSideName(data.playerNames.w) ? '' : data.playerNames.w.trim(),
            b: ChessI18n.isDefaultSideName(data.playerNames.b) ? '' : data.playerNames.b.trim(),
          };
        }
        if (typeof data.lanName === 'string') state.lan.myName = data.lanName.trim().slice(0, 14);
        if (data.lanColorPref === 'w' || data.lanColorPref === 'b') state.lan.hostColorPref = data.lanColorPref;
      }
    } catch (_) {}

    const urlLang = getUrlLangOverride();
    if (urlLang) {
      state.lang = urlLang;
    }
  }

  function saveGameState() {
    if (state.mode === 'lan' || isPuzzleActive()) return; // 联机对局与闯关练习不覆盖本地自由对局存档
    try {
      const moves = state.engine.history.map((m) => ({
        fr: m.from.row,
        fc: m.from.col,
        tr: m.to.row,
        tc: m.to.col,
        p: m.promotion || null,
      }));
      localStorage.setItem(
        STORAGE_GAME_KEY,
        JSON.stringify({
          mode: state.mode,
          aiLevel: state.aiLevel,
          teachLevel: state.teachLevel,
          aiElo: state.aiElo,
          teachElo: state.teachElo,
          humanColor: state.humanColor,
          flipped: state.flipped,
          timeMinutes: state.timeMinutes,
          remainingMs: state.remainingMs,
          initialFen: state.engine.initialFen || ChessEngine.INITIAL_FEN,
          gameOrigin: state.gameOrigin || 'self',
          gameStartedAt: state.gameStartedAt || null,
          gameEndedAt: state.gameEndedAt || null,
          activeDurationMs: state.gameActiveMs || 0,
          dailyActiveMs: cloneDailyActiveMap(state.gameDailyActiveMs),
          activeId: state.pgn.activeId || null,
          activeTitle: state.pgn.activeTitle || '',
          aiUsage:
            state.gameAiUsage && (state.gameAiUsage.calls > 0 || state.gameAiUsage.totalTokens > 0)
              ? state.gameAiUsage
              : null,
          moves,
          manualResult: state.engine.manualResult,
        })
      );
    } catch (_) {}
  }

  function loadGameState() {
    try {
      const raw = localStorage.getItem(STORAGE_GAME_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (data.mode === 'pvp' || data.mode === 'ai' || data.mode === 'teach') state.mode = data.mode;
      if (VALID_BOT_LEVELS.includes(data.aiLevel)) state.aiLevel = data.aiLevel;
      if (VALID_BOT_LEVELS.includes(data.teachLevel)) state.teachLevel = data.teachLevel;
      if (Number.isFinite(Number(data.aiElo))) {
        state.aiElo = clampElo(data.aiElo);
      } else if (VALID_BOT_LEVELS.includes(data.aiLevel)) {
        state.aiElo = presetToElo(data.aiLevel);
      }
      if (Number.isFinite(Number(data.teachElo))) {
        state.teachElo = clampElo(data.teachElo);
      } else if (VALID_BOT_LEVELS.includes(data.teachLevel)) {
        state.teachElo = presetToElo(data.teachLevel);
      }
      if (data.humanColor === 'w' || data.humanColor === 'b') state.humanColor = data.humanColor;
      if (typeof data.flipped === 'boolean') state.flipped = data.flipped;
      if ([0, 10, 15, 30].includes(data.timeMinutes)) state.timeMinutes = data.timeMinutes;
      if (['self', 'import', 'classic', 'custom', 'random'].includes(data.gameOrigin)) {
        state.gameOrigin = data.gameOrigin;
      } else {
        state.gameOrigin = 'self';
      }
      if (typeof data.activeTitle === 'string') {
        state.pgn.activeTitle = data.activeTitle.slice(0, 80);
      }
      if (typeof data.activeId === 'string') {
        state.pgn.activeId = data.activeId;
      }
      state.gameStartedAt = Number.isFinite(Number(data.gameStartedAt)) ? Number(data.gameStartedAt) : null;
      state.gameEndedAt = Number.isFinite(Number(data.gameEndedAt)) ? Number(data.gameEndedAt) : null;
      state.gameActiveMs = Number.isFinite(Number(data.activeDurationMs)) ? Math.max(0, Math.round(Number(data.activeDurationMs))) : 0;
      state.gameDailyActiveMs = cloneDailyActiveMap(data.dailyActiveMs);
      state.gameLastActivityAt = state.engine && data.moves && data.moves.length > 0 ? Date.now() : null;
      state.gameAiUsage =
        data.aiUsage && typeof ChessCoach !== 'undefined' && ChessCoach.cloneAiUsage
          ? ChessCoach.cloneAiUsage(data.aiUsage)
          : ChessCoach.createEmptyAiUsage();

      const startFen = typeof data.initialFen === 'string' && data.initialFen.trim() ? data.initialFen.trim() : ChessEngine.INITIAL_FEN;
      state.engine = new ChessEngine(startFen);
      if (Array.isArray(data.moves)) {
        for (const m of data.moves) {
          const ok = state.engine.makeMove(m.fr, m.fc, m.tr, m.tc, m.p);
          if (!ok) break;
        }
      }
      if (data.manualResult) {
        state.engine.manualResult = data.manualResult;
      }

      if (state.timeMinutes > 0 && data.remainingMs) {
        state.remainingMs = {
          w: Math.max(0, Number(data.remainingMs.w) || state.timeMinutes * 60000),
          b: Math.max(0, Number(data.remainingMs.b) || state.timeMinutes * 60000),
        };
      } else {
        resetClocks(state.timeMinutes);
      }

      return true;
    } catch (_) {
      return false;
    }
  }

  // =========================================================
  // 辅助工具
  // =========================================================
  function getActiveBotElo() {
    return clampElo(state.mode === 'teach' ? state.teachElo : state.aiElo);
  }

  function getEloTierInfo(rawElo) {
    const elo = clampElo(rawElo);
    const preset = eloToPreset(elo);
    if (elo < 800) return { elo, preset, tierKey: 'eloTierNovice', descKey: 'eloDescNovice', approxLevel: 'novice' };
    if (elo < 1200) return { elo, preset, tierKey: 'eloTierEasy', descKey: 'eloDescEasy', approxLevel: 'easy' };
    if (elo < 1500) return { elo, preset, tierKey: 'eloTierClub', descKey: 'eloDescClub', approxLevel: 'medium' };
    if (elo < 1900) return { elo, preset, tierKey: 'eloTierAdvanced', descKey: 'eloDescAdvanced', approxLevel: 'medium' };
    if (elo < 2500) return { elo, preset, tierKey: 'eloTierMaster', descKey: 'eloDescMaster', approxLevel: 'hard' };
    return { elo, preset, tierKey: 'eloTierGrandmaster', descKey: 'eloDescGrandmaster', approxLevel: 'hard' };
  }

  function setActiveBotElo(rawElo) {
    const elo = clampElo(rawElo);
    const info = getEloTierInfo(elo);
    const level = info.preset || info.approxLevel;
    if (state.mode === 'teach') {
      state.teachElo = elo;
      state.teachLevel = level;
    } else {
      state.aiElo = elo;
      state.aiLevel = level;
    }
    saveGameState();
    renderPlayerBars();
    renderControls();
  }

  function formatBotLevelBadge(rawElo) {
    const info = getEloTierInfo(rawElo);
    if (info.preset && SHORT_LEVEL_KEYS[info.preset]) {
      return `${t(SHORT_LEVEL_KEYS[info.preset])} · ${info.elo} Elo`;
    }
    return `${info.elo} Elo`;
  }

  function getDisplayName(color) {
    const side = ChessI18n.sideName(color);
    if (state.mode === 'lan') {
      if (color === state.lan.myColor) return state.lan.myName || side;
      if (state.lan.peerName) return state.lan.peerName;
      return state.lan.phase === 'connected' ? side : t('waitingOpponent');
    }
    if (isPuzzleActive()) {
      const puz = getCurrentPuzzle();
      if (puz && color !== puz.playerColor) return t('puzzlePlayerBot');
    }
    if (state.mode === 'teach' && color !== state.humanColor) {
      return t('teachDisplayName', { level: formatBotLevelBadge(state.teachElo) });
    }
    if (state.mode === 'ai' && color !== state.humanColor) {
      return t('aiDisplayName', { level: formatBotLevelBadge(state.aiElo) });
    }
    return state.playerNames[color] || side;
  }

  function isPuzzleActive() {
    return (
      state.mode === 'teach' &&
      Boolean(state.puzzle && state.puzzle.active) &&
      typeof ChessPuzzles !== 'undefined' &&
      Array.isArray(ChessPuzzles.PUZZLES) &&
      ChessPuzzles.PUZZLES.length > 0
    );
  }

  function getCurrentPuzzle() {
    if (typeof ChessPuzzles === 'undefined' || !Array.isArray(ChessPuzzles.PUZZLES) || ChessPuzzles.PUZZLES.length === 0) {
      return null;
    }
    const idx = Math.max(0, Math.min(ChessPuzzles.PUZZLES.length - 1, state.puzzle.index || 0));
    return ChessPuzzles.PUZZLES[idx];
  }

  function loadPuzzleProgress() {
    state.puzzle.solvedIds = [];
    if (typeof ChessPuzzles === 'undefined' || !Array.isArray(ChessPuzzles.PUZZLES)) return;
    const valid = new Set(ChessPuzzles.PUZZLES.map((p) => p.id));
    try {
      const raw = localStorage.getItem(STORAGE_PUZZLES_KEY);
      if (!raw) return;
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        state.puzzle.solvedIds = Array.from(new Set(arr.filter((id) => valid.has(id))));
      }
    } catch (_) {}
  }

  function savePuzzleProgress() {
    try {
      localStorage.setItem(STORAGE_PUZZLES_KEY, JSON.stringify(state.puzzle.solvedIds));
    } catch (_) {}
  }

  function clearPuzzleTimers() {
    if (state.puzzle.wrongTimer) {
      clearTimeout(state.puzzle.wrongTimer);
      state.puzzle.wrongTimer = null;
    }
    if (state.puzzle.replyTimer) {
      clearTimeout(state.puzzle.replyTimer);
      state.puzzle.replyTimer = null;
    }
  }

  function loadPuzzle(index, opts) {
    if (typeof ChessPuzzles === 'undefined' || !ChessPuzzles.PUZZLES.length) return;
    const total = ChessPuzzles.PUZZLES.length;
    const safeIdx = ((index % total) + total) % total;
    const puzzle = ChessPuzzles.PUZZLES[safeIdx];

    cancelAI();
    stopClockLoop();
    clearPuzzleTimers();
    clearCoachEval();

    state.puzzle.active = true;
    state.puzzle.index = safeIdx;
    state.puzzle.stepIndex = 0;
    state.puzzle.status = 'playing';
    state.puzzle.feedbackKey = '';
    state.puzzle.feedbackTone = '';
    state.puzzle.hintText = '';

    state.engine = new ChessEngine();
    state.engine.loadFEN(puzzle.fen);
    state.humanColor = puzzle.playerColor;
    state.flipped = puzzle.playerColor === 'b';
    state.selected = null;
    state.legalTargets = [];
    state.teachSafetyMap = null;
    state.hintMove = null;
    state.pendingPromotion = null;
    state.gameOverShown = false;
    state.reviewPly = null;
    dom.gameoverModal.classList.add('hidden');
    dom.promoModal.classList.add('hidden');

    const titleText = ChessPuzzles.getPuzzleText(puzzle, 'title', state.lang);
    const goalText = ChessPuzzles.getPuzzleText(puzzle, 'goal', state.lang);
    state.coachCustomReply = {
      text: goalText,
      tier: 'good',
      badgeText: t('puzzleStageLabel', { n: safeIdx + 1, title: titleText }),
      interrupt: Boolean(opts && opts.speak),
    };

    renderAll();
    renderCoachCard(false, Boolean(opts && opts.speak));
  }

  function enterPuzzleMode(targetIndex) {
    if (typeof ChessPuzzles === 'undefined' || !ChessPuzzles.PUZZLES.length) return;
    let idx = typeof targetIndex === 'number' ? targetIndex : -1;
    if (idx < 0) {
      const solved = new Set(state.puzzle.solvedIds);
      idx = ChessPuzzles.PUZZLES.findIndex((p) => !solved.has(p.id));
      if (idx < 0) idx = 0;
    }
    loadPuzzle(idx, { speak: false });
  }

  function exitPuzzleMode(skipNewGame) {
    clearPuzzleTimers();
    if (!state.puzzle.active) return;
    state.puzzle.active = false;
    state.puzzle.status = 'playing';
    state.puzzle.feedbackKey = '';
    state.puzzle.feedbackTone = '';
    state.puzzle.hintText = '';
    if (!skipNewGame) {
      startNewGame();
    }
  }

  function showPuzzleHint() {
    if (!isPuzzleActive() || state.puzzle.status !== 'playing') return;
    const puzzle = getCurrentPuzzle();
    if (!puzzle) return;
    const stepSpec = puzzle.steps[state.puzzle.stepIndex];
    const uci = ChessPuzzles.getPrimaryStepUci(stepSpec);
    if (!uci || uci.length < 4) return;
    const from = ChessEngine.algebraicToCoord(uci.slice(0, 2));
    const to = ChessEngine.algebraicToCoord(uci.slice(2, 4));
    if (!from || !to) return;

    const hintBody = ChessPuzzles.getPuzzleText(puzzle, 'hint', state.lang);
    const fullHint = t('puzzleHintPrefix', { text: hintBody });
    state.puzzle.hintText = fullHint;
    state.puzzle.feedbackKey = '';
    state.puzzle.feedbackTone = 'hint';
    state.hintMove = { from, to, info: null, text: fullHint };
    state.selected = null;
    state.legalTargets = [];
    state.coachCustomReply = {
      text: fullHint,
      tier: 'excellent',
      badgeText: t('coachBadge_hint'),
      interrupt: true,
    };
    renderBoard();
    renderStatusCard();
    renderTeachStatus();
    renderCoachCard(true, true);
  }

  function handlePuzzleMovePlayed(rec, uci) {
    const puzzle = getCurrentPuzzle();
    if (!puzzle) return;
    const expected = puzzle.steps[state.puzzle.stepIndex];
    const status = state.engine.getGameStatus();
    const isAltCheckmate =
      state.puzzle.stepIndex === puzzle.steps.length - 1 &&
      status.status === 'checkmate' &&
      status.winner === puzzle.playerColor;
    const matched = ChessPuzzles.matchesStepMove(expected, uci) || isAltCheckmate;

    if (!matched) {
      state.puzzle.status = 'wrong';
      state.puzzle.feedbackKey = 'puzzleWrong';
      state.puzzle.feedbackTone = 'wrong';
      state.puzzle.hintText = '';
      state.coachCustomReply = {
        text: t('puzzleWrong'),
        tier: 'inaccuracy',
        badgeText: t('coachBadge_inaccuracy'),
        interrupt: true,
      };
      renderAll();
      renderCoachCard(true, true);

      const expectedIndex = state.puzzle.index;
      clearPuzzleTimers();
      state.puzzle.wrongTimer = setTimeout(() => {
        state.puzzle.wrongTimer = null;
        if (!isPuzzleActive() || state.puzzle.index !== expectedIndex) return;
        state.engine.undoMove();
        state.puzzle.status = 'playing';
        renderAll();
      }, 680);
      return;
    }

    // Correct move!
    state.puzzle.stepIndex++;
    state.puzzle.hintText = '';

    if (state.puzzle.stepIndex < puzzle.steps.length) {
      // Multi-step puzzle: execute opponent's scripted reply after a brief pause
      state.puzzle.status = 'replying';
      state.puzzle.feedbackKey = 'puzzleStepGood';
      state.puzzle.feedbackTone = 'good';
      state.coachCustomReply = {
        text: t('puzzleStepGood'),
        tier: 'excellent',
        badgeText: t('coachBadge_excellent'),
        interrupt: true,
      };
      renderAll();
      renderCoachCard(true, true);

      const replySpec = puzzle.steps[state.puzzle.stepIndex];
      const replyUci = ChessPuzzles.getPrimaryStepUci(replySpec);
      const from = ChessEngine.algebraicToCoord(replyUci.slice(0, 2));
      const to = ChessEngine.algebraicToCoord(replyUci.slice(2, 4));
      const promo = replyUci.length >= 5 ? replyUci[4] : null;
      const expectedIndex = state.puzzle.index;

      clearPuzzleTimers();
      state.puzzle.replyTimer = setTimeout(() => {
        state.puzzle.replyTimer = null;
        if (!isPuzzleActive() || state.puzzle.index !== expectedIndex || !from || !to) return;
        const movingPiece = state.engine.getPiece(from.row, from.col);
        const applyReply = () => {
          if (!isPuzzleActive() || state.puzzle.index !== expectedIndex) return;
          const replyRec = state.engine.makeMove(from.row, from.col, to.row, to.col, promo);
          if (replyRec) {
            if (replyRec.givesCheck) ChessSound.playCheck();
            else if (replyRec.captured) ChessSound.playCapture();
            else ChessSound.playMove();
          }
          state.puzzle.stepIndex++;
          state.puzzle.status = 'playing';
          renderAll();
        };
        if (movingPiece) {
          animatePieceSlide(from.row, from.col, to.row, to.col, movingPiece, applyReply);
        } else {
          applyReply();
        }
      }, 480);
      return;
    }

    // Stage Solved!
    if (!state.puzzle.solvedIds.includes(puzzle.id)) {
      state.puzzle.solvedIds.push(puzzle.id);
      savePuzzleProgress();
    }
    const allDone = state.puzzle.solvedIds.length >= ChessPuzzles.PUZZLES.length;
    state.puzzle.status = 'solved';
    state.puzzle.feedbackKey = allDone ? 'puzzleAllDone' : 'puzzleSolved';
    state.puzzle.feedbackTone = 'solved';
    ChessSound.playWin();
    state.coachCustomReply = {
      text: t(state.puzzle.feedbackKey),
      tier: 'brilliant',
      badgeText: t('coachBadge_brilliant_alt'),
      interrupt: true,
    };
    renderAll();
    renderCoachCard(true, true);
  }

  function evalToWhiteWinPct(scoreType, scoreValue) {
    if (scoreType === 'mate') {
      return scoreValue > 0 ? 97 : 3;
    }
    const clamped = Math.max(-1800, Math.min(1800, Number(scoreValue) || 0));
    const pct = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
    return Math.max(4, Math.min(96, pct));
  }

  function updateEvalBarFromEngine(eng) {
    const target = eng || getDisplayedEngine();
    if (!target) return;
    const fen = target.toFEN();
    if (state.evalBar.fen === fen && state.evalBar.source === 'stockfish') return;

    const status = target.getGameStatus();
    if (status.status === 'checkmate') {
      state.evalBar = {
        scoreType: 'mate',
        scoreValue: status.winner === 'w' ? 1 : -1,
        fen,
        source: 'local',
      };
      return;
    }
    if (status.isOver) {
      state.evalBar = { scoreType: 'cp', scoreValue: 0, fen, source: 'local' };
      return;
    }
    const cp = typeof ChessAI !== 'undefined' && ChessAI.evaluateBoard ? ChessAI.evaluateBoard(target, 'w') : 0;
    state.evalBar = { scoreType: 'cp', scoreValue: Math.round(cp), fen, source: 'local' };
  }

  function updateEvalBarFromStockfish(turnColor, scoreType, scoreValue, fen) {
    const displayed = getDisplayedEngine();
    if (!displayed || (fen && displayed.toFEN() !== fen)) return;
    const sign = turnColor === 'w' ? 1 : -1;
    const whiteVal = (Number(scoreValue) || 0) * sign;
    state.evalBar = {
      scoreType: scoreType === 'mate' ? 'mate' : 'cp',
      scoreValue: whiteVal,
      fen: displayed.toFEN(),
      source: 'stockfish',
    };
    renderEvalBar();
  }

  function renderEvalBar() {
    if (!dom.evalBar || !dom.evalBarFill) return;
    const hideBar = state.mode === 'lan';
    dom.evalBar.classList.toggle('hidden', hideBar);
    if (hideBar) return;

    const displayed = getDisplayedEngine();
    if (displayed && state.evalBar.fen !== displayed.toFEN()) {
      updateEvalBarFromEngine(displayed);
    }

    const { scoreType, scoreValue } = state.evalBar;
    const whitePct = evalToWhiteWinPct(scoreType, scoreValue);
    dom.evalBar.classList.toggle('is-flipped', Boolean(state.flipped));
    dom.evalBarFill.style.height = `${whitePct.toFixed(1)}%`;

    let label = '0.0';
    let tooltip = t('evalEqual');
    const whiteAhead = scoreType === 'mate' ? scoreValue > 0 : scoreValue >= 0;

    if (scoreType === 'mate') {
      const n = Math.max(1, Math.abs(Math.round(scoreValue)));
      label = `M${n}`;
      tooltip = whiteAhead ? t('evalWhiteMate', { n }) : t('evalBlackMate', { n });
    } else if (Math.abs(scoreValue) < 15) {
      label = '0.0';
      tooltip = t('evalEqual');
    } else {
      const pawns = Math.abs(scoreValue) / 100;
      const scoreStr = pawns >= 10 ? pawns.toFixed(0) : pawns.toFixed(1);
      label = scoreStr;
      tooltip = whiteAhead ? t('evalWhiteAdv', { score: scoreStr }) : t('evalBlackAdv', { score: scoreStr });
    }

    dom.evalBar.setAttribute('aria-valuenow', String(Math.round((whitePct - 50) * 2)));
    dom.evalBar.title = tooltip;

    const showOnTop = state.flipped ? whiteAhead : !whiteAhead;
    const textCls = whiteAhead ? 'is-dark-text' : 'is-light-text';
    if (dom.evalBarLabelTop && dom.evalBarLabelBottom) {
      dom.evalBarLabelTop.classList.remove('is-dark-text', 'is-light-text');
      dom.evalBarLabelBottom.classList.remove('is-dark-text', 'is-light-text');
      if (showOnTop) {
        dom.evalBarLabelTop.textContent = label;
        dom.evalBarLabelTop.classList.add(textCls);
        dom.evalBarLabelBottom.textContent = '';
      } else {
        dom.evalBarLabelBottom.textContent = label;
        dom.evalBarLabelBottom.classList.add(textCls);
        dom.evalBarLabelTop.textContent = '';
      }
    }
  }

  function isReviewingHistory() {
    return (
      typeof state.reviewPly === 'number' &&
      state.reviewPly >= 0 &&
      state.reviewPly < state.engine.history.length
    );
  }

  function getDisplayedEngine() {
    if (!isReviewingHistory()) return state.engine;
    const ply = state.reviewPly;
    const hist = state.engine.history;
    const lastRec = hist.length > 0 ? hist[hist.length - 1] : null;
    const startFen = state.engine.initialFen || ChessEngine.INITIAL_FEN;
    const sig = `${startFen}|${hist.length}|${ply}|${lastRec ? `${lastRec.from.row},${lastRec.from.col}-${lastRec.to.row},${lastRec.to.col}` : ''}`;
    if (state.reviewCache.sig === sig && state.reviewCache.engine) {
      return state.reviewCache.engine;
    }
    const replay = new ChessEngine(startFen);
    for (let i = 0; i < ply && i < hist.length; i++) {
      const m = hist[i];
      replay.makeMove(m.from.row, m.from.col, m.to.row, m.to.col, m.promotion || null);
    }
    state.reviewCache = { sig, engine: replay };
    return replay;
  }

  function stopReplayAutoPlay() {
    if (state.replayPlayTimer) {
      clearInterval(state.replayPlayTimer);
      state.replayPlayTimer = null;
      renderHistory();
    }
  }

  function toggleReplayAutoPlay() {
    const total = state.engine.history.length;
    if (total === 0) return;
    if (state.replayPlayTimer) {
      stopReplayAutoPlay();
      return;
    }
    if (!isReviewingHistory()) {
      setReviewPly(0);
    }
    state.replayPlayTimer = setInterval(() => {
      const len = state.engine.history.length;
      if (len === 0) {
        stopReplayAutoPlay();
        return;
      }
      const next = isReviewingHistory() ? state.reviewPly + 1 : len;
      if (next >= len) {
        stopReplayAutoPlay();
        setReviewPly(null);
        const lastRec = state.engine.history[len - 1];
        if (lastRec) {
          if (lastRec.givesCheckmate) ChessSound.playWin();
          else if (lastRec.givesCheck) ChessSound.playCheck();
          else if (lastRec.captured) ChessSound.playCapture();
          else ChessSound.playMove();
        }
        return;
      }
      const rec = state.engine.history[next - 1];
      if (rec) {
        if (rec.givesCheck) ChessSound.playCheck();
        else if (rec.captured) ChessSound.playCapture();
        else ChessSound.playMove();
      }
      setReviewPly(next);
    }, 1050);
    renderHistory();
  }

  function branchFromCurrentReplay() {
    if (!isReviewingHistory() || state.mode === 'lan' || isPuzzleActive()) return;
    const targetPly = state.reviewPly;
    openConfirmModal(
      t('pgnBranchConfirmTitle'),
      t('pgnBranchConfirmMsg', { ply: targetPly }),
      () => {
        stopReplayAutoPlay();
        cancelAI();
        const startFen = state.engine.initialFen || ChessEngine.INITIAL_FEN;
        const kept = state.engine.history.slice(0, targetPly).map((m) => ({
          fr: m.from.row,
          fc: m.from.col,
          tr: m.to.row,
          tc: m.to.col,
          p: m.promotion || null,
        }));
        state.engine = new ChessEngine(startFen);
        for (let i = 0; i < kept.length; i++) {
          const m = kept[i];
          state.engine.makeMove(m.fr, m.fc, m.tr, m.tc, m.p);
        }
        state.reviewPly = null;
        state.gameOverShown = false;
        state.gameEndedAt = null;
        state.eloSfToken++;
        state.autoSavedGameSig = '';
        state.selected = null;
        state.legalTargets = [];
        state.hintMove = null;
        clearCoachEval();
        if (state.engine.history.length > 0) syncCurrentSelfGameRecord();
        saveGameState();
        renderAll();
        showToast(t('pgnBranchDone', { ply: targetPly }), 'ok');
        maybeTriggerAI();
        preAnalyzeForCoach();
      }
    );
  }

  function setReviewPly(rawPly) {
    const total = state.engine.history.length;
    if (total === 0 || rawPly === null || rawPly >= total) {
      state.reviewPly = null;
    } else {
      state.reviewPly = Math.max(0, Math.min(total - 1, Math.floor(rawPly)));
      state.selected = null;
      state.legalTargets = [];
      state.teachSafetyMap = null;
    }
    renderBoard();
    renderEvalBar();
    renderStatusCard();
    renderHistory();
    renderControls();
  }

  function isHumanTurn() {
    if (isReviewingHistory()) return false;
    if (isPuzzleActive()) {
      const puz = getCurrentPuzzle();
      return Boolean(
        puz &&
          state.puzzle.status === 'playing' &&
          !state.pendingPromotion &&
          state.engine.turn === puz.playerColor
      );
    }
    const status = state.engine.getGameStatus();
    if (status.isOver) return false;
    if (state.pendingPromotion) return false;
    if (state.mode === 'pvp') return true;
    if (state.mode === 'lan') {
      return (
        lanIsReady() &&
        state.engine.turn === state.lan.myColor &&
        !state.lan.pendingOut &&
        !state.lan.pendingIn
      );
    }
    return state.engine.turn === state.humanColor && !state.aiThinking;
  }

  function formatClock(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function resetClocks(minutes) {
    stopClockLoop();
    state.timeMinutes = minutes;
    const ms = minutes * 60 * 1000;
    state.remainingMs = { w: ms, b: ms };
  }

  function stopClockLoop() {
    if (state.clockInterval) {
      clearInterval(state.clockInterval);
      state.clockInterval = null;
    }
  }

  function ensureClockRunning() {
    if (state.timeMinutes <= 0) {
      stopClockLoop();
      return;
    }
    if (state.mode === 'lan' && !lanIsReady()) {
      stopClockLoop();
      return;
    }
    const status = state.engine.getGameStatus();
    if (status.isOver || state.engine.history.length === 0) {
      stopClockLoop();
      return;
    }
    if (state.clockInterval) return;

    state.lastClockTick = Date.now();
    state.clockInterval = setInterval(() => {
      if (state.pendingPromotion) {
        state.lastClockTick = Date.now();
        return;
      }
      const now = Date.now();
      const dt = now - state.lastClockTick;
      state.lastClockTick = now;

      const active = state.engine.turn;
      state.remainingMs[active] = Math.max(0, state.remainingMs[active] - dt);
      updateClockDisplays();

      if (state.remainingMs[active] <= 0) {
        // 联机时对方的超时以对方设备为准，本地稍等片刻再判定，避免网络延迟误判
        if (state.mode === 'lan' && active !== state.lan.myColor) {
          state.lan.overdueMs += dt;
          if (state.lan.overdueMs < 2500) return;
        }
        stopClockLoop();
        cancelAI();
        state.engine.declareTimeout(active);
        state.gameOverShown = true;
        if (state.mode === 'lan') lanSend({ t: 'timeout', color: active });
        ChessSound.playWin();
        saveGameState();
        renderAll();
        showGameOverModal();
      }
    }, 200);
  }

  function updateClockDisplays() {
    const topColor = state.flipped ? 'w' : 'b';
    const bottomColor = state.flipped ? 'b' : 'w';

    if (state.timeMinutes <= 0) {
      dom.clockTop.classList.add('hidden');
      dom.clockBottom.classList.add('hidden');
      return;
    }
    dom.clockTop.classList.remove('hidden');
    dom.clockBottom.classList.remove('hidden');

    dom.clockTop.textContent = formatClock(state.remainingMs[topColor]);
    dom.clockBottom.textContent = formatClock(state.remainingMs[bottomColor]);

    dom.clockTop.classList.toggle('low-time', state.remainingMs[topColor] <= 30000);
    dom.clockBottom.classList.toggle('low-time', state.remainingMs[bottomColor] <= 30000);
  }

  function warmUpStockfishIfNeeded() {
    if (
      (state.mode === 'ai' || state.mode === 'teach') &&
      typeof ChessStockfish !== 'undefined' &&
      typeof ChessStockfish.init === 'function'
    ) {
      ChessStockfish.init().then((ok) => {
        if (ok) preAnalyzeForCoach();
      });
    }
  }

  function cancelAI() {
    state.aiRequestToken++;
    state.aiThinking = false;
    if (typeof ChessStockfish !== 'undefined' && typeof ChessStockfish.cancelActiveSearch === 'function') {
      ChessStockfish.cancelActiveSearch();
    }
  }

  // =========================================================
  // 渲染棋盘与界面
  // =========================================================
  function createPieceElement(piece) {
    const wrap = document.createElement('div');
    wrap.className = 'piece-wrap';
    wrap.innerHTML = ChessPieces.buildPieceSVG(piece.color, piece.type);

    const tag = document.createElement('span');
    tag.className = `piece-zh-tag tag-${piece.color}`;
    tag.textContent = ChessI18n.getPieceInfo(piece.type).short;
    wrap.appendChild(tag);
    return wrap;
  }

  function renderBoardArrows() {
    const svg = dom.boardArrowsLayer;
    if (!svg) return;
    if (isReviewingHistory()) {
      svg.innerHTML = '';
      return;
    }

    const arrows = [];
    const squares = [];
    if (state.coachEnabled && state.coachVisuals) {
      if (Array.isArray(state.coachVisuals.arrows)) {
        state.coachVisuals.arrows.forEach((a) => arrows.push(a));
      }
      if (Array.isArray(state.coachVisuals.squares)) {
        state.coachVisuals.squares.forEach((s) => squares.push(s));
      }
    }
    // Also draw a crisp green guide arrow for the active Hint move
    if (state.hintMove && state.hintMove.from && state.hintMove.to) {
      const dup = arrows.some(
        (a) =>
          a.from.row === state.hintMove.from.row &&
          a.from.col === state.hintMove.from.col &&
          a.to.row === state.hintMove.to.row &&
          a.to.col === state.hintMove.to.col
      );
      if (!dup) {
        arrows.unshift({ from: state.hintMove.from, to: state.hintMove.to, tone: 'good' });
      }
    }

    if (arrows.length === 0 && squares.length === 0) {
      svg.innerHTML = '';
      return;
    }

    const toCenter = (r, c) => {
      const vr = state.flipped ? 7 - r : r;
      const vc = state.flipped ? 7 - c : c;
      return { x: vc * 100 + 50, y: vr * 100 + 50 };
    };

    const parts = [];
    squares.forEach((sq) => {
      const vr = state.flipped ? 7 - sq.row : sq.row;
      const vc = state.flipped ? 7 - sq.col : sq.col;
      const stroke = sq.tone === 'danger' ? '#e04238' : '#e09a1e';
      parts.push(
        `<rect class="coach-sq-ring" x="${vc * 100 + 8}" y="${vr * 100 + 8}" width="84" height="84" rx="14" stroke="${stroke}"/>`
      );
    });

    arrows.slice(0, 2).forEach((arr, idx) => {
      const p1 = toCenter(arr.from.row, arr.from.col);
      const p2 = toCenter(arr.to.row, arr.to.col);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      if (len < 10) return;
      const ux = dx / len;
      const uy = dy / len;
      const startX = p1.x + ux * 16;
      const startY = p1.y + uy * 16;
      const tipX = p2.x - ux * 10;
      const tipY = p2.y - uy * 10;
      const lineEndX = tipX - ux * 22;
      const lineEndY = tipY - uy * 22;
      const perpX = -uy;
      const perpY = ux;
      const wing = 19;
      const b1x = lineEndX + perpX * wing;
      const b1y = lineEndY + perpY * wing;
      const b2x = lineEndX - perpX * wing;
      const b2y = lineEndY - perpY * wing;
      const color =
        arr.tone === 'danger'
          ? '#e04238'
          : idx === 0
            ? '#1d9a5a'
            : '#e09a1e';

      parts.push(
        `<line class="coach-arrow-line" x1="${startX.toFixed(1)}" y1="${startY.toFixed(1)}" x2="${lineEndX.toFixed(1)}" y2="${lineEndY.toFixed(1)}" stroke="${color}" stroke-width="15"/>`,
        `<polygon class="coach-arrow-head" points="${tipX.toFixed(1)},${tipY.toFixed(1)} ${b1x.toFixed(1)},${b1y.toFixed(1)} ${b2x.toFixed(1)},${b2y.toFixed(1)}" fill="${color}"/>`
      );
    });

    svg.innerHTML = parts.join('');
  }

  function renderBoard() {
    const reviewing = isReviewingHistory();
    const engine = getDisplayedEngine();
    const lastMove = engine.history.length > 0 ? engine.history[engine.history.length - 1] : null;
    const inCheck = engine.isInCheck(engine.turn);
    const kingInCheckPos = inCheck ? engine.findKing(engine.turn) : null;
    const canInteract = !reviewing && isHumanTurn();

    // Index legal target squares for quick lookup
    const targetMap = new Map();
    for (let i = 0; i < state.legalTargets.length; i++) {
      const m = state.legalTargets[i];
      const key = `${m.to.row},${m.to.col}`;
      if (!targetMap.has(key)) targetMap.set(key, m);
    }

    const frag = document.createDocumentFragment();
    const rowOrder = state.flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    const colOrder = state.flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

    for (let vr = 0; vr < 8; vr++) {
      const r = rowOrder[vr];
      for (let vc = 0; vc < 8; vc++) {
        const c = colOrder[vc];
        const sq = document.createElement('div');
        const isLight = (r + c) % 2 === 0;
        sq.className = `square ${isLight ? 'light' : 'dark'}`;
        sq.dataset.row = String(r);
        sq.dataset.col = String(c);
        sq.setAttribute('role', 'gridcell');

        // Edge coordinates (left edge = rank, bottom edge = file)
        if (vc === 0) {
          const rankEl = document.createElement('span');
          rankEl.className = 'coord-rank';
          rankEl.textContent = String(8 - r);
          sq.appendChild(rankEl);
        }
        if (vr === 7) {
          const fileEl = document.createElement('span');
          fileEl.className = 'coord-file';
          fileEl.textContent = ChessEngine.FILES[c];
          sq.appendChild(fileEl);
        }

        // Highlights
        if (
          lastMove &&
          ((lastMove.from.row === r && lastMove.from.col === c) ||
            (lastMove.to.row === r && lastMove.to.col === c))
        ) {
          sq.classList.add('last-move');
        }

        if (!reviewing && state.selected && state.selected.row === r && state.selected.col === c) {
          sq.classList.add('selected');
        }

        if (!reviewing && state.hintMove) {
          if (state.hintMove.from.row === r && state.hintMove.from.col === c) {
            sq.classList.add('hint-from');
          } else if (state.hintMove.to.row === r && state.hintMove.to.col === c) {
            sq.classList.add('hint-to');
          }
        }

        if (kingInCheckPos && kingInCheckPos.row === r && kingInCheckPos.col === c) {
          sq.classList.add('in-check');
        }

        // Piece
        const piece = engine.getPiece(r, c);
        if (piece) {
          sq.appendChild(createPieceElement(piece));
          if (canInteract && piece.color === engine.turn) {
            sq.classList.add('movable');
          }
          // 虚拟助教：在我方最新落子的棋子右上角展示大号搞笑图标徽章
          if (
            !reviewing &&
            state.coachEnabled &&
            state.coachEval &&
            state.coachEval.showBoardBadge !== false &&
            state.coachEval.to &&
            state.coachEval.to.row === r &&
            state.coachEval.to.col === c &&
            piece.color === state.coachEval.color
          ) {
            const formatted = ChessI18n.formatCoachEval(
              state.coachEval,
              getDisplayName(state.coachEval.color)
            );
            if (formatted) {
              const coachBadge = document.createElement('span');
              coachBadge.className = `piece-coach-badge tier-${formatted.tier}`;
              coachBadge.textContent = formatted.icon;
              coachBadge.title = `${formatted.badge} · ${formatted.comment}`;
              coachBadge.setAttribute('aria-label', formatted.badge);
              sq.appendChild(coachBadge);
            }
          }
        }

        // Legal target indicators (+ 教学模式好走法绿格 / 危险红格 ⚠️)
        const targetMove = targetMap.get(`${r},${c}`);
        if (targetMove) {
          sq.classList.add('legal-target');
          const safetyInfo =
            state.mode === 'teach' && state.teachSafetyMap
              ? state.teachSafetyMap.get(`${r},${c}`)
              : null;
          if (safetyInfo && safetyInfo.level === 'danger') {
            sq.classList.add('teach-danger');
            sq.title = t('teachSquareDangerTitle');
          } else if (safetyInfo && safetyInfo.level === 'good') {
            sq.classList.add('teach-good');
            sq.title = t('teachSquareGoodTitle');
          }

          if (targetMove.isCastle) {
            const badge = document.createElement('div');
            badge.className = 'castle-badge';
            badge.textContent = t('castleBadge');
            sq.appendChild(badge);
          } else if (targetMove.captured) {
            const ring = document.createElement('div');
            ring.className = 'capture-ring';
            sq.appendChild(ring);
          } else {
            const dot = document.createElement('div');
            dot.className = 'move-dot';
            sq.appendChild(dot);
          }

          if (safetyInfo && (safetyInfo.level === 'danger' || safetyInfo.level === 'good')) {
            const mark = document.createElement('span');
            mark.className = `teach-sq-mark mark-${safetyInfo.level}`;
            mark.textContent = safetyInfo.level === 'danger' ? '⚠️' : '★';
            mark.setAttribute('aria-hidden', 'true');
            sq.appendChild(mark);
          }
        }

        frag.appendChild(sq);
      }
    }

    dom.boardGrid.innerHTML = '';
    dom.boardGrid.appendChild(frag);
    renderBoardArrows();
  }

  function calcInputWidthCss(text) {
    let units = 0;
    for (const ch of text) {
      units += /[\u3040-\u30ff\u3400-\u9fff\uff00-\uffef]/.test(ch) ? 1.06 : 0.64;
    }
    const em = Math.min(16, Math.max(3.4, units + 0.95));
    return `${em.toFixed(2)}em`;
  }

  function renderPlayerBars() {
    const topColor = state.flipped ? 'w' : 'b';
    const bottomColor = state.flipped ? 'b' : 'w';
    const status = state.engine.getGameStatus();
    const { capturedByWhite, capturedByBlack, whiteAdvantage, blackAdvantage } =
      state.engine.getCapturedAndMaterial();

    function fillSlot(slotColor, refs) {
      const isTurn =
        !status.isOver &&
        state.engine.turn === slotColor &&
        (state.mode !== 'lan' || lanIsReady());
      const isAI = (state.mode === 'ai' || state.mode === 'teach') && slotColor !== state.humanColor;

      refs.bar.classList.toggle('active-turn', isTurn);
      refs.avatar.innerHTML = ChessPieces.buildPieceSVG(slotColor, 'k');
      refs.sideBadge.textContent = ChessI18n.sideName(slotColor);

      const displayName = getDisplayName(slotColor);
      if (document.activeElement !== refs.name) {
        refs.name.value = displayName;
      }
      refs.name.style.width = calcInputWidthCss(refs.name.value || displayName);
      const isRemote = state.mode === 'lan' && slotColor !== state.lan.myColor;
      refs.name.disabled = isAI || isRemote;
      refs.name.dataset.color = slotColor;

      if (isAI && state.aiThinking) refs.turnPill.textContent = t('turnAiThinking');
      else if (isRemote) refs.turnPill.textContent = t('turnPeerThinking');
      else refs.turnPill.textContent = state.mode === 'lan' ? t('turnYours') : t('turnNow');

      const capturedList = slotColor === 'w' ? capturedByWhite : capturedByBlack;
      const capturedPieceColor = slotColor === 'w' ? 'b' : 'w';
      const advantage = slotColor === 'w' ? whiteAdvantage : blackAdvantage;

      if (capturedList.length === 0) {
        refs.captured.innerHTML = `<span class="captured-placeholder">${t('capturedNone')}</span>`;
      } else {
        let html = '';
        for (let i = 0; i < capturedList.length; i++) {
          html += `<span class="captured-mini" title="${ChessI18n.getPieceInfo(capturedList[i]).full}">${ChessPieces.buildPieceSVG(capturedPieceColor, capturedList[i])}</span>`;
        }
        if (advantage > 0) {
          html += `<span class="material-adv">+${advantage}</span>`;
        }
        refs.captured.innerHTML = html;
      }
    }

    fillSlot(topColor, {
      bar: dom.barTop,
      avatar: dom.avatarTop,
      name: dom.nameTop,
      sideBadge: dom.sideBadgeTop,
      turnPill: dom.turnPillTop,
      captured: dom.capturedTop,
    });

    fillSlot(bottomColor, {
      bar: dom.barBottom,
      avatar: dom.avatarBottom,
      name: dom.nameBottom,
      sideBadge: dom.sideBadgeBottom,
      turnPill: dom.turnPillBottom,
      captured: dom.capturedBottom,
    });

    updateClockDisplays();
  }

  function renderStatusCard() {
    const status = state.engine.getGameStatus();
    const turnColor = state.engine.turn;
    const turnName = getDisplayName(turnColor);
    const sideText = ChessI18n.sideName(turnColor);

    const completedRounds = Math.ceil(state.engine.history.length / 2);
    dom.roundCounter.textContent = status.isOver
      ? t('roundTotal', { n: completedRounds })
      : t('roundNum', { n: state.engine.fullMoveNumber });
    dom.statusCard.classList.remove('is-check', 'is-over');

    if (isReviewingHistory()) {
      dom.statusTitle.textContent = t('replayViewingPill', { n: state.reviewPly });
      dom.statusTip.textContent = t('replayStatusTip', {
        n: state.reviewPly,
        total: state.engine.history.length,
      });
      return;
    }

    if (status.isOver) {
      dom.statusCard.classList.add('is-over');
      if (status.winner) {
        dom.statusTitle.textContent = t('statusWinnerTitle', { name: getDisplayName(status.winner) });
      } else {
        dom.statusTitle.textContent = t('statusDrawTitle');
      }
      dom.statusTip.textContent = ChessI18n.formatGameReason(status);
      return;
    }

    if (state.mode === 'lan' && !lanIsReady()) {
      const ph = state.lan.phase;
      if (ph === 'connected') {
        dom.statusTitle.textContent = t('lanStatusSyncTitle');
        dom.statusTip.textContent = t('lanStatusSyncTip');
      } else if (ph === 'reconnecting') {
        const roomLabel = state.lan.roomCode ? ` ${ChessLAN.formatRoomCode(state.lan.roomCode)}` : '';
        dom.statusTitle.textContent = t('lanStatusWaitTitle', { code: roomLabel });
        dom.statusTip.textContent =
          navigator.onLine === false
            ? t('lanStatusOfflineTip')
            : t('lanStatusGuardTip', { code: roomLabel });
      } else if (ph === 'disconnected') {
        dom.statusTitle.textContent = t('lanStatusDiscTitle');
        dom.statusTip.textContent = t('lanStatusDiscTip');
      } else if (ph === 'hosting' || ph === 'joining') {
        const formatted = state.lan.roomCode ? ChessLAN.formatRoomCode(state.lan.roomCode) : '';
        dom.statusTitle.textContent =
          state.lan.method === 'room' && formatted
            ? t('lanStatusHostingRoomTitle', { code: formatted })
            : t('lanStatusConnectingTitle');
        dom.statusTip.textContent =
          state.lan.method === 'room'
            ? ph === 'hosting'
              ? t('lanStatusHostingRoomTip', { code: formatted })
              : t('lanStatusJoiningRoomTip', { code: formatted })
            : t('lanStatusManualTip');
      } else {
        dom.statusTitle.textContent = t('lanStatusIdleTitle');
        dom.statusTip.textContent = t('lanStatusIdleTip');
      }
      return;
    }

    if (state.aiThinking) {
      dom.statusTitle.textContent = t('statusAiThinking', { name: turnName });
      dom.statusTip.textContent = t('statusAiThinkingTip');
      return;
    }

    if (status.status === 'check') {
      dom.statusCard.classList.add('is-check');
      dom.statusTitle.textContent = t('statusCheckTitle', { name: turnName });
      if (state.hintMove) {
        dom.statusTip.textContent = state.hintMove.info
          ? ChessI18n.formatHint(state.hintMove.info)
          : state.hintMove.text || '';
      } else {
        dom.statusTip.textContent = t('statusCheckTip', { side: sideText });
      }
      return;
    }

    dom.statusTitle.textContent = t('statusTurn', { name: turnName });

    if (state.mode === 'lan') {
      if (state.lan.pendingOut) {
        dom.statusTip.textContent = t('statusPendingSent', { ask: getLanReqText(state.lan.pendingOut).ask });
        return;
      }
      if (turnColor !== state.lan.myColor) {
        const last = state.engine.history[state.engine.history.length - 1];
        dom.statusTip.textContent = last
          ? t('statusYouMovedWaiting', { move: ChessI18n.formatMove(last) })
          : t('statusWaitingPeerMove');
        return;
      }
    }

    if (state.hintMove) {
      dom.statusTip.textContent = state.hintMove.info
        ? ChessI18n.formatHint(state.hintMove.info)
        : state.hintMove.text || '';
    } else if (state.selected) {
      const p = state.engine.getPiece(state.selected.row, state.selected.col);
      if (p) {
        const info = ChessI18n.getPieceInfo(p.type);
        dom.statusTip.textContent = t('statusSelectedPiece', { piece: info.full, tip: info.tip });
        return;
      }
    } else if (state.engine.history.length === 0) {
      dom.statusTip.textContent = t('statusStartTip');
    } else {
      const last = state.engine.history[state.engine.history.length - 1];
      const lastActor = getDisplayName(last.color);
      dom.statusTip.textContent = t('statusLastMove', { name: lastActor, move: ChessI18n.formatMove(last) });
    }
  }

  let lastHistorySignature = '';

  function scrollHistoryToBottom() {
    const box = dom.moveHistory;
    if (!box) return;
    requestAnimationFrame(() => {
      if (typeof box.scrollTo === 'function') {
        box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
      } else {
        box.scrollTop = box.scrollHeight;
      }
    });
  }

  function renderHistory() {
    const history = state.engine.history;
    const total = history.length;
    const reviewing = isReviewingHistory();
    const activePly = reviewing ? state.reviewPly : total;
    const last = total > 0 ? history[total - 1] : null;
    const sig = `${state.lang}|${total}|${reviewing ? state.reviewPly : 'live'}|${
      last ? `${last.from.row},${last.from.col}-${last.to.row},${last.to.col}-${last.promotion || ''}` : 'empty'
    }`;
    const changed = sig !== lastHistorySignature;
    const prevCount = lastHistorySignature ? parseInt(lastHistorySignature.split('|')[1], 10) : 0;

    const hasCustomStart =
      Boolean(state.engine.initialFen) && state.engine.initialFen !== ChessEngine.INITIAL_FEN;
    const savedCount = state.pgn.records.length;
    const origin = isPuzzleActive() ? 'self' : state.gameOrigin || 'self';
    const isSelf = isSelfOrigin(origin);

    dom.moveCountBadge.textContent = t('moveCount', { n: total });
    if (dom.gameOriginPill) {
      dom.gameOriginPill.textContent = t(getOriginShortKey(origin));
      dom.gameOriginPill.classList.toggle('is-self', isSelf);
      dom.gameOriginPill.classList.toggle('is-external', !isSelf);
    }
    if (dom.pgnSavedBadge) {
      dom.pgnSavedBadge.textContent = String(savedCount);
      dom.pgnSavedBadge.classList.toggle('hidden', savedCount === 0);
    }
    if (dom.pgnTabRecordsCount) {
      dom.pgnTabRecordsCount.textContent = String(savedCount);
    }
    if (dom.btnHistorySave) {
      dom.btnHistorySave.disabled = total === 0 && !hasCustomStart;
    }
    if (dom.btnCopyPgn) {
      dom.btnCopyPgn.disabled = total === 0 && !hasCustomStart;
    }
    if (dom.pgnActiveBanner && dom.pgnActiveTitle) {
      const liveElo = !isPuzzleActive() && total >= 2 ? computeLiveGameElo() : null;
      const hasElo = Boolean(liveElo && !liveElo.needsMoreMoves && liveElo.white && liveElo.black);
      const showBanner = !isPuzzleActive() && (Boolean(state.pgn.activeTitle) || hasElo);
      dom.pgnActiveBanner.classList.toggle('hidden', !showBanner);
      dom.pgnActiveBanner.classList.toggle('is-external', !isSelf);
      if (showBanner) {
        dom.pgnActiveTitle.textContent = state.pgn.activeTitle
          ? t('pgnActiveLoaded', { title: state.pgn.activeTitle })
          : t('pgnLiveEloLabel');
        if (dom.historyEloPill) {
          dom.historyEloPill.classList.toggle('hidden', !hasElo);
          if (hasElo) {
            const isSf = liveElo.source === 'stockfish';
            dom.historyEloPill.textContent = `${isSf ? '⚡ ' : ''}♔ ${liveElo.white.elo} · ♚ ${liveElo.black.elo}`;
            dom.historyEloPill.title = t(isSf ? 'eloSourceSf' : 'eloSourceFast');
          }
        }
        if (dom.btnPgnActiveEdit) {
          dom.btnPgnActiveEdit.classList.toggle('hidden', !state.pgn.activeTitle);
        }
      }
    }
    if (dom.historyReplayBar) dom.historyReplayBar.classList.toggle('hidden', total === 0);
    if (total > 0) {
      const isPlaying = Boolean(state.replayPlayTimer);
      if (dom.btnReplayStart) dom.btnReplayStart.disabled = activePly <= 0;
      if (dom.btnReplayPrev) dom.btnReplayPrev.disabled = activePly <= 0;
      if (dom.btnReplayPlay) {
        dom.btnReplayPlay.textContent = isPlaying ? '⏸' : '▶';
        dom.btnReplayPlay.classList.toggle('is-playing', isPlaying);
        const playLabel = isPlaying ? t('replayPauseAria') : t('replayPlayAria');
        dom.btnReplayPlay.setAttribute('aria-label', playLabel);
        dom.btnReplayPlay.title = playLabel;
      }
      if (dom.btnReplayNext) dom.btnReplayNext.disabled = !reviewing;
      if (dom.btnReplayLive) dom.btnReplayLive.disabled = !reviewing;
      if (dom.btnReplayBranch) {
        const canBranch = reviewing && state.mode !== 'lan' && !isPuzzleActive();
        dom.btnReplayBranch.classList.toggle('hidden', !canBranch);
      }
      if (dom.replayStatusPill) {
        dom.replayStatusPill.classList.toggle('hidden', !reviewing);
        if (reviewing) {
          dom.replayStatusPill.textContent = t('replayViewingPill', { n: state.reviewPly });
        }
      }
    }

    if (!changed) return;
    lastHistorySignature = sig;

    if (total === 0) {
      dom.moveHistory.innerHTML = `<div class="history-empty">${t('historyEmpty')}</div>`;
      return;
    }

    const frag = document.createDocumentFragment();
    for (let i = 0; i < total; i += 2) {
      const wMove = history[i];
      const bMove = history[i + 1] || null;
      const wText = ChessI18n.formatMove(wMove);
      const bText = bMove ? ChessI18n.formatMove(bMove) : '';
      const row = document.createElement('div');
      row.className = 'history-row';

      const num = document.createElement('span');
      num.className = 'history-num';
      num.textContent = `${wMove.moveNumber}.`;

      const wPly = i + 1;
      const wCell = document.createElement('span');
      wCell.className =
        'history-cell clickable' +
        (i === total - 1 ? ' latest' : '') +
        (reviewing && state.reviewPly === wPly ? ' reviewing' : '');
      wCell.dataset.ply = String(wPly);
      wCell.textContent = wText;
      wCell.title = `${ChessI18n.sideName('w')}: ${wText}`;

      const bCell = document.createElement('span');
      const bPly = i + 2;
      bCell.className =
        'history-cell' +
        (bMove ? ' clickable' : '') +
        (bMove && i + 1 === total - 1 ? ' latest' : '') +
        (bMove && reviewing && state.reviewPly === bPly ? ' reviewing' : '');
      if (bMove) {
        bCell.dataset.ply = String(bPly);
        bCell.title = `${ChessI18n.sideName('b')}: ${bText}`;
      }
      bCell.textContent = bText;

      row.appendChild(num);
      row.appendChild(wCell);
      row.appendChild(bCell);
      frag.appendChild(row);
    }

    dom.moveHistory.innerHTML = '';
    dom.moveHistory.appendChild(frag);
    if (!reviewing && (total !== prevCount || total > 0)) {
      scrollHistoryToBottom();
    }
  }

  let coach3D = null;
  let coachSpeechTimer = null;

  function stopCoachSpeech() {
    if (coachSpeechTimer) {
      clearTimeout(coachSpeechTimer);
      coachSpeechTimer = null;
    }
    if (coach3D) coach3D.stopVoice();
  }

  function speakCoachLine(text, tier, opts) {
    const options = opts || {};
    const withSfx = Boolean(options.withSfx);
    const interrupt = Boolean(options.interrupt);
    if (!state.coachEnabled || !text) return;

    const isBusy = Boolean(coach3D && coach3D.voice && coach3D.voice.busy);
    if (interrupt) {
      stopCoachSpeech();
    }

    if (
      withSfx &&
      (interrupt || !isBusy) &&
      state.soundEnabled &&
      typeof ChessSound !== 'undefined' &&
      ChessSound.playCoachSFX
    ) {
      ChessSound.playCoachSFX(tier || 'good');
    }

    if (!state.coachVoiceEnabled || !coach3D) return;
    coach3D.speak(text, { lang: state.lang, tier: tier || 'good', interrupt });
  }

  function getCoachSpokenPayload() {
    if (!state.coachEnabled) return null;
    if (state.coachCustomReply && state.coachCustomReply.text) {
      return { text: state.coachCustomReply.text, tier: state.coachCustomReply.tier || 'good' };
    }
    if (!state.coachEval) {
      return { text: t('coachIdle'), tier: 'idle' };
    }
    const ev = state.coachEval;
    if (ev.aiComment && ev.aiLang === state.lang) {
      return { text: ev.aiComment, tier: ev.tier || 'good' };
    }
    const formatted = ChessI18n.formatCoachEval(ev, getDisplayName(ev.color));
    if (!formatted) return null;
    return { text: formatted.comment, tier: formatted.tier };
  }

  function normalizeAiProvider(raw, modelHint, baseUrlHint) {
    const p = String(raw || '').trim().toLowerCase();
    if (p === 'deepseek' || p === 'openai') return p;
    if (/deepseek/i.test(String(modelHint || '')) || /deepseek\.com/i.test(String(baseUrlHint || ''))) {
      return 'deepseek';
    }
    return 'openai';
  }

  function sanitizeProviderEntry(raw) {
    const d = raw && typeof raw === 'object' ? raw : {};
    return {
      apiKey: typeof d.apiKey === 'string' ? d.apiKey.trim().slice(0, 256) : '',
      model: typeof d.model === 'string' ? d.model.trim().slice(0, 80) : '',
      baseUrl: typeof d.baseUrl === 'string' ? d.baseUrl.trim().slice(0, 240) : '',
      customInPrice:
        d.customInPrice !== undefined && d.customInPrice !== null && String(d.customInPrice).trim() !== ''
          ? String(d.customInPrice).trim().slice(0, 16)
          : '',
      customOutPrice:
        d.customOutPrice !== undefined && d.customOutPrice !== null && String(d.customOutPrice).trim() !== ''
          ? String(d.customOutPrice).trim().slice(0, 16)
          : '',
    };
  }

  function getProviderMeta(providerId) {
    return AI_PROVIDERS[normalizeAiProvider(providerId)] || AI_PROVIDERS.openai;
  }

  function syncActiveLocalAiPointer() {
    const prov = normalizeAiProvider(state.coachAiProvider);
    state.coachAiProvider = prov;
    const entry = sanitizeProviderEntry(state.coachAiProviders[prov]);
    state.coachAiProviders[prov] = entry;
    state.coachAiLocal = Object.assign({ provider: prov }, entry);
  }

  function loadLocalAiConfig() {
    state.coachAiProvider = DEFAULT_AI_PROVIDER;
    state.coachAiProviders = {
      openai: sanitizeProviderEntry({}),
      deepseek: sanitizeProviderEntry({}),
    };
    state.coachAiSessionOnly = false;
    try {
      let raw = null;
      let fromSession = false;
      try {
        raw = sessionStorage.getItem(STORAGE_AI_KEY);
        if (raw) fromSession = true;
      } catch (_) {}
      if (!raw) {
        raw = localStorage.getItem(STORAGE_AI_KEY);
      }
      if (raw) {
        const data = JSON.parse(raw);
        if (data && typeof data === 'object') {
          if (data.providers && typeof data.providers === 'object') {
            state.coachAiProviders.openai = sanitizeProviderEntry(data.providers.openai);
            state.coachAiProviders.deepseek = sanitizeProviderEntry(data.providers.deepseek);
            state.coachAiProvider = normalizeAiProvider(data.provider);
          } else {
            // Seamless migration from legacy single-provider config
            const legacyProv = normalizeAiProvider(data.provider, data.model, data.baseUrl);
            state.coachAiProviders[legacyProv] = sanitizeProviderEntry(data);
            state.coachAiProvider = legacyProv;
          }
          state.coachAiSessionOnly = fromSession;
        }
      }
    } catch (_) {}
    syncActiveLocalAiPointer();
    refreshCoachAiAvailability();
  }

  function saveLocalAiConfig(cfg, sessionOnly, allProvidersMap) {
    const prov = normalizeAiProvider(cfg && cfg.provider ? cfg.provider : state.coachAiProvider);
    if (allProvidersMap && typeof allProvidersMap === 'object') {
      state.coachAiProviders.openai = sanitizeProviderEntry(allProvidersMap.openai);
      state.coachAiProviders.deepseek = sanitizeProviderEntry(allProvidersMap.deepseek);
    }
    state.coachAiProviders[prov] = sanitizeProviderEntry(cfg);
    state.coachAiProvider = prov;
    syncActiveLocalAiPointer();
    state.coachAiSessionOnly = Boolean(sessionOnly);

    const hasEntryData = (e) => Boolean(e && (e.apiKey || e.model || e.baseUrl || e.customInPrice || e.customOutPrice));
    const hasAny = hasEntryData(state.coachAiProviders.openai) || hasEntryData(state.coachAiProviders.deepseek);
    try {
      localStorage.removeItem(STORAGE_AI_KEY);
    } catch (_) {}
    try {
      sessionStorage.removeItem(STORAGE_AI_KEY);
    } catch (_) {}
    if (hasAny) {
      try {
        const target = state.coachAiSessionOnly ? sessionStorage : localStorage;
        target.setItem(
          STORAGE_AI_KEY,
          JSON.stringify({
            provider: state.coachAiProvider,
            providers: state.coachAiProviders,
          })
        );
      } catch (_) {}
    }
    state.coachAiBackoffUntil = 0;
    refreshCoachAiAvailability();
  }

  function refreshCoachAiAvailability() {
    const activeProvMeta = getProviderMeta(state.coachAiProvider);
    if (state.coachAiLocal.apiKey) {
      state.coachAiStatus = 'enabled';
      state.coachAiModel = state.coachAiLocal.model || activeProvMeta.defaultModel;
    } else if (state.coachAiServerEnabled) {
      state.coachAiStatus = 'enabled';
      const srvMeta = getProviderMeta(state.coachAiServerProvider);
      state.coachAiModel = state.coachAiServerModel || srvMeta.defaultModel;
    } else {
      state.coachAiStatus = 'disabled';
      state.coachAiModel = '';
    }
    renderCoachAiBadge();
  }

  function isAiCoachAllowedInCurrentMode() {
    return state.mode === 'ai' || state.mode === 'teach';
  }

  function renderCoachAiBadge() {
    const allowed = isAiCoachAllowedInCurrentMode();
    const hasKey = state.coachAiStatus === 'enabled';
    if (dom.coachAiBadge) {
      const active = allowed && state.coachEnabled && hasKey;
      dom.coachAiBadge.classList.toggle('hidden', !active);
      if (active) {
        dom.coachAiBadge.textContent = t('coachAiBadge');
        dom.coachAiBadge.title = t('coachAiBadgeTitle', { model: state.coachAiModel || 'OpenAI' });
      }
    }
    if (dom.coachAskForm) {
      dom.coachAskForm.classList.toggle('hidden', !allowed || !state.coachEnabled);
    }
    const showQuick = allowed && state.coachEnabled;
    if (dom.coachQuickPrompts) {
      dom.coachQuickPrompts.classList.toggle('hidden', !showQuick);
    }
    if (dom.coachStageRow) {
      dom.coachStageRow.classList.toggle('is-solo', !showQuick);
    }
    if (dom.btnCoachAiSettings) {
      dom.btnCoachAiSettings.classList.toggle('has-key', hasKey);
    }
    renderCoachUsageBar(false);
  }

  function getActiveAiCustomPrices(modelId) {
    const id = String(modelId || '').trim();
    if (!id || findAiModelPreset(id)) return null;
    if (id.toLowerCase().includes('transcribe') || id.toLowerCase().includes('whisper')) return null;
    const cIn = parseFloat(state.coachAiLocal.customInPrice);
    const cOut = parseFloat(state.coachAiLocal.customOutPrice);
    if (Number.isFinite(cIn) && cIn >= 0 && Number.isFinite(cOut) && cOut >= 0 && (cIn > 0 || cOut > 0)) {
      return { inputPer1M: cIn, outputPer1M: cOut };
    }
    return null;
  }

  function recordGameAiUsage(modelId, usage) {
    if (typeof ChessCoach === 'undefined' || typeof ChessCoach.recordAiUsageCall !== 'function') return;
    const resolvedModel = String(modelId || state.coachAiModel || DEFAULT_AI_MODEL).trim() || DEFAULT_AI_MODEL;
    state.gameAiUsage = ChessCoach.recordAiUsageCall(
      state.gameAiUsage,
      resolvedModel,
      usage || {},
      getActiveAiCustomPrices(resolvedModel)
    );
    renderCoachUsageBar(true);
    saveGameState();
    if (state.engine.history.length > 0 && !isPuzzleActive()) {
      syncCurrentSelfGameRecord();
    }
    if (dom.gameoverModal && !dom.gameoverModal.classList.contains('hidden')) {
      renderGameOverAiUsage();
    }
    if (dom.pgnModal && !dom.pgnModal.classList.contains('hidden') && state.pgn.tab === 'records') {
      renderPgnRecordsList();
    }
  }

  function renderCoachUsageBar(justUpdated) {
    if (!dom.coachUsageWrap || !dom.coachUsageBar || typeof ChessCoach === 'undefined') return;
    const u = state.gameAiUsage || ChessCoach.createEmptyAiUsage();
    const hasUsage = u.calls > 0 || u.totalTokens > 0;
    const showBar =
      state.coachEnabled &&
      ((isAiCoachAllowedInCurrentMode() && state.coachAiStatus === 'enabled') || hasUsage);
    dom.coachUsageWrap.classList.toggle('hidden', !showBar);
    if (!showBar) return;

    const activeModel =
      u.primaryModel ||
      state.coachAiModel ||
      state.coachAiLocal.model ||
      getProviderMeta(state.coachAiProvider).defaultModel;
    const isDs = /deepseek/i.test(activeModel) || (!u.primaryModel && state.coachAiProvider === 'deepseek');
    if (dom.coachUsageModel) {
      dom.coachUsageModel.textContent = `${isDs ? '🐋' : '🤖'} ${activeModel}`;
      dom.coachUsageModel.title = activeModel;
    }
    if (dom.coachUsageTokens) {
      dom.coachUsageTokens.textContent = `🪙 ${t('aiUsageTokensShort', {
        n: ChessCoach.formatTokenCount(u.totalTokens),
      })}`;
    }
    if (dom.coachUsageCost) {
      dom.coachUsageCost.textContent = `💵 ${ChessCoach.formatUsdCost(u.costUsd)}`;
    }

    dom.coachUsageBar.setAttribute('aria-expanded', state.coachUsageExpanded ? 'true' : 'false');
    if (justUpdated) {
      dom.coachUsageBar.classList.remove('is-updated');
      void dom.coachUsageBar.offsetWidth;
      dom.coachUsageBar.classList.add('is-updated');
      if (state.coachUsagePulseTimer) clearTimeout(state.coachUsagePulseTimer);
      state.coachUsagePulseTimer = setTimeout(() => {
        state.coachUsagePulseTimer = null;
        if (dom.coachUsageBar) dom.coachUsageBar.classList.remove('is-updated');
      }, 950);
    }

    if (dom.coachUsageDetails) {
      dom.coachUsageDetails.classList.toggle('hidden', !state.coachUsageExpanded);
      if (state.coachUsageExpanded) {
        const modelKeys = Object.keys(u.models || {});
        if (modelKeys.length === 0) {
          const previewRate = ChessCoach.resolveModelPricing(activeModel, getActiveAiCustomPrices(activeModel));
          dom.coachUsageDetails.innerHTML = `
            <div class="coach-usage-detail-head">
              <span>${escapeHtml(t('aiUsageDetailTitle'))}</span>
              <span class="coach-usage-detail-usd">$0.00 USD</span>
            </div>
            <div class="coach-usage-detail-row">
              <div class="coach-usage-detail-top">
                <span class="coach-usage-detail-model">${escapeHtml(activeModel)}</span>
                <span class="coach-usage-detail-rate">${escapeHtml(ChessCoach.formatModelUnitPrice(previewRate))}</span>
              </div>
              <p class="coach-usage-detail-note">${escapeHtml(t('aiUsageZeroHint'))}</p>
            </div>`;
        } else {
          const rowsHtml = modelKeys
            .map((mk) => {
              const m = u.models[mk];
              const rateStr = ChessCoach.formatModelUnitPrice(m);
              const splitStr = t('aiUsageTokenSplit', {
                input: ChessCoach.formatTokenCount(m.inputTokens),
                output: ChessCoach.formatTokenCount(m.outputTokens),
                total: ChessCoach.formatTokenCount(m.totalTokens),
              });
              const cachedStr =
                m.cachedTokens > 0
                  ? ` · ${t('aiUsageCachedNote', { cached: ChessCoach.formatTokenCount(m.cachedTokens) })}`
                  : '';
              return `
                <div class="coach-usage-detail-row">
                  <div class="coach-usage-detail-top">
                    <span class="coach-usage-detail-model">${escapeHtml(m.model || mk)}</span>
                    <span class="coach-usage-detail-rate">${escapeHtml(rateStr)}</span>
                  </div>
                  <div class="coach-usage-detail-sub">
                    <span>${escapeHtml(splitStr + cachedStr)} · ${escapeHtml(t('aiUsageCalls', { n: m.calls }))}</span>
                    <span class="coach-usage-detail-usd">${escapeHtml(ChessCoach.formatUsdCost(m.costUsd))}</span>
                  </div>
                </div>`;
            })
            .join('');
          const estNote = u.estimated
            ? `<p class="coach-usage-detail-note">${escapeHtml(t('aiUsageEstimatedNote'))}</p>`
            : '';
          dom.coachUsageDetails.innerHTML = `
            <div class="coach-usage-detail-head">
              <span>${escapeHtml(t('aiUsageDetailTitle'))} (${escapeHtml(t('aiUsageCalls', { n: u.calls }))})</span>
              <span class="coach-usage-detail-usd">${escapeHtml(ChessCoach.formatUsdCost(u.costUsd))} USD</span>
            </div>
            ${rowsHtml}
            ${estNote}`;
        }
      }
    }
  }

  function renderGameOverAiUsage() {
    if (!dom.gameoverAiUsage || typeof ChessCoach === 'undefined') return;
    const u = state.gameAiUsage;
    if (!u || (u.calls <= 0 && u.totalTokens <= 0)) {
      dom.gameoverAiUsage.classList.add('hidden');
      dom.gameoverAiUsage.innerHTML = '';
      return;
    }
    const modelKeys = Object.keys(u.models || {});
    const rowsHtml = modelKeys
      .map((mk) => {
        const m = u.models[mk];
        const rateStr = ChessCoach.formatModelUnitPrice(m);
        const splitStr = t('aiUsageTokenSplit', {
          input: ChessCoach.formatTokenCount(m.inputTokens),
          output: ChessCoach.formatTokenCount(m.outputTokens),
          total: ChessCoach.formatTokenCount(m.totalTokens),
        });
        return `
          <div class="gameover-ai-usage-row">
            <span><strong>${escapeHtml(m.model || mk)}</strong> (${escapeHtml(rateStr)})</span>
            <span>🪙 ${escapeHtml(splitStr)} · ${escapeHtml(t('aiUsageCalls', { n: m.calls }))}</span>
          </div>`;
      })
      .join('');
    dom.gameoverAiUsage.innerHTML = `
      <div class="gameover-ai-usage-head">
        <span class="gameover-ai-usage-title">${escapeHtml(t('gameoverAiUsageHeading'))}</span>
        <span class="gameover-ai-usage-total-usd">💵 ${escapeHtml(ChessCoach.formatUsdCost(u.costUsd))} USD</span>
      </div>
      <div class="gameover-ai-usage-rows">${rowsHtml}</div>`;
    dom.gameoverAiUsage.classList.remove('hidden');
  }

  function buildRecordAiUsageHtml(aiUsage) {
    if (!aiUsage || typeof ChessCoach === 'undefined') return '';
    const calls = Math.max(0, Number(aiUsage.calls) || 0);
    const totalTokens = Math.max(0, Number(aiUsage.totalTokens) || 0);
    if (calls <= 0 && totalTokens <= 0) return '';

    const modelKeys = Object.keys(aiUsage.models || {});
    const modelTags = (modelKeys.length > 0 ? modelKeys : [aiUsage.primaryModel || DEFAULT_AI_MODEL])
      .map((mk) => {
        const m = (aiUsage.models && aiUsage.models[mk]) || ChessCoach.resolveModelPricing(mk);
        const rateStr = ChessCoach.formatModelUnitPrice(m);
        return `<span class="pgn-ai-tag">${escapeHtml(m.model || mk)} <small>(${escapeHtml(rateStr)})</small></span>`;
      })
      .join('');

    const tokSplit = t('aiUsageTokenSplit', {
      input: ChessCoach.formatTokenCount(aiUsage.inputTokens || 0),
      output: ChessCoach.formatTokenCount(aiUsage.outputTokens || 0),
      total: ChessCoach.formatTokenCount(totalTokens),
    });
    const usdStr = ChessCoach.formatUsdCost(aiUsage.costUsd || 0);
    return `<div class="pgn-ai-usage-strip"><span>${escapeHtml(t('pgnRecordAiLabel'))}</span>${modelTags}<span class="pgn-ai-tag">🪙 ${escapeHtml(tokSplit)}</span><span class="pgn-ai-cost-tag">💵 ${escapeHtml(usdStr)} USD</span></div>`;
  }

  function canUseCoachEndpoint() {
    if (typeof window === 'undefined' || typeof window.fetch !== 'function') return false;
    const proto = window.location && window.location.protocol;
    return proto === 'https:' || proto === 'http:';
  }

  async function probeOpenAICoachStatus() {
    if (!canUseCoachEndpoint()) {
      state.coachAiServerEnabled = false;
      refreshCoachAiAvailability();
      return;
    }
    try {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = setTimeout(() => {
        if (controller) controller.abort();
      }, 4500);
      const resp = await fetch('/api/coach', {
        method: 'GET',
        signal: controller ? controller.signal : undefined,
      });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json().catch(() => null);
        if (data && data.enabled) {
          state.coachAiServerEnabled = true;
          state.coachAiServerProvider = normalizeAiProvider(data.provider, data.model);
          state.coachAiServerModel = data.model || getProviderMeta(state.coachAiServerProvider).defaultModel;
        } else {
          state.coachAiServerEnabled = false;
          state.coachAiServerModel = '';
          state.coachAiServerProvider = 'openai';
        }
      } else {
        state.coachAiServerEnabled = false;
      }
    } catch (_) {
      state.coachAiServerEnabled = false;
    }
    refreshCoachAiAvailability();
  }

  function isReasoningFamilyModel(model) {
    return /^(gpt-6|gpt-5|o1|o3|o4)/.test(String(model || '').trim().toLowerCase());
  }

  function isDeepSeekReasoningModel(model) {
    return /(deepseek-reasoner|deepseek-v4-pro|deepseek-r1)/.test(String(model || '').trim().toLowerCase());
  }

  function findAiModelPreset(modelId, providerFilter) {
    const id = String(modelId || '').trim();
    return (
      AI_MODEL_CATALOG.find(
        (item) => item.id === id && (!providerFilter || item.provider === providerFilter)
      ) || null
    );
  }

  function closeAiModelPopover() {
    if (dom.aiModelPopover) dom.aiModelPopover.classList.add('hidden');
    if (dom.btnAiModelPicker) dom.btnAiModelPicker.setAttribute('aria-expanded', 'false');
  }

  function toggleAiModelPopover() {
    if (!dom.aiModelPopover || !dom.btnAiModelPicker) return;
    const willOpen = dom.aiModelPopover.classList.contains('hidden');
    dom.aiModelPopover.classList.toggle('hidden', !willOpen);
    dom.btnAiModelPicker.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  }

  function syncAiModelPickerUI(selectedValue, customText) {
    const prov = normalizeAiProvider(state.aiProviderDraft);
    const provMeta = getProviderMeta(prov);
    const isCustom = selectedValue === '__custom__';
    const preset = isCustom
      ? null
      : findAiModelPreset(selectedValue, prov) || findAiModelPreset(provMeta.defaultModel, prov);
    state.aiModelDraft = isCustom ? '__custom__' : preset.id;

    if (dom.aiModelTriggerIco) {
      dom.aiModelTriggerIco.textContent = isCustom ? '✏️' : preset.ico;
    }
    if (dom.aiModelTriggerName) {
      dom.aiModelTriggerName.textContent = isCustom ? t('aiModelCustomLabel') : preset.name;
    }
    if (dom.aiModelTriggerId) {
      const customVal =
        typeof customText === 'string'
          ? customText.trim()
          : dom.aiModelCustomInput
            ? dom.aiModelCustomInput.value.trim()
            : '';
      dom.aiModelTriggerId.textContent = isCustom ? customVal || 'custom' : preset.id;
    }
    if (dom.aiModelTriggerBadge) {
      dom.aiModelTriggerBadge.className = `ai-model-badge ${isCustom ? 'badge-custom' : preset.badgeClass}`;
      dom.aiModelTriggerBadge.textContent = t(isCustom ? 'aiModelTagCustom' : preset.tagKey);
    }
    if (dom.aiModelPopover) {
      dom.aiModelPopover.querySelectorAll('.ai-model-option').forEach((btn) => {
        const optProv = btn.dataset.provider || 'all';
        const visible = optProv === 'all' || optProv === prov;
        btn.classList.toggle('hidden', !visible);
        const active = visible && btn.dataset.modelValue === state.aiModelDraft;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }
    if (dom.aiModelCustomInput) {
      if (typeof customText === 'string') {
        dom.aiModelCustomInput.value = customText;
      }
      dom.aiModelCustomInput.classList.toggle('hidden', !isCustom);
    }
    if (dom.aiCustomPriceRow) {
      dom.aiCustomPriceRow.classList.toggle('hidden', !isCustom);
    }
    updateAiPriceHintUI();
  }

  function syncAiProviderTabsUI() {
    const prov = normalizeAiProvider(state.aiProviderDraft);
    const provMeta = getProviderMeta(prov);
    const drafts = state.aiDraftsByProvider || state.coachAiProviders;
    if (dom.aiProviderTabs) {
      dom.aiProviderTabs.querySelectorAll('.ai-provider-btn[data-ai-provider]').forEach((btn) => {
        const p = btn.dataset.aiProvider;
        const active = p === prov;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
        const hasKey = Boolean(drafts && drafts[p] && drafts[p].apiKey);
        btn.classList.toggle('has-saved-key', hasKey);
      });
    }
    if (dom.aiKeyFieldLabel) {
      dom.aiKeyFieldLabel.textContent = prov === 'deepseek' ? t('aiKeyLabelDeepSeek') : t('aiKeyLabelOpenAI');
    }
    if (dom.aiBaseUrlInput) {
      dom.aiBaseUrlInput.placeholder = provMeta.defaultBaseUrl;
    }
  }

  function switchAiSettingsProvider(nextProvider) {
    const next = normalizeAiProvider(nextProvider);
    if (!state.aiDraftsByProvider) {
      state.aiDraftsByProvider = {
        openai: sanitizeProviderEntry(state.coachAiProviders.openai),
        deepseek: sanitizeProviderEntry(state.coachAiProviders.deepseek),
      };
    }
    // Stash current tab's draft inputs before switching
    state.aiDraftsByProvider[state.aiProviderDraft] = sanitizeProviderEntry(readAiSettingsInputs());
    state.aiProviderDraft = next;
    closeAiModelPopover();

    const target = state.aiDraftsByProvider[next] || sanitizeProviderEntry({});
    const provMeta = getProviderMeta(next);
    if (dom.aiKeyInput) {
      dom.aiKeyInput.value = target.apiKey || '';
      dom.aiKeyInput.type = 'password';
    }
    if (dom.aiBaseUrlInput) dom.aiBaseUrlInput.value = target.baseUrl || '';
    if (dom.aiCustomInPrice) dom.aiCustomInPrice.value = target.customInPrice || '';
    if (dom.aiCustomOutPrice) dom.aiCustomOutPrice.value = target.customOutPrice || '';

    syncAiProviderTabsUI();
    const savedModel = (target.model || '').trim();
    if (!savedModel) {
      syncAiModelPickerUI(provMeta.defaultModel, '');
    } else if (findAiModelPreset(savedModel, next)) {
      syncAiModelPickerUI(savedModel, '');
    } else {
      syncAiModelPickerUI('__custom__', savedModel);
    }
  }

  function updateAiPriceHintUI() {
    if (!dom.aiPriceHint || typeof ChessCoach === 'undefined' || !ChessCoach.resolveModelPricing) return;
    const provMeta = getProviderMeta(state.aiProviderDraft);
    const isCustom = state.aiModelDraft === '__custom__';
    const modelId = isCustom
      ? (dom.aiModelCustomInput ? dom.aiModelCustomInput.value.trim() : '') || 'custom'
      : state.aiModelDraft || provMeta.defaultModel;
    let customOverride = null;
    if (isCustom && dom.aiCustomInPrice && dom.aiCustomOutPrice) {
      const cIn = parseFloat(dom.aiCustomInPrice.value);
      const cOut = parseFloat(dom.aiCustomOutPrice.value);
      if (Number.isFinite(cIn) && cIn >= 0 && Number.isFinite(cOut) && cOut >= 0 && (cIn > 0 || cOut > 0)) {
        customOverride = { inputPer1M: cIn, outputPer1M: cOut };
      }
    }
    const rate = ChessCoach.resolveModelPricing(modelId, customOverride);
    dom.aiPriceHint.textContent = t('aiPriceHint', { rate: ChessCoach.formatModelUnitPrice(rate) });
  }

  async function directOpenAIFallback(mode, context, question, cfg, signal, chatHistory) {
    const prov = normalizeAiProvider(cfg && cfg.provider, cfg && cfg.model, cfg && cfg.baseUrl);
    const provMeta = getProviderMeta(prov);
    const baseUrl = (cfg.baseUrl || provMeta.defaultBaseUrl).replace(/\/+$/, '');
    const model = cfg.model || provMeta.defaultModel;
    const langNames = {
      zh: 'Simplified Chinese',
      ja: 'Japanese',
      en: 'English',
      fr: 'French',
      de: 'German',
      es: 'Spanish',
    };
    const langName = langNames[state.lang] || 'English';
    const sys =
      mode === 'test'
        ? `Reply in ${langName} with one short friendly chess greeting (under 12 words).`
        : `You are a kid-friendly FIDE Chess Coach. Reply ONLY in ${langName}, plain text (no markdown), 1 ultra-short sentence (under 35 Chinese/Japanese chars or 20 English words) strictly grounded in the engine JSON facts so a child can read it in 2 seconds.`;
    const usr =
      mode === 'test'
        ? 'Connection check: say hello!'
        : `Mode: ${mode}${question ? ` | Question: ${question}` : ''}\nFacts:\n${JSON.stringify(context)}`;
    const prior =
      mode === 'ask' && Array.isArray(chatHistory)
        ? chatHistory.slice(-6).map((m) => ({ role: m.role, content: m.text }))
        : [];
    const messages = [{ role: 'system', content: sys }, ...prior, { role: 'user', content: usr }];
    const payload = isReasoningFamilyModel(model)
      ? {
          model,
          messages,
          reasoning_effort: 'low',
          max_completion_tokens: mode === 'test' ? 180 : mode === 'ask' ? 750 : 500,
        }
      : isDeepSeekReasoningModel(model)
        ? {
            model,
            messages,
            max_tokens: mode === 'test' ? 256 : mode === 'ask' ? 1200 : 800,
          }
        : {
            model,
            messages,
            temperature: mode === 'ask' ? 0.45 : 0.65,
            max_tokens: mode === 'test' ? 45 : mode === 'ask' ? 115 : 75,
          };
    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(payload),
      signal,
    });
    if (!resp.ok) {
      return { ok: false, code: resp.status === 401 || resp.status === 403 ? 'AUTH_ERROR' : 'UPSTREAM_ERROR' };
    }
    const data = await resp.json().catch(() => ({}));
    const reply = String(data?.choices?.[0]?.message?.content || '').trim().slice(0, 320);
    if (!reply) return { ok: false, code: 'UPSTREAM_ERROR' };
    const rawU = data?.usage && typeof data.usage === 'object' ? data.usage : null;
    const hasApiUsage = Boolean(
      rawU &&
        (Number.isFinite(Number(rawU.prompt_tokens)) ||
          Number.isFinite(Number(rawU.input_tokens)) ||
          Number.isFinite(Number(rawU.total_tokens)))
    );
    const promptChars = messages.reduce((sum, m) => sum + String(m.content || '').length, 0);
    const inputTokens = hasApiUsage
      ? Math.max(0, Math.round(Number(rawU.prompt_tokens ?? rawU.input_tokens) || 0))
      : Math.max(1, Math.ceil(promptChars / 3.2));
    const outputTokens = hasApiUsage
      ? Math.max(0, Math.round(Number(rawU.completion_tokens ?? rawU.output_tokens) || 0))
      : Math.max(1, Math.ceil(reply.length / 2.6));
    const cachedTokens = hasApiUsage
      ? Math.max(
          0,
          Math.min(
            inputTokens,
            Math.round(
              Number(
                rawU.prompt_cache_hit_tokens ??
                  rawU.prompt_tokens_details?.cached_tokens ??
                  rawU.input_tokens_details?.cached_tokens
              ) || 0
            )
          )
        )
      : 0;
    const totalTokens = hasApiUsage && Number.isFinite(Number(rawU.total_tokens))
      ? Math.max(inputTokens + outputTokens, Math.round(Number(rawU.total_tokens)))
      : inputTokens + outputTokens;
    return {
      ok: true,
      reply,
      model,
      provider: prov,
      usage: { inputTokens, outputTokens, cachedTokens, totalTokens, estimated: !hasApiUsage },
    };
  }

  async function requestOpenAICoach(mode, context, question, timeoutMs, overrideCfg, chatHistory) {
    if (!canUseCoachEndpoint()) return { ok: false, code: 'OFFLINE' };
    const activeLocal = overrideCfg || state.coachAiLocal;
    const headers = { 'Content-Type': 'application/json' };
    if (activeLocal && activeLocal.apiKey) {
      headers['X-AI-Provider'] = normalizeAiProvider(activeLocal.provider, activeLocal.model, activeLocal.baseUrl);
      headers['X-OpenAI-Api-Key'] = activeLocal.apiKey;
      if (activeLocal.model) headers['X-OpenAI-Model'] = activeLocal.model;
      if (activeLocal.baseUrl) headers['X-OpenAI-Base-Url'] = activeLocal.baseUrl;
    }

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => {
      if (controller) controller.abort();
    }, timeoutMs || 8000);
    try {
      const resp = await fetch('/api/coach', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mode,
          lang: state.lang,
          context,
          question: question || '',
          chatHistory: mode === 'ask' && Array.isArray(chatHistory) ? chatHistory.slice(-6) : undefined,
        }),
        signal: controller ? controller.signal : undefined,
      });

      // On static-only hosts (no /api/coach serverless route), fall back directly to OpenAI-compatible API when BYOK key is set
      if (resp.status === 404 && activeLocal && activeLocal.apiKey) {
        const direct = await directOpenAIFallback(
          mode,
          context,
          question,
          activeLocal,
          controller ? controller.signal : undefined,
          chatHistory
        );
        clearTimeout(timer);
        if (direct.ok && mode !== 'test' && !overrideCfg) {
          recordGameAiUsage(direct.model || state.coachAiModel || DEFAULT_AI_MODEL, direct.usage);
        }
        return direct;
      }

      clearTimeout(timer);
      const data = await resp.json().catch(() => ({}));
      if (resp.status === 503 && data && data.code === 'NOT_CONFIGURED') {
        if (!overrideCfg) {
          state.coachAiServerEnabled = false;
          refreshCoachAiAvailability();
        }
        return { ok: false, code: 'NOT_CONFIGURED' };
      }
      if (!resp.ok || !data || !data.reply) {
        return { ok: false, code: (data && data.code) || (resp.status === 401 ? 'AUTH_ERROR' : 'UPSTREAM_ERROR') };
      }
      if (!overrideCfg) {
        if (!activeLocal || !activeLocal.apiKey) {
          state.coachAiServerEnabled = true;
          if (data.model) state.coachAiServerModel = data.model;
        }
        refreshCoachAiAvailability();
        if (mode !== 'test') {
          recordGameAiUsage(data.model || state.coachAiModel || DEFAULT_AI_MODEL, data.usage);
        }
      }
      return { ok: true, reply: data.reply, model: data.model || '', usage: data.usage || null };
    } catch (_) {
      clearTimeout(timer);
      return { ok: false, code: 'NETWORK_ERROR' };
    }
  }

  function setAiSettingsStatus(text, kind) {
    if (!dom.aiSettingsStatus) return;
    dom.aiSettingsStatus.classList.remove('hidden', 'is-ok', 'is-err');
    if (!text) {
      dom.aiSettingsStatus.classList.add('hidden');
      dom.aiSettingsStatus.textContent = '';
      return;
    }
    dom.aiSettingsStatus.textContent = text;
    if (kind === 'ok') dom.aiSettingsStatus.classList.add('is-ok');
    else if (kind === 'err') dom.aiSettingsStatus.classList.add('is-err');
  }

  function openAiSettingsModal() {
    if (!dom.aiSettingsModal) return;
    closeAllTopPopovers();
    closeAiModelPopover();
    state.aiProviderDraft = normalizeAiProvider(state.coachAiProvider);
    state.aiDraftsByProvider = {
      openai: sanitizeProviderEntry(state.coachAiProviders.openai),
      deepseek: sanitizeProviderEntry(state.coachAiProviders.deepseek),
    };
    const activeEntry = state.aiDraftsByProvider[state.aiProviderDraft];
    const provMeta = getProviderMeta(state.aiProviderDraft);

    if (dom.aiKeyInput) {
      dom.aiKeyInput.value = activeEntry.apiKey || '';
      dom.aiKeyInput.type = 'password';
    }
    if (dom.aiCustomInPrice) dom.aiCustomInPrice.value = activeEntry.customInPrice || '';
    if (dom.aiCustomOutPrice) dom.aiCustomOutPrice.value = activeEntry.customOutPrice || '';
    if (dom.aiBaseUrlInput) dom.aiBaseUrlInput.value = activeEntry.baseUrl || '';
    if (dom.aiSessionOnly) dom.aiSessionOnly.checked = Boolean(state.coachAiSessionOnly);

    syncAiProviderTabsUI();
    const savedModel = (activeEntry.model || '').trim();
    if (!savedModel) {
      syncAiModelPickerUI(provMeta.defaultModel, '');
    } else if (findAiModelPreset(savedModel, state.aiProviderDraft)) {
      syncAiModelPickerUI(savedModel, '');
    } else {
      syncAiModelPickerUI('__custom__', savedModel);
    }

    if (state.coachAiLocal.apiKey) {
      const pMeta = getProviderMeta(state.coachAiProvider);
      setAiSettingsStatus(
        t(state.coachAiSessionOnly ? 'aiStatusSessionSaved' : 'aiStatusLocalSaved', {
          model: `${pMeta.name} · ${state.coachAiLocal.model || pMeta.defaultModel}`,
        }),
        'ok'
      );
    } else if (state.coachAiServerEnabled) {
      const sMeta = getProviderMeta(state.coachAiServerProvider);
      setAiSettingsStatus(
        t('aiStatusServerActive', { model: `${sMeta.name} · ${state.coachAiServerModel || sMeta.defaultModel}` }),
        'ok'
      );
    } else {
      setAiSettingsStatus(t('aiStatusNotSet'), '');
    }
    dom.aiSettingsModal.classList.remove('hidden');
    if (dom.aiKeyInput) dom.aiKeyInput.focus();
  }

  function closeAiSettingsModal() {
    closeAiModelPopover();
    if (dom.aiSettingsModal) dom.aiSettingsModal.classList.add('hidden');
  }

  function readAiSettingsInputs() {
    const prov = normalizeAiProvider(state.aiProviderDraft);
    const provMeta = getProviderMeta(prov);
    const selectedModel =
      state.aiModelDraft === '__custom__'
        ? dom.aiModelCustomInput
          ? dom.aiModelCustomInput.value.trim()
          : ''
        : state.aiModelDraft || provMeta.defaultModel;
    return {
      provider: prov,
      apiKey: dom.aiKeyInput ? dom.aiKeyInput.value.trim() : '',
      model: selectedModel,
      baseUrl: dom.aiBaseUrlInput ? dom.aiBaseUrlInput.value.trim() : '',
      customInPrice:
        state.aiModelDraft === '__custom__' && dom.aiCustomInPrice ? dom.aiCustomInPrice.value.trim() : '',
      customOutPrice:
        state.aiModelDraft === '__custom__' && dom.aiCustomOutPrice ? dom.aiCustomOutPrice.value.trim() : '',
    };
  }

  async function handleTestAiConnection() {
    const cfg = readAiSettingsInputs();
    if (!cfg.apiKey && !state.coachAiServerEnabled) {
      setAiSettingsStatus(t('aiErrNeedKey'), 'err');
      if (dom.aiKeyInput) dom.aiKeyInput.focus();
      return;
    }
    if (dom.btnAiTest) dom.btnAiTest.disabled = true;
    setAiSettingsStatus(t('aiStatusTesting'), '');
    const res = await requestOpenAICoach('test', {}, '', 15000, cfg);
    if (dom.btnAiTest) dom.btnAiTest.disabled = false;

    const provMeta = getProviderMeta(cfg.provider);
    if (res.ok && res.reply) {
      setAiSettingsStatus(
        t('aiStatusTestOk', { model: res.model || cfg.model || provMeta.defaultModel, reply: res.reply }),
        'ok'
      );
    } else if (res.code === 'AUTH_ERROR') {
      setAiSettingsStatus(t('aiErrAuth'), 'err');
    } else if (res.code === 'INVALID_BASE_URL') {
      setAiSettingsStatus(t('aiErrBaseUrl'), 'err');
    } else {
      setAiSettingsStatus(t('aiErrNetwork'), 'err');
    }
  }

  function handleSaveAiSettings() {
    const cfg = readAiSettingsInputs();
    const sessionOnly = Boolean(dom.aiSessionOnly && dom.aiSessionOnly.checked);
    if (cfg.baseUrl && !/^https:\/\/[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/.*)?$/i.test(cfg.baseUrl)) {
      setAiSettingsStatus(t('aiErrBaseUrl'), 'err');
      if (dom.aiBaseUrlInput) dom.aiBaseUrlInput.focus();
      return;
    }
    const mergedProviders = state.aiDraftsByProvider
      ? Object.assign({}, state.aiDraftsByProvider, { [cfg.provider]: sanitizeProviderEntry(cfg) })
      : null;
    saveLocalAiConfig(cfg, sessionOnly, mergedProviders);
    closeAiSettingsModal();
    if (cfg.apiKey) {
      showToast(t('toastAiSaved'), 'ok');
    } else {
      showToast(t('toastAiCleared'));
    }
    renderCoachCard(false, false);
  }

  function handleClearAiSettings() {
    const prov = normalizeAiProvider(state.aiProviderDraft);
    const provMeta = getProviderMeta(prov);
    const empty = { provider: prov, apiKey: '', model: '', baseUrl: '', customInPrice: '', customOutPrice: '' };
    if (state.aiDraftsByProvider) state.aiDraftsByProvider[prov] = sanitizeProviderEntry({});
    saveLocalAiConfig(empty, Boolean(dom.aiSessionOnly && dom.aiSessionOnly.checked), state.aiDraftsByProvider);
    if (dom.aiKeyInput) dom.aiKeyInput.value = '';
    if (dom.aiCustomInPrice) dom.aiCustomInPrice.value = '';
    if (dom.aiCustomOutPrice) dom.aiCustomOutPrice.value = '';
    if (dom.aiBaseUrlInput) dom.aiBaseUrlInput.value = '';
    syncAiProviderTabsUI();
    syncAiModelPickerUI(provMeta.defaultModel, '');
    setAiSettingsStatus(t('aiStatusNotSet'), '');
    showToast(t('toastAiCleared'));
    renderCoachCard(false, false);
  }

  function handleCoachPoke() {
    if (!state.coachEnabled) return;
    const seed =
      typeof ChessCoach !== 'undefined' && ChessCoach.pickFreshSeed
        ? ChessCoach.pickFreshSeed('poke', 6)
        : state.coachPokeCount;
    state.coachPokeCount++;
    const line = ChessI18n.getCoachPokeLine(seed);
    dom.coachComment.textContent = line;
    speakCoachLine(line, 'poke', { withSfx: true, interrupt: true });
  }

  function renderCoachVoiceButton() {
    if (!dom.btnCoachVoice) return;
    const active = state.coachVoiceEnabled;
    dom.btnCoachVoice.classList.toggle('is-muted', !active);
    dom.btnCoachVoice.setAttribute('aria-pressed', active ? 'true' : 'false');
    if (dom.coachVoiceIcon) dom.coachVoiceIcon.textContent = active ? '🔊' : '🔇';
    if (dom.coachVoiceLabel) {
      dom.coachVoiceLabel.textContent = active ? t('coachVoiceOn') : t('coachVoiceOff');
    }
  }

  function renderCoachCard(animateAvatar, speakNow) {
    if (!dom.coachCard) return;
    dom.coachCard.classList.remove(
      'coach-off',
      'tier-brilliant',
      'tier-excellent',
      'tier-good',
      'tier-inaccuracy',
      'tier-blunder'
    );
    dom.coachMoodPill.classList.remove(
      'tier-brilliant',
      'tier-excellent',
      'tier-good',
      'tier-inaccuracy',
      'tier-blunder'
    );

    if (dom.toggleCoach) dom.toggleCoach.checked = state.coachEnabled;
    dom.coachCard.classList.toggle('persona-snow', state.coachPersona === 'snow');
    if (dom.coachPersonaSwitcher) {
      dom.coachPersonaSwitcher.querySelectorAll('.persona-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.persona === state.coachPersona);
      });
    }
    renderCoachVoiceButton();
    renderCoachAiBadge();
    renderCoachMicButton();
    if (dom.coachSpeechBubble) {
      dom.coachSpeechBubble.classList.toggle('is-thinking', state.coachEnabled && state.coachAiThinking);
    }
    const inputBusy = state.coachAiThinking || state.voiceInput.transcribing;
    if (dom.coachAskInput) dom.coachAskInput.disabled = inputBusy || state.voiceInput.active;
    if (dom.btnCoachAsk) dom.btnCoachAsk.disabled = inputBusy || state.voiceInput.active;
    if (dom.coachQuickPrompts) {
      dom.coachQuickPrompts.querySelectorAll('.coach-quick-btn').forEach((btn) => {
        btn.disabled = inputBusy || state.voiceInput.active;
      });
    }
    if (coach3D) coach3D.setVoiceEnabled(state.coachEnabled && state.coachVoiceEnabled);

    if (!state.coachEnabled) {
      dom.coachCard.classList.add('coach-off');
      dom.coachMoodPill.classList.add('hidden');
      dom.coachComment.textContent = t('coachOffHint');
      stopCoachSpeech();
      if (coach3D) coach3D.setMood('sleeping', false);
      return;
    }

    if (state.coachCustomReply && state.coachCustomReply.text) {
      const custom = state.coachCustomReply;
      const tier = custom.tier || 'good';
      dom.coachCard.classList.add(`tier-${tier}`);
      if (coach3D) coach3D.setMood(tier, Boolean(animateAvatar));
      if (custom.badgeText) {
        dom.coachMoodPill.textContent = custom.badgeText;
        dom.coachMoodPill.classList.add(`tier-${tier}`);
        dom.coachMoodPill.classList.remove('hidden');
      } else {
        dom.coachMoodPill.classList.add('hidden');
      }
      dom.coachComment.textContent = custom.text;
      if (speakNow) {
        speakCoachLine(custom.text, tier, { withSfx: true, interrupt: Boolean(custom.interrupt) });
      }
      return;
    }

    const ev = state.coachEval;
    if (!ev) {
      dom.coachMoodPill.classList.add('hidden');
      dom.coachComment.textContent = state.coachAiThinking ? t('coachThinking') : t('coachIdle');
      if (coach3D) coach3D.setMood('idle', false);
      return;
    }

    const formatted = ChessI18n.formatCoachEval(ev, getDisplayName(ev.color));
    if (!formatted) return;

    const spokenText = ev.aiComment && ev.aiLang === state.lang ? ev.aiComment : formatted.comment;

    dom.coachCard.classList.add(`tier-${formatted.tier}`);
    if (coach3D) {
      if (ev.to) coach3D.lookAtSquare(ev.to.row, ev.to.col, state.flipped);
      coach3D.setMood(formatted.tier, Boolean(animateAvatar));
    }

    dom.coachMoodPill.textContent = formatted.badge;
    dom.coachMoodPill.classList.add(`tier-${formatted.tier}`);
    dom.coachMoodPill.classList.remove('hidden');
    dom.coachComment.textContent = spokenText;

    if (speakNow) {
      speakCoachLine(spokenText, formatted.tier, { withSfx: true, interrupt: false });
    }
  }

  function clearCoachVisuals() {
    state.coachVisuals = { arrows: [], squares: [] };
    renderBoardArrows();
  }

  function applyCoachReplyVisuals(replyText, candidateMoves) {
    if (!state.coachEnabled || typeof ChessCoach === 'undefined' || !ChessCoach.extractBoardVisualsFromReply) {
      return;
    }
    state.coachVisuals = ChessCoach.extractBoardVisualsFromReply(state.engine, replyText, {
      candidateMoves: candidateMoves || [],
    });
    renderBoardArrows();
  }

  function sfScoreToCp(scoreType, scoreValue) {
    if (scoreType === 'mate') {
      return scoreValue > 0 ? 99000 - Math.abs(scoreValue) * 10 : -99000 + Math.abs(scoreValue) * 10;
    }
    return Number(scoreValue) || 0;
  }

  function preAnalyzeForCoach() {
    if (state.aiThinking || isReviewingHistory() || isPuzzleActive()) return;
    if (state.mode !== 'ai' && state.mode !== 'teach') return;
    if (state.engine.turn !== state.humanColor || state.engine.getGameStatus().isOver) return;
    if (typeof ChessStockfish === 'undefined' || ChessStockfish.getStatus() !== 'ready') return;
    const fen = state.engine.toFEN();
    if (state.sfEvalCache.fen === fen && state.sfEvalCache.cp !== null) return;
    const snap = state.engine.clone();
    const turnColor = snap.turn;
    ChessStockfish.analyzePosition(snap, { profile: 'coachEval' })
      .then((res) => {
        if (!res || !Array.isArray(res.candidates) || res.candidates.length === 0) return;
        const top = res.candidates[0];
        state.sfEvalCache = {
          fen,
          cp: sfScoreToCp(top.scoreType, top.scoreValue),
          bestMove: top.move || null,
        };
        updateEvalBarFromStockfish(turnColor, top.scoreType, top.scoreValue, fen);
      })
      .catch(() => {});
  }

  function clearCoachEval() {
    cancelCoachVoiceRecording();
    state.coachToken++;
    state.coachAiSeq++;
    state.coachEval = null;
    state.coachCustomReply = null;
    state.coachAiThinking = false;
    state.coachChatHistory = [];
    state.coachVisuals = { arrows: [], squares: [] };
    state.sfEvalCache = { fen: '', cp: null, bestMove: null };
    renderBoardArrows();
    stopCoachSpeech();
  }

  function getCoachPerspectiveColor() {
    if (state.mode === 'ai' || state.mode === 'teach') return state.humanColor;
    if (state.mode === 'lan') return state.lan.myColor;
    return null;
  }

  function scheduleCoachEvaluation(moveRecord) {
    if (!state.coachEnabled || !moveRecord || typeof ChessCoach === 'undefined') return;
    if (coach3D && moveRecord.to) {
      coach3D.lookAtSquare(moveRecord.to.row, moveRecord.to.col, state.flipped);
    }

    const perspectiveColor = getCoachPerspectiveColor();
    const resetToken = state.coachToken;
    const evalSnapshot = state.engine.clone();

    setTimeout(() => {
      if (resetToken !== state.coachToken || !state.coachEnabled) return;
      const ev = ChessCoach.evaluateMove(evalSnapshot, moveRecord, { perspectiveColor });
      if (resetToken !== state.coachToken || !state.coachEnabled || !ev) return;

      state.coachCustomReply = null;
      state.coachEval = ev;
      renderBoard();

      const useOpenAI =
        isAiCoachAllowedInCurrentMode() &&
        state.coachAiStatus === 'enabled' &&
        Date.now() >= state.coachAiBackoffUntil &&
        typeof ChessCoach.buildLLMContext === 'function';

      if (!useOpenAI) {
        state.coachAiThinking = false;
        renderCoachCard(true, true);
        return;
      }

      const seq = ++state.coachAiSeq;
      state.coachAiThinking = true;
      renderCoachCard(true, false);

      const ctx = ChessCoach.buildLLMContext(evalSnapshot, {
        gameMode: state.mode,
        mySide: perspectiveColor,
        perspective: ev.perspective || 'self',
        evalResult: ev,
        lastMoveRecord: moveRecord,
      });

      requestOpenAICoach('move', ctx, '', 9500).then((res) => {
        if (resetToken !== state.coachToken || seq !== state.coachAiSeq || !state.coachEnabled) return;
        state.coachAiThinking = false;
        if (res.ok && res.reply) {
          ev.aiComment = res.reply;
          ev.aiLang = state.lang;
          applyCoachReplyVisuals(res.reply);
          renderCoachCard(false, true);
        } else {
          if (res.code === 'UPSTREAM_ERROR' || res.code === 'NETWORK_ERROR') {
            state.coachAiBackoffUntil = Date.now() + 20000;
          }
          renderCoachCard(false, true);
        }
      });
    }, 55);
  }

  async function submitCoachQuestion(rawQuestion) {
    if (!isAiCoachAllowedInCurrentMode() || state.coachAiThinking) return;
    const question = String(rawQuestion || '').trim();
    if (!question) {
      showToast(t('coachAskEmptyHint'), 'warn');
      if (dom.coachAskInput) dom.coachAskInput.focus();
      return;
    }

    if (!state.coachEnabled) {
      state.coachEnabled = true;
      savePrefs();
    }

    const resetToken = state.coachToken;
    const seq = ++state.coachAiSeq;
    if (dom.coachAskInput) dom.coachAskInput.value = '';
    state.coachAiThinking = true;
    state.coachCustomReply = {
      text: t('coachThinking'),
      tier: 'good',
      badgeText: t('coachBadge_aiAnswer'),
      interrupt: false,
    };
    renderCoachCard(false, false);

    const ctx =
      typeof ChessCoach !== 'undefined' && typeof ChessCoach.buildLLMContext === 'function'
        ? ChessCoach.buildLLMContext(state.engine, {
            gameMode: state.mode,
            mySide: getCoachPerspectiveColor(),
            perspective: 'self',
            evalResult: state.coachEval,
            lastMoveRecord:
              state.engine.history.length > 0
                ? state.engine.history[state.engine.history.length - 1]
                : null,
          })
        : {};

    // Enrich OpenAI Q&A context with Stockfish 19 MultiPV-3 analysis when ready & not busy with an AI turn
    let sfCandidatesForVisuals = [];
    if (
      !state.aiThinking &&
      !state.engine.getGameStatus().isOver &&
      typeof ChessStockfish !== 'undefined' &&
      ChessStockfish.getStatus() === 'ready'
    ) {
      try {
        const sfAnalysis = await ChessStockfish.analyzePosition(state.engine.clone(), { profile: 'analyze' });
        if (resetToken !== state.coachToken || seq !== state.coachAiSeq) return;
        if (sfAnalysis && Array.isArray(sfAnalysis.candidates) && sfAnalysis.candidates.length > 0) {
          sfCandidatesForVisuals = sfAnalysis.candidates;
          ctx.topMoves = sfAnalysis.candidates
            .map((c) => ChessStockfish.formatCandidateForLLM(c))
            .filter(Boolean);
        }
      } catch (_) {}
    }

    const res = await requestOpenAICoach('ask', ctx, question, 16000, null, state.coachChatHistory);
    if (resetToken !== state.coachToken || seq !== state.coachAiSeq || !state.coachEnabled) return;

    state.coachAiThinking = false;
    if (res.ok && res.reply) {
      state.coachChatHistory.push({ role: 'user', text: question });
      state.coachChatHistory.push({ role: 'assistant', text: res.reply });
      if (state.coachChatHistory.length > 6) {
        state.coachChatHistory = state.coachChatHistory.slice(-6);
      }
      state.coachCustomReply = {
        text: res.reply,
        tier: 'good',
        badgeText: t('coachBadge_aiAnswer'),
        interrupt: true,
      };
      applyCoachReplyVisuals(res.reply, sfCandidatesForVisuals);
      renderCoachCard(true, true);
    } else if (res.code === 'NOT_CONFIGURED') {
      state.coachCustomReply = {
        text: t('coachAskNeedKey'),
        tier: 'inaccuracy',
        badgeText: t('coachBadge_aiAnswer'),
        interrupt: false,
      };
      renderCoachCard(true, false);
      openAiSettingsModal();
    } else if (res.code === 'AUTH_ERROR') {
      state.coachCustomReply = {
        text: t('aiErrAuth'),
        tier: 'inaccuracy',
        badgeText: t('coachBadge_aiAnswer'),
        interrupt: false,
      };
      renderCoachCard(true, false);
    } else {
      state.coachCustomReply = {
        text: t('coachAskError'),
        tier: 'inaccuracy',
        badgeText: t('coachBadge_aiAnswer'),
        interrupt: false,
      };
      renderCoachCard(true, false);
    }
  }

  function handleCoachAskSubmit(e) {
    if (e) e.preventDefault();
    if (!dom.coachAskInput) return;
    submitCoachQuestion(dom.coachAskInput.value);
  }

  // =========================================================
  // AI 助教语音输入（OpenAI Speech-to-Text 优先 + 浏览器语音兜底）
  // =========================================================
  function renderCoachMicButton() {
    if (!dom.btnCoachMic) return;
    const vi = state.voiceInput;
    const recording = Boolean(vi.active);
    const transcribing = Boolean(vi.transcribing);
    const disabled = !state.coachEnabled || !isAiCoachAllowedInCurrentMode() || state.coachAiThinking || transcribing;

    dom.btnCoachMic.classList.toggle('is-recording', recording);
    dom.btnCoachMic.classList.toggle('is-busy', transcribing);
    dom.btnCoachMic.disabled = disabled && !recording;
    dom.btnCoachMic.setAttribute('aria-pressed', recording ? 'true' : 'false');

    if (transcribing) {
      if (dom.coachMicIcon) dom.coachMicIcon.textContent = '⏳';
      if (dom.coachMicLabel) dom.coachMicLabel.textContent = t('coachMicBtnBusy');
      dom.btnCoachMic.title = t('coachMicTranscribing');
      dom.btnCoachMic.setAttribute('aria-label', t('coachMicTranscribing'));
    } else if (recording) {
      if (dom.coachMicIcon) dom.coachMicIcon.textContent = '⏹️';
      if (dom.coachMicLabel) dom.coachMicLabel.textContent = t('coachMicBtnStop');
      dom.btnCoachMic.title = t('coachMicStopTitle');
      dom.btnCoachMic.setAttribute('aria-label', t('coachMicStopTitle'));
    } else {
      if (dom.coachMicIcon) dom.coachMicIcon.textContent = '🎤';
      if (dom.coachMicLabel) dom.coachMicLabel.textContent = t('coachMicBtnLabel');
      dom.btnCoachMic.title = t('coachMicTitle');
      dom.btnCoachMic.setAttribute('aria-label', t('coachMicTitle'));
    }

    if (dom.coachAskInput) {
      if (transcribing) {
        dom.coachAskInput.placeholder = t('coachMicTranscribing');
      } else if (recording) {
        const sec = Math.max(1, Math.floor((Date.now() - vi.startedAt) / 1000) + 1);
        dom.coachAskInput.placeholder =
          vi.mode === 'speech' ? t('coachMicFallbackTip') : t('coachMicListening', { sec });
      } else {
        dom.coachAskInput.placeholder = t('coachAskPlaceholder');
      }
    }
  }

  function cleanupVoiceTimersAndStream() {
    const vi = state.voiceInput;
    if (vi.timerId) {
      clearInterval(vi.timerId);
      vi.timerId = null;
    }
    if (vi.autoStopId) {
      clearTimeout(vi.autoStopId);
      vi.autoStopId = null;
    }
    if (vi.stream) {
      try {
        vi.stream.getTracks().forEach((tr) => tr.stop());
      } catch (_) {}
      vi.stream = null;
    }
  }

  function cancelCoachVoiceRecording() {
    const vi = state.voiceInput;
    if (!vi.active && !vi.recorder && !vi.recognition && !vi.stream) return;
    vi.cancelled = true;
    vi.active = false;
    vi.transcribing = false;
    if (vi.recorder) {
      try {
        if (vi.recorder.state !== 'inactive') vi.recorder.stop();
      } catch (_) {}
      vi.recorder = null;
    }
    if (vi.recognition) {
      try {
        vi.recognition.abort();
      } catch (_) {}
      vi.recognition = null;
    }
    cleanupVoiceTimersAndStream();
    vi.mode = null;
    vi.chunks = [];
    renderCoachCard(false, false);
  }

  function stopCoachVoiceRecording() {
    const vi = state.voiceInput;
    if (!vi.active) return;
    vi.active = false;
    if (vi.timerId) {
      clearInterval(vi.timerId);
      vi.timerId = null;
    }
    if (vi.autoStopId) {
      clearTimeout(vi.autoStopId);
      vi.autoStopId = null;
    }
    if (vi.mode === 'media' && vi.recorder) {
      try {
        if (vi.recorder.state !== 'inactive') {
          vi.recorder.stop();
          return;
        }
      } catch (_) {}
      cleanupVoiceTimersAndStream();
      vi.recorder = null;
      vi.mode = null;
      renderCoachCard(false, false);
    } else if (vi.mode === 'speech' && vi.recognition) {
      try {
        vi.recognition.stop();
      } catch (_) {
        vi.recognition = null;
        vi.mode = null;
        renderCoachCard(false, false);
      }
    }
  }

  function pickPreferredAudioMime() {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
      return '';
    }
    const candidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
      'audio/ogg',
    ];
    for (let i = 0; i < candidates.length; i++) {
      try {
        if (MediaRecorder.isTypeSupported(candidates[i])) return candidates[i];
      } catch (_) {}
    }
    return '';
  }

  async function directOpenAISTTFallback(blob, cfg) {
    const baseUrl = (cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const mime = (blob.type || 'audio/webm').split(';')[0] || 'audio/webm';
    const ext = mime.includes('mp4') ? 'mp4' : mime.includes('ogg') ? 'ogg' : 'webm';
    const models = ['gpt-4o-mini-transcribe', 'whisper-1'];

    for (let i = 0; i < models.length; i++) {
      const form = new FormData();
      form.append('file', blob, `question.${ext}`);
      form.append('model', models[i]);
      form.append('language', state.lang);
      const resp = await fetch(`${baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
        body: form,
      });
      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        const u = data?.usage && typeof data.usage === 'object' ? data.usage : null;
        return {
          ok: true,
          text: String(data?.text || '').trim().slice(0, 240),
          model: models[i],
          usage: u
            ? {
                inputTokens: Math.max(0, Math.round(Number(u.input_tokens ?? u.prompt_tokens) || 0)),
                outputTokens: Math.max(0, Math.round(Number(u.output_tokens ?? u.completion_tokens) || 0)),
                totalTokens: Math.max(0, Math.round(Number(u.total_tokens) || 0)),
                durationSec: Number.isFinite(Number(u.seconds)) ? Math.max(0, Number(u.seconds)) : 0,
                estimated: false,
              }
            : null,
        };
      }
      if (resp.status === 401 || resp.status === 403) {
        return { ok: false, code: 'AUTH_ERROR' };
      }
      if (i === 0 && (resp.status === 400 || resp.status === 404)) {
        continue;
      }
      return { ok: false, code: 'UPSTREAM_ERROR' };
    }
    return { ok: false, code: 'UPSTREAM_ERROR' };
  }

  async function transcribeCoachAudio(blob) {
    if (!canUseCoachEndpoint()) return { ok: false, code: 'OFFLINE' };
    const localCfg =
      state.coachAiProviders && state.coachAiProviders.openai && state.coachAiProviders.openai.apiKey
        ? state.coachAiProviders.openai
        : state.coachAiLocal;
    const headers = {
      'Content-Type': (blob.type || 'audio/webm').split(';')[0] || 'audio/webm',
      'X-Coach-Lang': state.lang,
    };
    if (localCfg && localCfg.apiKey) {
      headers['X-OpenAI-Api-Key'] = localCfg.apiKey;
      if (localCfg.baseUrl) headers['X-OpenAI-Base-Url'] = localCfg.baseUrl;
    }

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => {
      if (controller) controller.abort();
    }, 18000);

    try {
      const resp = await fetch('/api/stt', {
        method: 'POST',
        headers,
        body: blob,
        signal: controller ? controller.signal : undefined,
      });

      if (resp.status === 404 && localCfg && localCfg.apiKey) {
        clearTimeout(timer);
        return await directOpenAISTTFallback(blob, localCfg);
      }

      clearTimeout(timer);
      const data = await resp.json().catch(() => ({}));
      if (resp.status === 503 && data && data.code === 'NOT_CONFIGURED') {
        state.coachAiServerEnabled = false;
        refreshCoachAiAvailability();
        return { ok: false, code: 'NOT_CONFIGURED' };
      }
      if (!resp.ok || !data || data.ok === false) {
        return { ok: false, code: (data && data.code) || (resp.status === 401 ? 'AUTH_ERROR' : 'UPSTREAM_ERROR') };
      }
      return {
        ok: true,
        text: String(data.text || '').trim().slice(0, 240),
        model: data.model || 'gpt-4o-mini-transcribe',
        usage: data.usage || null,
      };
    } catch (_) {
      clearTimeout(timer);
      return { ok: false, code: 'NETWORK_ERROR' };
    }
  }

  function fillVoiceTranscriptIntoInput(text) {
    if (!dom.coachAskInput) return;
    const clean = String(text || '').trim();
    if (!clean) return;
    const existing = dom.coachAskInput.value.trim();
    const needsSpace = existing && !/[\u3040-\u30ff\u3400-\u9fff]$/.test(existing);
    const merged = (existing ? `${existing}${needsSpace ? ' ' : ''}${clean}` : clean).slice(0, 240);
    dom.coachAskInput.value = merged;
    dom.coachAskInput.focus();
    try {
      dom.coachAskInput.selectionStart = merged.length;
      dom.coachAskInput.selectionEnd = merged.length;
    } catch (_) {}
    dom.coachAskInput.scrollTop = dom.coachAskInput.scrollHeight;
  }

  function startBrowserSpeechFallback() {
    const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SR) {
      showToast(t('coachMicUnsupported'), 'warn');
      return;
    }
    const vi = state.voiceInput;
    const rec = new SR();
    rec.lang = SPEECH_LOCALE_MAP[state.lang] || 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    const baseText = dom.coachAskInput ? dom.coachAskInput.value.trim() : '';
    let finalTranscript = '';
    vi.cancelled = false;
    vi.active = true;
    vi.mode = 'speech';
    vi.recognition = rec;
    vi.startedAt = Date.now();
    renderCoachCard(false, false);

    rec.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const piece = ev.results[i][0] ? ev.results[i][0].transcript : '';
        if (ev.results[i].isFinal) finalTranscript += piece;
        else interim += piece;
      }
      const spokenPart = (finalTranscript + interim).trim();
      if (dom.coachAskInput && spokenPart) {
        const needsSpace = baseText && !/[\u3040-\u30ff\u3400-\u9fff]$/.test(baseText);
        dom.coachAskInput.value = (baseText ? `${baseText}${needsSpace ? ' ' : ''}${spokenPart}` : spokenPart).slice(0, 240);
        dom.coachAskInput.scrollTop = dom.coachAskInput.scrollHeight;
      }
    };

    rec.onerror = (ev) => {
      if (vi.cancelled) return;
      const errCode = ev && ev.error;
      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        showToast(t('coachMicDenied'), 'warn');
      } else if (errCode !== 'no-speech' && errCode !== 'aborted') {
        showToast(t('coachMicError'), 'warn');
      }
    };

    rec.onend = () => {
      const wasCancelled = vi.cancelled;
      vi.active = false;
      vi.recognition = null;
      vi.mode = null;
      renderCoachCard(false, false);
      if (wasCancelled) return;
      const spoken = finalTranscript.trim();
      const currentVal = dom.coachAskInput ? dom.coachAskInput.value.trim() : '';
      if (spoken || (currentVal && currentVal !== baseText)) {
        if (dom.coachAskInput) {
          dom.coachAskInput.focus();
          try {
            dom.coachAskInput.selectionStart = dom.coachAskInput.value.length;
            dom.coachAskInput.selectionEnd = dom.coachAskInput.value.length;
          } catch (_) {}
        }
        showToast(t('coachMicReadyToSend'), 'ok');
      } else {
        showToast(t('coachMicEmpty'), 'warn');
      }
    };

    try {
      rec.start();
    } catch (_) {
      vi.active = false;
      vi.recognition = null;
      vi.mode = null;
      renderCoachCard(false, false);
      showToast(t('coachMicError'), 'warn');
    }
  }

  async function startOpenAIVoiceRecording() {
    const vi = state.voiceInput;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      startBrowserSpeechFallback();
      return;
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      const name = err && err.name;
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        showToast(t('coachMicDenied'), 'warn');
      } else {
        showToast(t('coachMicUnsupported'), 'warn');
      }
      return;
    }

    const mimeType = pickPreferredAudioMime();
    let recorder;
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch (_) {
      try {
        recorder = new MediaRecorder(stream);
      } catch (e2) {
        stream.getTracks().forEach((tr) => tr.stop());
        startBrowserSpeechFallback();
        return;
      }
    }

    vi.cancelled = false;
    vi.active = true;
    vi.transcribing = false;
    vi.mode = 'media';
    vi.stream = stream;
    vi.recorder = recorder;
    vi.chunks = [];
    vi.mimeType = recorder.mimeType || mimeType || 'audio/webm';
    vi.startedAt = Date.now();

    recorder.ondataavailable = (ev) => {
      if (ev && ev.data && ev.data.size > 0) {
        vi.chunks.push(ev.data);
      }
    };

    recorder.onstop = async () => {
      const wasCancelled = vi.cancelled;
      const chunks = vi.chunks.slice();
      const recordedMime = vi.mimeType || 'audio/webm';
      cleanupVoiceTimersAndStream();
      vi.active = false;
      vi.recorder = null;
      vi.mode = null;
      vi.chunks = [];

      if (wasCancelled) {
        vi.transcribing = false;
        renderCoachCard(false, false);
        return;
      }

      const blob = new Blob(chunks, { type: recordedMime });
      if (!blob || blob.size < 400) {
        vi.transcribing = false;
        renderCoachCard(false, false);
        showToast(t('coachMicEmpty'), 'warn');
        return;
      }

      vi.transcribing = true;
      renderCoachCard(false, false);

      const durationSec = Math.max(1, Number(((Date.now() - (vi.startedAt || Date.now())) / 1000).toFixed(1)));
      const res = await transcribeCoachAudio(blob);
      vi.transcribing = false;
      renderCoachCard(false, false);

      if (res.ok) {
        const sttModel = res.model || 'gpt-4o-mini-transcribe';
        const sttUsage =
          res.usage && (res.usage.totalTokens > 0 || res.usage.durationSec > 0)
            ? res.usage
            : sttModel.includes('whisper')
              ? { inputTokens: 0, outputTokens: 0, totalTokens: 0, durationSec, estimated: true }
              : {
                  inputTokens: Math.max(12, Math.round(durationSec * 16)),
                  outputTokens: Math.max(4, Math.ceil(String(res.text || '').length / 2.2)),
                  totalTokens: Math.max(16, Math.round(durationSec * 16) + Math.ceil(String(res.text || '').length / 2.2)),
                  durationSec,
                  estimated: true,
                };
        recordGameAiUsage(sttModel, sttUsage);
      }

      if (res.ok && res.text) {
        fillVoiceTranscriptIntoInput(res.text);
        showToast(t('coachMicReadyToSend'), 'ok');
      } else if (res.ok && !res.text) {
        showToast(t('coachMicEmpty'), 'warn');
      } else if (res.code === 'NOT_CONFIGURED') {
        state.coachCustomReply = {
          text: t('coachAskNeedKey'),
          tier: 'inaccuracy',
          badgeText: t('coachBadge_aiAnswer'),
          interrupt: false,
        };
        renderCoachCard(true, false);
        openAiSettingsModal();
      } else if (res.code === 'AUTH_ERROR') {
        showToast(t('aiErrAuth'), 'warn');
      } else {
        showToast(t('coachMicError'), 'warn');
      }
    };

    try {
      recorder.start(250);
    } catch (_) {
      cancelCoachVoiceRecording();
      showToast(t('coachMicError'), 'warn');
      return;
    }

    vi.timerId = setInterval(() => {
      if (vi.active) renderCoachMicButton();
    }, 500);

    // Safety cap at 20 seconds so kids never leave recording running endlessly
    vi.autoStopId = setTimeout(() => {
      if (vi.active) stopCoachVoiceRecording();
    }, 20000);

    renderCoachCard(false, false);
  }

  function toggleCoachVoiceInput() {
    if (!isAiCoachAllowedInCurrentMode() || !state.coachEnabled) return;
    const vi = state.voiceInput;
    if (vi.transcribing || state.coachAiThinking) return;

    if (vi.active) {
      stopCoachVoiceRecording();
      return;
    }

    // Stop 3D Princess audio immediately so mic doesn't pick up coach voice
    stopCoachSpeech();

    if (state.coachAiStatus !== 'enabled') {
      state.coachCustomReply = {
        text: t('coachAskNeedKey'),
        tier: 'inaccuracy',
        badgeText: t('coachBadge_aiAnswer'),
        interrupt: false,
      };
      renderCoachCard(true, false);
      openAiSettingsModal();
      return;
    }

    // DeepSeek API has no audio/transcriptions endpoint: use browser speech recognition cleanly
    const hasOpenAiSttKey = Boolean(
      (state.coachAiProviders && state.coachAiProviders.openai && state.coachAiProviders.openai.apiKey) ||
        (state.coachAiServerEnabled && state.coachAiServerProvider === 'openai')
    );
    if (state.coachAiProvider === 'deepseek' && !hasOpenAiSttKey) {
      startBrowserSpeechFallback();
      return;
    }

    startOpenAIVoiceRecording();
  }

  function renderTeachStatus() {
    if (state.mode !== 'teach') return;
    const puzzleMode = isPuzzleActive();
    const totalPuzzles =
      typeof ChessPuzzles !== 'undefined' && Array.isArray(ChessPuzzles.PUZZLES) ? ChessPuzzles.PUZZLES.length : 12;
    const solvedCount = state.puzzle.solvedIds.length;

    if (dom.btnTeachFree) {
      dom.btnTeachFree.classList.toggle('active', !puzzleMode);
      dom.btnTeachFree.setAttribute('aria-selected', !puzzleMode ? 'true' : 'false');
    }
    if (dom.btnTeachPuzzles) {
      dom.btnTeachPuzzles.classList.toggle('active', puzzleMode);
      dom.btnTeachPuzzles.setAttribute('aria-selected', puzzleMode ? 'true' : 'false');
    }
    if (dom.teachPuzzleTabCount) {
      dom.teachPuzzleTabCount.textContent = `${solvedCount}/${totalPuzzles}`;
    }
    if (dom.teachRadarView) dom.teachRadarView.classList.toggle('hidden', puzzleMode);
    if (dom.teachPuzzleView) dom.teachPuzzleView.classList.toggle('hidden', !puzzleMode);

    if (puzzleMode) {
      const puz = getCurrentPuzzle();
      if (!puz) return;
      if (dom.puzzleChapterBadge) {
        dom.puzzleChapterBadge.textContent = t(`puzzleChapter_${puz.chapter}`);
      }
      if (dom.puzzleTitle) {
        dom.puzzleTitle.textContent = `${state.puzzle.index + 1}. ${ChessPuzzles.getPuzzleText(puz, 'title', state.lang)}`;
      }
      if (dom.puzzleProgressPill) {
        dom.puzzleProgressPill.textContent = t('puzzleProgress', { done: solvedCount, total: totalPuzzles });
      }
      if (dom.puzzleStageDots) {
        const solvedSet = new Set(state.puzzle.solvedIds);
        dom.puzzleStageDots.innerHTML = ChessPuzzles.PUZZLES.map((item, idx) => {
          const isCur = idx === state.puzzle.index;
          const isSolved = solvedSet.has(item.id);
          const cls = `puzzle-stage-btn${isSolved ? ' is-solved' : ''}${isCur ? ' is-current' : ''}`;
          const label = isSolved && !isCur ? `${idx + 1}✓` : `${idx + 1}`;
          return `<button type="button" class="${cls}" data-puzzle-index="${idx}" title="${ChessPuzzles.getPuzzleText(item, 'title', state.lang)}">${label}</button>`;
        }).join('');
      }
      if (dom.puzzleGoalLine) {
        dom.puzzleGoalLine.classList.remove('is-solved', 'is-wrong', 'is-hint');
        if (state.puzzle.hintText) {
          dom.puzzleGoalLine.textContent = state.puzzle.hintText;
          dom.puzzleGoalLine.classList.add('is-hint');
        } else if (state.puzzle.feedbackKey) {
          dom.puzzleGoalLine.textContent = t(state.puzzle.feedbackKey);
          if (state.puzzle.feedbackTone === 'solved') dom.puzzleGoalLine.classList.add('is-solved');
          else if (state.puzzle.feedbackTone === 'wrong') dom.puzzleGoalLine.classList.add('is-wrong');
        } else {
          dom.puzzleGoalLine.textContent = ChessPuzzles.getPuzzleText(puz, 'goal', state.lang);
        }
      }
      if (dom.btnPuzzleHint) dom.btnPuzzleHint.disabled = state.puzzle.status !== 'playing';
      if (dom.btnPuzzleNext) dom.btnPuzzleNext.classList.toggle('is-ready', state.puzzle.status === 'solved');
      return;
    }

    if (!dom.teachStatusLine) return;
    if (!state.selected || !state.teachSafetyMap || state.teachSafetyMap.size === 0) {
      dom.teachStatusLine.textContent = t('teachTipIdle');
      return;
    }
    const piece = state.engine.getPiece(state.selected.row, state.selected.col);
    const pieceName = piece ? ChessI18n.getPieceInfo(piece.type).full : '';
    let good = 0;
    let danger = 0;
    for (const info of state.teachSafetyMap.values()) {
      if (info.level === 'good') good++;
      else if (info.level === 'danger') danger++;
    }
    if (danger > 0 && good === 0 && state.teachSafetyMap.size === danger) {
      dom.teachStatusLine.textContent = t('teachSelectedAllDanger', { piece: pieceName, danger });
    } else if (danger > 0) {
      dom.teachStatusLine.textContent = t('teachSelectedSummary', { piece: pieceName, good, danger });
    } else if (good > 0) {
      dom.teachStatusLine.textContent = t('teachSelectedAllSafe', { piece: pieceName, good });
    } else {
      dom.teachStatusLine.textContent = t('teachSelectedNeutral', { piece: pieceName });
    }
  }

  const MODE_UI_META = {
    pvp: { icon: '👥', key: 'modePvp' },
    ai: { icon: '🤖', key: 'modeAi' },
    teach: { icon: '🎓', key: 'modeTeach' },
    lan: { icon: '📡', key: 'modeLan' },
  };

  const THEME_UI_META = {
    wood: { key: 'themeWood', swatchClass: 'mini-board-wood' },
    forest: { key: 'themeForest', swatchClass: 'mini-board-forest' },
    ocean: { key: 'themeOcean', swatchClass: 'mini-board-ocean' },
  };

  function getTopPopovers() {
    return [
      { btn: dom.btnModePicker, panel: dom.modePopover, wrap: dom.modePickerWrap },
      { btn: dom.btnDifficultyPicker, panel: dom.difficultyPopover, wrap: dom.difficultyPickerWrap },
      { btn: dom.btnColorPicker, panel: dom.colorPopover, wrap: dom.colorPickerWrap },
      { btn: dom.btnTimerPicker, panel: dom.timerPopover, wrap: dom.timerPickerWrap },
      { btn: dom.btnThemePicker, panel: dom.themePopover, wrap: dom.themePickerWrap },
      { btn: dom.btnLangPicker, panel: dom.langPopover, wrap: dom.langPickerWrap },
    ].filter((item) => item.btn && item.panel);
  }

  function closeAllTopPopovers(exceptPanel) {
    getTopPopovers().forEach(({ btn, panel }) => {
      if (panel === exceptPanel) return;
      panel.classList.add('hidden');
      btn.setAttribute('aria-expanded', 'false');
    });
  }

  function clampTopPopoverToViewport(panel) {
    if (!panel || panel.classList.contains('hidden')) return;
    panel.style.marginLeft = '';
    requestAnimationFrame(() => {
      if (panel.classList.contains('hidden')) return;
      const rect = panel.getBoundingClientRect();
      const pad = 10;
      let shift = 0;
      if (rect.left < pad) shift = pad - rect.left;
      else if (rect.right > window.innerWidth - pad) shift = window.innerWidth - pad - rect.right;
      if (shift !== 0) {
        panel.style.marginLeft = `${Math.round(shift)}px`;
      }
    });
  }

  function toggleTopPopover(btn, panel) {
    if (!btn || !panel || btn.disabled) return;
    const willOpen = panel.classList.contains('hidden');
    closeAllTopPopovers(willOpen ? panel : null);
    panel.classList.toggle('hidden', !willOpen);
    btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    if (willOpen) clampTopPopoverToViewport(panel);
  }

  function hasOpenTopPopover() {
    return getTopPopovers().some(({ panel }) => !panel.classList.contains('hidden'));
  }

  function renderControls() {
    const status = state.engine.getGameStatus();
    const isBot = state.mode === 'ai' || state.mode === 'teach';
    const puzzleMode = isPuzzleActive();
    const canUndo =
      !puzzleMode &&
      state.engine.history.length > 0 &&
      !state.pendingPromotion &&
      !(isBot && state.engine.history.length === 1 && state.humanColor === 'b' && !status.isOver);

    dom.btnUndo.disabled = !canUndo;
    dom.btnUndo.title = '';
    dom.btnHint.disabled = puzzleMode
      ? state.puzzle.status !== 'playing'
      : status.isOver || state.aiThinking || !isHumanTurn();
    dom.btnDraw.disabled = puzzleMode || status.isOver || state.engine.history.length === 0;
    dom.btnResign.disabled = puzzleMode || status.isOver;
    dom.btnRestart.disabled = false;

    const isLan = state.mode === 'lan';
    dom.lanOptions.classList.toggle('hidden', !isLan);
    const timerLocked = isLan && state.lan.phase !== 'idle' && state.lan.phase !== 'disconnected';
    if (dom.btnTimerPicker) dom.btnTimerPicker.disabled = timerLocked;
    if (timerLocked && dom.timerPopover && !dom.timerPopover.classList.contains('hidden')) {
      closeAllTopPopovers();
    }
    if (isLan) {
      const ready = lanIsReady();
      const busy = Boolean(state.lan.pendingOut || state.lan.pendingIn);
      const undoLocked = isLanUndoLockedHere();
      dom.btnUndo.disabled = !ready || busy || state.engine.history.length === 0 || undoLocked;
      dom.btnUndo.title = undoLocked ? t('undoLimitTitle') : '';
      dom.btnDraw.disabled = !ready || busy || status.isOver || state.engine.history.length === 0;
      dom.btnResign.disabled = !ready || status.isOver;
      dom.btnRestart.disabled = busy || (state.lan.phase === 'connected' && !ready);
    }

    // Mode & settings visual sync (custom top bar popovers + toggle pills)
    const isBotMode = state.mode === 'ai' || state.mode === 'teach';
    dom.aiOptions.classList.toggle('hidden', !isBotMode);
    if (!isBotMode) {
      if (dom.difficultyPopover) dom.difficultyPopover.classList.add('hidden');
      if (dom.btnDifficultyPicker) dom.btnDifficultyPicker.setAttribute('aria-expanded', 'false');
      if (dom.colorPopover) dom.colorPopover.classList.add('hidden');
      if (dom.btnColorPicker) dom.btnColorPicker.setAttribute('aria-expanded', 'false');
    }
    if (dom.teachOptions) dom.teachOptions.classList.toggle('hidden', state.mode !== 'teach');
    dom.autoFlipWrap.classList.toggle('hidden', state.mode !== 'pvp');
    renderTeachStatus();

    // Mode picker sync
    const modeMeta = MODE_UI_META[state.mode] || MODE_UI_META.pvp;
    if (dom.modePickerIcon) dom.modePickerIcon.textContent = modeMeta.icon;
    if (dom.modePickerLabel) dom.modePickerLabel.textContent = t(modeMeta.key);
    if (dom.modePopover) {
      dom.modePopover.querySelectorAll('.top-menu-item').forEach((btn) => {
        const active = btn.dataset.mode === state.mode;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }

    renderDifficultyPicker();

    // Human color picker sync
    const isBlack = state.humanColor === 'b';
    if (dom.humanColorIcon) {
      dom.humanColorIcon.textContent = isBlack ? '♚' : '♔';
      dom.humanColorIcon.classList.toggle('color-token-b', isBlack);
      dom.humanColorIcon.classList.toggle('color-token-w', !isBlack);
    }
    if (dom.colorPickerLabel) {
      dom.colorPickerLabel.textContent = isBlack ? t('playBlack') : t('playWhite');
    }
    if (dom.colorPopover) {
      dom.colorPopover.querySelectorAll('.top-menu-item').forEach((btn) => {
        const active = btn.dataset.color === state.humanColor;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }

    // Timer picker sync
    if (dom.timerPickerLabel) {
      dom.timerPickerLabel.textContent =
        state.timeMinutes === 0 ? t('timerNone') : t('timerMin', { n: state.timeMinutes });
    }
    if (dom.timerPopover) {
      dom.timerPopover.querySelectorAll('.top-menu-item').forEach((btn) => {
        const mins = Number(btn.dataset.minutes);
        const active = mins === state.timeMinutes;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
        const titleEl = btn.querySelector('.menu-item-title');
        if (titleEl && mins > 0) {
          titleEl.textContent = t('timerMin', { n: mins });
        }
      });
    }

    // Theme picker sync
    const themeMeta = THEME_UI_META[state.theme] || THEME_UI_META.forest;
    if (dom.themePickerSwatch) {
      dom.themePickerSwatch.className = `mini-board-swatch ${themeMeta.swatchClass}`;
    }
    if (dom.themePickerLabel) {
      dom.themePickerLabel.textContent = t(themeMeta.key);
    }
    if (dom.themePopover) {
      dom.themePopover.querySelectorAll('.theme-menu-item').forEach((btn) => {
        const active = btn.dataset.themeChoice === state.theme;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }

    // Language picker sync
    if (dom.langPickerLabel) {
      const langMeta = ChessI18n.LANG_META[state.lang] || ChessI18n.LANG_META.zh;
      dom.langPickerLabel.textContent = langMeta.label;
    }
    if (dom.langPopover) {
      dom.langPopover.querySelectorAll('.top-menu-item').forEach((btn) => {
        const active = btn.dataset.lang === state.lang;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }

    dom.toggleZhLabels.checked = state.showZhLabels;
    dom.toggleAutoFlip.checked = state.autoFlip;
    if (dom.zhLabelsWrap) dom.zhLabelsWrap.classList.toggle('is-active', state.showZhLabels);
    if (dom.autoFlipWrap) dom.autoFlipWrap.classList.toggle('is-active', state.autoFlip);
    document.body.classList.toggle('hide-zh-labels', !state.showZhLabels);
    document.body.dataset.theme = state.theme;

    dom.soundIcon.textContent = state.soundEnabled ? '🔊' : '🔇';
    dom.soundLabel.textContent = state.soundEnabled ? t('soundOn') : t('soundOff');
    ChessSound.setEnabled(state.soundEnabled);
  }

  function renderDifficultyPicker() {
    const elo = getActiveBotElo();
    const info = getEloTierInfo(elo);

    if (dom.difficultyPickerLabel) {
      if (info.preset && SHORT_LEVEL_KEYS[info.preset]) {
        dom.difficultyPickerLabel.textContent = `${t(SHORT_LEVEL_KEYS[info.preset])} ${elo}`;
      } else {
        dom.difficultyPickerLabel.textContent = `${elo} Elo`;
      }
    }
    if (dom.eloTierBadge) {
      dom.eloTierBadge.textContent = t(info.tierKey);
    }
    if (dom.eloSlider && document.activeElement !== dom.eloSlider) {
      dom.eloSlider.value = String(elo);
    }
    if (dom.eloNumberInput && document.activeElement !== dom.eloNumberInput) {
      dom.eloNumberInput.value = String(elo);
    }
    if (dom.eloDescLine) {
      dom.eloDescLine.textContent = t(info.descKey, { elo });
    }
    if (dom.difficultyPresets) {
      dom.difficultyPresets.querySelectorAll('.diff-preset-btn').forEach((btn) => {
        const presetElo = Number(btn.dataset.elo);
        btn.classList.toggle('active', presetElo === elo);
      });
    }
  }

  function renderAll() {
    renderBoard();
    renderEvalBar();
    renderPlayerBars();
    renderStatusCard();
    renderCoachCard(false);
    renderHistory();
    renderControls();
    renderLanPanel();
  }

  // =========================================================
  // 落子动画与执行逻辑
  // =========================================================
  function getSquareVisualCoords(row, col) {
    const vr = state.flipped ? 7 - row : row;
    const vc = state.flipped ? 7 - col : col;
    return { vr, vc };
  }

  function animatePieceSlide(fromRow, fromCol, toRow, toCol, piece, onComplete) {
    const gridRect = dom.boardGrid.getBoundingClientRect();
    const sqSize = gridRect.width / 8;
    if (!sqSize || sqSize < 10) {
      onComplete();
      return;
    }

    const fromVis = getSquareVisualCoords(fromRow, fromCol);
    const toVis = getSquareVisualCoords(toRow, toCol);

    // Hide source square piece during flight
    const fromSq = dom.boardGrid.querySelector(`[data-row="${fromRow}"][data-col="${fromCol}"] .piece-wrap`);
    if (fromSq) fromSq.style.opacity = '0';

    const flyer = document.createElement('div');
    flyer.className = 'flying-piece';
    flyer.style.width = `${sqSize}px`;
    flyer.style.height = `${sqSize}px`;
    flyer.style.transform = `translate(${fromVis.vc * sqSize}px, ${fromVis.vr * sqSize}px)`;
    flyer.appendChild(createPieceElement(piece));
    dom.animLayer.appendChild(flyer);

    // Force layout then fly to destination
    flyer.getBoundingClientRect();
    flyer.style.transform = `translate(${toVis.vc * sqSize}px, ${toVis.vr * sqSize}px)`;

    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      flyer.remove();
      onComplete();
    };
    flyer.addEventListener('transitionend', done, { once: true });
    setTimeout(done, 240);
  }

  function attemptMove(fromRow, fromCol, toRow, toCol, skipAnimation) {
    // Check if this move requires pawn promotion choice
    if (state.engine.isPromotionMove(fromRow, fromCol, toRow, toCol)) {
      const piece = state.engine.getPiece(fromRow, fromCol);
      state.pendingPromotion = {
        from: { row: fromRow, col: fromCol },
        to: { row: toRow, col: toCol },
        color: piece.color,
        skipAnimation: !!skipAnimation,
      };
      openPromotionModal(piece.color);
      return true;
    }

    return commitMove(fromRow, fromCol, toRow, toCol, null, skipAnimation);
  }

  function commitMove(fromRow, fromCol, toRow, toCol, promotion, skipAnimation, fromRemote) {
    const movingPiece = state.engine.getPiece(fromRow, fromCol);
    if (!movingPiece) return false;

    const legalCheck = state.engine.getLegalMovesForSquare(fromRow, fromCol).some(
      (m) => m.to.row === toRow && m.to.col === toCol
    );
    if (!legalCheck) return false;

    const executeAfterAnim = () => {
      const beforeFen = state.engine.toFEN();
      const rec = state.engine.makeMove(fromRow, fromCol, toRow, toCol, promotion);
      if (!rec) return;
      rec._beforeFen = beforeFen;

      state.reviewPly = null;
      state.coachVisuals = { arrows: [], squares: [] };

      if (state.mode === 'lan') {
        state.lan.overdueMs = 0;
        if (!fromRemote) {
          lanSend({
            t: 'move',
            fr: fromRow,
            fc: fromCol,
            tr: toRow,
            tc: toCol,
            p: rec.promotion || null,
            ply: state.engine.history.length - 1,
            rem: state.remainingMs[rec.color],
          });
        }
        saveLanSession();
      }

      state.selected = null;
      state.legalTargets = [];
      state.teachSafetyMap = null;
      state.hintMove = null;
      state.pendingPromotion = null;

      if (isPuzzleActive() && !fromRemote) {
        const uci =
          ChessEngine.coordToAlgebraic(fromRow, fromCol) +
          ChessEngine.coordToAlgebraic(toRow, toCol) +
          (rec.promotion || '');
        if (rec.givesCheck) ChessSound.playCheck();
        else if (rec.promotion) ChessSound.playPromote();
        else if (rec.captured) ChessSound.playCapture();
        else ChessSound.playMove();
        handlePuzzleMovePlayed(rec, uci);
        return;
      }

      // Play appropriate sound
      const status = state.engine.getGameStatus();
      if (status.isOver) {
        if (status.winner) ChessSound.playWin();
        else ChessSound.playDraw();
      } else if (rec.givesCheck) {
        ChessSound.playCheck();
      } else if (rec.promotion) {
        ChessSound.playPromote();
      } else if (rec.isCastle) {
        ChessSound.playCastle();
      } else if (rec.captured) {
        ChessSound.playCapture();
      } else {
        ChessSound.playMove();
      }

      const nowMoveTs = Date.now();
      if (!state.gameStartedAt) {
        state.gameStartedAt = nowMoveTs;
      }
      touchGameActiveTime(nowMoveTs);
      if (status.isOver && !state.gameEndedAt) {
        state.gameEndedAt = nowMoveTs;
      }

      // Auto-flip in 2-player face-to-face mode
      if (state.mode === 'pvp' && state.autoFlip && !status.isOver) {
        state.flipped = state.engine.turn === 'b';
      }

      ensureClockRunning();
      syncCurrentSelfGameRecord();
      saveGameState();
      renderAll();
      scheduleCoachEvaluation(rec);

      if (status.isOver) {
        stopClockLoop();
        if (!state.gameOverShown) {
          state.gameOverShown = true;
          setTimeout(showGameOverModal, 260);
        }
      } else {
        maybeTriggerAI();
        preAnalyzeForCoach();
      }
    };

    if (skipAnimation) {
      executeAfterAnim();
    } else {
      animatePieceSlide(fromRow, fromCol, toRow, toCol, movingPiece, executeAfterAnim);
    }

    return true;
  }

  function maybeTriggerAI() {
    if (isPuzzleActive()) return;
    if (state.mode !== 'ai' && state.mode !== 'teach') return;
    const status = state.engine.getGameStatus();
    if (status.isOver) return;
    if (state.engine.turn === state.humanColor) return;

    const token = ++state.aiRequestToken;
    state.aiThinking = true;
    renderPlayerBars();
    renderStatusCard();
    renderControls();

    const activeElo = getActiveBotElo();
    const minDelay = activeElo <= 1100 ? 350 : 380;
    const startedAt = Date.now();
    const snapshot = state.engine.clone();
    const snapFen = snapshot.toFEN();
    const snapTurn = snapshot.turn;

    const applyChosenMove = (best) => {
      if (token !== state.aiRequestToken) return;
      state.aiThinking = false;
      if (!best) {
        renderAll();
        return;
      }
      commitMove(best.from.row, best.from.col, best.to.row, best.to.col, best.promotion, false);
    };

    const runFallback = () => {
      const waitLeft = Math.max(0, minDelay - (Date.now() - startedAt));
      setTimeout(() => {
        if (token !== state.aiRequestToken) return;
        const best = ChessAI.findBestMove(state.engine, activeElo);
        applyChosenMove(best);
      }, waitLeft);
    };

    if (typeof ChessStockfish !== 'undefined' && ChessStockfish.isSupported()) {
      ChessStockfish.findBestMove(snapshot, activeElo)
        .then((res) => {
          if (token !== state.aiRequestToken) return;
          if (!res || !res.move) {
            runFallback();
            return;
          }
          if (res.scoreType) {
            updateEvalBarFromStockfish(snapTurn, res.scoreType, res.scoreValue, snapFen);
          }
          // Reconcile human's just-played move badge with Stockfish 19's real score when cached
          try {
            const lastRec =
              state.engine.history.length > 0
                ? state.engine.history[state.engine.history.length - 1]
                : null;
            if (
              state.coachEnabled &&
              state.coachEval &&
              lastRec &&
              lastRec.color === state.humanColor &&
              state.coachEval.moveIndex === state.engine.history.length &&
              lastRec._beforeFen &&
              state.sfEvalCache.fen === lastRec._beforeFen &&
              state.sfEvalCache.cp !== null &&
              (res.depth || 0) >= 6
            ) {
              const afterPlayedCp = -sfScoreToCp(res.scoreType, res.scoreValue);
              const unified = ChessCoach.evaluateMove(state.engine.clone(), lastRec, {
                perspectiveColor: state.humanColor,
                stockfishEval: {
                  beforeBestCp: state.sfEvalCache.cp,
                  beforeBestMove: state.sfEvalCache.bestMove,
                  afterPlayedCp,
                },
              });
              if (unified && unified.tier !== state.coachEval.tier) {
                if (state.coachEval.aiComment) {
                  unified.aiComment = state.coachEval.aiComment;
                  unified.aiLang = state.coachEval.aiLang;
                }
                state.coachEval = unified;
                renderBoard();
                renderCoachCard(false, false);
              }
            }
          } catch (_) {}

          const waitLeft = Math.max(0, minDelay - (Date.now() - startedAt));
          setTimeout(() => applyChosenMove(res.move), waitLeft);
        })
        .catch(() => {
          if (token !== state.aiRequestToken) return;
          runFallback();
        });
      return;
    }

    runFallback();
  }

  // =========================================================
  // 点击 & 拖拽交互处理（兼容鼠标与触屏）
  // =========================================================
  function selectSquare(row, col) {
    state.selected = { row, col };
    state.legalTargets = state.engine.getLegalMovesForSquare(row, col);
    if (
      state.mode === 'teach' &&
      !isPuzzleActive() &&
      typeof ChessCoach !== 'undefined' &&
      ChessCoach.classifyTargetsForSquare
    ) {
      state.teachSafetyMap = ChessCoach.classifyTargetsForSquare(state.engine, state.legalTargets);
    } else {
      state.teachSafetyMap = null;
    }
    renderBoard();
    renderStatusCard();
    renderTeachStatus();
  }

  function clearSelection() {
    if (!state.selected) return;
    state.selected = null;
    state.legalTargets = [];
    state.teachSafetyMap = null;
    renderBoard();
    renderStatusCard();
    renderTeachStatus();
  }

  // Friendly castling: if King is selected and user clicks their own castling rook
  function findCastleMoveByRookClick(row, col) {
    if (!state.selected) return null;
    const selPiece = state.engine.getPiece(state.selected.row, state.selected.col);
    const clickedPiece = state.engine.getPiece(row, col);
    if (!selPiece || selPiece.type !== 'k') return null;
    if (!clickedPiece || clickedPiece.type !== 'r' || clickedPiece.color !== selPiece.color) return null;

    if (col === 7) {
      return state.legalTargets.find((m) => m.isCastle === 'K') || null;
    }
    if (col === 0) {
      return state.legalTargets.find((m) => m.isCastle === 'Q') || null;
    }
    return null;
  }

  function handleSquareClick(row, col) {
    if (!isHumanTurn()) return;

    // 1. Friendly castling via clicking own rook while king is selected
    const rookCastle = findCastleMoveByRookClick(row, col);
    if (rookCastle) {
      attemptMove(rookCastle.from.row, rookCastle.from.col, rookCastle.to.row, rookCastle.to.col, false);
      return;
    }

    // 2. If a square is already selected and clicked square is a legal target -> move!
    if (state.selected) {
      if (state.selected.row === row && state.selected.col === col) {
        clearSelection();
        return;
      }
      const isTarget = state.legalTargets.some((m) => m.to.row === row && m.to.col === col);
      if (isTarget) {
        attemptMove(state.selected.row, state.selected.col, row, col, false);
        return;
      }
    }

    // 3. Otherwise, if clicked square holds own piece -> select it
    const piece = state.engine.getPiece(row, col);
    if (piece && piece.color === state.engine.turn) {
      selectSquare(row, col);
    } else {
      clearSelection();
    }
  }

  function getSquareFromPoint(clientX, clientY) {
    const el = document.elementFromPoint(clientX, clientY);
    if (!el) return null;
    const sq = el.closest('.square');
    if (!sq || !dom.boardGrid.contains(sq)) return null;
    return {
      row: parseInt(sq.dataset.row, 10),
      col: parseInt(sq.dataset.col, 10),
      el: sq,
    };
  }

  function onBoardPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    if (!isHumanTurn()) return;

    const sqEl = e.target.closest('.square');
    if (!sqEl) return;
    const row = parseInt(sqEl.dataset.row, 10);
    const col = parseInt(sqEl.dataset.col, 10);

    // If clicking a legal target or castling rook for an already-selected piece, execute immediately on click
    if (state.selected) {
      const rookCastle = findCastleMoveByRookClick(row, col);
      const isTarget = state.legalTargets.some((m) => m.to.row === row && m.to.col === col);
      if (rookCastle || isTarget) {
        handleSquareClick(row, col);
        return;
      }
    }

    const piece = state.engine.getPiece(row, col);
    if (!piece || piece.color !== state.engine.turn) {
      clearSelection();
      return;
    }

    const wasAlreadySelected =
      state.selected && state.selected.row === row && state.selected.col === col;

    // Select immediately so legal hints appear under the finger/cursor
    if (!wasAlreadySelected) {
      selectSquare(row, col);
    }

    const sqRect = sqEl.getBoundingClientRect();
    state.drag = {
      fromRow: row,
      fromCol: col,
      piece,
      startX: e.clientX,
      startY: e.clientY,
      sqSize: sqRect.width,
      active: false,
      wasAlreadySelected,
      hoveredEl: null,
    };
  }

  function onWindowPointerMove(e) {
    const d = state.drag;
    if (!d) return;

    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;

    if (!d.active && Math.hypot(dx, dy) > 6) {
      d.active = true;
      const srcWrap = dom.boardGrid.querySelector(
        `[data-row="${d.fromRow}"][data-col="${d.fromCol}"] .piece-wrap`
      );
      if (srcWrap) srcWrap.classList.add('dragging-source');

      dom.dragGhost.innerHTML = '';
      dom.dragGhost.style.width = `${d.sqSize}px`;
      dom.dragGhost.style.height = `${d.sqSize}px`;
      dom.dragGhost.appendChild(createPieceElement(d.piece));
      dom.dragGhost.classList.remove('hidden');
    }

    if (d.active) {
      dom.dragGhost.style.left = `${e.clientX}px`;
      dom.dragGhost.style.top = `${e.clientY}px`;

      const hit = getSquareFromPoint(e.clientX, e.clientY);
      if (d.hoveredEl && (!hit || hit.el !== d.hoveredEl)) {
        d.hoveredEl.classList.remove('drag-over');
        d.hoveredEl = null;
      }
      if (hit) {
        const isLegal = state.legalTargets.some((m) => m.to.row === hit.row && m.to.col === hit.col);
        if (isLegal) {
          hit.el.classList.add('drag-over');
          d.hoveredEl = hit.el;
        }
      }
    }
  }

  function onWindowPointerUp(e) {
    const d = state.drag;
    if (!d) return;
    state.drag = null;

    if (d.hoveredEl) {
      d.hoveredEl.classList.remove('drag-over');
    }
    dom.dragGhost.classList.add('hidden');
    dom.dragGhost.innerHTML = '';

    if (d.active) {
      const srcWrap = dom.boardGrid.querySelector(
        `[data-row="${d.fromRow}"][data-col="${d.fromCol}"] .piece-wrap`
      );
      if (srcWrap) srcWrap.classList.remove('dragging-source');

      const hit = getSquareFromPoint(e.clientX, e.clientY);
      if (hit) {
        const isLegal = state.legalTargets.some((m) => m.to.row === hit.row && m.to.col === hit.col);
        if (isLegal) {
          attemptMove(d.fromRow, d.fromCol, hit.row, hit.col, true);
          return;
        }
        // Check drop on castling rook
        const rookCastle = findCastleMoveByRookClick(hit.row, hit.col);
        if (rookCastle) {
          attemptMove(rookCastle.from.row, rookCastle.from.col, rookCastle.to.row, rookCastle.to.col, true);
          return;
        }
      }
      // Dropped illegally: keep selected if dropped on self, else keep selection visible
      renderBoard();
    } else if (d.wasAlreadySelected) {
      // Plain click on already-selected piece toggles it off
      clearSelection();
    }
  }

  // =========================================================
  // 弹窗交互：升变、对局结束、确认、走法课堂
  // =========================================================
  function openPromotionModal(color) {
    const types = ['q', 'r', 'b', 'n'];
    dom.promoChoices.innerHTML = '';
    types.forEach((type) => {
      const info = ChessI18n.getPieceInfo(type);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'promo-choice';
      btn.innerHTML = `${ChessPieces.buildPieceSVG(color, type)}<span>${t('promoChoiceLabel', { full: info.full, short: info.short })}</span>`;
      btn.addEventListener('click', () => {
        const pending = state.pendingPromotion;
        dom.promoModal.classList.add('hidden');
        if (pending) {
          commitMove(
            pending.from.row,
            pending.from.col,
            pending.to.row,
            pending.to.col,
            type,
            pending.skipAnimation
          );
        }
      });
      dom.promoChoices.appendChild(btn);
    });
    dom.promoModal.classList.remove('hidden');
  }

  function renderGameOverEloPanel(elo, status, calibratingProgress) {
    if (!dom.gameoverEloPanel) return;
    if (!elo) {
      dom.gameoverEloPanel.classList.add('hidden');
      dom.gameoverEloPanel.innerHTML = '';
      return;
    }

    if (elo.needsMoreMoves || (!elo.white && !elo.black)) {
      dom.gameoverEloPanel.innerHTML = `
        <div class="gameover-elo-head-row">
          <div class="gameover-elo-heading">${escapeHtml(t('gameoverEloHeading'))}</div>
        </div>
        <div class="gameover-elo-short-note">${escapeHtml(t('eloNeedMoreMoves'))}</div>`;
      dom.gameoverEloPanel.classList.remove('hidden');
      return;
    }

    let badgeHtml = '';
    if (calibratingProgress) {
      badgeHtml = `<span class="elo-source-badge is-calibrating">${escapeHtml(
        t('eloCalibratingSf', { done: calibratingProgress.done, total: calibratingProgress.total })
      )}</span>`;
    } else if (elo.source === 'stockfish') {
      badgeHtml = `<span class="elo-source-badge is-sf">${escapeHtml(t('eloSourceSf'))}</span>`;
    } else {
      badgeHtml = `<span class="elo-source-badge is-fast">${escapeHtml(t('eloSourceFast'))}</span>`;
    }

    const renderSideCard = (side, sideData) => {
      const ico = side === 'w' ? '♔' : '♚';
      const name = escapeHtml(getDisplayName(side));
      const isWinner = status && status.winner === side;
      if (!sideData) {
        return `
          <div class="gameover-elo-card">
            <div class="gameover-elo-player">${ico} ${name}</div>
            <div class="gameover-elo-num">—</div>
          </div>`;
      }
      const tier = escapeHtml(t(sideData.tierKey || ChessCoach.getEloRankKey(sideData.elo)));
      const acc = escapeHtml(t('gameoverEloAcc', { acc: sideData.accuracy }));
      return `
        <div class="gameover-elo-card${isWinner ? ' is-winner' : ''}">
          <div class="gameover-elo-player">${ico} ${name}</div>
          <div class="gameover-elo-num">${sideData.elo}</div>
          <div class="gameover-elo-meta">
            <span class="gameover-elo-tier">${tier}</span>
            <span class="gameover-elo-acc">${acc}</span>
          </div>
        </div>`;
    };

    dom.gameoverEloPanel.innerHTML = `
      <div class="gameover-elo-head-row">
        <div class="gameover-elo-heading">${escapeHtml(t('gameoverEloHeading'))}</div>
        ${badgeHtml}
      </div>
      <div class="gameover-elo-grid">
        ${renderSideCard('w', elo.white)}
        ${renderSideCard('b', elo.black)}
      </div>`;
    dom.gameoverEloPanel.classList.remove('hidden');
  }

  function calibrateGameOverEloWithStockfish(expectedSig, status) {
    if (
      typeof ChessStockfish === 'undefined' ||
      typeof ChessStockfish.evaluateGamePositions !== 'function' ||
      !ChessStockfish.isSupported() ||
      typeof ChessCoach === 'undefined' ||
      typeof ChessCoach.extractGameReviewTimeline !== 'function'
    ) {
      return;
    }

    const timeline = ChessCoach.extractGameReviewTimeline(state.engine);
    if (!timeline || timeline.positions.length < 3) return;
    if (!timeline.isOver && timeline.plies < 6) return;
    if (timeline.isOver && !timeline.endedByMate && timeline.plies < 4) return;

    const myToken = ++state.eloSfToken;
    const isBotMode = state.mode === 'ai' || state.mode === 'teach';
    const opts = isBotMode
      ? { botSide: state.humanColor === 'w' ? 'b' : 'w', botElo: getActiveBotElo(), source: 'stockfish' }
      : { source: 'stockfish' };
    const totalPos = timeline.positions.length;

    const currentFast = state.liveEloCache.sig === expectedSig ? state.liveEloCache.data : computeLiveGameElo();
    renderGameOverEloPanel(currentFast, status, { done: 0, total: totalPos });

    ChessStockfish.evaluateGamePositions(timeline.positions, {
      shouldCancel: () => myToken !== state.eloSfToken || getLiveEloSignature() !== expectedSig,
      onProgress: (done, total) => {
        if (myToken !== state.eloSfToken || getLiveEloSignature() !== expectedSig) return;
        if (!dom.gameoverModal.classList.contains('hidden')) {
          renderGameOverEloPanel(currentFast, status, { done, total });
        }
      },
    })
      .then((whiteCpTimeline) => {
        if (myToken !== state.eloSfToken || getLiveEloSignature() !== expectedSig) return;
        if (!whiteCpTimeline) {
          if (!dom.gameoverModal.classList.contains('hidden')) {
            renderGameOverEloPanel(currentFast, status, null);
          }
          return;
        }
        const sfElo = ChessCoach.computeEloFromPositionEvals(whiteCpTimeline, timeline, opts);
        if (!sfElo) return;

        state.liveEloCache = { sig: expectedSig, data: sfElo };
        if (state.pgn.activeId) {
          const rec = state.pgn.records.find((r) => r.id === state.pgn.activeId);
          if (rec && Array.isArray(rec.moves) && rec.moves.length === sfElo.plies) {
            rec.eloEstimate = sfElo;
            saveSavedPgnRecords();
          }
        }
        if (!dom.gameoverModal.classList.contains('hidden')) {
          renderGameOverEloPanel(sfElo, status, null);
        }
        renderHistory();
        if (dom.pgnModal && !dom.pgnModal.classList.contains('hidden') && state.pgn.tab === 'records') {
          renderPgnRecordsList();
        }
      })
      .catch(() => {
        if (myToken !== state.eloSfToken || getLiveEloSignature() !== expectedSig) return;
        if (!dom.gameoverModal.classList.contains('hidden')) {
          renderGameOverEloPanel(currentFast, status, null);
        }
      });
  }

  function showGameOverModal() {
    const status = state.engine.getGameStatus();
    if (!status.isOver) return;

    if (status.winner) {
      dom.gameoverEmoji.textContent =
        state.mode === 'lan' && status.winner !== state.lan.myColor ? '💪' : '🏆';
      dom.gameoverTitle.textContent = t('gameoverWinHeadline', { name: getDisplayName(status.winner) });
    } else {
      dom.gameoverEmoji.textContent = '🤝';
      dom.gameoverTitle.textContent = t('gameoverDrawHeadline');
    }
    const totalRounds = Math.ceil(state.engine.history.length / 2);
    dom.gameoverReason.textContent = ChessI18n.formatGameReason(status);
    dom.gameoverStats.innerHTML = `
      <span>${t('gameoverStatMoves', { n: state.engine.history.length })}</span>
      <span>${t('gameoverStatRounds', { n: totalRounds })}</span>
    `;

    // Estimate both players' performance Elo at the end of every game
    const endNow = Date.now();
    if (!state.gameStartedAt) state.gameStartedAt = endNow;
    touchGameActiveTime(endNow);
    if (!state.gameEndedAt) state.gameEndedAt = endNow;
    const sig = getLiveEloSignature();
    const elo = computeLiveGameElo();
    const autoSaved = autoArchiveFinishedGame(elo);
    renderGameOverEloPanel(elo, status, null);
    renderGameOverAiUsage();

    if (dom.gameoverArchiveNote) {
      dom.gameoverArchiveNote.classList.toggle('hidden', !autoSaved);
      if (autoSaved) {
        dom.gameoverArchiveNote.textContent = t('gameoverAutoSaved');
      }
    }

    const lanLive = lanIsReady();
    dom.btnGameoverSwap.classList.toggle('hidden', !lanLive);
    dom.btnGameoverAgain.textContent = lanLive ? t('btnInviteAgain') : t('btnPlayAgain');
    dom.gameoverModal.classList.remove('hidden');

    // Upgrade instant calibrated Elo with full-strength Stockfish 19 WASM review in the background
    if (elo && !elo.needsMoreMoves && elo.source !== 'stockfish') {
      calibrateGameOverEloWithStockfish(sig, status);
    }
  }

  function openConfirmModal(title, message, onConfirm, opts) {
    const options = opts || {};
    dom.confirmTitle.textContent = title;
    dom.confirmMessage.textContent = message;
    dom.btnConfirmOk.textContent = options.okText || t('btnConfirm');
    dom.btnConfirmOk.classList.toggle('btn-confirm-danger', Boolean(options.danger));
    confirmCallback = onConfirm;
    dom.confirmModal.classList.remove('hidden');
  }

  function closeConfirmModal() {
    dom.confirmModal.classList.add('hidden');
    dom.btnConfirmOk.textContent = t('btnConfirm');
    dom.btnConfirmOk.classList.remove('btn-confirm-danger');
    confirmCallback = null;
  }

  function populateGuideModal() {
    const order = ['k', 'q', 'r', 'b', 'n', 'p'];
    dom.guidePiecesGrid.innerHTML = order
      .map((type) => {
        const info = ChessI18n.getPieceInfo(type);
        return `
          <div class="guide-piece-card">
            <div class="guide-piece-icon">${ChessPieces.buildPieceSVG('w', type)}</div>
            <div class="guide-piece-body">
              <strong>${t('promoChoiceLabel', { full: info.full, short: info.short })}<span class="guide-piece-val">${info.value}</span></strong>
              <p>${info.tip}</p>
            </div>
          </div>`;
      })
      .join('');
  }

  // =========================================================
  // 控制按钮功能
  // =========================================================
  function startNewGame() {
    stopReplayAutoPlay();
    cancelAI();
    stopClockLoop();
    state.engine.reset();
    state.gameOrigin = 'self';
    state.gameStartedAt = null;
    state.gameEndedAt = null;
    state.gameActiveMs = 0;
    state.gameLastActivityAt = null;
    state.gameDailyActiveMs = {};
    state.liveEloCache = { sig: '', data: null };
    state.eloSfToken++;
    state.autoSavedGameSig = '';
    state.gameAiUsage =
      typeof ChessCoach !== 'undefined' && ChessCoach.createEmptyAiUsage
        ? ChessCoach.createEmptyAiUsage()
        : { calls: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, totalTokens: 0, costUsd: 0, primaryModel: '', models: {}, estimated: false };
    state.coachUsageExpanded = false;
    state.pgn.activeId = null;
    state.pgn.activeTitle = '';
    state.selected = null;
    state.legalTargets = [];
    state.hintMove = null;
    state.pendingPromotion = null;
    state.gameOverShown = false;
    state.reviewPly = null;
    clearCoachEval();
    resetClocks(state.timeMinutes);

    if (state.mode === 'lan') {
      state.flipped = state.lan.myColor === 'b';
      state.lan.resumable = false;
    } else if (state.mode === 'ai' || state.mode === 'teach') {
      state.flipped = state.humanColor === 'b';
    } else if (state.autoFlip) {
      state.flipped = false;
    }

    dom.gameoverModal.classList.add('hidden');
    dom.promoModal.classList.add('hidden');

    saveGameState();
    renderAll();
    warmUpStockfishIfNeeded();
    maybeTriggerAI();
  }

  function handleUndo() {
    if (state.mode === 'lan') {
      if (lanIsReady() && state.engine.history.length > 0) sendLanRequest('undo');
      return;
    }
    if (state.engine.history.length === 0 || state.pendingPromotion) return;

    cancelAI();
    state.selected = null;
    state.legalTargets = [];
    state.teachSafetyMap = null;
    state.hintMove = null;
    state.gameOverShown = false;
    state.gameEndedAt = null;
    state.eloSfToken++;
    state.autoSavedGameSig = '';
    state.reviewPly = null;
    clearCoachEval();
    dom.gameoverModal.classList.add('hidden');

    if (state.mode === 'ai' || state.mode === 'teach') {
      // Undo back to human's turn
      const currentTurn = state.engine.turn;
      if (currentTurn === state.humanColor && state.engine.history.length >= 2) {
        state.engine.undoMove();
        state.engine.undoMove();
      } else {
        state.engine.undoMove();
      }
    } else {
      state.engine.undoMove();
      if (state.autoFlip) {
        state.flipped = state.engine.turn === 'b';
      }
    }

    ChessSound.playMove();
    ensureClockRunning();
    if (state.engine.history.length > 0) syncCurrentSelfGameRecord();
    saveGameState();
    renderAll();
    preAnalyzeForCoach();
  }

  async function handleHint() {
    if (isPuzzleActive()) {
      showPuzzleHint();
      return;
    }
    if (!isHumanTurn()) return;
    const startPly = state.engine.history.length;
    const startTurn = state.engine.turn;
    const snapshot = state.engine.clone();
    const snapFen = snapshot.toFEN();

    let best = null;
    let sfCandidates = null;

    if (typeof ChessStockfish !== 'undefined' && ChessStockfish.isSupported()) {
      dom.btnHint.disabled = true;
      try {
        const sfRes = await ChessStockfish.analyzePosition(snapshot, { profile: 'hint' });
        if (sfRes && sfRes.bestMove) {
          best = sfRes.bestMove;
          sfCandidates = sfRes.candidates || null;
          if (sfCandidates && sfCandidates[0]) {
            updateEvalBarFromStockfish(startTurn, sfCandidates[0].scoreType, sfCandidates[0].scoreValue, snapFen);
          }
        }
      } catch (_) {}
      if (state.engine.history.length !== startPly || state.engine.turn !== startTurn || !isHumanTurn()) {
        renderControls();
        return;
      }
    }

    if (!best) {
      best = ChessAI.findBestMove(state.engine, 'hint');
    }
    if (!best) {
      renderControls();
      return;
    }

    const info = ChessAI.analyzeHint(state.engine, best);
    state.hintMove = {
      from: best.from,
      to: best.to,
      info,
    };
    state.selected = null;
    state.legalTargets = [];
    renderBoard();
    renderStatusCard();
    renderControls();

    if (
      isAiCoachAllowedInCurrentMode() &&
      state.coachEnabled &&
      state.coachAiStatus === 'enabled' &&
      typeof ChessCoach !== 'undefined' &&
      typeof ChessCoach.buildLLMContext === 'function'
    ) {
      const resetToken = state.coachToken;
      const seq = ++state.coachAiSeq;
      state.coachAiThinking = true;
      state.coachCustomReply = {
        text: t('coachThinking'),
        tier: 'excellent',
        badgeText: t('coachBadge_hint'),
        interrupt: false,
      };
      renderCoachCard(false, false);

      const ctx = ChessCoach.buildLLMContext(state.engine, {
        gameMode: state.mode,
        mySide: getCoachPerspectiveColor(),
        perspective: 'self',
        hintMove: best,
        hintReason: ChessI18n.formatHint(info),
      });
      if (sfCandidates && sfCandidates.length > 0 && typeof ChessStockfish !== 'undefined') {
        ctx.topMoves = sfCandidates
          .map((c) => ChessStockfish.formatCandidateForLLM(c))
          .filter(Boolean);
      }

      requestOpenAICoach('hint', ctx, '', 10000).then((res) => {
        if (resetToken !== state.coachToken || seq !== state.coachAiSeq || !state.coachEnabled) return;
        state.coachAiThinking = false;
        if (res.ok && res.reply) {
          state.coachCustomReply = {
            text: res.reply,
            tier: 'excellent',
            badgeText: t('coachBadge_hint'),
            interrupt: true,
          };
          renderCoachCard(true, true);
        } else {
          state.coachCustomReply = null;
          renderCoachCard(false, false);
        }
      });
    }
  }

  // =========================================================
  // 局域网联机（WebRTC 点对点，无需服务器）
  // =========================================================
  const LAN_REQ_KEYS = {
    undo: { ask: 'reqUndoAsk', title: 'reqUndoTitle', msg: 'reqUndoMsg', ok: 'reqUndoOk', no: 'reqUndoNo' },
    draw: { ask: 'reqDrawAsk', title: 'reqDrawTitle', msg: 'reqDrawMsg', ok: 'reqDrawOk', no: 'reqDrawNo' },
    rematch: { ask: 'reqRematchAsk', title: 'reqRematchTitle', msg: 'reqRematchMsg', ok: 'reqRematchOk', no: 'reqRematchNo' },
    rematch_swap: { ask: 'reqSwapAsk', title: 'reqSwapTitle', msg: 'reqSwapMsg', ok: 'reqSwapOk', no: 'reqSwapNo' },
  };

  function getLanReqText(kind) {
    const k = LAN_REQ_KEYS[kind];
    if (!k) return null;
    return {
      ask: t(k.ask),
      title: t(k.title),
      msg: (name) => t(k.msg, { name }),
      ok: t(k.ok),
      no: t(k.no),
    };
  }

  function lanPeerColor() {
    return state.lan.myColor === 'w' ? 'b' : 'w';
  }

  function lanIsReady() {
    return state.mode === 'lan' && state.lan.phase === 'connected' && state.lan.ready;
  }

  function lanSend(obj) {
    return state.lan.conn ? state.lan.conn.send(obj) : false;
  }

  function cleanName(raw, fallback) {
    const s = String(raw || '').trim().slice(0, 10);
    return s || fallback;
  }

  let toastTimer = null;
  function showToast(text, kind) {
    dom.toast.textContent = text;
    dom.toast.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dom.toast.classList.remove('show'), 2800);
  }

  function serializeMoves() {
    return state.engine.history.map((m) => ({
      fr: m.from.row,
      fc: m.from.col,
      tr: m.to.row,
      tc: m.to.col,
      p: m.promotion || null,
    }));
  }

  function saveLanSession() {
    if (
      state.mode !== 'lan' ||
      state.lan.method !== 'room' ||
      state.lan.roomCode.length !== 6 ||
      !state.lan.everConnected
    ) {
      return;
    }
    try {
      sessionStorage.setItem(
        STORAGE_LAN_SESSION_KEY,
        JSON.stringify({
          savedAt: Date.now(),
          roomCode: state.lan.roomCode,
          isHost: state.lan.isHost,
          myColor: state.lan.myColor,
          myName: state.lan.myName,
          peerName: state.lan.peerName,
          timeMinutes: state.timeMinutes,
          remainingMs: { w: state.remainingMs.w, b: state.remainingMs.b },
          moves: serializeMoves(),
          manualResult: state.engine.manualResult,
          undoDeclinedCounts: state.lan.undoDeclinedCounts,
          peerUndoDeclinedCounts: state.lan.peerUndoDeclinedCounts,
        })
      );
    } catch (_) {}
  }

  function clearLanSession() {
    try {
      sessionStorage.removeItem(STORAGE_LAN_SESSION_KEY);
    } catch (_) {}
  }

  function restoreLanSessionOnInit() {
    try {
      const raw = sessionStorage.getItem(STORAGE_LAN_SESSION_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data || !data.savedAt || Date.now() - data.savedAt > LAN_SESSION_TTL_MS) {
        clearLanSession();
        return false;
      }
      const code = ChessLAN.normalizeRoomCode(data.roomCode);
      if (code.length !== 6) {
        clearLanSession();
        return false;
      }

      state.mode = 'lan';
      state.lan.method = 'room';
      state.lan.roomCode = code;
      state.lan.isHost = Boolean(data.isHost);
      state.lan.myColor = data.myColor === 'b' ? 'b' : 'w';
      state.lan.myName = cleanName(data.myName, '');
      state.lan.peerName = cleanName(data.peerName, '');
      state.lan.everConnected = true;

      const mins = [0, 10, 15, 30].includes(Number(data.timeMinutes)) ? Number(data.timeMinutes) : 0;
      resetClocks(mins);
      if (mins > 0 && data.remainingMs) {
        state.remainingMs = {
          w: Math.max(0, Number(data.remainingMs.w) || 0),
          b: Math.max(0, Number(data.remainingMs.b) || 0),
        };
      }

      const eng = new ChessEngine();
      if (Array.isArray(data.moves)) {
        for (const m of data.moves) {
          if (!eng.makeMove(m.fr, m.fc, m.tr, m.tc, m.p)) break;
        }
      }
      if (data.manualResult) eng.manualResult = data.manualResult;
      state.engine = eng;
      state.lan.undoDeclinedCounts =
        data.undoDeclinedCounts && typeof data.undoDeclinedCounts === 'object'
          ? Object.assign(Object.create(null), data.undoDeclinedCounts)
          : Object.create(null);
      state.lan.peerUndoDeclinedCounts =
        data.peerUndoDeclinedCounts && typeof data.peerUndoDeclinedCounts === 'object'
          ? Object.assign(Object.create(null), data.peerUndoDeclinedCounts)
          : Object.create(null);
      state.flipped = state.lan.myColor === 'b';
      state.gameOverShown = eng.getGameStatus().isOver;
      return true;
    } catch (_) {
      clearLanSession();
      return false;
    }
  }

  function applyMoveSequence(moves, manualResult) {
    const eng = new ChessEngine();
    if (Array.isArray(moves)) {
      for (const m of moves) {
        if (!eng.makeMove(m.fr, m.fc, m.tr, m.tc, m.p)) break;
      }
    }
    if (manualResult) eng.manualResult = manualResult;
    state.engine = eng;
    clearBoardInteraction();
    clearCoachEval();
    if (eng.history.length === 0) resetLanUndoLimits();
    state.lan.overdueMs = 0;
    state.gameOverShown = eng.getGameStatus().isOver;
    if (!state.gameOverShown) dom.gameoverModal.classList.add('hidden');
  }

  function buildSyncPayload() {
    return {
      moves: serializeMoves(),
      manualResult: state.engine.manualResult,
      timeMinutes: state.timeMinutes,
      remainingMs: { w: state.remainingMs.w, b: state.remainingMs.b },
      hostColor: state.lan.myColor,
    };
  }

  function clearBoardInteraction() {
    state.selected = null;
    state.legalTargets = [];
    state.teachSafetyMap = null;
    state.hintMove = null;
    state.pendingPromotion = null;
    dom.promoModal.classList.add('hidden');
  }

  // 加入者：采用房主发来的棋局（用于开局、断线续下与纳错同步）
  function applyLanSync(msg) {
    stopClockLoop();
    state.lan.myColor = msg.hostColor === 'w' ? 'b' : 'w';
    const mins = [0, 10, 15, 30].includes(Number(msg.timeMinutes)) ? Number(msg.timeMinutes) : 0;
    resetClocks(mins);
    if (mins > 0 && msg.remainingMs) {
      state.remainingMs = {
        w: Math.max(0, Number(msg.remainingMs.w) || 0),
        b: Math.max(0, Number(msg.remainingMs.b) || 0),
      };
    }
    const eng = new ChessEngine();
    if (Array.isArray(msg.moves)) {
      for (const m of msg.moves) {
        if (!eng.makeMove(m.fr, m.fc, m.tr, m.tc, m.p)) break;
      }
    }
    if (msg.manualResult) eng.manualResult = msg.manualResult;
    state.engine = eng;
    state.flipped = state.lan.myColor === 'b';
    clearBoardInteraction();
    clearCoachEval();
    if (eng.history.length === 0) resetLanUndoLimits();
    state.lan.overdueMs = 0;
    state.gameOverShown = eng.getGameStatus().isOver;
    if (!state.gameOverShown) dom.gameoverModal.classList.add('hidden');
    state.lan.ready = true;
  }

  function resetLanGame(swap) {
    stopClockLoop();
    state.engine.reset();
    if (swap) state.lan.myColor = lanPeerColor();
    state.flipped = state.lan.myColor === 'b';
    resetClocks(state.timeMinutes);
    clearBoardInteraction();
    clearCoachEval();
    state.gameOverShown = false;
    state.lan.overdueMs = 0;
    state.lan.pendingIn = null;
    state.lan.pendingOut = null;
    resetLanUndoLimits();
    dom.gameoverModal.classList.add('hidden');
    closeRequestModal();
    ChessSound.playCastle();
    const sideLabel = state.lan.myColor === 'w' ? t('toastSideWhiteFirst') : t('toastSideBlackSecond');
    showToast(t('toastNewGame', { side: sideLabel }), 'ok');
    saveLanSession();
    renderAll();
  }

  function undoToLength(len) {
    while (state.engine.history.length > len && state.engine.history.length > 0) {
      state.engine.undoMove();
    }
    clearBoardInteraction();
    clearCoachEval();
    state.gameOverShown = false;
    state.lan.overdueMs = 0;
    dom.gameoverModal.classList.add('hidden');
    stopClockLoop();
    saveLanSession();
    ensureClockRunning();
  }

  function requestResync() {
    if (state.lan.isHost) lanSend(Object.assign({ t: 'sync' }, buildSyncPayload()));
    else lanSend({ t: 'sync_req' });
  }

  function applyRemoteMove(msg) {
    if (!lanIsReady()) return;
    const peer = lanPeerColor();
    const engine = state.engine;
    if (engine.getGameStatus().isOver || engine.turn !== peer || msg.ply !== engine.history.length) {
      requestResync();
      return;
    }
    const legal = engine
      .getLegalMovesForSquare(msg.fr, msg.fc)
      .some(
        (m) =>
          m.to.row === msg.tr &&
          m.to.col === msg.tc &&
          (!m.promotion || m.promotion === (msg.p || 'q'))
      );
    if (!legal) {
      requestResync();
      return;
    }
    if (state.timeMinutes > 0 && typeof msg.rem === 'number') {
      state.remainingMs[peer] = Math.max(0, msg.rem);
    }
    commitMove(msg.fr, msg.fc, msg.tr, msg.tc, msg.p || null, false, true);
  }

  const MAX_LAN_UNDO_DECLINES = 2;

  function getUndoPositionKey() {
    return `${state.engine.history.length}|${state.engine.toFEN()}`;
  }

  function getMyUndoDeclinesHere() {
    return Number(state.lan.undoDeclinedCounts[getUndoPositionKey()] || 0);
  }

  function isLanUndoLockedHere() {
    return getMyUndoDeclinesHere() >= MAX_LAN_UNDO_DECLINES;
  }

  function resetLanUndoLimits() {
    state.lan.undoDeclinedCounts = Object.create(null);
    state.lan.peerUndoDeclinedCounts = Object.create(null);
    state.lan.pendingOutPosKey = '';
    state.lan.pendingInPosKey = '';
  }

  function sendLanRequest(kind) {
    if (!lanIsReady() || state.lan.pendingOut || state.lan.pendingIn) return;
    if (kind === 'undo' && isLanUndoLockedHere()) {
      showToast(t('toastUndoLimitReached'), 'warn');
      renderControls();
      return;
    }
    state.lan.pendingOut = kind;
    state.lan.pendingOutPosKey = kind === 'undo' ? getUndoPositionKey() : '';
    lanSend({ t: 'req', kind });
    state.selected = null;
    state.legalTargets = [];
    showToast(t('toastReqSent', { ask: getLanReqText(kind).ask }));
    renderAll();
  }

  function cancelLanRequest() {
    if (!state.lan.pendingOut) return;
    lanSend({ t: 'cancel_req', kind: state.lan.pendingOut });
    state.lan.pendingOut = null;
    state.lan.pendingOutPosKey = '';
    renderAll();
  }

  function openRequestModal(kind) {
    const info = getLanReqText(kind);
    dom.requestTitle.textContent = info.title;
    dom.requestMessage.textContent = info.msg(getDisplayName(lanPeerColor()));
    dom.btnRequestAccept.textContent = info.ok;
    dom.btnRequestDecline.textContent = info.no;
    dom.requestModal.classList.remove('hidden');
  }

  function closeRequestModal() {
    dom.requestModal.classList.add('hidden');
  }

  function finishLanDraw() {
    stopClockLoop();
    state.engine.declareDraw(t('reasonDrawAgreed'));
    state.gameOverShown = true;
    ChessSound.playDraw();
    saveLanSession();
    renderAll();
    showGameOverModal();
  }

  function respondLanRequest(accept) {
    const kind = state.lan.pendingIn;
    const posKey = state.lan.pendingInPosKey || getUndoPositionKey();
    closeRequestModal();
    if (!kind) return;
    state.lan.pendingIn = null;
    state.lan.pendingInPosKey = '';

    if (!accept) {
      let limitReached = false;
      if (kind === 'undo') {
        const nextCount = Number(state.lan.peerUndoDeclinedCounts[posKey] || 0) + 1;
        state.lan.peerUndoDeclinedCounts[posKey] = nextCount;
        limitReached = nextCount >= MAX_LAN_UNDO_DECLINES;
        saveLanSession();
      }
      lanSend({ t: 'resp', kind, accept: false, limitReached });
      renderAll();
      return;
    }

    if (kind === 'undo') {
      const requester = lanPeerColor();
      const len = state.engine.history.length;
      if (len === 0) {
        lanSend({ t: 'resp', kind, accept: false });
        renderAll();
        return;
      }
      // 若我已应了一手，则一并退回，让请求方重新走
      const plies = state.engine.turn === requester && len >= 2 ? 2 : 1;
      const targetLen = len - plies;
      lanSend({ t: 'resp', kind, accept: true, targetLen });
      undoToLength(targetLen);
      ChessSound.playMove();
      showToast(t('toastUndoAgreed'));
      renderAll();
    } else if (kind === 'draw') {
      lanSend({ t: 'resp', kind, accept: true });
      finishLanDraw();
    } else {
      lanSend({ t: 'resp', kind, accept: true });
      resetLanGame(kind === 'rematch_swap');
    }
  }

  function handleLanResponse(msg) {
    const info = getLanReqText(msg.kind);
    if (!info || state.lan.pendingOut !== msg.kind) return;
    const posKey = state.lan.pendingOutPosKey || getUndoPositionKey();
    state.lan.pendingOut = null;
    state.lan.pendingOutPosKey = '';
    if (!msg.accept) {
      if (msg.kind === 'undo') {
        const prev = Number(state.lan.undoDeclinedCounts[posKey] || 0);
        const nextCount = msg.limitReached ? Math.max(MAX_LAN_UNDO_DECLINES, prev + 1) : prev + 1;
        state.lan.undoDeclinedCounts[posKey] = nextCount;
        saveLanSession();
        const remaining = MAX_LAN_UNDO_DECLINES - nextCount;
        if (remaining <= 0) {
          showToast(t('toastUndoLimitReached'), 'warn');
        } else {
          showToast(t('toastUndoDeclinedLeft', { n: remaining }), 'warn');
        }
      } else {
        showToast(t('toastPeerDeclined', { ask: info.ask }), 'warn');
      }
      renderAll();
      return;
    }
    if (msg.kind === 'undo') {
      undoToLength(Math.max(0, Number(msg.targetLen) || 0));
      ChessSound.playMove();
      showToast(t('toastUndoAcceptedPeer'), 'ok');
      renderAll();
    } else if (msg.kind === 'draw') {
      finishLanDraw();
    } else {
      resetLanGame(msg.kind === 'rematch_swap');
    }
  }

  function handleLanMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.t) {
      case 'hello':
        state.lan.peerName = cleanName(msg.name, '') || state.lan.peerName;
        if (state.lan.isHost) {
          if (msg.isReconnect && Array.isArray(msg.moves)) {
            const localMoves = serializeMoves();
            const merged = ChessLAN.reconcileMoves(localMoves, msg.moves, true, ChessEngine);
            if (merged.source === 'remote') {
              applyMoveSequence(merged.moves, msg.manualResult || state.engine.manualResult);
              if (state.timeMinutes > 0 && msg.remainingMs) {
                const peer = lanPeerColor();
                if (typeof msg.remainingMs[peer] === 'number') {
                  state.remainingMs[peer] = Math.max(0, msg.remainingMs[peer]);
                }
              }
              ChessSound.playMove();
              showToast(t('toastSyncedRemoteMove'), 'ok');
              lanSend(Object.assign({ t: 'sync' }, buildSyncPayload()));
            } else if (merged.source === 'local' && localMoves.length !== msg.moves.length) {
              lanSend(Object.assign({ t: 'sync' }, buildSyncPayload()));
            }
            ensureClockRunning();
          }
          saveLanSession();
        } else if (Array.isArray(msg.moves)) {
          if (msg.isReconnect) {
            const localMoves = serializeMoves();
            const merged = ChessLAN.reconcileMoves(localMoves, msg.moves, false, ChessEngine);
            if (merged.source === 'local' && localMoves.length > msg.moves.length) {
              // 我方在断线瞬间多走出了一步合法棋，保留本地步数等待房主采纳并回传 sync
              state.lan.ready = true;
              lanSend({
                t: 'hello',
                v: 1,
                name: state.lan.myName,
                isReconnect: true,
                moves: localMoves,
                manualResult: state.engine.manualResult,
                remainingMs: { w: state.remainingMs.w, b: state.remainingMs.b },
              });
              showToast(t('toastReconnectedSyncing'), 'ok');
            } else {
              applyLanSync(msg);
              showToast(t('toastReconnected'), 'ok');
            }
            if (state.lan.myName) lanSend({ t: 'name', name: state.lan.myName });
            ensureClockRunning();
            saveLanSession();
          } else {
            applyLanSync(msg);
            ensureClockRunning();
            if (state.lan.myName) lanSend({ t: 'name', name: state.lan.myName });
            ChessSound.playCastle();
            const side = state.lan.myColor === 'w' ? t('toastSideWhiteFirst') : t('toastSideBlackSecond');
            const isRelay = state.lan.conn && state.lan.conn.transport === 'relay';
            showToast(t(isRelay ? 'toastConnectedRelay' : 'toastConnected', { side }), 'ok');
            saveLanSession();
          }
        }
        renderAll();
        break;
      case 'sync':
        if (!state.lan.isHost) {
          applyLanSync(msg);
          ensureClockRunning();
          saveLanSession();
          renderAll();
        }
        break;
      case 'sync_req':
        if (state.lan.isHost) lanSend(Object.assign({ t: 'sync' }, buildSyncPayload()));
        break;
      case 'name':
        state.lan.peerName = cleanName(msg.name, '');
        saveLanSession();
        renderPlayerBars();
        renderStatusCard();
        renderLanPanel();
        break;
      case 'move':
        applyRemoteMove(msg);
        break;
      case 'req':
        if (!LAN_REQ_KEYS[msg.kind] || !lanIsReady()) return;
        if (msg.kind === 'undo') {
          const reqPosKey = getUndoPositionKey();
          if (Number(state.lan.peerUndoDeclinedCounts[reqPosKey] || 0) >= MAX_LAN_UNDO_DECLINES) {
            // 同一局面已拒绝过 2 次，自动礼貌回绝，不再弹窗打扰
            lanSend({ t: 'resp', kind: 'undo', accept: false, limitReached: true });
            return;
          }
          state.lan.pendingInPosKey = reqPosKey;
        } else {
          state.lan.pendingInPosKey = '';
        }
        if (state.lan.pendingOut === msg.kind && msg.kind !== 'undo') {
          // 双方同时发出相同邀请：由房主直接成交
          if (state.lan.isHost) {
            state.lan.pendingOut = null;
            state.lan.pendingOutPosKey = '';
            state.lan.pendingIn = msg.kind;
            respondLanRequest(true);
          }
          return;
        }
        state.lan.pendingIn = msg.kind;
        clearBoardInteraction();
        openRequestModal(msg.kind);
        ChessSound.playCheck();
        renderAll();
        break;
      case 'cancel_req':
        if (state.lan.pendingIn === msg.kind) {
          state.lan.pendingIn = null;
          state.lan.pendingInPosKey = '';
          closeRequestModal();
          showToast(t('toastPeerWithdrew'));
          renderAll();
        }
        break;
      case 'resp':
        handleLanResponse(msg);
        break;
      case 'resign':
        if (state.engine.getGameStatus().isOver) return;
        stopClockLoop();
        state.engine.resign(lanPeerColor());
        state.gameOverShown = true;
        state.lan.pendingIn = null;
        state.lan.pendingOut = null;
        closeRequestModal();
        ChessSound.playWin();
        saveLanSession();
        renderAll();
        showGameOverModal();
        break;
      case 'timeout':
        if (state.engine.getGameStatus().isOver) return;
        if (msg.color !== 'w' && msg.color !== 'b') return;
        stopClockLoop();
        state.remainingMs[msg.color] = 0;
        state.engine.declareTimeout(msg.color);
        state.gameOverShown = true;
        ChessSound.playWin();
        saveLanSession();
        renderAll();
        showGameOverModal();
        break;
      case 'bye':
        if (
          msg.reason === 'reload' &&
          state.lan.method === 'room' &&
          state.lan.roomCode.length === 6 &&
          state.lan.everConnected
        ) {
          startLanAutoReconnect(t('toastPeerReloaded'));
        } else {
          clearLanSession();
          onLanClosed(t('toastPeerLeft'), { noAutoReconnect: true });
        }
        break;
      default:
        break;
    }
  }

  function lanCreateConnection(extraHandlers) {
    if (state.lan.conn) state.lan.conn.close();
    const handlers = Object.assign(
      {
        onOpen: () => {
          if (state.lan.conn === conn) onLanOpen();
        },
        onMessage: (msg) => {
          if (state.lan.conn === conn) handleLanMessage(msg);
        },
        onClose: (reason) => {
          if (state.lan.conn !== conn) return;
          const tip =
            reason === 'heartbeat_timeout'
              ? t('toastHeartbeatTimeout')
              : reason === 'failed'
                ? t('toastNetFailed')
                : t('toastLinkBroken');
          onLanClosed(tip);
        },
        onUnstable: () => {
          if (state.lan.conn !== conn) return;
          state.lan.unstable = true;
          renderLanPanel();
        },
        onStable: () => {
          if (state.lan.conn !== conn) return;
          state.lan.unstable = false;
          renderLanPanel();
        },
      },
      extraHandlers || {}
    );
    const conn = new ChessLAN.Connection(handlers);
    state.lan.conn = conn;
    return conn;
  }

  function onLanOpen() {
    clearTimeout(state.lan.connectTimer);
    clearTimeout(state.lan.reconnectTimer);
    state.lan.reconnectTimer = null;

    const wasReconnect = state.lan.reconnecting || state.lan.phase === 'reconnecting';
    state.lan.phase = 'connected';
    state.lan.everConnected = true;
    state.lan.reconnecting = false;
    state.lan.reconnectAttempt = 0;
    state.lan.unstable = false;
    state.lan.pendingIn = null;
    state.lan.pendingOut = null;
    state.lan.overdueMs = 0;
    hideLanError();
    dom.lanModal.classList.add('hidden');

    if (state.lan.isHost) {
      const resume =
        wasReconnect ||
        (state.lan.resumeOnConnect &&
          state.engine.history.length > 0 &&
          !state.engine.getGameStatus().isOver);
      if (!resume) {
        stopClockLoop();
        state.lan.myColor = state.lan.hostColorPref;
        state.engine.reset();
        resetClocks(state.timeMinutes);
        state.gameOverShown = false;
        dom.gameoverModal.classList.add('hidden');
      }
      clearBoardInteraction();
      state.flipped = state.lan.myColor === 'b';
      state.lan.ready = true;
      lanSend(
        Object.assign(
          { t: 'hello', v: 1, name: state.lan.myName, isReconnect: wasReconnect },
          buildSyncPayload()
        )
      );
      ChessSound.playCastle();
      if (wasReconnect) {
        showToast(t('toastReconnected'), 'ok');
      } else {
        const side = state.lan.myColor === 'w' ? t('toastSideWhiteFirst') : t('toastSideBlackSecond');
        const isRelay = state.lan.conn && state.lan.conn.transport === 'relay';
        showToast(t(isRelay ? 'toastConnectedRelay' : 'toastConnected', { side }), 'ok');
      }
    } else {
      state.lan.ready = wasReconnect;
      lanSend({
        t: 'hello',
        v: 1,
        name: state.lan.myName,
        isReconnect: wasReconnect,
        moves: wasReconnect ? serializeMoves() : undefined,
        manualResult: wasReconnect ? state.engine.manualResult : undefined,
        remainingMs: wasReconnect ? { w: state.remainingMs.w, b: state.remainingMs.b } : undefined,
      });
    }
    state.lan.resumable = false;
    if (state.lan.method === 'room' && state.lan.roomCode.length === 6) {
      state.lan.lastRoomCode = state.lan.roomCode;
    }
    dom.lanRoomCodeIn.value = '';
    saveLanSession();
    startLanNetStatsPolling();
    renderAll();
    ensureClockRunning();
  }

  function stopLanNetStatsPolling() {
    clearInterval(state.lan.netStatsTimer);
    state.lan.netStatsTimer = null;
    state.lan.netStats = null;
  }

  function formatEndpointDisplay(ep) {
    if (!ep || !ep.address) return { short: t('netFetching'), full: '' };
    const portPart = ep.port !== null && ep.port !== undefined ? ':' + ep.port : '';
    const isV6 = ep.address.includes(':');
    const full = (isV6 ? `[${ep.address}]` : ep.address) + portPart;
    if (ep.isMdns && ep.address.length > 20) {
      const base = ep.address.replace(/\.local$/i, '');
      const compact = `${base.slice(0, 6)}…${base.slice(-4)}.local${portPart}`;
      return { short: compact, full };
    }
    if (isV6 && ep.address.length > 22) {
      const compact = `[${ep.address.slice(0, 10)}…${ep.address.slice(-6)}]${portPart}`;
      return { short: compact, full };
    }
    return { short: full, full };
  }

  function formatRouteLabel(stats) {
    if (!stats) return t('netRouteDefault');
    const typeMap = {
      host: t('netRouteHost'),
      srflx: t('netRouteSrflx'),
      prflx: t('netRoutePrflx'),
      relay: t('netRouteRelay'),
    };
    const base = typeMap[stats.routeType] || t('netRouteDefault');
    return stats.protocol ? `${base} · ${stats.protocol}` : base;
  }

  function renderLanNetPanel() {
    const show = state.mode === 'lan' && state.lan.phase === 'connected';
    dom.lanNetPanel.classList.toggle('hidden', !show);
    if (!show) return;

    const stats = state.lan.netStats;
    dom.lanNetRoute.textContent = formatRouteLabel(stats);

    dom.lanNetRtt.classList.remove('rtt-good', 'rtt-fair', 'rtt-poor');
    if (stats && typeof stats.rttMs === 'number' && !Number.isNaN(stats.rttMs)) {
      const ms = stats.rttMs;
      const msText = ms < 1 ? '<1 ms' : `${Math.round(ms)} ms`;
      if (ms <= 30) {
        dom.lanNetRtt.textContent = t('netRttBest', { ms: msText });
        dom.lanNetRtt.classList.add('rtt-good');
      } else if (ms <= 100) {
        dom.lanNetRtt.textContent = t('netRttGood', { ms: msText });
        dom.lanNetRtt.classList.add('rtt-good');
      } else if (ms <= 250) {
        dom.lanNetRtt.textContent = t('netRttFair', { ms: msText });
        dom.lanNetRtt.classList.add('rtt-fair');
      } else {
        dom.lanNetRtt.textContent = t('netRttPoor', { ms: msText });
        dom.lanNetRtt.classList.add('rtt-poor');
      }
    } else {
      dom.lanNetRtt.textContent = t('netMeasuring');
    }

    const isRelay = Boolean(stats && stats.routeType === 'relay');
    if (dom.lanNetLocalLabel) {
      dom.lanNetLocalLabel.textContent = isRelay ? t('netRelayCipherLabel') : t('netLocalLabel');
    }
    if (dom.lanNetRemoteLabel) {
      dom.lanNetRemoteLabel.textContent = isRelay ? t('netRelayNodeLabel') : t('netRemoteLabel');
    }

    const localFmt = formatEndpointDisplay(stats && stats.local);
    const remoteFmt = formatEndpointDisplay(stats && stats.remote);
    dom.lanNetLocal.textContent = localFmt.short;
    dom.lanNetLocal.title = localFmt.full || localFmt.short;
    dom.lanNetRemote.textContent = remoteFmt.short;
    dom.lanNetRemote.title = remoteFmt.full || remoteFmt.short;

    const hasMdns = Boolean(
      (stats && stats.local && stats.local.isMdns) ||
        (stats && stats.remote && stats.remote.isMdns)
    );
    dom.lanNetNote.classList.toggle('hidden', !hasMdns);
  }

  async function refreshLanNetStats() {
    const conn = state.lan.conn;
    if (!conn || state.mode !== 'lan' || state.lan.phase !== 'connected') return;
    const stats = await conn.getNetworkStats();
    if (state.lan.conn !== conn || state.lan.phase !== 'connected') return;
    if (stats) {
      state.lan.netStats = stats;
      renderLanNetPanel();
    }
  }

  function startLanNetStatsPolling() {
    stopLanNetStatsPolling();
    setTimeout(refreshLanNetStats, 200);
    setTimeout(refreshLanNetStats, 700);
    state.lan.netStatsTimer = setInterval(refreshLanNetStats, 2000);
  }

  function stopLanReconnectTimers() {
    clearTimeout(state.lan.reconnectTimer);
    state.lan.reconnectTimer = null;
  }

  function startLanAutoReconnect(noticeText) {
    if (
      state.mode !== 'lan' ||
      state.lan.method !== 'room' ||
      state.lan.roomCode.length !== 6
    ) {
      return false;
    }
    const old = state.lan.conn;
    state.lan.conn = null;
    if (old) old.close();
    clearTimeout(state.lan.connectTimer);
    stopLanReconnectTimers();
    stopLanNetStatsPolling();
    stopClockLoop();
    closeRequestModal();

    state.lan.phase = 'reconnecting';
    state.lan.reconnecting = true;
    state.lan.ready = false;
    state.lan.reconnectAttempt = 0;
    state.lan.pendingIn = null;
    state.lan.pendingOut = null;
    state.lan.unstable = false;
    state.lan.resumable = state.engine.history.length > 0 && !state.engine.getGameStatus().isOver;
    saveLanSession();

    if (noticeText) showToast(noticeText, 'warn');
    renderAll();
    scheduleLanReconnect(450);
    return true;
  }

  function scheduleLanReconnect(overrideDelayMs) {
    stopLanReconnectTimers();
    if (state.mode !== 'lan' || state.lan.phase !== 'reconnecting') return;

    if (navigator.onLine === false) {
      renderAll();
      state.lan.reconnectTimer = setTimeout(() => scheduleLanReconnect(3000), 3000);
      return;
    }

    const idx = Math.min(state.lan.reconnectAttempt, RECONNECT_BACKOFF_MS.length - 1);
    const delay = typeof overrideDelayMs === 'number' ? overrideDelayMs : RECONNECT_BACKOFF_MS[idx];
    state.lan.reconnectTimer = setTimeout(attemptLanReconnectNow, delay);
  }

  function triggerImmediateReconnect() {
    if (state.mode !== 'lan' || state.lan.phase !== 'reconnecting') return;
    const old = state.lan.conn;
    state.lan.conn = null;
    if (old) old.close();
    stopLanReconnectTimers();
    attemptLanReconnectNow();
  }

  function attemptLanReconnectNow() {
    if (state.mode !== 'lan' || state.lan.phase !== 'reconnecting') return;
    if (navigator.onLine === false) {
      scheduleLanReconnect(3000);
      return;
    }

    state.lan.reconnectAttempt++;
    if (state.lan.reconnectAttempt > MAX_RECONNECT_ATTEMPTS) {
      stopLanReconnectTimers();
      state.lan.reconnecting = false;
      state.lan.phase = 'disconnected';
      state.lan.resumable = state.engine.history.length > 0 && !state.engine.getGameStatus().isOver;
      showToast(t('toastReconnectTimeout'), 'warn');
      renderLanModal();
      renderAll();
      return;
    }

    const code = state.lan.roomCode;
    renderAll();

    const conn = lanCreateConnection({
      onRoomReady: () => {
        if (state.lan.conn !== conn) return;
        state.lan.reconnectAttempt = 0;
        renderAll();
      },
      onSearching: () => {
        if (state.lan.conn !== conn) return;
        state.lan.reconnectAttempt = 0;
        renderAll();
      },
      onPromotedToHost: (newPeerName) => {
        if (state.lan.conn !== conn) return;
        state.lan.isHost = true;
        if (newPeerName) state.lan.peerName = cleanName(newPeerName, '');
        saveLanSession();
        renderAll();
      },
      onSignalError: () => {
        if (state.lan.conn !== conn) return;
        conn.close();
        state.lan.conn = null;
        if (state.lan.phase === 'reconnecting') {
          scheduleLanReconnect();
        }
      },
    });

    try {
      if (state.lan.isHost) {
        conn.hostRoom(code);
      } else {
        conn.joinRoom(code, state.lan.myName, {
          allowTakeover: true,
          noTimeout: true,
          fresh: false,
        });
      }
    } catch (_) {
      conn.close();
      if (state.lan.conn === conn) state.lan.conn = null;
      scheduleLanReconnect();
    }
  }

  function onLanClosed(text, opts) {
    const conn = state.lan.conn;
    state.lan.conn = null;
    if (conn) conn.close();
    clearTimeout(state.lan.connectTimer);

    const noAuto = Boolean(opts && opts.noAutoReconnect);
    const canAutoReconnect =
      !noAuto &&
      state.mode === 'lan' &&
      state.lan.method === 'room' &&
      state.lan.roomCode.length === 6 &&
      state.lan.everConnected &&
      !state.engine.getGameStatus().isOver;

    if (canAutoReconnect) {
      startLanAutoReconnect(text);
      return;
    }

    stopLanReconnectTimers();
    stopLanNetStatsPolling();
    if (state.lan.roomCode.length === 6) state.lan.lastRoomCode = state.lan.roomCode;
    const wasConnected = state.lan.phase === 'connected';
    state.lan.phase = 'disconnected';
    state.lan.reconnecting = false;
    state.lan.reconnectAttempt = 0;
    state.lan.everConnected = false;
    state.lan.roomCode = '';
    state.lan.ready = false;
    state.lan.pendingIn = null;
    state.lan.pendingOut = null;
    state.lan.pendingInPosKey = '';
    state.lan.pendingOutPosKey = '';
    state.lan.unstable = false;
    closeRequestModal();
    stopClockLoop();
    state.lan.resumable = state.engine.history.length > 0 && !state.engine.getGameStatus().isOver;
    if (!state.lan.resumable) resetLanUndoLimits();
    if (!wasConnected && !dom.lanModal.classList.contains('hidden')) showLanError(text);
    showToast(text, 'warn');
    renderLanModal();
    renderAll();
  }

  function lanDisconnect() {
    const conn = state.lan.conn;
    state.lan.conn = null;
    if (conn) {
      conn.send({ t: 'bye', reason: 'leave' });
      setTimeout(() => conn.close(), 150);
    }
    clearTimeout(state.lan.connectTimer);
    stopLanReconnectTimers();
    stopLanNetStatsPolling();
    clearLanSession();
    if (state.lan.roomCode.length === 6) state.lan.lastRoomCode = state.lan.roomCode;
    const wasConnected =
      state.lan.phase === 'connected' || state.lan.phase === 'reconnecting';
    state.lan.phase = 'idle';
    state.lan.reconnecting = false;
    state.lan.reconnectAttempt = 0;
    state.lan.everConnected = false;
    state.lan.roomCode = '';
    state.lan.ready = false;
    state.lan.pendingIn = null;
    state.lan.pendingOut = null;
    resetLanUndoLimits();
    state.lan.unstable = false;
    closeRequestModal();
    stopClockLoop();
    if (wasConnected) {
      state.lan.resumable = state.engine.history.length > 0 && !state.engine.getGameStatus().isOver;
    }
    renderLanModal();
    renderAll();
  }

  function showLanError(text) {
    dom.lanError.textContent = text;
    dom.lanError.classList.remove('hidden');
  }

  function hideLanError() {
    dom.lanError.textContent = '';
    dom.lanError.classList.add('hidden');
  }

  function renderLanPanel() {
    if (state.mode !== 'lan') return;
    const ph = state.lan.phase;
    let text = t('lanIdle');
    let cls = 'off';
    if (ph === 'connected') {
      if (!state.lan.ready) {
        text = t('lanConnectedSyncing');
        cls = 'busy';
      } else {
        const roomTag =
          state.lan.method === 'room' && state.lan.roomCode
            ? t('lanRoomTag', { code: ChessLAN.formatRoomCode(state.lan.roomCode) })
            : '';
        text = t('lanConnectedStatus', {
          roomTag,
          peer: getDisplayName(lanPeerColor()),
          side: ChessI18n.sideName(state.lan.myColor),
          unstable: state.lan.unstable ? t('lanUnstableSuffix') : '',
        });
        cls = state.lan.unstable ? 'warn' : 'ok';
      }
    } else if (ph === 'hosting') {
      text =
        state.lan.method === 'room' && state.lan.roomCode
          ? t('lanHostingRoom', { code: ChessLAN.formatRoomCode(state.lan.roomCode) })
          : t('lanHostingManual');
      cls = 'busy';
    } else if (ph === 'joining') {
      text =
        state.lan.method === 'room' && state.lan.roomCode
          ? t('lanJoiningRoom', { code: ChessLAN.formatRoomCode(state.lan.roomCode) })
          : t('lanJoiningManual');
      cls = 'busy';
    } else if (ph === 'reconnecting') {
      const codeStr = state.lan.roomCode ? ` ${ChessLAN.formatRoomCode(state.lan.roomCode)}` : '';
      text =
        navigator.onLine === false
          ? t('lanOfflineWait', { code: codeStr })
          : state.lan.reconnectAttempt > 1
            ? t('lanReconnectingTry', { code: codeStr, n: state.lan.reconnectAttempt })
            : t('lanGuardingRoom', { code: codeStr });
      cls = 'busy';
    } else if (ph === 'disconnected') {
      text = t('lanDisconnected');
    }
    dom.lanStatusText.textContent = text;
    dom.lanDot.className = 'lan-dot ' + cls;

    dom.btnLanConnect.classList.toggle('hidden', ph === 'connected' || ph === 'reconnecting');
    dom.btnLanConnect.textContent =
      ph === 'hosting' || ph === 'joining'
        ? t('lanBtnContinue')
        : ph === 'disconnected'
          ? t('lanBtnReconnect')
          : t('lanBtnConnect');
    dom.btnLanRetry.classList.toggle('hidden', ph !== 'reconnecting');
    if (dom.btnLanSwap) {
      dom.btnLanSwap.classList.toggle('hidden', ph !== 'connected');
      dom.btnLanSwap.textContent = t('lanBtnSwap');
      dom.btnLanSwap.disabled = !lanIsReady() || Boolean(state.lan.pendingOut || state.lan.pendingIn);
    }
    dom.btnLanDisconnect.classList.toggle('hidden', ph === 'idle' || ph === 'disconnected');
    dom.btnLanDisconnect.textContent =
      ph === 'connected'
        ? t('lanBtnDisconnect')
        : ph === 'reconnecting'
          ? t('lanBtnStopWait')
          : t('lanBtnCancelConn');

    if (state.lan.pendingOut) {
      dom.lanPending.classList.remove('hidden');
      dom.lanPendingText.textContent = t('lanPendingBar', { ask: getLanReqText(state.lan.pendingOut).ask });
    } else {
      dom.lanPending.classList.add('hidden');
    }
    renderLanNetPanel();
  }

  function renderLanModal() {
    const ph = state.lan.phase;
    const isManual = state.lan.method === 'manual';
    let view = 'choose';
    if (ph === 'hosting') view = isManual ? 'host' : 'room-host';
    else if (ph === 'joining') view = isManual ? 'guest' : 'room-guest';

    dom.lanViewChoose.classList.toggle('hidden', view !== 'choose');
    dom.lanViewRoomHost.classList.toggle('hidden', view !== 'room-host');
    dom.lanViewRoomGuest.classList.toggle('hidden', view !== 'room-guest');
    dom.lanViewHost.classList.toggle('hidden', view !== 'host');
    dom.lanViewGuest.classList.toggle('hidden', view !== 'guest');
    dom.btnLanBack.classList.toggle('hidden', view === 'choose');

    dom.lanSubtitle.textContent = isManual ? t('lanSubtitleManual') : t('lanSubtitleRoom');

    if (view === 'choose') {
      dom.lanQuickPanel.classList.toggle('hidden', isManual);
      dom.lanManualPanel.classList.toggle('hidden', !isManual);
      dom.btnLanToggleMethod.textContent = isManual ? t('lanSwitchToRoom') : t('lanSwitchToManual');

      if (document.activeElement !== dom.lanNameInput) dom.lanNameInput.value = state.lan.myName;
      dom.lanColorSwitcher.querySelectorAll('.seg-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.color === state.lan.hostColorPref);
      });
      const canResume =
        state.lan.resumable &&
        state.engine.history.length > 0 &&
        !state.engine.getGameStatus().isOver;
      dom.lanResumeWrap.classList.toggle('hidden', !canResume);
      if (canResume) {
        const keepCode =
          state.lan.lastRoomCode && state.lan.lastRoomCode.length === 6
            ? t('lanResumeKeepCode', { code: ChessLAN.formatRoomCode(state.lan.lastRoomCode) })
            : '';
        dom.lanResumeText.textContent = t('lanResumeDetail', {
          round: state.engine.fullMoveNumber,
          side: ChessI18n.sideName(state.lan.myColor),
          keepCode,
        });
      }
      dom.lanColorGroup.classList.toggle('disabled-group', canResume && dom.lanResume.checked);
      dom.lanTimerNote.textContent = t('lanTimerNote', {
        time: state.timeMinutes ? t('timerPerSide', { n: state.timeMinutes }) : t('timerNone'),
      });
    }
  }

  function openLanModal() {
    renderLanModal();
    dom.lanModal.classList.remove('hidden');
  }

  function readLanSetupInputs() {
    state.lan.myName = cleanName(dom.lanNameInput.value, '');
    savePrefs();
  }

  // 6 位数字房间号：创建房间
  function lanStartRoomHosting() {
    if (!ChessLAN.isSupported()) {
      showLanError(t('lanErrUnsupported'));
      return;
    }
    readLanSetupInputs();
    stopLanReconnectTimers();
    state.lan.method = 'room';
    state.lan.everConnected = false;
    state.lan.reconnecting = false;
    state.lan.resumeOnConnect =
      !dom.lanResumeWrap.classList.contains('hidden') && dom.lanResume.checked;
    state.lan.isHost = true;
    state.lan.phase = 'hosting';
    const code =
      state.lan.resumeOnConnect && state.lan.lastRoomCode.length === 6
        ? state.lan.lastRoomCode
        : ChessLAN.generateRoomCode();
    state.lan.roomCode = code;
    hideLanError();

    dom.lanRoomCodeOut.textContent = ChessLAN.formatRoomCode(code);
    dom.lanRoomHostStatus.textContent = t('lanRoomPreparing');
    renderLanModal();
    renderAll();

    const conn = lanCreateConnection({
      onRoomReady: () => {
        if (state.lan.conn !== conn) return;
        dom.lanRoomHostStatus.textContent = t('lanRoomReadyWait');
      },
      onPeerFound: (guestName) => {
        if (state.lan.conn !== conn) return;
        if (guestName) state.lan.peerName = cleanName(guestName, '');
        dom.lanRoomHostStatus.textContent = guestName
          ? t('lanPeerFoundNamed', { name: guestName })
          : t('lanPeerFoundAnon');
      },
      onSignalError: (errMsg) => {
        if (state.lan.conn !== conn) return;
        conn.close();
        state.lan.conn = null;
        state.lan.phase = 'idle';
        state.lan.roomCode = '';
        renderLanModal();
        renderAll();
        showLanError(errMsg);
      },
    });

    try {
      conn.hostRoom(code);
    } catch (err) {
      conn.close();
      state.lan.conn = null;
      state.lan.phase = 'idle';
      state.lan.roomCode = '';
      renderLanModal();
      renderAll();
      showLanError(t('lanErrCreateFailed', { err: err && err.message ? err.message : err }));
    }
  }

  // 6 位数字房间号：加入房间
  function lanStartRoomJoining() {
    if (!ChessLAN.isSupported()) {
      showLanError(t('lanErrUnsupported'));
      return;
    }
    const code = ChessLAN.normalizeRoomCode(dom.lanRoomCodeIn.value);
    if (code.length !== 6) {
      showLanError(t('lanErrNeed6Digits'));
      dom.lanRoomCodeIn.focus();
      return;
    }
    readLanSetupInputs();
    stopLanReconnectTimers();
    state.lan.method = 'room';
    state.lan.everConnected = false;
    state.lan.reconnecting = false;
    state.lan.isHost = false;
    state.lan.phase = 'joining';
    state.lan.roomCode = code;
    hideLanError();

    dom.lanRoomJoiningCode.textContent = ChessLAN.formatRoomCode(code);
    dom.lanRoomGuestStatus.textContent = t('lanRoomJoiningInit');
    renderLanModal();
    renderAll();

    const conn = lanCreateConnection({
      onSearching: () => {
        if (state.lan.conn !== conn) return;
        dom.lanRoomGuestStatus.textContent = t('lanRoomSearching', { code: ChessLAN.formatRoomCode(code) });
      },
      onPeerFound: () => {
        if (state.lan.conn !== conn) return;
        dom.lanRoomGuestStatus.textContent = t('lanRoomFoundHost');
      },
      onSignalError: (errMsg) => {
        if (state.lan.conn !== conn) return;
        conn.close();
        state.lan.conn = null;
        state.lan.phase = 'idle';
        state.lan.roomCode = '';
        renderLanModal();
        renderAll();
        showLanError(errMsg);
      },
    });

    try {
      conn.joinRoom(code, state.lan.myName);
    } catch (err) {
      conn.close();
      state.lan.conn = null;
      state.lan.phase = 'idle';
      state.lan.roomCode = '';
      renderLanModal();
      renderAll();
      showLanError(t('lanErrJoinFailed', { err: err && err.message ? err.message : err }));
    }
  }

  async function lanStartHosting() {
    if (!ChessLAN.isSupported()) {
      showLanError(t('lanErrUnsupported'));
      return;
    }
    readLanSetupInputs();
    state.lan.method = 'manual';
    state.lan.roomCode = '';
    state.lan.resumeOnConnect =
      !dom.lanResumeWrap.classList.contains('hidden') && dom.lanResume.checked;
    state.lan.isHost = true;
    state.lan.phase = 'hosting';
    hideLanError();
    dom.lanInviteOut.value = '';
    dom.lanAnswerIn.value = '';
    dom.lanHostStatus.textContent = '';
    dom.btnCopyInvite.disabled = true;
    renderLanModal();
    renderAll();

    const conn = lanCreateConnection();
    try {
      const code = await conn.createInvite();
      if (state.lan.conn !== conn) return;
      dom.lanInviteOut.value = code;
      dom.btnCopyInvite.disabled = false;
      dom.lanHostStatus.textContent = t('lanHostWaitingAnswer');
    } catch (err) {
      if (state.lan.conn !== conn) return;
      conn.close();
      state.lan.conn = null;
      state.lan.phase = 'idle';
      renderLanModal();
      renderAll();
      showLanError(t('lanErrGenInviteFailed', { err: err && err.message ? err.message : err }));
    }
  }

  async function lanHostConnect() {
    const conn = state.lan.conn;
    if (!conn || state.lan.phase !== 'hosting') return;
    const text = dom.lanAnswerIn.value.trim();
    if (!text) {
      showLanError(t('lanErrNeedAnswer'));
      return;
    }
    hideLanError();
    try {
      await conn.completeInvite(text);
      dom.lanHostStatus.textContent = t('lanHostConnectingPeer');
      clearTimeout(state.lan.connectTimer);
      state.lan.connectTimer = setTimeout(() => {
        if (state.lan.conn === conn && state.lan.phase === 'hosting') {
          dom.lanHostStatus.textContent = '';
          showLanError(t('lanHostConnectTimeout'));
        }
      }, 20000);
    } catch (err) {
      showLanError(err && err.message ? err.message : String(err));
    }
  }

  function lanStartJoining() {
    if (!ChessLAN.isSupported()) {
      showLanError(t('lanErrUnsupported'));
      return;
    }
    readLanSetupInputs();
    if (state.lan.conn) {
      state.lan.conn.close();
      state.lan.conn = null;
    }
    state.lan.method = 'manual';
    state.lan.roomCode = '';
    state.lan.isHost = false;
    state.lan.phase = 'joining';
    hideLanError();
    dom.lanInviteIn.value = '';
    dom.lanAnswerOut.value = '';
    dom.lanGuestStep2.classList.add('hidden');
    dom.lanGuestStatus.textContent = '';
    renderLanModal();
    renderAll();
    setTimeout(() => dom.lanInviteIn.focus(), 60);
  }

  async function lanGenerateAnswer() {
    if (state.lan.phase !== 'joining') return;
    const text = dom.lanInviteIn.value.trim();
    if (!text) {
      showLanError(t('lanErrNeedInvite'));
      return;
    }
    hideLanError();
    const conn = lanCreateConnection();
    dom.btnLanGenAnswer.disabled = true;
    dom.lanGuestStep2.classList.add('hidden');
    dom.lanGuestStatus.textContent = t('lanGuestGenerating');
    try {
      const code = await conn.acceptInvite(text);
      if (state.lan.conn !== conn) return;
      dom.lanAnswerOut.value = code;
      dom.lanGuestStep2.classList.remove('hidden');
      dom.lanGuestStatus.textContent = t('lanGuestSendAnswerTip');
    } catch (err) {
      if (state.lan.conn === conn) {
        conn.close();
        state.lan.conn = null;
      }
      dom.lanGuestStatus.textContent = '';
      showLanError(err && err.message ? err.message : String(err));
    } finally {
      dom.btnLanGenAnswer.disabled = false;
    }
  }

  function copyText(text) {
    if (!text) return;
    const done = (ok) =>
      showToast(ok ? t('toastCopied') : t('toastCopyFail'), ok ? 'ok' : 'warn');
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (_) {}
      ta.remove();
      done(ok);
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(() => done(true)).catch(fallback);
    } else {
      fallback();
    }
  }

  function shareText(text) {
    if (!text || !navigator.share) return;
    navigator.share({ title: t('lanShareCodeTitle'), text }).catch(() => {});
  }

  function pasteInto(textarea) {
    if (navigator.clipboard && navigator.clipboard.readText && window.isSecureContext) {
      navigator.clipboard
        .readText()
        .then((val) => {
          textarea.value = val || '';
          textarea.focus();
        })
        .catch(() => {
          textarea.focus();
          showToast(t('toastPasteManual'));
        });
    } else {
      textarea.focus();
      showToast(t('toastPasteManual'));
    }
  }

  function bindLanEvents() {
    dom.btnLanConnect.addEventListener('click', openLanModal);
    dom.btnLanRetry.addEventListener('click', () => {
      state.lan.reconnectAttempt = 0;
      showToast(t('toastRetrying'));
      triggerImmediateReconnect();
    });
    if (dom.btnLanSwap) {
      dom.btnLanSwap.addEventListener('click', () => {
        if (!lanIsReady() || state.lan.pendingOut || state.lan.pendingIn) return;
        if (state.engine.history.length === 0 || state.engine.getGameStatus().isOver) {
          sendLanRequest('rematch_swap');
        } else {
          openConfirmModal(t('confirmLanSwapTitle'), t('confirmLanSwapMsg'), () =>
            sendLanRequest('rematch_swap')
          );
        }
      });
    }
    dom.btnLanDisconnect.addEventListener('click', () => {
      if (state.lan.phase === 'connected') {
        openConfirmModal(t('confirmDisconnectTitle'), t('confirmDisconnectMsg'), lanDisconnect);
      } else if (state.lan.phase === 'reconnecting') {
        stopLanReconnectTimers();
        clearLanSession();
        if (state.lan.conn) {
          state.lan.conn.close();
          state.lan.conn = null;
        }
        state.lan.reconnecting = false;
        state.lan.everConnected = false;
        state.lan.phase = 'disconnected';
        if (state.lan.roomCode.length === 6) state.lan.lastRoomCode = state.lan.roomCode;
        state.lan.roomCode = '';
        state.lan.resumable = state.engine.history.length > 0 && !state.engine.getGameStatus().isOver;
        showToast(t('toastStoppedWait'));
        renderLanModal();
        renderAll();
      } else {
        lanDisconnect();
      }
    });
    dom.btnLanCancelReq.addEventListener('click', cancelLanRequest);

    dom.btnLanClose.addEventListener('click', () => dom.lanModal.classList.add('hidden'));
    dom.btnLanDone.addEventListener('click', () => dom.lanModal.classList.add('hidden'));
    dom.btnLanBack.addEventListener('click', () => {
      hideLanError();
      state.lan.roomCode = '';
      lanDisconnect();
    });

    dom.btnLanToggleMethod.addEventListener('click', () => {
      hideLanError();
      state.lan.method = state.lan.method === 'room' ? 'manual' : 'room';
      renderLanModal();
    });

    dom.btnLanRoomCreate.addEventListener('click', lanStartRoomHosting);
    dom.btnLanRoomJoin.addEventListener('click', lanStartRoomJoining);
    dom.lanRoomCodeIn.addEventListener('input', () => {
      const digits = ChessLAN.normalizeRoomCode(dom.lanRoomCodeIn.value);
      dom.lanRoomCodeIn.value = digits.length > 3 ? digits.slice(0, 3) + ' ' + digits.slice(3) : digits;
    });
    dom.lanRoomCodeIn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') lanStartRoomJoining();
    });
    dom.btnCopyRoomCode.addEventListener('click', () => copyText(state.lan.roomCode));

    dom.lanNameInput.addEventListener('input', () => {
      state.lan.myName = cleanName(dom.lanNameInput.value, '');
    });
    dom.lanNameInput.addEventListener('change', () => {
      readLanSetupInputs();
      if (lanIsReady()) lanSend({ t: 'name', name: state.lan.myName });
      renderPlayerBars();
    });
    dom.lanColorSwitcher.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      state.lan.hostColorPref = btn.dataset.color === 'b' ? 'b' : 'w';
      savePrefs();
      renderLanModal();
    });
    dom.lanResume.addEventListener('change', renderLanModal);

    dom.btnLanCreate.addEventListener('click', lanStartHosting);
    dom.btnLanJoin.addEventListener('click', lanStartJoining);
    dom.btnLanHostConnect.addEventListener('click', lanHostConnect);
    dom.btnLanGenAnswer.addEventListener('click', lanGenerateAnswer);

    dom.btnCopyInvite.addEventListener('click', () => copyText(dom.lanInviteOut.value));
    dom.btnCopyAnswer.addEventListener('click', () => copyText(dom.lanAnswerOut.value));
    dom.btnPasteAnswer.addEventListener('click', () => pasteInto(dom.lanAnswerIn));
    dom.btnPasteInvite.addEventListener('click', () => pasteInto(dom.lanInviteIn));
    [dom.lanInviteOut, dom.lanAnswerOut].forEach((ta) => {
      ta.addEventListener('focus', () => ta.select());
    });

    if (navigator.share) {
      dom.btnShareRoomCode.classList.remove('hidden');
      dom.btnShareInvite.classList.remove('hidden');
      dom.btnShareAnswer.classList.remove('hidden');
      dom.btnShareRoomCode.addEventListener('click', () =>
        shareText(t('lanShareRoomText', { code: ChessLAN.formatRoomCode(state.lan.roomCode) }))
      );
      dom.btnShareInvite.addEventListener('click', () => shareText(dom.lanInviteOut.value));
      dom.btnShareAnswer.addEventListener('click', () => shareText(dom.lanAnswerOut.value));
    }

    dom.btnRequestAccept.addEventListener('click', () => respondLanRequest(true));
    dom.btnRequestDecline.addEventListener('click', () => respondLanRequest(false));

    dom.btnGameoverSwap.addEventListener('click', () => {
      dom.gameoverModal.classList.add('hidden');
      sendLanRequest('rematch_swap');
    });

    window.addEventListener('pagehide', () => {
      cancelCoachVoiceRecording();
      if (state.mode === 'lan' && state.lan.everConnected) {
        saveLanSession();
        if (state.lan.conn) lanSend({ t: 'bye', reason: 'reload' });
      } else if (state.lan.conn) {
        lanSend({ t: 'bye', reason: 'leave' });
      }
    });

    window.addEventListener('online', () => {
      if (state.mode === 'lan' && state.lan.phase === 'reconnecting') {
        state.lan.reconnectAttempt = 0;
        showToast(t('toastOnlineRetry'), 'ok');
        triggerImmediateReconnect();
      }
    });

    window.addEventListener('offline', () => {
      if (state.mode === 'lan' && state.lan.phase === 'connected') {
        state.lan.unstable = true;
        renderLanPanel();
        showToast(t('toastOffline'), 'warn');
      } else if (state.mode === 'lan' && state.lan.phase === 'reconnecting') {
        renderAll();
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || state.mode !== 'lan') return;
      if (state.lan.phase === 'connected' && state.lan.conn) {
        state.lan.conn.probeNow();
      } else if (state.lan.phase === 'reconnecting') {
        state.lan.reconnectAttempt = 0;
        triggerImmediateReconnect();
      }
    });
  }

  // =========================================================
  // 事件绑定与启动
  // =========================================================
  function bindEvents() {
    dom.boardGrid.addEventListener('pointerdown', onBoardPointerDown);
    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerUp);

    // Unified custom top-bar popover triggers + outside-click close
    getTopPopovers().forEach(({ btn, panel }) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleTopPopover(btn, panel);
      });
    });

    document.addEventListener('click', (e) => {
      if (!hasOpenTopPopover()) return;
      const inside = getTopPopovers().some(({ wrap }) => wrap && wrap.contains(e.target));
      if (!inside) closeAllTopPopovers();
    });

    // Language custom dropdown menu
    if (dom.langPopover) {
      dom.langPopover.addEventListener('click', (e) => {
        const btn = e.target.closest('.top-menu-item');
        if (!btn || !btn.dataset.lang) return;
        const nextLang = btn.dataset.lang;
        closeAllTopPopovers();
        if (nextLang === state.lang) return;
        state.langUserChosen = true;
        applyLanguage(nextLang);
        savePrefs();
      });
    }

    // Board theme visual dropdown menu
    if (dom.themePopover) {
      dom.themePopover.addEventListener('click', (e) => {
        const btn = e.target.closest('.theme-menu-item');
        if (!btn || !btn.dataset.themeChoice) return;
        state.theme = btn.dataset.themeChoice;
        closeAllTopPopovers();
        savePrefs();
        renderControls();
      });
    }

    // Sound toggle
    dom.btnSound.addEventListener('click', () => {
      state.soundEnabled = !state.soundEnabled;
      savePrefs();
      renderControls();
      if (state.soundEnabled) ChessSound.playMove();
    });

    // Guide modal
    dom.btnGuide.addEventListener('click', () => {
      closeAllTopPopovers();
      dom.guideModal.classList.remove('hidden');
    });
    dom.btnGuideClose.addEventListener('click', () => dom.guideModal.classList.add('hidden'));
    dom.btnGuideOk.addEventListener('click', () => dom.guideModal.classList.add('hidden'));
    dom.guideModal.addEventListener('click', (e) => {
      if (e.target === dom.guideModal) dom.guideModal.classList.add('hidden');
    });

    // Mode custom dropdown menu
    if (dom.modePopover) {
      dom.modePopover.addEventListener('click', (e) => {
        const btn = e.target.closest('.top-menu-item');
        if (!btn || !btn.dataset.mode) return;
        const nextMode = btn.dataset.mode;
        closeAllTopPopovers();
        if (nextMode === state.mode) return;
        const lanActive =
          state.mode === 'lan' && state.lan.phase !== 'idle' && state.lan.phase !== 'disconnected';
        const apply = () => {
          if (state.mode === 'lan') {
            lanDisconnect();
            dom.lanModal.classList.add('hidden');
          }
          if (state.puzzle.active && nextMode !== 'teach') {
            exitPuzzleMode(true);
          }
          state.mode = nextMode;
          if (nextMode === 'teach') {
            // 教学对战默认孩子执白先走，且自动唤醒 3D 公主助教带教
            state.humanColor = 'w';
            state.flipped = false;
            if (!state.coachEnabled) {
              state.coachEnabled = true;
              savePrefs();
            }
          } else if (nextMode === 'ai') {
            state.flipped = state.humanColor === 'b';
          }
          if (nextMode === 'lan') {
            state.lan.phase = 'idle';
            state.lan.peerName = '';
            state.lan.myColor = state.lan.hostColorPref;
          }
          startNewGame();
          if (nextMode === 'lan') openLanModal();
        };
        if (lanActive) {
          openConfirmModal(t('confirmLeaveLanTitle'), t('confirmLeaveLanMsg'), apply);
        } else if (state.engine.history.length > 0 && !state.engine.getGameStatus().isOver) {
          openConfirmModal(t('confirmSwitchModeTitle'), t('confirmSwitchModeMsg'), apply);
        } else {
          apply();
        }
      });
    }

    // AI & Teaching difficulty + fine-grained Elo popover (400-3000 Elo + 4 quick presets)
    if (dom.difficultyPresets) {
      dom.difficultyPresets.addEventListener('click', (e) => {
        const btn = e.target.closest('.diff-preset-btn');
        if (!btn) return;
        const presetElo = Number(btn.dataset.elo);
        if (Number.isFinite(presetElo)) {
          setActiveBotElo(presetElo);
        }
      });
    }
    if (dom.eloSlider) {
      dom.eloSlider.addEventListener('input', () => {
        const val = clampElo(dom.eloSlider.value);
        if (dom.eloNumberInput) dom.eloNumberInput.value = String(val);
        setActiveBotElo(val);
      });
    }
    if (dom.btnEloDown) {
      dom.btnEloDown.addEventListener('click', () => {
        const cur = getActiveBotElo();
        const next = Math.max(ELO_MIN, Math.floor((cur - 1) / ELO_STEP) * ELO_STEP);
        setActiveBotElo(next);
      });
    }
    if (dom.btnEloUp) {
      dom.btnEloUp.addEventListener('click', () => {
        const cur = getActiveBotElo();
        const next = Math.min(ELO_MAX, Math.ceil((cur + 1) / ELO_STEP) * ELO_STEP);
        setActiveBotElo(next);
      });
    }
    if (dom.eloNumberInput) {
      dom.eloNumberInput.addEventListener('change', () => {
        const val = clampElo(dom.eloNumberInput.value);
        dom.eloNumberInput.value = String(val);
        if (dom.eloSlider) dom.eloSlider.value = String(val);
        setActiveBotElo(val);
      });
      dom.eloNumberInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          dom.eloNumberInput.blur();
        }
      });
    }

    // Human color custom dropdown menu
    if (dom.colorPopover) {
      dom.colorPopover.addEventListener('click', (e) => {
        const btn = e.target.closest('.top-menu-item');
        if (!btn || !btn.dataset.color) return;
        const nextColor = btn.dataset.color;
        closeAllTopPopovers();
        if ((nextColor !== 'w' && nextColor !== 'b') || nextColor === state.humanColor) return;
        const apply = () => {
          state.humanColor = nextColor;
          state.flipped = nextColor === 'b';
          startNewGame();
        };
        if (state.engine.history.length > 0 && !state.engine.getGameStatus().isOver) {
          openConfirmModal(t('confirmSwitchColorTitle'), t('confirmSwitchColorMsg'), apply);
        } else {
          apply();
        }
      });
    }

    // Timer custom dropdown menu
    if (dom.timerPopover) {
      dom.timerPopover.addEventListener('click', (e) => {
        const btn = e.target.closest('.top-menu-item');
        if (!btn || btn.dataset.minutes === undefined) return;
        const mins = Number(btn.dataset.minutes);
        closeAllTopPopovers();
        if (Number.isNaN(mins) || mins === state.timeMinutes) return;

        if (state.engine.history.length === 0) {
          resetClocks(mins);
          saveGameState();
          renderPlayerBars();
          renderControls();
        } else {
          openConfirmModal(
            t('confirmTimerTitle'),
            t('confirmTimerMsg', { time: mins === 0 ? t('timerNone') : t('timerPerSide', { n: mins }) }),
            () => {
              resetClocks(mins);
              startNewGame();
            }
          );
        }
      });
    }

    // Toggles
    dom.toggleZhLabels.addEventListener('change', () => {
      state.showZhLabels = dom.toggleZhLabels.checked;
      savePrefs();
      renderControls();
    });

    dom.toggleAutoFlip.addEventListener('change', () => {
      state.autoFlip = dom.toggleAutoFlip.checked;
      if (state.autoFlip && state.mode === 'pvp') {
        state.flipped = state.engine.turn === 'b';
      }
      savePrefs();
      renderAll();
    });

    if (dom.toggleCoach) {
      dom.toggleCoach.addEventListener('change', () => {
        state.coachEnabled = dom.toggleCoach.checked;
        savePrefs();
        if (!state.coachEnabled) {
          cancelCoachVoiceRecording();
          stopCoachSpeech();
        } else if (!state.coachEval && state.engine.history.length > 0) {
          const hist = state.engine.history;
          const perspectiveColor = getCoachPerspectiveColor();
          let targetRec = hist[hist.length - 1];
          if (perspectiveColor && targetRec.color !== perspectiveColor && !targetRec.givesCheckmate) {
            for (let i = hist.length - 1; i >= 0; i--) {
              if (hist[i].color === perspectiveColor) {
                targetRec = hist[i];
                break;
              }
            }
          }
          scheduleCoachEvaluation(targetRec);
        }
        renderBoard();
        renderCoachCard(false, false);
      });
    }

    if (dom.btnCoachVoice) {
      dom.btnCoachVoice.addEventListener('click', () => {
        state.coachVoiceEnabled = !state.coachVoiceEnabled;
        savePrefs();
        renderCoachVoiceButton();
        if (coach3D) coach3D.setVoiceEnabled(state.coachEnabled && state.coachVoiceEnabled);
        if (!state.coachVoiceEnabled) {
          stopCoachSpeech();
        } else if (state.coachEnabled) {
          const payload = getCoachSpokenPayload();
          if (payload) speakCoachLine(payload.text, payload.tier, { withSfx: false, interrupt: true });
        }
      });
    }

    if (dom.btnCoachReplay) {
      dom.btnCoachReplay.addEventListener('click', () => {
        if (!state.coachEnabled) return;
        const payload = getCoachSpokenPayload();
        if (!payload) return;
        if (!state.coachVoiceEnabled) {
          state.coachVoiceEnabled = true;
          savePrefs();
          renderCoachVoiceButton();
          if (coach3D) coach3D.setVoiceEnabled(true);
        }
        if (coach3D) coach3D.setMood(payload.tier, true);
        speakCoachLine(payload.text, payload.tier, { withSfx: false, interrupt: true });
      });
    }

    if (dom.coachAskForm) {
      dom.coachAskForm.addEventListener('submit', handleCoachAskSubmit);
    }
    if (dom.coachAskInput) {
      dom.coachAskInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          handleCoachAskSubmit(e);
        }
      });
    }
    if (dom.btnCoachMic) {
      dom.btnCoachMic.addEventListener('click', toggleCoachVoiceInput);
    }
    if (dom.coachQuickPrompts) {
      dom.coachQuickPrompts.addEventListener('click', (e) => {
        const btn = e.target.closest('.coach-quick-btn');
        if (!btn || btn.disabled) return;
        const promptKey = QUICK_PROMPT_KEYS[btn.dataset.qkey];
        if (!promptKey) return;
        submitCoachQuestion(t(promptKey));
      });
    }
    if (dom.btnCoachAiSettings) {
      dom.btnCoachAiSettings.addEventListener('click', openAiSettingsModal);
    }
    if (dom.coachAiBadge) {
      dom.coachAiBadge.addEventListener('click', openAiSettingsModal);
    }
    if (dom.btnAiSettingsClose) {
      dom.btnAiSettingsClose.addEventListener('click', closeAiSettingsModal);
    }
    if (dom.aiSettingsModal) {
      dom.aiSettingsModal.addEventListener('click', (e) => {
        if (e.target === dom.aiSettingsModal) closeAiSettingsModal();
      });
    }
    if (dom.btnAiToggleKey && dom.aiKeyInput) {
      dom.btnAiToggleKey.addEventListener('click', () => {
        dom.aiKeyInput.type = dom.aiKeyInput.type === 'password' ? 'text' : 'password';
      });
    }
    if (dom.aiProviderTabs) {
      dom.aiProviderTabs.addEventListener('click', (e) => {
        const btn = e.target.closest('.ai-provider-btn[data-ai-provider]');
        if (!btn) return;
        switchAiSettingsProvider(btn.dataset.aiProvider);
      });
    }
    if (dom.btnAiModelPicker) {
      dom.btnAiModelPicker.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleAiModelPopover();
      });
    }
    if (dom.aiModelPopover) {
      dom.aiModelPopover.addEventListener('click', (e) => {
        const opt = e.target.closest('.ai-model-option');
        if (!opt || !opt.dataset.modelValue) return;
        const val = opt.dataset.modelValue;
        syncAiModelPickerUI(val);
        closeAiModelPopover();
        if (val === '__custom__' && dom.aiModelCustomInput) {
          dom.aiModelCustomInput.focus();
        }
      });
    }
    if (dom.aiModelCustomInput) {
      dom.aiModelCustomInput.addEventListener('input', () => {
        if (state.aiModelDraft === '__custom__' && dom.aiModelTriggerId) {
          dom.aiModelTriggerId.textContent = dom.aiModelCustomInput.value.trim() || 'custom';
        }
        updateAiPriceHintUI();
      });
    }
    if (dom.aiCustomInPrice) dom.aiCustomInPrice.addEventListener('input', updateAiPriceHintUI);
    if (dom.aiCustomOutPrice) dom.aiCustomOutPrice.addEventListener('input', updateAiPriceHintUI);
    if (dom.coachUsageBar) {
      dom.coachUsageBar.addEventListener('click', () => {
        state.coachUsageExpanded = !state.coachUsageExpanded;
        renderCoachUsageBar(false);
      });
    }
    document.addEventListener('click', (e) => {
      if (
        dom.aiModelPopover &&
        !dom.aiModelPopover.classList.contains('hidden') &&
        dom.aiModelPickerWrap &&
        !dom.aiModelPickerWrap.contains(e.target)
      ) {
        closeAiModelPopover();
      }
    });

    // Teaching Mode tabs & Step-by-Step Puzzle controls
    if (dom.btnTeachFree) {
      dom.btnTeachFree.addEventListener('click', () => {
        if (!isPuzzleActive()) return;
        exitPuzzleMode(false);
      });
    }
    if (dom.btnTeachPuzzles) {
      dom.btnTeachPuzzles.addEventListener('click', () => {
        if (state.mode !== 'teach' || isPuzzleActive()) return;
        enterPuzzleMode();
      });
    }
    if (dom.puzzleStageDots) {
      dom.puzzleStageDots.addEventListener('click', (e) => {
        const btn = e.target.closest('.puzzle-stage-btn[data-puzzle-index]');
        if (!btn) return;
        const idx = parseInt(btn.dataset.puzzleIndex, 10);
        if (!Number.isNaN(idx)) loadPuzzle(idx, { speak: false });
      });
    }
    if (dom.btnPuzzleHint) {
      dom.btnPuzzleHint.addEventListener('click', showPuzzleHint);
    }
    if (dom.btnPuzzleRetry) {
      dom.btnPuzzleRetry.addEventListener('click', () => {
        if (isPuzzleActive()) loadPuzzle(state.puzzle.index, { speak: false });
      });
    }
    if (dom.btnPuzzleNext) {
      dom.btnPuzzleNext.addEventListener('click', () => {
        if (isPuzzleActive()) loadPuzzle(state.puzzle.index + 1, { speak: false });
      });
    }
    if (dom.btnAiTest) {
      dom.btnAiTest.addEventListener('click', handleTestAiConnection);
    }
    if (dom.btnAiSave) {
      dom.btnAiSave.addEventListener('click', handleSaveAiSettings);
    }
    if (dom.btnAiClear) {
      dom.btnAiClear.addEventListener('click', handleClearAiSettings);
    }

    if (dom.coach3dStage) {
      dom.coach3dStage.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (coach3D) coach3D.poke();
          handleCoachPoke();
        }
      });
    }

    if (dom.coachPersonaSwitcher) {
      dom.coachPersonaSwitcher.addEventListener('click', (e) => {
        const btn = e.target.closest('.persona-btn');
        if (!btn) return;
        const next = btn.dataset.persona === 'snow' ? 'snow' : 'ice';
        if (next === state.coachPersona) return;
        state.coachPersona = next;
        savePrefs();
        if (coach3D) coach3D.setPersona(next, true);
        if (state.soundEnabled && typeof ChessSound !== 'undefined' && ChessSound.playCoachSFX) {
          ChessSound.playCoachSFX('excellent');
        }
        renderCoachCard(false, false);
      });
    }

    // Editable player names
    [dom.nameTop, dom.nameBottom].forEach((input) => {
      input.addEventListener('input', () => {
        input.style.width = calcInputWidthCss(input.value || ChessI18n.sideName('w'));
      });
      input.addEventListener('change', () => {
        const color = input.dataset.color;
        if (!color) return;
        if (state.mode === 'lan') {
          if (color === state.lan.myColor) {
            const raw = cleanName(input.value, '');
            state.lan.myName = ChessI18n.isDefaultSideName(raw) ? '' : raw;
            input.value = getDisplayName(color);
            input.style.width = calcInputWidthCss(input.value);
            savePrefs();
            if (lanIsReady()) lanSend({ t: 'name', name: state.lan.myName });
            renderStatusCard();
          }
          return;
        }
        const trimmed = input.value.trim();
        state.playerNames[color] = ChessI18n.isDefaultSideName(trimmed) ? '' : trimmed;
        const shown = getDisplayName(color);
        input.value = shown;
        input.style.width = calcInputWidthCss(shown);
        savePrefs();
        renderStatusCard();
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') input.blur();
      });
    });

    // Action buttons
    dom.btnUndo.addEventListener('click', handleUndo);
    dom.btnHint.addEventListener('click', handleHint);
    dom.btnFlip.addEventListener('click', () => {
      state.flipped = !state.flipped;
      saveGameState();
      renderAll();
    });

    dom.btnRestart.addEventListener('click', () => {
      if (isPuzzleActive()) {
        loadPuzzle(state.puzzle.index, { speak: false });
        return;
      }
      if (state.mode === 'lan' && state.lan.phase === 'connected') {
        if (!lanIsReady()) return;
        if (state.engine.history.length === 0) {
          showToast(t('toastAlreadyNewGame'));
          return;
        }
        if (state.engine.getGameStatus().isOver) {
          sendLanRequest('rematch');
        } else {
          openConfirmModal(t('confirmLanRestartTitle'), t('confirmLanRestartMsg'), () =>
            sendLanRequest('rematch')
          );
        }
        return;
      }
      if (state.engine.history.length === 0 || state.engine.getGameStatus().isOver) {
        startNewGame();
      } else {
        openConfirmModal(t('confirmRestartTitle'), t('confirmRestartMsg'), startNewGame);
      }
    });

    dom.btnDraw.addEventListener('click', () => {
      if (state.engine.getGameStatus().isOver) return;
      if (state.mode === 'lan') {
        if (!lanIsReady()) return;
        openConfirmModal(t('confirmLanDrawTitle'), t('confirmLanDrawMsg'), () => sendLanRequest('draw'));
        return;
      }
      openConfirmModal(t('confirmDrawTitle'), t('confirmDrawMsg'), () => {
        cancelAI();
        stopClockLoop();
        state.engine.declareDraw(t('reasonDrawAgreed'));
        state.gameOverShown = true;
        ChessSound.playDraw();
        saveGameState();
        renderAll();
        showGameOverModal();
      });
    });

    dom.btnResign.addEventListener('click', () => {
      if (state.engine.getGameStatus().isOver) return;
      const loser =
        state.mode === 'ai' || state.mode === 'teach'
          ? state.humanColor
          : state.mode === 'lan'
            ? state.lan.myColor
            : state.engine.turn;
      if (state.mode === 'lan' && !lanIsReady()) return;
      const loserName = getDisplayName(loser);
      openConfirmModal(t('confirmResignTitle'), t('confirmResignMsg', { name: loserName }), () => {
        cancelAI();
        stopClockLoop();
        state.engine.resign(loser);
        if (state.mode === 'lan') {
          lanSend({ t: 'resign' });
          saveLanSession();
        }
        state.gameOverShown = true;
        ChessSound.playWin();
        saveGameState();
        renderAll();
        showGameOverModal();
      });
    });

    // Promotion cancel
    dom.promoCancel.addEventListener('click', () => {
      state.pendingPromotion = null;
      dom.promoModal.classList.add('hidden');
      renderBoard();
    });

    // Game over modal
    dom.btnGameoverReview.addEventListener('click', () => {
      dom.gameoverModal.classList.add('hidden');
    });
    dom.btnGameoverAgain.addEventListener('click', () => {
      if (lanIsReady()) {
        dom.gameoverModal.classList.add('hidden');
        sendLanRequest('rematch');
      } else {
        startNewGame();
      }
    });

    // Confirm modal
    dom.btnConfirmCancel.addEventListener('click', closeConfirmModal);
    dom.btnConfirmOk.addEventListener('click', () => {
      const fn = confirmCallback;
      closeConfirmModal();
      if (fn) fn();
    });
    dom.confirmModal.addEventListener('click', (e) => {
      if (e.target === dom.confirmModal) closeConfirmModal();
    });

    // Interactive move history click-to-replay + auto-play + branch + PGN library actions
    if (dom.moveHistory) {
      dom.moveHistory.addEventListener('click', (e) => {
        const cell = e.target.closest('.history-cell[data-ply]');
        if (!cell) return;
        stopReplayAutoPlay();
        const ply = parseInt(cell.dataset.ply, 10);
        if (!Number.isNaN(ply)) setReviewPly(ply);
      });
    }
    if (dom.btnReplayStart) {
      dom.btnReplayStart.addEventListener('click', () => {
        stopReplayAutoPlay();
        setReviewPly(0);
      });
    }
    if (dom.btnReplayPrev) {
      dom.btnReplayPrev.addEventListener('click', () => {
        stopReplayAutoPlay();
        const cur = isReviewingHistory() ? state.reviewPly : state.engine.history.length;
        setReviewPly(Math.max(0, cur - 1));
      });
    }
    if (dom.btnReplayPlay) {
      dom.btnReplayPlay.addEventListener('click', toggleReplayAutoPlay);
    }
    if (dom.btnReplayNext) {
      dom.btnReplayNext.addEventListener('click', () => {
        stopReplayAutoPlay();
        if (!isReviewingHistory()) return;
        setReviewPly(state.reviewPly + 1);
      });
    }
    if (dom.btnReplayLive) {
      dom.btnReplayLive.addEventListener('click', () => {
        stopReplayAutoPlay();
        setReviewPly(null);
      });
    }
    if (dom.btnReplayBranch) {
      dom.btnReplayBranch.addEventListener('click', branchFromCurrentReplay);
    }
    if (dom.replayStatusPill) {
      dom.replayStatusPill.addEventListener('click', () => {
        stopReplayAutoPlay();
        setReviewPly(null);
      });
    }
    if (dom.btnCopyPgn) {
      dom.btnCopyPgn.addEventListener('click', () => {
        const hasCustom = Boolean(state.engine.initialFen) && state.engine.initialFen !== ChessEngine.INITIAL_FEN;
        if ((state.engine.history.length === 0 && !hasCustom) || typeof ChessCoach === 'undefined' || !ChessCoach.exportPGN) {
          return;
        }
        const pgn = ChessCoach.exportPGN(state.engine, {
          event: state.pgn.activeTitle || 'Family Chess',
          white: getDisplayName('w'),
          black: getDisplayName('b'),
        });
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard
            .writeText(pgn)
            .then(() => showToast(t('toastPgnCopied'), 'ok'))
            .catch(() => copyText(pgn));
        } else {
          copyText(pgn);
        }
      });
    }

    // Keyboard shortcuts (Escape closes popovers/modals/replay; ←/→ step through move history)
    window.addEventListener('keydown', (e) => {
      const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable);

      if (e.key === 'Escape') {
        if (dom.aiModelPopover && !dom.aiModelPopover.classList.contains('hidden')) closeAiModelPopover();
        else if (hasOpenTopPopover()) closeAllTopPopovers();
        else if (!dom.confirmModal.classList.contains('hidden')) closeConfirmModal();
        else if (dom.pgnModal && !dom.pgnModal.classList.contains('hidden')) closePgnModal();
        else if (dom.aiSettingsModal && !dom.aiSettingsModal.classList.contains('hidden')) closeAiSettingsModal();
        else if (!dom.lanModal.classList.contains('hidden')) dom.lanModal.classList.add('hidden');
        else if (!dom.guideModal.classList.contains('hidden')) dom.guideModal.classList.add('hidden');
        else if (!dom.gameoverModal.classList.contains('hidden')) dom.gameoverModal.classList.add('hidden');
        else if (!dom.promoModal.classList.contains('hidden')) {
          state.pendingPromotion = null;
          dom.promoModal.classList.add('hidden');
          renderBoard();
        } else if (isReviewingHistory()) {
          stopReplayAutoPlay();
          setReviewPly(null);
        }
        return;
      }

      if (typing || state.engine.history.length === 0) return;
      const anyModalOpen = [
        dom.confirmModal,
        dom.pgnModal,
        dom.aiSettingsModal,
        dom.lanModal,
        dom.guideModal,
        dom.gameoverModal,
        dom.promoModal,
        dom.requestModal,
      ].some((m) => m && !m.classList.contains('hidden'));
      if (anyModalOpen) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stopReplayAutoPlay();
        const cur = isReviewingHistory() ? state.reviewPly : state.engine.history.length;
        setReviewPly(Math.max(0, cur - 1));
      } else if (e.key === 'ArrowRight' && isReviewingHistory()) {
        e.preventDefault();
        stopReplayAutoPlay();
        setReviewPly(state.reviewPly + 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        stopReplayAutoPlay();
        setReviewPly(0);
      } else if (e.key === 'End' && isReviewingHistory()) {
        e.preventDefault();
        stopReplayAutoPlay();
        setReviewPly(null);
      }
    });
  }

  // =========================================================
  // 棋谱库管理（导入 / 增删改查 / 自定义摆棋 / 经典名局 / 随机生成）
  // =========================================================
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function isSelfOrigin(source) {
    return !source || source === 'self' || source === 'saved';
  }

  function getOriginShortKey(origin) {
    if (origin === 'import') return 'originImportShort';
    if (origin === 'classic') return 'originClassicShort';
    if (origin === 'custom') return 'originCustomShort';
    if (origin === 'random') return 'originRandomShort';
    return 'originSelfShort';
  }

  function getLiveEloSignature() {
    const hist = state.engine.history;
    const last = hist.length > 0 ? hist[hist.length - 1] : null;
    const mRes = state.engine.manualResult ? state.engine.manualResult.status : '';
    const botMeta =
      state.mode === 'ai' || state.mode === 'teach'
        ? `${state.humanColor}:${getActiveBotElo()}`
        : state.mode;
    return `${state.engine.initialFen || ''}|${hist.length}|${
      last ? `${last.from.row},${last.from.col}-${last.to.row},${last.to.col}` : ''
    }|${mRes}|${botMeta}`;
  }

  function computeLiveGameElo() {
    if (typeof ChessCoach === 'undefined' || typeof ChessCoach.estimateGameElo !== 'function') return null;
    if (state.engine.history.length === 0) return null;
    const sig = getLiveEloSignature();
    if (state.liveEloCache.sig === sig) return state.liveEloCache.data;
    const isBotMode = state.mode === 'ai' || state.mode === 'teach';
    const opts = isBotMode
      ? { botSide: state.humanColor === 'w' ? 'b' : 'w', botElo: getActiveBotElo() }
      : {};
    const data = ChessCoach.estimateGameElo(state.engine, opts);
    state.liveEloCache = { sig, data };
    return data;
  }

  function ensureRecordElo(rec) {
    if (!rec || typeof ChessCoach === 'undefined' || typeof ChessCoach.estimateGameElo !== 'function') {
      return null;
    }
    const movesLen = Array.isArray(rec.moves) ? rec.moves.length : 0;
    if (movesLen === 0) return null;
    const expectedVer = ChessCoach.ELO_MODEL_VERSION || 2;
    if (
      rec.eloEstimate &&
      rec.eloEstimate.version === expectedVer &&
      rec.eloEstimate.plies === movesLen &&
      (rec.eloEstimate.needsMoreMoves || rec.eloEstimate.white || rec.eloEstimate.black)
    ) {
      return rec.eloEstimate;
    }
    const opts = {};
    if ((rec.botSide === 'w' || rec.botSide === 'b') && Number.isFinite(Number(rec.botElo))) {
      opts.botSide = rec.botSide;
      opts.botElo = Number(rec.botElo);
    }
    const est = ChessCoach.estimateGameElo(
      {
        initialFen: rec.initialFen,
        moves: rec.moves,
        result: rec.result,
        completed: rec.completed,
      },
      opts
    );
    if (est) rec.eloEstimate = est;
    return est;
  }

  async function refineRecordEloWithStockfish(rec) {
    if (!rec || state.pgn.refiningRecordId) return;
    if (
      typeof ChessStockfish === 'undefined' ||
      typeof ChessStockfish.evaluateGamePositions !== 'function' ||
      !ChessStockfish.isSupported() ||
      typeof ChessCoach === 'undefined' ||
      typeof ChessCoach.extractGameReviewTimeline !== 'function'
    ) {
      showToast(t('pgnRefineEloFail'), 'warn');
      return;
    }
    const timeline = ChessCoach.extractGameReviewTimeline({
      initialFen: rec.initialFen,
      moves: rec.moves,
      result: rec.result,
      completed: rec.completed,
    });
    if (!timeline || timeline.positions.length < 3) return;

    const recId = rec.id;
    state.pgn.refiningRecordId = recId;
    state.pgn.refineProgress = { done: 0, total: timeline.positions.length };
    renderPgnRecordsList();

    const opts = { source: 'stockfish' };
    if ((rec.botSide === 'w' || rec.botSide === 'b') && Number.isFinite(Number(rec.botElo))) {
      opts.botSide = rec.botSide;
      opts.botElo = Number(rec.botElo);
    }

    try {
      const whiteCpTimeline = await ChessStockfish.evaluateGamePositions(timeline.positions, {
        shouldCancel: () => state.pgn.refiningRecordId !== recId,
        onProgress: (done, total) => {
          if (state.pgn.refiningRecordId !== recId) return;
          state.pgn.refineProgress = { done, total };
          const btn = dom.pgnRecordsList && dom.pgnRecordsList.querySelector(
            `.pgn-record-card[data-record-id="${recId}"] [data-rec-act="refine-elo"]`
          );
          if (btn) btn.textContent = t('pgnRefineEloBusy', { done, total });
        },
      });
      if (state.pgn.refiningRecordId !== recId) return;
      state.pgn.refiningRecordId = null;
      state.pgn.refineProgress = null;

      if (!whiteCpTimeline) {
        renderPgnRecordsList();
        showToast(t('pgnRefineEloFail'), 'warn');
        return;
      }

      const sfElo = ChessCoach.computeEloFromPositionEvals(whiteCpTimeline, timeline, opts);
      if (sfElo) {
        rec.eloEstimate = sfElo;
        saveSavedPgnRecords();
        if (state.pgn.activeId === recId) {
          state.liveEloCache = { sig: getLiveEloSignature(), data: sfElo };
          renderHistory();
        }
        renderPgnRecordsList();
        showToast(t('pgnRefineEloOk'), 'ok');
      } else {
        renderPgnRecordsList();
      }
    } catch (_) {
      state.pgn.refiningRecordId = null;
      state.pgn.refineProgress = null;
      renderPgnRecordsList();
      showToast(t('pgnRefineEloFail'), 'warn');
    }
  }

  function formatDateTime(ts) {
    const n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return '';
    const d = new Date(n);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
  }

  function formatTimeOnly(ts) {
    const n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return '';
    const d = new Date(n);
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return `${hh}:${min}:${ss}`;
  }

  function cloneDailyActiveMap(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    const keys = Object.keys(raw);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
      const v = Math.max(0, Math.round(Number(raw[k]) || 0));
      if (v > 0) out[k] = v;
    }
    return out;
  }

  function touchGameActiveTime(nowTs) {
    const now = Number.isFinite(Number(nowTs)) ? Number(nowTs) : Date.now();
    const maxGap =
      typeof ChessPGNLibrary !== 'undefined' && ChessPGNLibrary.MAX_SINGLE_MOVE_GAP_MS
        ? ChessPGNLibrary.MAX_SINGLE_MOVE_GAP_MS
        : 5 * 60 * 1000;
    const dateKey =
      typeof ChessPGNLibrary !== 'undefined' && ChessPGNLibrary.toLocalDateKey
        ? ChessPGNLibrary.toLocalDateKey(now)
        : formatDateTime(now).slice(0, 10);

    let delta = 0;
    if (state.gameLastActivityAt) {
      delta = Math.max(0, Math.min(now - state.gameLastActivityAt, maxGap));
    } else if (state.gameStartedAt && now > state.gameStartedAt) {
      delta = Math.max(1000, Math.min(now - state.gameStartedAt, 15000));
    } else {
      delta = 1000;
    }

    if (delta > 0) {
      state.gameActiveMs = (Number(state.gameActiveMs) || 0) + delta;
      if (!state.gameDailyActiveMs || typeof state.gameDailyActiveMs !== 'object') {
        state.gameDailyActiveMs = {};
      }
      state.gameDailyActiveMs[dateKey] = (Number(state.gameDailyActiveMs[dateKey]) || 0) + delta;
    }
    state.gameLastActivityAt = now;
  }

  function formatPlayDuration(rawMs, compact) {
    const totalSec = Math.max(0, Math.round((Number(rawMs) || 0) / 1000));
    if (totalSec === 0) return t('statsDurSec', { s: 0 });
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) {
      return m > 0 ? t('statsDurHourMin', { h, m }) : t('statsDurHour', { h });
    }
    if (m > 0) {
      if (compact || s === 0) return t('statsDurMin', { m });
      return t('statsDurMinSec', { m, s });
    }
    return t('statsDurSec', { s });
  }

  function isRecordCompleted(rec) {
    if (!rec) return false;
    if (typeof rec.completed === 'boolean') return rec.completed;
    return rec.result === '1-0' || rec.result === '0-1' || rec.result === '1/2-1/2';
  }

  function formatRecordTimeRange(rec) {
    if (!rec) return '';
    const done = isRecordCompleted(rec);
    const startTs = Number(rec.startedAt) || Number(rec.updatedAt) || 0;
    if (!startTs) return rec.date || '';
    const startFull = formatDateTime(startTs);
    if (!done) {
      return t('pgnTimeRange', { start: startFull, end: t('pgnTimeOngoing') });
    }
    const endTs = Number(rec.endedAt) || Number(rec.updatedAt) || startTs;
    const endFull = formatDateTime(endTs);
    const sameDay = startFull.slice(0, 10) === endFull.slice(0, 10);
    return t('pgnTimeRange', {
      start: startFull,
      end: sameDay ? formatTimeOnly(endTs) : endFull,
    });
  }

  function recordMovesSignature(rec) {
    const fen = (rec && rec.initialFen) || ChessEngine.INITIAL_FEN;
    const moves = Array.isArray(rec && rec.moves) ? rec.moves : [];
    const mStr = moves.map((m) => `${m.fr}${m.fc}${m.tr}${m.tc}${m.p || ''}`).join(',');
    return `${fen}|${mStr}`;
  }

  function upsertExternalRecord(rec) {
    if (!rec) return rec;
    const sig = recordMovesSignature(rec);
    const dup = state.pgn.records.find(
      (r) => !isSelfOrigin(r.source) && recordMovesSignature(r) === sig
    );
    if (dup) {
      dup.updatedAt = Date.now();
      saveSavedPgnRecords();
      return dup;
    }
    ensureRecordElo(rec);
    state.pgn.records.unshift(rec);
    saveSavedPgnRecords();
    return rec;
  }

  function syncCurrentSelfGameRecord(eloData) {
    if (isPuzzleActive()) return false;
    if (state.engine.history.length === 0) return false;
    const existing = state.pgn.activeId
      ? state.pgn.records.find((r) => r.id === state.pgn.activeId)
      : null;
    if (!isSelfOrigin(state.gameOrigin) && !existing) return false;

    const snap = createRecordFromCurrentGame(eloData);
    if (existing) {
      existing.moves = snap.moves;
      existing.initialFen = snap.initialFen;
      existing.result = snap.result;
      existing.completed = snap.completed;
      existing.white = snap.white;
      existing.black = snap.black;
      if (snap.botSide) existing.botSide = snap.botSide;
      if (snap.botElo) existing.botElo = snap.botElo;
      if (!existing.startedAt) existing.startedAt = snap.startedAt;
      existing.endedAt = snap.completed ? existing.endedAt || snap.endedAt || Date.now() : null;
      if (snap.activeDurationMs > 0) existing.activeDurationMs = snap.activeDurationMs;
      if (snap.dailyActiveMs && Object.keys(snap.dailyActiveMs).length > 0) {
        existing.dailyActiveMs = snap.dailyActiveMs;
      }
      const keepExistingSf =
        !eloData &&
        existing.eloEstimate &&
        existing.eloEstimate.source === 'stockfish' &&
        existing.eloEstimate.version === (ChessCoach.ELO_MODEL_VERSION || 2) &&
        existing.eloEstimate.plies === snap.moves.length;
      if (!keepExistingSf) {
        existing.eloEstimate = snap.eloEstimate;
      }
      if (snap.aiUsage) {
        existing.aiUsage = snap.aiUsage;
      }
      existing.updatedAt = Date.now();
    } else {
      state.pgn.records.unshift(snap);
      state.pgn.activeId = snap.id;
    }
    saveSavedPgnRecords();
    return true;
  }

  function autoArchiveFinishedGame(eloData) {
    if (isPuzzleActive() || !isSelfOrigin(state.gameOrigin)) return false;
    if (state.engine.history.length < 2) return false;
    const sig = getLiveEloSignature();
    if (state.autoSavedGameSig === sig) return true;
    state.autoSavedGameSig = sig;

    const saved = syncCurrentSelfGameRecord(eloData);
    if (saved) renderHistory();
    return saved;
  }

  function makeRecordId() {
    return 'pgn_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function todayDateStr() {
    const d = new Date();
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  }

  function loadSavedPgnRecords() {
    state.pgn.records = [];
    try {
      const raw = localStorage.getItem(STORAGE_PGN_RECORDS_KEY);
      if (!raw) return;
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        state.pgn.records = list.filter((r) => r && typeof r === 'object' && typeof r.id === 'string');
      }
    } catch (_) {}
  }

  function saveSavedPgnRecords() {
    try {
      localStorage.setItem(STORAGE_PGN_RECORDS_KEY, JSON.stringify(state.pgn.records.slice(0, 120)));
    } catch (_) {}
  }

  function setPgnStatusBox(el, text, kind) {
    if (!el) return;
    el.classList.remove('hidden', 'is-ok', 'is-err');
    if (!text) {
      el.classList.add('hidden');
      el.textContent = '';
      return;
    }
    el.textContent = text;
    if (kind === 'ok') el.classList.add('is-ok');
    else if (kind === 'err') el.classList.add('is-err');
  }

  function openPgnModal(tab) {
    if (!dom.pgnModal) return;
    closeAllTopPopovers();
    dom.pgnModal.classList.remove('hidden');
    switchPgnTab(tab || state.pgn.tab || 'records');
  }

  function closePgnModal() {
    if (dom.pgnModal) dom.pgnModal.classList.add('hidden');
  }

  function switchPgnTab(tab) {
    const valid = ['records', 'stats', 'classics', 'import', 'custom'];
    const next = valid.includes(tab) ? tab : 'records';
    state.pgn.tab = next;

    if (dom.pgnModal) {
      dom.pgnModal.querySelectorAll('.pgn-tab-btn').forEach((btn) => {
        const active = btn.dataset.pgnTab === next;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }
    if (dom.pgnPanelRecords) dom.pgnPanelRecords.classList.toggle('hidden', next !== 'records');
    if (dom.pgnPanelStats) dom.pgnPanelStats.classList.toggle('hidden', next !== 'stats');
    if (dom.pgnPanelClassics) dom.pgnPanelClassics.classList.toggle('hidden', next !== 'classics');
    if (dom.pgnPanelImport) dom.pgnPanelImport.classList.toggle('hidden', next !== 'import');
    if (dom.pgnPanelCustom) dom.pgnPanelCustom.classList.toggle('hidden', next !== 'custom');

    if (next === 'records') renderPgnRecordsList();
    else if (next === 'stats') renderDailyStatsPanel();
    else if (next === 'classics') renderPgnClassicsList();
    else if (next === 'custom' && state.pgn.setupOpen) {
      renderSetupPalette();
      renderSetupGrid();
    }
  }

  function loadPgnGameOntoBoard(gameObj, opts) {
    if (!gameObj) return false;
    if (state.mode === 'lan' && state.lan.phase === 'connected') {
      showToast(t('pgnLanBlocked'), 'warn');
      return false;
    }
    const options = opts || {};
    stopReplayAutoPlay();
    cancelAI();
    stopClockLoop();
    if (isPuzzleActive()) exitPuzzleMode(true);
    clearCoachEval();

    const startFen = gameObj.initialFen || ChessEngine.INITIAL_FEN;
    const eng = new ChessEngine(startFen);
    const moves = Array.isArray(gameObj.moves) ? gameObj.moves : [];
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const ok = eng.makeMove(m.fr, m.fc, m.tr, m.tc, m.p || null);
      if (!ok) break;
    }

    state.engine = eng;
    state.gameOrigin = (options.origin || gameObj.source || 'import') === 'saved'
      ? 'self'
      : options.origin || gameObj.source || 'import';
    const loadedOver = eng.getGameStatus().isOver || isRecordCompleted(gameObj);
    state.gameStartedAt = Number(gameObj.startedAt) || Date.now();
    state.gameEndedAt = loadedOver ? Number(gameObj.endedAt) || Date.now() : null;
    const loadedDur =
      typeof ChessPGNLibrary !== 'undefined' && ChessPGNLibrary.estimateRecordDuration
        ? ChessPGNLibrary.estimateRecordDuration(gameObj)
        : { totalMs: 0, dailyMsMap: {} };
    state.gameActiveMs = loadedDur.totalMs || 0;
    state.gameDailyActiveMs = cloneDailyActiveMap(loadedDur.dailyMsMap);
    state.gameLastActivityAt = loadedOver ? null : Date.now();
    state.liveEloCache = { sig: '', data: null };
    state.eloSfToken++;
    state.autoSavedGameSig = '';
    state.gameAiUsage =
      gameObj.aiUsage && typeof ChessCoach !== 'undefined' && ChessCoach.cloneAiUsage
        ? ChessCoach.cloneAiUsage(gameObj.aiUsage)
        : ChessCoach.createEmptyAiUsage();
    state.coachUsageExpanded = false;
    state.selected = null;
    state.legalTargets = [];
    state.teachSafetyMap = null;
    state.hintMove = null;
    state.pendingPromotion = null;
    state.gameOverShown = eng.getGameStatus().isOver;
    state.pgn.activeId = gameObj.id || null;
    state.pgn.activeTitle = gameObj.title || '';

    if (state.mode === 'pvp') {
      if (gameObj.white) state.playerNames.w = gameObj.white;
      if (gameObj.black) state.playerNames.b = gameObj.black;
    }

    state.reviewPly = options.startAtZero && moves.length > 0 ? 0 : null;
    dom.gameoverModal.classList.add('hidden');
    dom.promoModal.classList.add('hidden');

    if (gameObj.note || gameObj.title) {
      state.coachCustomReply = {
        text: gameObj.note ? `${gameObj.title ? gameObj.title + '：' : ''}${gameObj.note}` : gameObj.title,
        tier: 'good',
        badgeText: `📖 ${t('pgnShortLibrary')}`,
        interrupt: false,
      };
    }

    saveGameState();
    renderAll();
    if (options.autoPlay && moves.length > 0) {
      toggleReplayAutoPlay();
    }
    return true;
  }

  function createRecordFromCurrentGame(precomputedElo) {
    const startFen = state.engine.initialFen || ChessEngine.INITIAL_FEN;
    const moves = state.engine.history.map((m) => ({
      fr: m.from.row,
      fc: m.from.col,
      tr: m.to.row,
      tc: m.to.col,
      p: m.promotion || null,
    }));
    const status = state.engine.getGameStatus();
    let result = '*';
    const completed = Boolean(status.isOver);
    if (completed) {
      if (status.winner === 'w') result = '1-0';
      else if (status.winner === 'b') result = '0-1';
      else result = '1/2-1/2';
    }
    const now = Date.now();
    const startedAt = state.gameStartedAt || now;
    const endedAt = completed ? state.gameEndedAt || now : null;
    const white = getDisplayName('w');
    const black = getDisplayName('b');
    const title = state.pgn.activeTitle || t('pgnDefaultTitle', { white, black });
    const source = isSelfOrigin(state.gameOrigin) ? 'self' : state.gameOrigin;
    const isBotGame = source === 'self' && (state.mode === 'ai' || state.mode === 'teach');
    const eloEstimate = precomputedElo || computeLiveGameElo();
    const aiUsage =
      state.gameAiUsage && (state.gameAiUsage.calls > 0 || state.gameAiUsage.totalTokens > 0) && typeof ChessCoach !== 'undefined' && ChessCoach.cloneAiUsage
        ? ChessCoach.cloneAiUsage(state.gameAiUsage)
        : null;
    return {
      id: makeRecordId(),
      title,
      white,
      black,
      result,
      completed,
      date: todayDateStr(),
      startedAt,
      endedAt,
      activeDurationMs: Math.max(0, Math.round(Number(state.gameActiveMs) || 0)),
      dailyActiveMs: cloneDailyActiveMap(state.gameDailyActiveMs),
      note: '',
      source,
      gameMode: source === 'self' ? state.mode : undefined,
      botSide: isBotGame ? (state.humanColor === 'w' ? 'b' : 'w') : undefined,
      botElo: isBotGame ? getActiveBotElo() : undefined,
      initialFen: startFen,
      moves,
      eloEstimate,
      aiUsage,
      updatedAt: now,
    };
  }

  function saveCurrentGameToLibrary() {
    const hasCustom = Boolean(state.engine.initialFen) && state.engine.initialFen !== ChessEngine.INITIAL_FEN;
    if (state.engine.history.length === 0 && !hasCustom) return;
    const existing = state.pgn.activeId
      ? state.pgn.records.find((r) => r.id === state.pgn.activeId)
      : null;

    if (existing) {
      const snap = createRecordFromCurrentGame();
      existing.moves = snap.moves;
      existing.initialFen = snap.initialFen;
      existing.result = snap.result;
      existing.completed = snap.completed;
      if (!existing.startedAt) existing.startedAt = snap.startedAt;
      existing.endedAt = snap.completed ? existing.endedAt || snap.endedAt || Date.now() : null;
      if (snap.activeDurationMs > 0) existing.activeDurationMs = snap.activeDurationMs;
      if (snap.dailyActiveMs && Object.keys(snap.dailyActiveMs).length > 0) {
        existing.dailyActiveMs = snap.dailyActiveMs;
      }
      existing.eloEstimate = snap.eloEstimate;
      if (snap.aiUsage) existing.aiUsage = snap.aiUsage;
      existing.updatedAt = Date.now();
      saveSavedPgnRecords();
      renderHistory();
      if (dom.pgnModal && !dom.pgnModal.classList.contains('hidden')) renderPgnRecordsList();
      showToast(t('pgnCustomUpdatedOk'), 'ok');
      return;
    }

    const rec = createRecordFromCurrentGame();
    state.pgn.records.unshift(rec);
    state.pgn.activeId = rec.id;
    state.pgn.activeTitle = rec.title;
    saveSavedPgnRecords();
    renderHistory();
    if (dom.pgnModal && !dom.pgnModal.classList.contains('hidden')) renderPgnRecordsList();
    showToast(t('pgnSavedCurrentOk', { title: rec.title }), 'ok');
  }

  function renderPgnRecordsList() {
    if (!dom.pgnRecordsList) return;
    const allCount = state.pgn.records.length;
    const selfCount = state.pgn.records.filter((r) => isSelfOrigin(r.source)).length;
    const extCount = allCount - selfCount;

    if (dom.pgnTabRecordsCount) dom.pgnTabRecordsCount.textContent = String(allCount);
    if (dom.btnPgnExportAll) dom.btnPgnExportAll.disabled = allCount === 0;
    if (dom.btnPgnClearAll) dom.btnPgnClearAll.disabled = allCount === 0;
    if (dom.pgnOriginFilters) {
      dom.pgnOriginFilters.querySelectorAll('.pgn-filter-chip[data-origin-filter]').forEach((btn) => {
        const f = btn.dataset.originFilter;
        btn.classList.toggle('active', f === state.pgn.originFilter);
        const label =
          f === 'self'
            ? `${t('pgnFilterSelf')} (${selfCount})`
            : f === 'external'
              ? `${t('pgnFilterExternal')} (${extCount})`
              : `${t('pgnFilterAll')} (${allCount})`;
        btn.textContent = label;
      });
    }

    const originFiltered = state.pgn.records.filter((r) => {
      if (state.pgn.originFilter === 'self') return isSelfOrigin(r.source);
      if (state.pgn.originFilter === 'external') return !isSelfOrigin(r.source);
      return true;
    });

    const dateFiltered =
      state.pgn.dateFilter && typeof ChessPGNLibrary !== 'undefined' && ChessPGNLibrary.recordMatchesDateKey
        ? originFiltered.filter((r) => ChessPGNLibrary.recordMatchesDateKey(r, state.pgn.dateFilter))
        : originFiltered;

    if (dom.pgnDateFilterBanner && dom.pgnDateFilterLabel) {
      const hasDate = Boolean(state.pgn.dateFilter);
      dom.pgnDateFilterBanner.classList.toggle('hidden', !hasDate);
      if (hasDate) {
        dom.pgnDateFilterLabel.textContent = t('statsDateFilterActive', { date: state.pgn.dateFilter });
      }
    }

    const q = (state.pgn.search || '').trim().toLowerCase();
    const list = q
      ? dateFiltered.filter((r) =>
          `${r.title || ''} ${r.white || ''} ${r.black || ''} ${r.note || ''}`.toLowerCase().includes(q)
        )
      : dateFiltered;

    if (allCount === 0) {
      dom.pgnRecordsList.innerHTML = `<div class="pgn-empty-card">${escapeHtml(t('pgnEmptyRecords'))}</div>`;
      return;
    }
    if (list.length === 0) {
      dom.pgnRecordsList.innerHTML = `<div class="pgn-empty-card">${escapeHtml(t('pgnNoSearchResults'))}</div>`;
      return;
    }

    let backfilled = false;
    const expectedEloVer = (typeof ChessCoach !== 'undefined' && ChessCoach.ELO_MODEL_VERSION) || 2;
    const canSfRefine =
      typeof ChessStockfish !== 'undefined' &&
      typeof ChessStockfish.evaluateGamePositions === 'function' &&
      ChessStockfish.isSupported();

    dom.pgnRecordsList.innerHTML = list
      .map((rec) => {
        const hadFreshElo = Boolean(
          rec.eloEstimate &&
            rec.eloEstimate.version === expectedEloVer &&
            rec.eloEstimate.plies === (rec.moves || []).length
        );
        const elo = ensureRecordElo(rec);
        if (!hadFreshElo && elo) backfilled = true;

        const selfRec = isSelfOrigin(rec.source);
        const srcKey = selfRec ? 'pgnSource_self' : `pgnSource_${rec.source || 'import'}`;
        const srcLabel = ChessI18n.MESSAGES.zh[srcKey] ? t(srcKey) : t('pgnSource_self');
        const modeMeta = rec.gameMode && MODE_UI_META[rec.gameMode] ? MODE_UI_META[rec.gameMode] : null;
        const modePillHtml =
          selfRec && modeMeta
            ? `<span class="pgn-meta-pill">${modeMeta.icon} ${escapeHtml(t(modeMeta.key))}</span>`
            : '';
        const white = escapeHtml(rec.white || ChessI18n.sideName('w'));
        const black = escapeHtml(rec.black || ChessI18n.sideName('b'));
        const movesCount = Array.isArray(rec.moves) ? rec.moves.length : 0;
        const done = isRecordCompleted(rec);
        const statusPill = done
          ? `<span class="pgn-meta-pill is-done">${escapeHtml(t('pgnStatusCompleted'))}</span>`
          : `<span class="pgn-meta-pill is-ongoing">${escapeHtml(t('pgnStatusInProgress'))}</span>`;
        const timeText = formatRecordTimeRange(rec);
        const recDur =
          selfRec && typeof ChessPGNLibrary !== 'undefined' && ChessPGNLibrary.estimateRecordDuration
            ? ChessPGNLibrary.estimateRecordDuration(rec)
            : null;
        const durSuffix = recDur && recDur.totalMs > 0 ? ` · ⏱ ${formatPlayDuration(recDur.totalMs, false)}` : '';
        const timeHtml = timeText
          ? `<span class="pgn-record-time">${escapeHtml(t('pgnTimeStartedLabel', { text: timeText }) + durSuffix)}</span>`
          : '';
        const loadBtnLabel = selfRec && !done ? t('pgnResumeBtn') : t('pgnCardLoad');
        const noteHtml = rec.note ? `<p class="pgn-record-note">${escapeHtml(rec.note)}</p>` : '';

        let eloHtml = '';
        const hasValidElo = Boolean(elo && !elo.needsMoreMoves && (elo.white || elo.black));
        if (hasValidElo) {
          const wPart = elo.white
            ? `<span class="pgn-elo-tag">♔ <strong>${elo.white.elo}</strong> <small>(${elo.white.accuracy}%)</small></span>`
            : '';
          const bPart = elo.black
            ? `<span class="pgn-elo-tag">♚ <strong>${elo.black.elo}</strong> <small>(${elo.black.accuracy}%)</small></span>`
            : '';
          const srcBadge =
            elo.source === 'stockfish'
              ? `<span class="elo-source-badge is-sf">${escapeHtml(t('eloSourceSf'))}</span>`
              : `<span class="elo-source-badge is-fast">${escapeHtml(t('eloSourceFast'))}</span>`;
          eloHtml = `<div class="pgn-elo-strip"><span>${escapeHtml(t('pgnRecordEloLabel'))}</span>${wPart}${bPart}${srcBadge}</div>`;
        } else if (elo && elo.needsMoreMoves && movesCount > 0) {
          eloHtml = `<div class="pgn-elo-strip"><span>${escapeHtml(t('pgnRecordEloLabel'))}</span><span>${escapeHtml(t('eloNeedMoreMoves'))}</span></div>`;
        } else {
          eloHtml = `<div class="pgn-elo-strip"><span>${escapeHtml(t('pgnRecordEloLabel'))}</span><span>${escapeHtml(t('pgnNoEloYet'))}</span></div>`;
        }

        const isRefiningThis = state.pgn.refiningRecordId === rec.id;
        const showRefineBtn =
          canSfRefine &&
          movesCount >= 2 &&
          hasValidElo &&
          elo.source !== 'stockfish';
        const refineBtnLabel =
          isRefiningThis && state.pgn.refineProgress
            ? t('pgnRefineEloBusy', state.pgn.refineProgress)
            : t('pgnRefineEloBtn');
        const refineBtnHtml = showRefineBtn
          ? `<button type="button" class="action-btn pgn-mini-btn pgn-refine-btn" data-rec-act="refine-elo"${
              state.pgn.refiningRecordId ? ' disabled' : ''
            }>${escapeHtml(refineBtnLabel)}</button>`
          : '';

        const aiUsageHtml = buildRecordAiUsageHtml(rec.aiUsage);

        return `
          <div class="pgn-record-card${selfRec ? '' : ' is-external'}" data-record-id="${escapeHtml(rec.id)}">
            <div class="pgn-record-top">
              <span class="pgn-record-title">${escapeHtml(rec.title || 'Chess Game')}</span>
              ${statusPill}
              <span class="pgn-meta-pill ${selfRec ? 'is-self' : 'is-source'}">${escapeHtml(srcLabel)}</span>
              ${modePillHtml}
              <span class="pgn-meta-pill is-result">${escapeHtml(rec.result || '*')}</span>
              <span class="pgn-meta-pill">${escapeHtml(t('pgnMovesCount', { n: movesCount }))}</span>
            </div>
            <div class="pgn-record-sub">
              <span>♔ ${white} vs ♚ ${black}</span>
              ${timeHtml}
            </div>
            ${eloHtml}
            ${aiUsageHtml}
            ${noteHtml}
            <div class="pgn-record-actions">
              <button type="button" class="action-btn action-primary pgn-mini-btn" data-rec-act="load">${escapeHtml(loadBtnLabel)}</button>
              ${refineBtnHtml}
              <button type="button" class="action-btn pgn-mini-btn" data-rec-act="edit">${escapeHtml(t('pgnCardEdit'))}</button>
              <button type="button" class="action-btn pgn-mini-btn" data-rec-act="copy">${escapeHtml(t('pgnCardCopy'))}</button>
              <button type="button" class="link-btn link-danger" data-rec-act="delete">${escapeHtml(t('pgnCardDelete'))}</button>
            </div>
          </div>`;
      })
      .join('');

    if (backfilled) {
      saveSavedPgnRecords();
    }
  }

  function renderDailyStatsPanel() {
    if (!dom.statsKpiGrid || !dom.statsChartCard || !dom.statsDailySection || typeof ChessPGNLibrary === 'undefined') {
      return;
    }

    if (dom.statsRangeChips) {
      dom.statsRangeChips.querySelectorAll('.pgn-filter-chip[data-stats-range]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.statsRange === state.pgn.statsRange);
      });
    }
    if (dom.statsIncludeExternal) {
      dom.statsIncludeExternal.checked = Boolean(state.pgn.statsIncludeExternal);
    }

    const stats = ChessPGNLibrary.analyzeDailyPlayStats(state.pgn.records, {
      range: state.pgn.statsRange,
      includeExternal: state.pgn.statsIncludeExternal,
    });
    const s = stats.summary;
    const weekdays = String(t('statsWeekdays') || 'Sun,Mon,Tue,Wed,Thu,Fri,Sat').split(',');
    const weekdayName = (idx) => weekdays[idx] || '';

    // 1. 4 KPI summary cards
    const peakSub = s.peakDay
      ? t('statsKpiActiveSub', { date: s.peakDay.label, dur: formatPlayDuration(s.peakDay.durationMs, true) })
      : t('statsKpiActiveNone');
    dom.statsKpiGrid.innerHTML = `
      <div class="stats-kpi-card is-highlight">
        <span class="stats-kpi-label">${escapeHtml(t('statsKpiToday'))}</span>
        <strong class="stats-kpi-value">${escapeHtml(formatPlayDuration(s.todayDurationMs, false))}</strong>
        <span class="stats-kpi-sub">${escapeHtml(t('statsKpiTodaySub', { games: s.todayGames }))}</span>
      </div>
      <div class="stats-kpi-card">
        <span class="stats-kpi-label">${escapeHtml(t('statsKpiTotal'))}</span>
        <strong class="stats-kpi-value">${escapeHtml(formatPlayDuration(s.totalDurationMs, false))}</strong>
        <span class="stats-kpi-sub">${escapeHtml(
          t('statsKpiTotalSub', { games: s.totalGames, avg: formatPlayDuration(s.avgGameMs, true) })
        )}</span>
      </div>
      <div class="stats-kpi-card">
        <span class="stats-kpi-label">${escapeHtml(t('statsKpiStreak'))}</span>
        <strong class="stats-kpi-value">${escapeHtml(t('statsKpiStreakVal', { n: s.currentStreakDays }))}</strong>
        <span class="stats-kpi-sub">${escapeHtml(t('statsKpiStreakBest', { n: s.bestStreakDays }))}</span>
      </div>
      <div class="stats-kpi-card">
        <span class="stats-kpi-label">${escapeHtml(t('statsKpiActive'))}</span>
        <strong class="stats-kpi-value">${escapeHtml(t('statsKpiStreakVal', { n: s.activeDays }))}</strong>
        <span class="stats-kpi-sub">${escapeHtml(peakSub)}</span>
      </div>`;

    // 2. Vertical bar chart
    let maxMs = 0;
    for (let i = 0; i < stats.days.length; i++) {
      if (stats.days[i].durationMs > maxMs) maxMs = stats.days[i].durationMs;
    }
    const scaleMax = Math.max(maxMs, 60000); // at least 1m visual ceiling
    const avgPct = s.avgDailyMs > 0 ? Math.max(6, Math.min(92, Math.round((s.avgDailyMs / scaleMax) * 100))) : 0;
    const avgBottomPx = 42 + Math.round((avgPct / 100) * 92);
    const avgLineHtml =
      s.avgDailyMs > 0
        ? `<div class="stats-chart-avg-line" style="bottom:${avgBottomPx}px"><span class="stats-chart-avg-tag">${escapeHtml(
            t('statsChartAvgLine', { avg: formatPlayDuration(s.avgDailyMs, true) })
          )}</span></div>`
        : '';

    const barsHtml = stats.days
      .map((d) => {
        const hasActivity = d.durationMs > 0 || d.games > 0;
        const pct = hasActivity ? Math.max(8, Math.round((d.durationMs / scaleMax) * 100)) : 0;
        const valText = d.durationMs > 0 ? formatPlayDuration(d.durationMs, true) : '';
        const selected = state.pgn.statsSelectedDate === d.dateKey;
        const tip = `${d.dateKey} (${weekdayName(d.weekday)}) · ${formatPlayDuration(d.durationMs, false)} · ${t(
          'statsDailyGamesMeta',
          { games: d.games, done: d.completed, moves: d.moves }
        )}`;
        return `
          <button type="button" class="stats-bar-col${d.isToday ? ' is-today' : ''}${selected ? ' is-selected' : ''}" data-stats-day="${escapeHtml(d.dateKey)}" title="${escapeHtml(tip)}">
            <span class="stats-bar-val">${escapeHtml(valText)}</span>
            <span class="stats-bar-track">
              <span class="stats-bar-fill${hasActivity ? '' : ' is-empty'}" style="height:${pct}%"></span>
            </span>
            <span class="stats-bar-date">${escapeHtml(d.label)}</span>
            <span class="stats-bar-wk">${escapeHtml(d.isToday ? t('statsChartTodayTag') : weekdayName(d.weekday))}</span>
          </button>`;
      })
      .join('');

    const aiMetaNote =
      s.totalAiCostUsd > 0 && typeof ChessCoach !== 'undefined'
        ? ` · 🤖 ${ChessCoach.formatUsdCost(s.totalAiCostUsd)} USD`
        : '';
    dom.statsChartCard.innerHTML = `
      <div class="stats-section-head">
        <span class="stats-section-title">${escapeHtml(t('statsChartTitle'))}</span>
        <span class="stats-section-meta">${escapeHtml(
          s.avgDailyMs > 0 ? t('statsChartAvgLine', { avg: formatPlayDuration(s.avgDailyMs, false) }) + aiMetaNote : ''
        )}</span>
      </div>
      <div class="stats-chart-scroll">
        <div class="stats-chart-canvas">
          ${avgLineHtml}
          ${barsHtml}
        </div>
      </div>`;

    // 3. Mode duration breakdown bar
    if (dom.statsModeCard) {
      const modeDefs = [
        { key: 'teach', icon: '🎓', label: t('modeTeach') },
        { key: 'ai', icon: '🤖', label: t('modeAi') },
        { key: 'pvp', icon: '👥', label: t('modePvp') },
        { key: 'lan', icon: '📡', label: t('modeLan') },
        { key: 'other', icon: '♟', label: t('statsModeOther') },
      ];
      const activeModes = modeDefs
        .map((def) => {
          const item = stats.modeBreakdown[def.key] || { games: 0, durationMs: 0 };
          return Object.assign({}, def, item);
        })
        .filter((m) => m.games > 0 || m.durationMs > 0);
      const totalModeMs = activeModes.reduce((sum, m) => sum + m.durationMs, 0);

      if (activeModes.length === 0) {
        dom.statsModeCard.classList.add('hidden');
        dom.statsModeCard.innerHTML = '';
      } else {
        const segsHtml = activeModes
          .map((m) => {
            const pct = totalModeMs > 0 ? Math.max(3, (m.durationMs / totalModeMs) * 100) : 100 / activeModes.length;
            return `<div class="stats-mode-seg mode-${m.key}" style="width:${pct.toFixed(1)}%" title="${escapeHtml(
              `${m.label}: ${formatPlayDuration(m.durationMs, false)}`
            )}"></div>`;
          })
          .join('');
        const legendHtml = activeModes
          .map((m) => {
            const pctInt = totalModeMs > 0 ? Math.round((m.durationMs / totalModeMs) * 100) : Math.round(100 / activeModes.length);
            return `
              <span class="stats-mode-item">
                <span class="stats-mode-dot mode-${m.key}" aria-hidden="true"></span>
                <span>${m.icon} ${escapeHtml(m.label)} ${pctInt}% · ${escapeHtml(formatPlayDuration(m.durationMs, true))} (${m.games})</span>
              </span>`;
          })
          .join('');
        dom.statsModeCard.innerHTML = `
          <div class="stats-section-head">
            <span class="stats-section-title">${escapeHtml(t('statsModeTitle'))}</span>
          </div>
          <div class="stats-mode-track">${segsHtml}</div>
          <div class="stats-mode-legend">${legendHtml}</div>`;
        dom.statsModeCard.classList.remove('hidden');
      }
    }

    // 4. Daily breakdown list (newest -> oldest active days)
    if (stats.activeDayList.length === 0) {
      dom.statsDailySection.innerHTML = `
        <div class="stats-section-head">
          <span class="stats-section-title">${escapeHtml(t('statsDailyTitle'))}</span>
        </div>
        <div class="pgn-empty-card">${escapeHtml(t('statsEmpty'))}</div>`;
    } else {
      const rowsHtml = stats.activeDayList
        .map((d) => {
          const pct = maxMs > 0 ? Math.max(6, Math.round((d.durationMs / maxMs) * 100)) : 0;
          const selected = state.pgn.statsSelectedDate === d.dateKey;
          const modeChips = [
            d.modes.teach > 0 ? `<span class="pgn-meta-pill">🎓 ${d.modes.teach}</span>` : '',
            d.modes.ai > 0 ? `<span class="pgn-meta-pill">🤖 ${d.modes.ai}</span>` : '',
            d.modes.pvp > 0 ? `<span class="pgn-meta-pill">👥 ${d.modes.pvp}</span>` : '',
            d.modes.lan > 0 ? `<span class="pgn-meta-pill">📡 ${d.modes.lan}</span>` : '',
          ]
            .filter(Boolean)
            .join('');
          const aiPill =
            d.aiCostUsd > 0 && typeof ChessCoach !== 'undefined'
              ? `<span class="pgn-ai-cost-tag">💵 ${escapeHtml(ChessCoach.formatUsdCost(d.aiCostUsd))}</span>`
              : '';
          const todayBadge = d.isToday
            ? `<span class="stats-today-badge">${escapeHtml(t('statsChartTodayTag'))}</span>`
            : '';
          return `
            <div class="stats-day-row${selected ? ' is-selected' : ''}" data-stats-row="${escapeHtml(d.dateKey)}">
              <div class="stats-day-top">
                <span class="stats-day-date-group">
                  <span>${escapeHtml(d.dateKey)}</span>
                  <span class="pgn-meta-pill">${escapeHtml(weekdayName(d.weekday))}</span>
                  ${todayBadge}
                </span>
                <span class="stats-day-dur">⏱ ${escapeHtml(formatPlayDuration(d.durationMs, false))}</span>
              </div>
              <div class="stats-day-bar-bg">
                <div class="stats-day-bar-fill" style="width:${pct}%"></div>
              </div>
              <div class="stats-day-bottom">
                <span class="stats-day-pills">
                  <span>${escapeHtml(t('statsDailyGamesMeta', { games: d.games, done: d.completed, moves: d.moves }))}</span>
                  ${modeChips}
                  ${aiPill}
                </span>
                <button type="button" class="stats-day-jump" data-jump-date="${escapeHtml(d.dateKey)}">${escapeHtml(t('statsDailyViewGames'))}</button>
              </div>
            </div>`;
        })
        .join('');
      dom.statsDailySection.innerHTML = `
        <div class="stats-section-head">
          <span class="stats-section-title">${escapeHtml(t('statsDailyTitle'))}</span>
        </div>
        <div class="stats-daily-list">${rowsHtml}</div>`;
    }
  }

  function renderPgnClassicsList() {
    if (!dom.pgnClassicsList || typeof ChessPGNLibrary === 'undefined') return;
    if (dom.pgnClassicCats) {
      dom.pgnClassicCats.querySelectorAll('.pgn-filter-chip').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.classicCat === state.pgn.classicCategory);
      });
    }
    const cat = state.pgn.classicCategory || 'all';
    const items =
      cat === 'all'
        ? ChessPGNLibrary.CLASSIC_GAMES
        : ChessPGNLibrary.CLASSIC_GAMES.filter((g) => g.category === cat);

    let computedInPass = 0;
    let hasUncachedClassics = false;
    dom.pgnClassicsList.innerHTML = items
      .map((g) => {
        const title = ChessPGNLibrary.getClassicText(g, 'title', state.lang);
        const lesson = ChessPGNLibrary.getClassicText(g, 'lesson', state.lang);
        const stars = '★'.repeat(g.difficulty || 1) + '☆'.repeat(Math.max(0, 3 - (g.difficulty || 1)));
        const catKey =
          g.category === 'traps'
            ? 'pgnCatTraps'
            : g.category === 'attack'
              ? 'pgnCatAttack'
              : g.category === 'brilliancy'
                ? 'pgnCatBrilliancy'
                : 'pgnCatOpenings';

        let cElo = state.pgn.classicEloCache[g.id];
        if (!cElo && typeof ChessCoach !== 'undefined' && ChessCoach.estimateGameElo) {
          if (computedInPass < 3) {
            const parsed = ChessPGNLibrary.parsePGN(g.pgn);
            if (parsed.ok) {
              cElo = ChessCoach.estimateGameElo(parsed);
              state.pgn.classicEloCache[g.id] = cElo;
              computedInPass++;
            }
          } else {
            hasUncachedClassics = true;
          }
        }
        const classicEloHtml =
          cElo && cElo.white && cElo.black
            ? `<div class="pgn-classic-elo"><span>🎯 Elo:</span><span>♔ ${cElo.white.elo} (${cElo.white.accuracy}%)</span><span>·</span><span>♚ ${cElo.black.elo} (${cElo.black.accuracy}%)</span></div>`
            : '';

        return `
          <div class="pgn-classic-card" data-classic-id="${escapeHtml(g.id)}">
            <div class="pgn-classic-head">
              <span class="puzzle-chapter-badge">${escapeHtml(t(catKey))}</span>
              <span class="pgn-classic-stars" aria-hidden="true">${stars}</span>
            </div>
            <h4 class="pgn-classic-title">${escapeHtml(title)}</h4>
            <div class="pgn-classic-players">${escapeHtml(g.white)} vs ${escapeHtml(g.black)} · ${escapeHtml(g.year)}</div>
            ${classicEloHtml}
            <p class="pgn-classic-lesson">${escapeHtml(lesson)}</p>
            <div class="pgn-classic-actions">
              <button type="button" class="action-btn action-primary pgn-mini-btn" data-classic-act="play">${escapeHtml(t('pgnClassicPlayBtn'))}</button>
              <button type="button" class="action-btn pgn-mini-btn" data-classic-act="save">${escapeHtml(t('pgnClassicSaveBtn'))}</button>
            </div>
          </div>`;
      })
      .join('');

    if (hasUncachedClassics && !state.pgn.classicEloBackfillTimer) {
      state.pgn.classicEloBackfillTimer = setTimeout(() => {
        state.pgn.classicEloBackfillTimer = null;
        if (dom.pgnModal && !dom.pgnModal.classList.contains('hidden') && state.pgn.tab === 'classics') {
          renderPgnClassicsList();
        }
      }, 24);
    }
  }

  async function handleFetchLichessUrl() {
    if (!dom.pgnLichessUrl || !dom.pgnImportText) return;
    const rawUrl = dom.pgnLichessUrl.value.trim();
    if (!rawUrl) {
      setPgnStatusBox(dom.pgnImportStatus, t('pgnFetchLichessErr'), 'err');
      return;
    }
    if (dom.btnPgnFetchLichess) dom.btnPgnFetchLichess.disabled = true;
    setPgnStatusBox(dom.pgnImportStatus, t('pgnFetchingLichess'), '');
    try {
      const resp = await fetch(`/api/pgn?url=${encodeURIComponent(rawUrl)}`);
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data || !data.pgn) {
        setPgnStatusBox(dom.pgnImportStatus, t('pgnFetchLichessErr'), 'err');
      } else {
        dom.pgnImportText.value = data.pgn;
        const games =
          typeof ChessPGNLibrary !== 'undefined' ? ChessPGNLibrary.parseMultiPGN(data.pgn) : [];
        setPgnStatusBox(
          dom.pgnImportStatus,
          t('pgnFetchLichessOk', { count: Math.max(1, games.length) }),
          'ok'
        );
      }
    } catch (_) {
      setPgnStatusBox(dom.pgnImportStatus, t('pgnFetchLichessErr'), 'err');
    } finally {
      if (dom.btnPgnFetchLichess) dom.btnPgnFetchLichess.disabled = false;
    }
  }

  function handlePgnImportAction(saveToLibrary) {
    if (!dom.pgnImportText || typeof ChessPGNLibrary === 'undefined') return;
    const raw = dom.pgnImportText.value.trim();
    if (!raw) {
      setPgnStatusBox(dom.pgnImportStatus, t('pgnImportEmptyErr'), 'err');
      return;
    }

    const multi = ChessPGNLibrary.parseMultiPGN(raw, 30);
    if (multi.length === 0) {
      const single = ChessPGNLibrary.parsePGN(raw);
      setPgnStatusBox(
        dom.pgnImportStatus,
        t('pgnImportParseErr', { error: single.error || 'Invalid PGN' }),
        'err'
      );
      return;
    }

    const first = multi[0];
    const firstTitle =
      first.title ||
      t('pgnDefaultTitle', {
        white: first.white || ChessI18n.sideName('w'),
        black: first.black || ChessI18n.sideName('b'),
      });

    const now = Date.now();
    if (saveToLibrary) {
      const added = multi.map((g, idx) => {
        const resStr = g.result || '*';
        const done = resStr === '1-0' || resStr === '0-1' || resStr === '1/2-1/2';
        const rec = {
          id: makeRecordId() + '_' + idx,
          title:
            g.title ||
            t('pgnDefaultTitle', {
              white: g.white || ChessI18n.sideName('w'),
              black: g.black || ChessI18n.sideName('b'),
            }),
          white: g.white || ChessI18n.sideName('w'),
          black: g.black || ChessI18n.sideName('b'),
          result: resStr,
          completed: done,
          date: g.date || todayDateStr(),
          startedAt: now - idx,
          endedAt: done ? now - idx : null,
          note: '',
          source: 'import',
          initialFen: g.initialFen,
          moves: g.moves,
          updatedAt: now - idx,
        };
        ensureRecordElo(rec);
        return rec;
      });
      state.pgn.records = added.concat(state.pgn.records).slice(0, 120);
      saveSavedPgnRecords();
      renderHistory();
      setPgnStatusBox(dom.pgnImportStatus, t('pgnImportOkSaved', { count: added.length }), 'ok');
      showToast(t('pgnImportOkSaved', { count: added.length }), 'ok');
      switchPgnTab('records');
      return;
    }

    // Auto-save imported/downloaded PGN to library when loading onto the board
    const firstDone = first.result === '1-0' || first.result === '0-1' || first.result === '1/2-1/2';
    const savedImport = upsertExternalRecord({
      id: makeRecordId(),
      title: firstTitle,
      white: first.white || ChessI18n.sideName('w'),
      black: first.black || ChessI18n.sideName('b'),
      result: first.result || '*',
      completed: firstDone,
      date: first.date || todayDateStr(),
      startedAt: now,
      endedAt: firstDone ? now : null,
      note: '',
      source: 'import',
      initialFen: first.initialFen,
      moves: first.moves,
      updatedAt: now,
    });
    const ok = loadPgnGameOntoBoard(savedImport, {
      startAtZero: first.moves.length > 0,
      origin: 'import',
    });
    if (ok) {
      closePgnModal();
      showToast(t('pgnImportOkLoaded', { title: firstTitle, moves: first.moves.length }), 'ok');
    }
  }

  // Visual 8x8 Board Setup Editor for Custom PGN creation
  const SETUP_PALETTE_ITEMS = [
    { color: 'w', type: 'k' },
    { color: 'w', type: 'q' },
    { color: 'w', type: 'r' },
    { color: 'w', type: 'b' },
    { color: 'w', type: 'n' },
    { color: 'w', type: 'p' },
    null, // eraser
    { color: 'b', type: 'k' },
    { color: 'b', type: 'q' },
    { color: 'b', type: 'r' },
    { color: 'b', type: 'b' },
    { color: 'b', type: 'n' },
    { color: 'b', type: 'p' },
  ];

  function syncSetupFromFen(fenStr) {
    const target = String(fenStr || '').trim() || ChessEngine.INITIAL_FEN;
    try {
      const eng = new ChessEngine(target);
      state.pgn.setupBoard = eng.board.map((row) => row.map((p) => (p ? { color: p.color, type: p.type } : null)));
      state.pgn.setupTurn = eng.turn;
    } catch (_) {
      const eng = new ChessEngine();
      state.pgn.setupBoard = eng.board.map((row) => row.map((p) => (p ? { color: p.color, type: p.type } : null)));
      state.pgn.setupTurn = 'w';
    }
    renderSetupTurnButtons();
    renderSetupGrid();
  }

  function syncFenFromSetup() {
    const rows = [];
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      let line = '';
      for (let c = 0; c < 8; c++) {
        const p = state.pgn.setupBoard[r][c];
        if (!p) empty++;
        else {
          if (empty > 0) {
            line += String(empty);
            empty = 0;
          }
          line += p.color === 'w' ? p.type.toUpperCase() : p.type;
        }
      }
      if (empty > 0) line += String(empty);
      rows.push(line);
    }
    const fen = `${rows.join('/')} ${state.pgn.setupTurn} - - 0 1`;
    if (dom.pgnCustomFen) dom.pgnCustomFen.value = fen;
  }

  function renderSetupTurnButtons() {
    if (!dom.pgnSetupTurnGroup) return;
    dom.pgnSetupTurnGroup.querySelectorAll('.pgn-res-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.setupTurn === state.pgn.setupTurn);
    });
  }

  function renderSetupPalette() {
    if (!dom.pgnSetupPalette) return;
    dom.pgnSetupPalette.innerHTML = SETUP_PALETTE_ITEMS.map((item, idx) => {
      const active =
        (!item && !state.pgn.setupBrush) ||
        (item &&
          state.pgn.setupBrush &&
          item.color === state.pgn.setupBrush.color &&
          item.type === state.pgn.setupBrush.type);
      if (!item) {
        return `<button type="button" class="pgn-pal-btn${active ? ' active' : ''}" data-pal-idx="${idx}" title="${escapeHtml(t('pgnSetupEraserTitle'))}">🧹</button>`;
      }
      return `<button type="button" class="pgn-pal-btn${active ? ' active' : ''}" data-pal-idx="${idx}">${ChessPieces.buildPieceSVG(item.color, item.type)}</button>`;
    }).join('');
  }

  function renderSetupGrid() {
    if (!dom.pgnSetupGrid) return;
    let html = '';
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cls = (r + c) % 2 === 0 ? 'light' : 'dark';
        const p = state.pgn.setupBoard[r][c];
        const svg = p ? ChessPieces.buildPieceSVG(p.color, p.type) : '';
        html += `<div class="pgn-setup-sq ${cls}" data-sr="${r}" data-sc="${c}">${svg}</div>`;
      }
    }
    dom.pgnSetupGrid.innerHTML = html;
  }

  function syncCustomResultButtons() {
    if (!dom.pgnCustomResultGroup) return;
    dom.pgnCustomResultGroup.querySelectorAll('.pgn-res-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.result === state.pgn.customResult);
    });
  }

  function resetCustomEditor() {
    state.pgn.editingId = null;
    state.pgn.customResult = '*';
    if (dom.pgnCustomModeTag) dom.pgnCustomModeTag.textContent = t('pgnCustomModeNew');
    if (dom.pgnCustomTitle) dom.pgnCustomTitle.value = '';
    if (dom.pgnCustomWhite) dom.pgnCustomWhite.value = '';
    if (dom.pgnCustomBlack) dom.pgnCustomBlack.value = '';
    if (dom.pgnCustomNote) dom.pgnCustomNote.value = '';
    if (dom.pgnCustomFen) dom.pgnCustomFen.value = '';
    if (dom.pgnCustomMoves) dom.pgnCustomMoves.value = '';
    setPgnStatusBox(dom.pgnCustomStatus, '', '');
    syncCustomResultButtons();
    if (state.pgn.setupOpen) syncSetupFromFen(ChessEngine.INITIAL_FEN);
  }

  function openCustomEditorForRecord(rec) {
    if (!rec) {
      resetCustomEditor();
      openPgnModal('custom');
      return;
    }
    state.pgn.editingId = rec.id;
    state.pgn.customResult = rec.result || '*';
    if (dom.pgnCustomModeTag) {
      dom.pgnCustomModeTag.textContent = t('pgnCustomModeEdit', { title: rec.title || '' });
    }
    if (dom.pgnCustomTitle) dom.pgnCustomTitle.value = rec.title || '';
    if (dom.pgnCustomWhite) dom.pgnCustomWhite.value = rec.white || '';
    if (dom.pgnCustomBlack) dom.pgnCustomBlack.value = rec.black || '';
    if (dom.pgnCustomNote) dom.pgnCustomNote.value = rec.note || '';
    const isCustomFen = rec.initialFen && rec.initialFen !== ChessEngine.INITIAL_FEN;
    if (dom.pgnCustomFen) dom.pgnCustomFen.value = isCustomFen ? rec.initialFen : '';
    if (dom.pgnCustomMoves && typeof ChessPGNLibrary !== 'undefined') {
      dom.pgnCustomMoves.value = ChessPGNLibrary.buildMoveTextFromMoves(rec.initialFen, rec.moves || []);
    }
    setPgnStatusBox(dom.pgnCustomStatus, '', '');
    syncCustomResultButtons();
    if (state.pgn.setupOpen) syncSetupFromFen(rec.initialFen || ChessEngine.INITIAL_FEN);
    openPgnModal('custom');
  }

  function readAndValidateCustomForm() {
    if (typeof ChessPGNLibrary === 'undefined') return { ok: false, error: 'Library unavailable' };
    const fenRaw = dom.pgnCustomFen ? dom.pgnCustomFen.value.trim() : '';
    const fenCheck = ChessPGNLibrary.validateCustomFEN(fenRaw);
    if (!fenCheck.ok) return { ok: false, error: fenCheck.error };

    const movesRaw = dom.pgnCustomMoves ? dom.pgnCustomMoves.value.trim() : '';
    let moves = [];
    let detectedResult = state.pgn.customResult || '*';
    if (movesRaw) {
      const parsed = ChessPGNLibrary.parsePGN(movesRaw, fenCheck.fen);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      moves = parsed.moves;
      if (detectedResult === '*' && parsed.result && parsed.result !== '*') {
        detectedResult = parsed.result;
      }
    }

    const white = (dom.pgnCustomWhite ? dom.pgnCustomWhite.value.trim() : '') || ChessI18n.sideName('w');
    const black = (dom.pgnCustomBlack ? dom.pgnCustomBlack.value.trim() : '') || ChessI18n.sideName('b');
    const title =
      (dom.pgnCustomTitle ? dom.pgnCustomTitle.value.trim() : '') ||
      t('pgnDefaultTitle', { white, black });
    const note = dom.pgnCustomNote ? dom.pgnCustomNote.value.trim() : '';

    const now = Date.now();
    const completed = detectedResult === '1-0' || detectedResult === '0-1' || detectedResult === '1/2-1/2';
    return {
      ok: true,
      record: {
        id: state.pgn.editingId || makeRecordId(),
        title,
        white,
        black,
        result: detectedResult,
        completed,
        date: todayDateStr(),
        startedAt: now,
        endedAt: completed ? now : null,
        note,
        source: state.pgn.editingId ? undefined : 'custom',
        initialFen: fenCheck.fen,
        moves,
        updatedAt: now,
      },
    };
  }

  function handleCustomPgnAction(saveToLibrary) {
    const check = readAndValidateCustomForm();
    if (!check.ok) {
      setPgnStatusBox(dom.pgnCustomStatus, t('pgnImportParseErr', { error: check.error }), 'err');
      return;
    }
    const rec = check.record;
    ensureRecordElo(rec);
    if (saveToLibrary) {
      const existingIdx = state.pgn.editingId
        ? state.pgn.records.findIndex((r) => r.id === state.pgn.editingId)
        : -1;
      if (existingIdx >= 0) {
        const prev = state.pgn.records[existingIdx];
        rec.source = prev.source || 'custom';
        rec.gameMode = prev.gameMode;
        rec.date = prev.date || rec.date;
        rec.startedAt = prev.startedAt || rec.startedAt;
        rec.endedAt = rec.completed ? prev.endedAt || rec.endedAt || Date.now() : null;
        state.pgn.records[existingIdx] = rec;
        if (state.pgn.activeId === rec.id) state.pgn.activeTitle = rec.title;
        saveSavedPgnRecords();
        renderHistory();
        showToast(t('pgnCustomUpdatedOk'), 'ok');
      } else {
        rec.source = 'custom';
        state.pgn.records.unshift(rec);
        saveSavedPgnRecords();
        renderHistory();
        showToast(t('pgnCustomSavedOk'), 'ok');
      }
      resetCustomEditor();
      switchPgnTab('records');
      return;
    }

    const ok = loadPgnGameOntoBoard(rec, {
      startAtZero: rec.moves.length > 0,
      origin: rec.source || 'custom',
    });
    if (ok) {
      closePgnModal();
      showToast(t('pgnImportOkLoaded', { title: rec.title, moves: rec.moves.length }), 'ok');
    }
  }

  function generateAndApplyRandomGame(style, loadImmediately) {
    if (typeof ChessPGNLibrary === 'undefined') return;
    const gen = ChessPGNLibrary.generateRandomGame({ style: style || state.pgn.randomStyle || 'opening' });
    if (!gen || !gen.ok) return;
    const title = t('pgnRandomTitle', { opening: gen.openingName });
    const white = ChessI18n.sideName('w');
    const black = ChessI18n.sideName('b');

    if (loadImmediately) {
      const ok = loadPgnGameOntoBoard(
        {
          title,
          white,
          black,
          result: gen.result,
          source: 'random',
          initialFen: gen.initialFen,
          moves: gen.moves,
          note: t('pgnRandomToast', { opening: gen.openingName, moves: gen.moves.length }),
        },
        { startAtZero: true, origin: 'random' }
      );
      if (ok) {
        closePgnModal();
        showToast(t('pgnRandomToast', { opening: gen.openingName, moves: gen.moves.length }), 'ok');
      }
      return;
    }

    // Populate custom editor so user can inspect, tweak, save, or load
    state.pgn.editingId = null;
    state.pgn.customResult = gen.result || '*';
    if (dom.pgnCustomModeTag) dom.pgnCustomModeTag.textContent = t('pgnCustomModeNew');
    if (dom.pgnCustomTitle) dom.pgnCustomTitle.value = title;
    if (dom.pgnCustomWhite) dom.pgnCustomWhite.value = white;
    if (dom.pgnCustomBlack) dom.pgnCustomBlack.value = black;
    if (dom.pgnCustomNote) dom.pgnCustomNote.value = `${gen.openingName} (${gen.moves.length})`;
    if (dom.pgnCustomFen) dom.pgnCustomFen.value = '';
    if (dom.pgnCustomMoves) {
      dom.pgnCustomMoves.value = ChessPGNLibrary.buildMoveTextFromMoves(gen.initialFen, gen.moves);
    }
    syncCustomResultButtons();
    setPgnStatusBox(
      dom.pgnCustomStatus,
      t('pgnRandomToast', { opening: gen.openingName, moves: gen.moves.length }),
      'ok'
    );
  }

  function exportAllSavedPgn() {
    if (state.pgn.records.length === 0 || typeof ChessPGNLibrary === 'undefined') return;
    const text = state.pgn.records.map((r) => ChessPGNLibrary.buildPGN(r)).join('\n');
    const blob = new Blob([text], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `family-chess-games-${todayDateStr().replace(/\./g, '-')}.pgn`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(t('pgnExportedAllOk', { count: state.pgn.records.length }), 'ok');
  }

  function bindPgnEvents() {
    if (dom.btnHistoryImport) dom.btnHistoryImport.addEventListener('click', () => openPgnModal('import'));
    if (dom.btnHistoryLibrary) dom.btnHistoryLibrary.addEventListener('click', () => openPgnModal('records'));
    if (dom.btnHistoryStats) dom.btnHistoryStats.addEventListener('click', () => openPgnModal('stats'));
    if (dom.btnPgnClearDate) {
      dom.btnPgnClearDate.addEventListener('click', () => {
        state.pgn.dateFilter = '';
        renderPgnRecordsList();
      });
    }
    if (dom.statsRangeChips) {
      dom.statsRangeChips.addEventListener('click', (e) => {
        const chip = e.target.closest('.pgn-filter-chip[data-stats-range]');
        if (!chip) return;
        state.pgn.statsRange = chip.dataset.statsRange;
        state.pgn.statsSelectedDate = '';
        renderDailyStatsPanel();
      });
    }
    if (dom.statsIncludeExternal) {
      dom.statsIncludeExternal.addEventListener('change', () => {
        state.pgn.statsIncludeExternal = Boolean(dom.statsIncludeExternal.checked);
        renderDailyStatsPanel();
      });
    }
    if (dom.statsChartCard) {
      dom.statsChartCard.addEventListener('click', (e) => {
        const col = e.target.closest('.stats-bar-col[data-stats-day]');
        if (!col) return;
        const dk = col.dataset.statsDay;
        state.pgn.statsSelectedDate = state.pgn.statsSelectedDate === dk ? '' : dk;
        renderDailyStatsPanel();
        if (state.pgn.statsSelectedDate && dom.statsDailySection) {
          const row = dom.statsDailySection.querySelector(`.stats-day-row[data-stats-row="${state.pgn.statsSelectedDate}"]`);
          if (row && typeof row.scrollIntoView === 'function') {
            row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        }
      });
    }
    if (dom.statsDailySection) {
      dom.statsDailySection.addEventListener('click', (e) => {
        const btn = e.target.closest('.stats-day-jump[data-jump-date]');
        if (!btn) return;
        const dk = btn.dataset.jumpDate;
        state.pgn.dateFilter = dk;
        state.pgn.originFilter = state.pgn.statsIncludeExternal ? 'all' : 'self';
        switchPgnTab('records');
      });
    }
    if (dom.btnHistoryRandom) {
      dom.btnHistoryRandom.addEventListener('click', () => {
        const styles = ['opening', 'tactical', 'balanced'];
        const pick = styles[Math.floor(Math.random() * styles.length)];
        generateAndApplyRandomGame(pick, true);
      });
    }
    if (dom.btnHistorySave) dom.btnHistorySave.addEventListener('click', saveCurrentGameToLibrary);
    if (dom.btnPgnActiveEdit) {
      dom.btnPgnActiveEdit.addEventListener('click', () => {
        const rec = state.pgn.activeId
          ? state.pgn.records.find((r) => r.id === state.pgn.activeId)
          : createRecordFromCurrentGame();
        if (rec && !state.pgn.activeId) rec.id = null;
        openCustomEditorForRecord(rec);
      });
    }

    if (dom.btnPgnModalClose) dom.btnPgnModalClose.addEventListener('click', closePgnModal);
    if (dom.pgnModal) {
      dom.pgnModal.addEventListener('click', (e) => {
        if (e.target === dom.pgnModal) closePgnModal();
      });
      dom.pgnModal.querySelectorAll('.pgn-tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => switchPgnTab(btn.dataset.pgnTab));
      });
    }

    // Tab 1: Records CRUD
    if (dom.pgnSearchInput) {
      dom.pgnSearchInput.addEventListener('input', () => {
        state.pgn.search = dom.pgnSearchInput.value;
        renderPgnRecordsList();
      });
    }
    if (dom.pgnOriginFilters) {
      dom.pgnOriginFilters.addEventListener('click', (e) => {
        const chip = e.target.closest('.pgn-filter-chip[data-origin-filter]');
        if (!chip) return;
        state.pgn.originFilter = chip.dataset.originFilter;
        renderPgnRecordsList();
      });
    }
    if (dom.btnPgnSaveCurrent) dom.btnPgnSaveCurrent.addEventListener('click', saveCurrentGameToLibrary);
    if (dom.btnPgnNewCustom) {
      dom.btnPgnNewCustom.addEventListener('click', () => {
        resetCustomEditor();
        switchPgnTab('custom');
      });
    }
    if (dom.btnPgnExportAll) dom.btnPgnExportAll.addEventListener('click', exportAllSavedPgn);
    if (dom.btnPgnClearAll) {
      dom.btnPgnClearAll.addEventListener('click', () => {
        const count = state.pgn.records.length;
        if (count === 0) return;
        openConfirmModal(
          t('pgnClearStep1Title'),
          t('pgnClearStep1Msg', { count }),
          () => {
            openConfirmModal(
              t('pgnClearStep2Title'),
              t('pgnClearStep2Msg', { count }),
              () => {
                state.pgn.records = [];
                state.pgn.activeId = null;
                state.pgn.activeTitle = '';
                state.pgn.dateFilter = '';
                state.pgn.statsSelectedDate = '';
                state.pgn.refiningRecordId = null;
                state.pgn.refineProgress = null;
                state.autoSavedGameSig = '';
                saveSavedPgnRecords();
                renderHistory();
                renderPgnRecordsList();
                renderDailyStatsPanel();
                showToast(t('pgnClearedAllOk'));
              },
              { okText: t('pgnClearStep2Btn'), danger: true }
            );
          },
          { okText: t('pgnClearStep1Btn'), danger: false }
        );
      });
    }
    if (dom.pgnRecordsList) {
      dom.pgnRecordsList.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-rec-act]');
        const card = e.target.closest('.pgn-record-card[data-record-id]');
        if (!btn || !card) return;
        const id = card.dataset.recordId;
        const rec = state.pgn.records.find((r) => r.id === id);
        if (!rec) return;
        const act = btn.dataset.recAct;
        if (act === 'load') {
          const resumeLive = isSelfOrigin(rec.source) && !isRecordCompleted(rec);
          const ok = loadPgnGameOntoBoard(rec, {
            startAtZero: !resumeLive && rec.moves && rec.moves.length > 0,
            origin: rec.source || 'self',
          });
          if (ok) {
            closePgnModal();
            showToast(t('pgnImportOkLoaded', { title: rec.title, moves: (rec.moves || []).length }), 'ok');
          }
        } else if (act === 'refine-elo') {
          refineRecordEloWithStockfish(rec);
        } else if (act === 'edit') {
          openCustomEditorForRecord(rec);
        } else if (act === 'copy' && typeof ChessPGNLibrary !== 'undefined') {
          const pgn = ChessPGNLibrary.buildPGN(rec);
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard
              .writeText(pgn)
              .then(() => showToast(t('toastPgnCopied'), 'ok'))
              .catch(() => copyText(pgn));
          } else {
            copyText(pgn);
          }
        } else if (act === 'delete') {
          openConfirmModal(
            t('pgnDeleteConfirmTitle'),
            t('pgnDeleteConfirmMsg', { title: rec.title }),
            () => {
              state.pgn.records = state.pgn.records.filter((r) => r.id !== id);
              if (state.pgn.activeId === id) {
                state.pgn.activeId = null;
                state.pgn.activeTitle = '';
              }
              saveSavedPgnRecords();
              renderHistory();
              renderPgnRecordsList();
              showToast(t('pgnDeletedOk'));
            }
          );
        }
      });
    }

    // Tab 2: Classics
    if (dom.pgnClassicCats) {
      dom.pgnClassicCats.addEventListener('click', (e) => {
        const chip = e.target.closest('.pgn-filter-chip[data-classic-cat]');
        if (!chip) return;
        state.pgn.classicCategory = chip.dataset.classicCat;
        renderPgnClassicsList();
      });
    }
    if (dom.btnPgnGotoImport) {
      dom.btnPgnGotoImport.addEventListener('click', () => {
        switchPgnTab('import');
        if (dom.pgnLichessUrl) dom.pgnLichessUrl.focus();
      });
    }
    if (dom.pgnClassicsList) {
      dom.pgnClassicsList.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-classic-act]');
        const card = e.target.closest('.pgn-classic-card[data-classic-id]');
        if (!btn || !card || typeof ChessPGNLibrary === 'undefined') return;
        const game = ChessPGNLibrary.CLASSIC_GAMES.find((g) => g.id === card.dataset.classicId);
        if (!game) return;
        const parsed = ChessPGNLibrary.parsePGN(game.pgn);
        if (!parsed.ok) return;
        const title = ChessPGNLibrary.getClassicText(game, 'title', state.lang);
        const lesson = ChessPGNLibrary.getClassicText(game, 'lesson', state.lang);
        const act = btn.dataset.classicAct;
        if (act === 'play') {
          const ok = loadPgnGameOntoBoard(
            {
              title,
              white: game.white,
              black: game.black,
              result: game.result,
              source: 'classic',
              note: lesson,
              initialFen: parsed.initialFen,
              moves: parsed.moves,
            },
            { startAtZero: true, origin: 'classic' }
          );
          if (ok) {
            closePgnModal();
            showToast(t('pgnImportOkLoaded', { title, moves: parsed.moves.length }), 'ok');
          }
        } else if (act === 'save') {
          const nowTs = Date.now();
          const cDone = game.result === '1-0' || game.result === '0-1' || game.result === '1/2-1/2';
          const rec = {
            id: makeRecordId(),
            title,
            white: game.white,
            black: game.black,
            result: game.result || '*',
            completed: cDone,
            date: game.year || todayDateStr(),
            startedAt: nowTs,
            endedAt: cDone ? nowTs : null,
            note: lesson,
            source: 'classic',
            initialFen: parsed.initialFen,
            moves: parsed.moves,
            updatedAt: nowTs,
          };
          ensureRecordElo(rec);
          state.pgn.records.unshift(rec);
          saveSavedPgnRecords();
          renderHistory();
          showToast(t('pgnSavedCurrentOk', { title }), 'ok');
        }
      });
    }

    // Tab 3: Import
    if (dom.btnPgnFetchLichess) dom.btnPgnFetchLichess.addEventListener('click', handleFetchLichessUrl);
    if (dom.btnPgnPickFile && dom.pgnFileInput) {
      dom.btnPgnPickFile.addEventListener('click', () => dom.pgnFileInput.click());
      dom.pgnFileInput.addEventListener('change', () => {
        const file = dom.pgnFileInput.files && dom.pgnFileInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          if (dom.pgnImportText) dom.pgnImportText.value = String(reader.result || '');
          const games =
            typeof ChessPGNLibrary !== 'undefined' ? ChessPGNLibrary.parseMultiPGN(dom.pgnImportText.value) : [];
          setPgnStatusBox(
            dom.pgnImportStatus,
            games.length > 0
              ? t('pgnFetchLichessOk', { count: games.length })
              : t('pgnImportParseErr', { error: 'No valid games found' }),
            games.length > 0 ? 'ok' : 'err'
          );
        };
        reader.readAsText(file);
        dom.pgnFileInput.value = '';
      });
    }
    if (dom.btnPgnImportLoad) dom.btnPgnImportLoad.addEventListener('click', () => handlePgnImportAction(false));
    if (dom.btnPgnImportSave) dom.btnPgnImportSave.addEventListener('click', () => handlePgnImportAction(true));

    // Tab 4: Custom / Edit / Visual Setup / Random
    if (dom.pgnRandomStyles) {
      dom.pgnRandomStyles.addEventListener('click', (e) => {
        const chip = e.target.closest('.pgn-filter-chip[data-random-style]');
        if (!chip) return;
        state.pgn.randomStyle = chip.dataset.randomStyle;
        dom.pgnRandomStyles.querySelectorAll('.pgn-filter-chip').forEach((b) => {
          b.classList.toggle('active', b === chip);
        });
      });
    }
    if (dom.btnPgnGenRandom) {
      dom.btnPgnGenRandom.addEventListener('click', () => {
        generateAndApplyRandomGame(state.pgn.randomStyle, false);
      });
    }
    if (dom.btnPgnCustomReset) dom.btnPgnCustomReset.addEventListener('click', resetCustomEditor);
    if (dom.pgnCustomResultGroup) {
      dom.pgnCustomResultGroup.addEventListener('click', (e) => {
        const pill = e.target.closest('.pgn-res-pill[data-result]');
        if (!pill) return;
        state.pgn.customResult = pill.dataset.result;
        syncCustomResultButtons();
      });
    }
    if (dom.btnPgnGrabBoard) {
      dom.btnPgnGrabBoard.addEventListener('click', () => {
        const fen = getDisplayedEngine().toFEN();
        if (dom.pgnCustomFen) dom.pgnCustomFen.value = fen;
        if (state.pgn.setupOpen) syncSetupFromFen(fen);
      });
    }
    if (dom.btnPgnGrabMoves) {
      dom.btnPgnGrabMoves.addEventListener('click', () => {
        if (typeof ChessPGNLibrary === 'undefined') return;
        const moves = state.engine.history.map((m) => ({
          fr: m.from.row,
          fc: m.from.col,
          tr: m.to.row,
          tc: m.to.col,
          p: m.promotion || null,
        }));
        if (dom.pgnCustomMoves) {
          dom.pgnCustomMoves.value = ChessPGNLibrary.buildMoveTextFromMoves(state.engine.initialFen, moves);
        }
        if (state.engine.initialFen && state.engine.initialFen !== ChessEngine.INITIAL_FEN && dom.pgnCustomFen) {
          dom.pgnCustomFen.value = state.engine.initialFen;
        }
      });
    }
    if (dom.btnPgnToggleSetup && dom.pgnBoardSetupWrap) {
      dom.btnPgnToggleSetup.addEventListener('click', () => {
        state.pgn.setupOpen = !state.pgn.setupOpen;
        dom.pgnBoardSetupWrap.classList.toggle('hidden', !state.pgn.setupOpen);
        if (state.pgn.setupOpen) {
          renderSetupPalette();
          syncSetupFromFen(dom.pgnCustomFen ? dom.pgnCustomFen.value : '');
        }
      });
    }
    if (dom.pgnSetupPalette) {
      dom.pgnSetupPalette.addEventListener('click', (e) => {
        const btn = e.target.closest('.pgn-pal-btn[data-pal-idx]');
        if (!btn) return;
        const idx = parseInt(btn.dataset.palIdx, 10);
        state.pgn.setupBrush = SETUP_PALETTE_ITEMS[idx] || null;
        renderSetupPalette();
      });
    }
    if (dom.pgnSetupGrid) {
      dom.pgnSetupGrid.addEventListener('click', (e) => {
        const sq = e.target.closest('.pgn-setup-sq[data-sr]');
        if (!sq) return;
        const r = parseInt(sq.dataset.sr, 10);
        const c = parseInt(sq.dataset.sc, 10);
        const brush = state.pgn.setupBrush;
        if (!brush) {
          state.pgn.setupBoard[r][c] = null;
        } else {
          // Ensure only one king per color when placing a king
          if (brush.type === 'k') {
            for (let rr = 0; rr < 8; rr++) {
              for (let cc = 0; cc < 8; cc++) {
                const cur = state.pgn.setupBoard[rr][cc];
                if (cur && cur.type === 'k' && cur.color === brush.color) {
                  state.pgn.setupBoard[rr][cc] = null;
                }
              }
            }
          }
          const existing = state.pgn.setupBoard[r][c];
          if (existing && existing.color === brush.color && existing.type === brush.type) {
            state.pgn.setupBoard[r][c] = null;
          } else {
            state.pgn.setupBoard[r][c] = { color: brush.color, type: brush.type };
          }
        }
        renderSetupGrid();
        syncFenFromSetup();
      });
    }
    if (dom.pgnSetupTurnGroup) {
      dom.pgnSetupTurnGroup.addEventListener('click', (e) => {
        const pill = e.target.closest('.pgn-res-pill[data-setup-turn]');
        if (!pill) return;
        state.pgn.setupTurn = pill.dataset.setupTurn === 'b' ? 'b' : 'w';
        renderSetupTurnButtons();
        syncFenFromSetup();
      });
    }
    if (dom.btnSetupStandard) {
      dom.btnSetupStandard.addEventListener('click', () => {
        syncSetupFromFen(ChessEngine.INITIAL_FEN);
        if (dom.pgnCustomFen) dom.pgnCustomFen.value = '';
      });
    }
    if (dom.btnSetupKings) {
      dom.btnSetupKings.addEventListener('click', () => {
        syncSetupFromFen('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
        syncFenFromSetup();
      });
    }
    if (dom.btnSetupClear) {
      dom.btnSetupClear.addEventListener('click', () => {
        state.pgn.setupBoard = Array.from({ length: 8 }, () => Array(8).fill(null));
        renderSetupGrid();
        syncFenFromSetup();
      });
    }
    if (dom.btnPgnCustomLoad) dom.btnPgnCustomLoad.addEventListener('click', () => handleCustomPgnAction(false));
    if (dom.btnPgnCustomSave) dom.btnPgnCustomSave.addEventListener('click', () => handleCustomPgnAction(true));
  }

  function applyLanguage(lang) {
    cancelCoachVoiceRecording();
    stopCoachSpeech();
    state.coachCustomReply = null;
    state.coachChatHistory = [];
    state.lang = ChessI18n.setLang(lang);
    if (isPuzzleActive()) {
      const puz = getCurrentPuzzle();
      if (puz) {
        if (state.puzzle.hintText) {
          state.puzzle.hintText = t('puzzleHintPrefix', { text: ChessPuzzles.getPuzzleText(puz, 'hint', state.lang) });
        }
        const titleText = ChessPuzzles.getPuzzleText(puz, 'title', state.lang);
        state.coachCustomReply = {
          text: state.puzzle.feedbackKey
            ? t(state.puzzle.feedbackKey)
            : state.puzzle.hintText || ChessPuzzles.getPuzzleText(puz, 'goal', state.lang),
          tier: state.puzzle.status === 'solved' ? 'brilliant' : 'good',
          badgeText: t('puzzleStageLabel', { n: state.puzzle.index + 1, title: titleText }),
          interrupt: false,
        };
      }
    }
    populateGuideModal();
    renderAll();
    if (dom.aiSettingsModal && !dom.aiSettingsModal.classList.contains('hidden')) {
      syncAiProviderTabsUI();
      syncAiModelPickerUI(state.aiModelDraft);
    }
    if (dom.pgnModal && !dom.pgnModal.classList.contains('hidden')) {
      renderPgnRecordsList();
      renderDailyStatsPanel();
      renderPgnClassicsList();
    }
    if (!dom.lanModal.classList.contains('hidden')) renderLanModal();
    if (!dom.gameoverModal.classList.contains('hidden')) showGameOverModal();
    if (!dom.promoModal.classList.contains('hidden') && state.pendingPromotion) {
      openPromotionModal(state.pendingPromotion.color);
    }
    if (!dom.requestModal.classList.contains('hidden') && state.lan.pendingIn) {
      openRequestModal(state.lan.pendingIn);
    }
  }

  function init() {
    loadPrefs();
    loadLocalAiConfig();
    loadPuzzleProgress();
    loadSavedPgnRecords();
    if (dom.coach3dStage && typeof ChessCoach3D !== 'undefined') {
      coach3D = new ChessCoach3D.Coach3D(dom.coach3dStage, {
        persona: state.coachPersona,
        onPoke: handleCoachPoke,
      });
      coach3D.setVoiceEnabled(state.coachEnabled && state.coachVoiceEnabled);
    }
    const restoredLan = restoreLanSessionOnInit();
    if (!restoredLan) {
      loadGameState();
    }
    bindEvents();
    bindPgnEvents();
    bindLanEvents();
    applyLanguage(state.lang);
    probeOpenAICoachStatus();

    if (restoredLan) {
      startLanAutoReconnect(
        t('toastRestoredLan', { code: ChessLAN.formatRoomCode(state.lan.roomCode) })
      );
      return;
    }

    if (state.engine.getGameStatus().isOver) {
      state.gameOverShown = true;
    } else {
      ensureClockRunning();
      warmUpStockfishIfNeeded();
      maybeTriggerAI();
    }
  }

  init();
})();
