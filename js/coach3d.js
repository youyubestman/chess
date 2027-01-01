/*
 * 3D 动态虚拟公主助教（❄️ 冰雪公主 / 🍎 白雪公主 一键切换）+ 微软神经网络语音配音模块
 * - 分层 CSS 3D 透视 + 立体光影质感（真实视差、视线/转头跟随、长睫毛眨眼、7 种搞笑表情动作）
 * - 优先使用微软神经网络语音（/api/tts -> Microsoft Neural XiaoyiNeural 等 6 语自然女声 + CDN/内存缓存）
 * - 真实 Web Audio 波形分析驱动 3D 口型同步 + 智能不打断语音队列 + 离线自动回退
 */
(function (global) {
  'use strict';

  const LANG_BCP47 = {
    zh: 'zh-CN',
    ja: 'ja-JP',
    en: 'en-US',
    fr: 'fr-FR',
    de: 'de-DE',
    es: 'es-ES',
  };

  const ARROW_WORD = {
    zh: '到',
    ja: 'から',
    en: 'to',
    fr: 'vers',
    de: 'nach',
    es: 'a',
  };

  const PREFERRED_VOICES = {
    zh: ['tingting', 'ting-ting', 'meijia', 'mei-jia', 'sinji', 'xiaoxiao', 'google 普通话', 'mandarin', 'chinese'],
    ja: ['kyoko', 'o-ren', 'haruka', 'google 日本語', 'japanese'],
    en: ['samantha', 'karen', 'aria', 'google us english', 'english'],
    fr: ['amelie', 'audrey', 'google français', 'french'],
    de: ['anna', 'helena', 'google deutsch', 'german'],
    es: ['monica', 'paulina', 'google español', 'spanish'],
  };

  const MOOD_VOICE_PROFILE = {
    brilliant: { pitch: 1.46, rate: 1.07 },
    excellent: { pitch: 1.42, rate: 1.05 },
    good: { pitch: 1.38, rate: 1.03 },
    inaccuracy: { pitch: 1.3, rate: 0.98 },
    blunder: { pitch: 1.5, rate: 1.09 },
    idle: { pitch: 1.38, rate: 1.03 },
    poke: { pitch: 1.48, rate: 1.08 },
  };

  const VOICE_PROFILE_VERSION = 'baby1';
  const MAX_CACHE_ENTRIES = 40;

  function sanitizeForSpeech(text, lang) {
    if (!text) return '';
    const arrow = ARROW_WORD[lang] || 'to';
    let clean = String(text)
      .replace(/\s*→\s*/g, ` ${arrow} `)
      .replace(/[（(][^）)]*🤫[^）)]*[）)]/g, '')
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0E}\u{FE0F}\u{200D}]/gu, '')
      .replace(/[「」『』《》【】💡🚨🎉👏👑🌟👍🤔😱😴🦉⚡🔥💥✨❄️🍎]/g, ' ')
      .replace(/[!！]{2,}/g, '！')
      .replace(/\s+/g, ' ')
      .trim();
    return clean;
  }

  function canUseNeuralEndpoint() {
    if (typeof global === 'undefined' || typeof global.fetch !== 'function') return false;
    if (typeof global.location === 'undefined') return false;
    const proto = global.location.protocol;
    return proto === 'https:' || proto === 'http:';
  }

  class CoachVoice {
    constructor(callbacks) {
      this.enabled = true;
      this.callbacks = callbacks || {};
      this.voices = [];
      this.speaking = false;
      this.busy = false;
      this.pendingItem = null;
      this.sessionId = 0;

      this.audioCache = new Map();
      this.inflightFetches = new Map();
      this.activeAbort = null;
      this.neuralBackoffUntil = 0;
      this.lastProvider = 'neural';

      this.audioCtx = null;
      this.analyser = null;
      this.analyserData = null;
      this.activeSource = null;
      this.activeHtmlAudio = null;
      this.activeObjectUrl = null;
      this.fallbackTimer = null;

      this._initVoices();
    }

    isSpeechSynthSupported() {
      return (
        typeof global !== 'undefined' &&
        'speechSynthesis' in global &&
        typeof global.SpeechSynthesisUtterance === 'function'
      );
    }

    _initVoices() {
      if (!this.isSpeechSynthSupported()) return;
      const load = () => {
        try {
          this.voices = global.speechSynthesis.getVoices() || [];
        } catch (e) {
          this.voices = [];
        }
      };
      load();
      if (typeof global.speechSynthesis.addEventListener === 'function') {
        global.speechSynthesis.addEventListener('voiceschanged', load);
      } else if ('onvoiceschanged' in global.speechSynthesis) {
        global.speechSynthesis.onvoiceschanged = load;
      }
    }

    _ensureAudioContext() {
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.audioCtx) {
        if (global.ChessSound && global.ChessSound.ctx) {
          this.audioCtx = global.ChessSound.ctx;
        } else {
          this.audioCtx = new AudioCtx();
        }
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      if (!this.analyser) {
        this.analyser = this.audioCtx.createAnalyser();
        this.analyser.fftSize = 256;
        this.analyser.smoothingTimeConstant = 0.55;
        this.analyserData = new Uint8Array(this.analyser.fftSize);
        this.analyser.connect(this.audioCtx.destination);
      }
      return this.audioCtx;
    }

    getAudioLevel() {
      if (!this.speaking) return 0;
      if (!this.activeSource || !this.analyser || !this.analyserData) return -1;
      try {
        this.analyser.getByteTimeDomainData(this.analyserData);
        let sum = 0;
        for (let i = 0; i < this.analyserData.length; i++) {
          const norm = (this.analyserData[i] - 128) / 128;
          sum += norm * norm;
        }
        const rms = Math.sqrt(sum / this.analyserData.length);
        return Math.min(1, rms * 4.2);
      } catch (e) {
        return -1;
      }
    }

    pickBrowserVoice(lang) {
      if (!this.voices.length && this.isSpeechSynthSupported()) {
        try {
          this.voices = global.speechSynthesis.getVoices() || [];
        } catch (e) {}
      }
      if (!this.voices.length) return null;
      const bcp = (LANG_BCP47[lang] || 'zh-CN').toLowerCase();
      const short = bcp.split('-')[0];
      const matches = this.voices.filter((v) => {
        const vl = (v.lang || '').toLowerCase().replace('_', '-');
        return vl === bcp || vl.startsWith(short + '-') || vl === short;
      });
      if (!matches.length) return null;

      const prefs = PREFERRED_VOICES[lang] || [];
      for (let i = 0; i < prefs.length; i++) {
        const found = matches.find((v) => (v.name || '').toLowerCase().includes(prefs[i]));
        if (found) return found;
      }
      const localMatch = matches.find((v) => v.localService);
      return localMatch || matches[0];
    }

    _cacheKey(clean, lang, tier) {
      return `${lang}|${tier}|${clean}`;
    }

    _putCache(key, buf) {
      if (this.audioCache.has(key)) {
        this.audioCache.delete(key);
      } else if (this.audioCache.size >= MAX_CACHE_ENTRIES) {
        const oldest = this.audioCache.keys().next().value;
        this.audioCache.delete(oldest);
      }
      this.audioCache.set(key, buf);
    }

    _fetchNeuralAudio(clean, lang, tier, signal) {
      if (!canUseNeuralEndpoint()) return Promise.resolve(null);
      if (Date.now() < this.neuralBackoffUntil) return Promise.resolve(null);

      const key = this._cacheKey(clean, lang, tier);
      if (this.audioCache.has(key)) {
        return Promise.resolve(this.audioCache.get(key));
      }
      if (this.inflightFetches.has(key)) {
        return this.inflightFetches.get(key);
      }

      const url = `/api/tts?v=${VOICE_PROFILE_VERSION}&lang=${encodeURIComponent(lang)}&tier=${encodeURIComponent(tier)}&text=${encodeURIComponent(clean)}`;
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timeoutId = setTimeout(() => {
        if (controller) controller.abort();
      }, 6500);

      if (signal && controller) {
        if (signal.aborted) {
          clearTimeout(timeoutId);
          return Promise.resolve(null);
        }
        signal.addEventListener('abort', () => controller.abort(), { once: true });
      }

      const promise = global
        .fetch(url, {
          method: 'GET',
          signal: controller ? controller.signal : undefined,
        })
        .then(async (resp) => {
          clearTimeout(timeoutId);
          if (!resp.ok) {
            if (resp.status === 404 || resp.status >= 500) {
              this.neuralBackoffUntil = Date.now() + 20000;
            }
            return null;
          }
          const ct = (resp.headers.get('content-type') || '').toLowerCase();
          if (!ct.includes('audio')) {
            this.neuralBackoffUntil = Date.now() + 20000;
            return null;
          }
          const buf = await resp.arrayBuffer();
          if (!buf || buf.byteLength < 256) return null;
          this._putCache(key, buf);
          return buf;
        })
        .catch(() => {
          clearTimeout(timeoutId);
          if (!signal || !signal.aborted) {
            this.neuralBackoffUntil = Date.now() + 15000;
          }
          return null;
        })
        .finally(() => {
          this.inflightFetches.delete(key);
        });

      this.inflightFetches.set(key, promise);
      return promise;
    }

    setEnabled(val) {
      this.enabled = !!val;
      if (!this.enabled) this.stop();
    }

    _cleanupCurrentAudio() {
      if (this.fallbackTimer) {
        clearTimeout(this.fallbackTimer);
        this.fallbackTimer = null;
      }
      if (this.activeAbort) {
        try {
          this.activeAbort.abort();
        } catch (e) {}
        this.activeAbort = null;
      }
      if (this.activeSource) {
        try {
          this.activeSource.onended = null;
          this.activeSource.stop(0);
          this.activeSource.disconnect();
        } catch (e) {}
        this.activeSource = null;
      }
      if (this.activeHtmlAudio) {
        try {
          this.activeHtmlAudio.onended = null;
          this.activeHtmlAudio.onerror = null;
          this.activeHtmlAudio.pause();
          this.activeHtmlAudio.src = '';
        } catch (e) {}
        this.activeHtmlAudio = null;
      }
      if (this.activeObjectUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
        try {
          URL.revokeObjectURL(this.activeObjectUrl);
        } catch (e) {}
        this.activeObjectUrl = null;
      }
      if (this.isSpeechSynthSupported()) {
        try {
          global.speechSynthesis.cancel();
        } catch (e) {}
      }
    }

    stop() {
      this.sessionId++;
      this.pendingItem = null;
      this.busy = false;
      this._cleanupCurrentAudio();
      if (this.speaking) {
        this.speaking = false;
        if (this.callbacks.onSpeakEnd) this.callbacks.onSpeakEnd();
      }
    }

    speak(text, opts) {
      const options = opts || {};
      const lang = options.lang || 'zh';
      const tier = options.tier || 'good';
      const interrupt = Boolean(options.interrupt);
      const clean = sanitizeForSpeech(text, lang);

      if (!this.enabled || !clean) {
        if (interrupt) this.stop();
        return false;
      }

      const item = { clean, lang, tier };

      if (interrupt) {
        this.stop();
        this._playItem(item);
        return true;
      }

      if (this.busy) {
        this.pendingItem = item;
        this._fetchNeuralAudio(item.clean, item.lang, item.tier, null);
        return true;
      }

      this._playItem(item);
      return true;
    }

    _finishItem(mySession) {
      if (mySession !== this.sessionId) return;
      this._cleanupCurrentAudio();
      const next = this.pendingItem;
      this.pendingItem = null;

      if (next && this.enabled) {
        this.speaking = false;
        if (this.callbacks.onSpeakEnd) this.callbacks.onSpeakEnd();
        this.busy = true;
        this.fallbackTimer = setTimeout(() => {
          if (mySession !== this.sessionId) return;
          this.fallbackTimer = null;
          this._playItem(next);
        }, 90);
        return;
      }

      this.busy = false;
      if (this.speaking) {
        this.speaking = false;
        if (this.callbacks.onSpeakEnd) this.callbacks.onSpeakEnd();
      }
    }

    async _playItem(item) {
      const mySession = ++this.sessionId;
      this.busy = true;

      const abortCtrl = typeof AbortController === 'function' ? new AbortController() : null;
      this.activeAbort = abortCtrl;

      const audioBuf = await this._fetchNeuralAudio(
        item.clean,
        item.lang,
        item.tier,
        abortCtrl ? abortCtrl.signal : null
      );

      if (mySession !== this.sessionId || !this.enabled) return;
      this.activeAbort = null;

      if (audioBuf) {
        const played = await this._playMp3Buffer(audioBuf, mySession);
        if (played) {
          this.lastProvider = 'neural';
          return;
        }
        if (mySession !== this.sessionId || !this.enabled) return;
      }

      this.lastProvider = 'browser';
      this._playBrowserSpeech(item, mySession);
    }

    async _playMp3Buffer(arrayBuffer, mySession) {
      try {
        const ctx = this._ensureAudioContext();
        if (ctx) {
          if (ctx.state === 'suspended') {
            await ctx.resume().catch(() => {});
          }
          const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
          if (mySession !== this.sessionId || !this.enabled) return true;

          const source = ctx.createBufferSource();
          source.buffer = decoded;
          source.connect(this.analyser);
          this.activeSource = source;

          const durationMs = Math.ceil((decoded.duration || 2) * 1000);
          source.onended = () => this._finishItem(mySession);

          this.speaking = true;
          if (this.callbacks.onSpeakStart) this.callbacks.onSpeakStart();
          this.fallbackTimer = setTimeout(() => this._finishItem(mySession), durationMs + 1500);
          source.start(0);
          return true;
        }
      } catch (e) {}

      try {
        if (typeof Blob === 'function' && typeof Audio === 'function' && typeof URL !== 'undefined') {
          const blob = new Blob([arrayBuffer], { type: 'audio/mpeg' });
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          this.activeHtmlAudio = audio;
          this.activeObjectUrl = url;

          audio.onended = () => this._finishItem(mySession);
          audio.onerror = () => this._finishItem(mySession);

          this.speaking = true;
          if (this.callbacks.onSpeakStart) this.callbacks.onSpeakStart();
          await audio.play();
          return true;
        }
      } catch (e) {
        this._cleanupCurrentAudio();
      }
      return false;
    }

    _playBrowserSpeech(item, mySession) {
      const estimatedMs = Math.min(
        9000,
        Math.max(1500, item.clean.length * (item.lang === 'zh' || item.lang === 'ja' ? 210 : 80))
      );

      if (!this.isSpeechSynthSupported()) {
        this.speaking = true;
        if (this.callbacks.onSpeakStart) this.callbacks.onSpeakStart();
        this.fallbackTimer = setTimeout(() => this._finishItem(mySession), Math.min(2400, estimatedMs));
        return;
      }

      try {
        const utt = new global.SpeechSynthesisUtterance(item.clean);
        const profile = MOOD_VOICE_PROFILE[item.tier] || MOOD_VOICE_PROFILE.good;
        utt.lang = LANG_BCP47[item.lang] || 'zh-CN';
        utt.pitch = profile.pitch;
        utt.rate = profile.rate;
        utt.volume = 0.96;

        const voice = this.pickBrowserVoice(item.lang);
        if (voice) utt.voice = voice;

        utt.onstart = () => {
          if (mySession !== this.sessionId) return;
          this.speaking = true;
          if (this.callbacks.onSpeakStart) this.callbacks.onSpeakStart();
        };
        utt.onboundary = () => {
          if (mySession !== this.sessionId) return;
          if (this.callbacks.onSyllable) this.callbacks.onSyllable();
        };
        utt.onend = () => this._finishItem(mySession);
        utt.onerror = () => this._finishItem(mySession);

        this.speaking = true;
        if (this.callbacks.onSpeakStart) this.callbacks.onSpeakStart();
        this.fallbackTimer = setTimeout(() => this._finishItem(mySession), estimatedMs + 5000);
        global.speechSynthesis.speak(utt);
      } catch (e) {
        this._finishItem(mySession);
      }
    }
  }

  // 3D 立体公主角色分层建模（支持 ❄️ 冰雪公主 与 🍎 白雪公主 双造型）
  function build3DCharacterMarkup(persona) {
    const isSnow = persona === 'snow';
    const irisGradId = isSnow ? 'c3d-iris-snow' : 'c3d-iris-ice';
    const browColor = isSnow ? '#2d1c19' : '#9c8364';

    const backHairAndCape = isSnow
      ? `
        <!-- 白雪公主：酒红丝绒披风 + 立体乌黑波浪短发后层 -->
        <path d="M52 126 Q28 152 38 172 Q90 179 142 172 Q152 152 128 126 Z" fill="url(#c3d-snow-cape)"/>
        <path d="M40 72 C32 95, 34 118, 46 125 C56 130, 64 126, 68 120 L112 120 C116 126, 124 130, 134 125 C146 118, 148 95, 140 72 C136 42, 114 28, 90 28 C66 28, 44 42, 40 72 Z" fill="url(#c3d-snow-hair)"/>
        <path d="M44 96 Q38 110 47 119" fill="none" stroke="rgba(166,184,255,0.28)" stroke-width="3.5" stroke-linecap="round"/>
        <path d="M136 96 Q142 110 133 119" fill="none" stroke="rgba(166,184,255,0.28)" stroke-width="3.5" stroke-linecap="round"/>
      `
      : `
        <!-- 冰雪公主：半透明冰晶雪花薄纱披风 + 银白蓬松后发 + 标志性侧麻花辫 -->
        <path d="M48 124 Q20 152 30 173 Q90 182 150 173 Q160 152 132 124 Z" fill="url(#c3d-ice-cape)" stroke="rgba(255,255,255,0.55)" stroke-width="1"/>
        <!-- 披风闪耀小雪花点缀 -->
        <circle cx="44" cy="156" r="2.2" fill="rgba(255,255,255,0.85)"/>
        <circle cx="136" cy="152" r="2.4" fill="rgba(255,255,255,0.85)"/>
        <circle cx="58" cy="166" r="1.7" fill="rgba(255,255,255,0.75)"/>
        <!-- 银白立体后发 -->
        <path d="M42 74 C38 42, 64 26, 92 27 C120 28, 142 46, 138 78 C136 96, 128 112, 118 118 L62 118 C50 112, 43 96, 42 74 Z" fill="url(#c3d-ice-hair)"/>
      `;

    const gownLayer = isSnow
      ? `
        <!-- 白雪公主：皇家蓝丝绒裙 + 高立白衣领 + 红蓝泡泡袖 + 金色胸饰 -->
        <!-- 经典立领 -->
        <path d="M62 118 Q52 104 68 114 L90 127 L112 114 Q128 104 118 118 L112 132 L68 132 Z" fill="url(#c3d-white-silk)" stroke="#e6dccf" stroke-width="1"/>
        <!-- 左右泡泡袖 -->
        <ellipse cx="55" cy="138" rx="14" ry="13" fill="url(#c3d-snow-dress)"/>
        <path d="M49 131 Q53 138 50 146" fill="none" stroke="#f05454" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M58 130 Q61 138 58 146" fill="none" stroke="#f05454" stroke-width="3.2" stroke-linecap="round"/>
        <ellipse cx="125" cy="138" rx="14" ry="13" fill="url(#c3d-snow-dress)"/>
        <path d="M122 130 Q119 138 122 146" fill="none" stroke="#f05454" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M131 131 Q127 138 130 146" fill="none" stroke="#f05454" stroke-width="3.2" stroke-linecap="round"/>
        <!-- 蓝色紧身裙身 + 鹅黄下摆 -->
        <path d="M64 128 Q90 137 116 128 L122 162 Q90 170 58 162 Z" fill="url(#c3d-snow-dress)"/>
        <path d="M56 158 Q90 166 124 158 L128 171 Q90 177 52 171 Z" fill="url(#c3d-gold-skirt)"/>
        <!-- 胸前金色小爱心挂坠 -->
        <path d="M84 134 Q90 140 96 134" fill="none" stroke="#ffd866" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="90" cy="143" r="5" fill="#ffd866" stroke="#fff7d6" stroke-width="1"/>
      `
      : `
        <!-- 冰雪公主：冰蓝闪耀礼服 + 冰纱一字肩 + 胸前发光雪花结晶 -->
        <path d="M56 136 Q90 124 124 136 L128 170 Q90 178 52 170 Z" fill="url(#c3d-ice-dress)"/>
        <!-- 透亮冰纱泡泡肩袖 -->
        <ellipse cx="56" cy="142" rx="12" ry="11" fill="url(#c3d-ice-mesh)" stroke="rgba(255,255,255,0.65)" stroke-width="1"/>
        <ellipse cx="124" cy="142" rx="12" ry="11" fill="url(#c3d-ice-mesh)" stroke="rgba(255,255,255,0.65)" stroke-width="1"/>
        <!-- 心形领口高光边 -->
        <path d="M64 135 Q77 128 90 136 Q103 128 116 135" fill="none" stroke="#e4fbff" stroke-width="3.2" stroke-linecap="round"/>
        <!-- 胸前冰晶雪花胸针 -->
        <g transform="translate(90 146)" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round">
          <line x1="0" y1="-6.5" x2="0" y2="6.5"/>
          <line x1="-5.6" y1="-3.2" x2="5.6" y2="3.2"/>
          <line x1="-5.6" y1="3.2" x2="5.6" y2="-3.2"/>
          <circle cx="0" cy="0" r="2.2" fill="#89f0ff" stroke="#ffffff" stroke-width="1"/>
        </g>
        <!-- 搭在右肩上的标志性 3D 银白大麻花辫 -->
        <g filter="drop-shadow(0 3px 4px rgba(32,76,122,0.22))">
          <ellipse cx="122" cy="116" rx="10.5" ry="9" fill="url(#c3d-ice-hair)" transform="rotate(14 122 116)"/>
          <ellipse cx="125" cy="129" rx="10" ry="8.5" fill="url(#c3d-ice-hair)" transform="rotate(-10 125 129)"/>
          <ellipse cx="124" cy="142" rx="9" ry="8" fill="url(#c3d-ice-hair)" transform="rotate(12 124 142)"/>
          <ellipse cx="122" cy="154" rx="7.8" ry="7" fill="url(#c3d-ice-hair)" transform="rotate(-8 122 154)"/>
          <path d="M117 159 Q123 171 116 174 Q129 170 127 158 Z" fill="url(#c3d-ice-hair)"/>
          <!-- 辫子上的闪亮小冰晶发饰 -->
          <circle cx="124" cy="122" r="2.3" fill="#b4f5ff" stroke="#ffffff" stroke-width="0.8"/>
          <circle cx="124" cy="136" r="2.1" fill="#b4f5ff" stroke="#ffffff" stroke-width="0.8"/>
          <circle cx="122" cy="149" r="2" fill="#ffffff"/>
        </g>
      `;

    const frontHair = isSnow
      ? `
        <!-- 白雪公主：温柔中分乌黑刘海 + 立体高光弧 -->
        <path d="M44 76 C45 43, 68 32, 90 34 C112 32, 135 43, 136 76 C126 62, 110 53, 92 50 C88 57, 74 58, 56 66 C49 69, 46 73, 44 76 Z" fill="url(#c3d-snow-hair)"/>
        <path d="M58 46 Q74 39 87 44" fill="none" stroke="rgba(182,198,255,0.34)" stroke-width="3.6" stroke-linecap="round"/>
        <path d="M97 44 Q112 40 124 49" fill="none" stroke="rgba(182,198,255,0.32)" stroke-width="3.4" stroke-linecap="round"/>
      `
      : `
        <!-- 冰雪公主：飘逸银白偏分蓬松刘海 + 珍珠光泽高光 -->
        <path d="M43 76 C44 40, 72 28, 98 31 C124 34, 139 50, 137 78 C128 63, 116 55, 102 52 C88 57, 72 56, 56 66 C49 70, 45 73, 43 76 Z" fill="url(#c3d-ice-hair)"/>
        <path d="M56 49 Q84 36 118 48" fill="none" stroke="rgba(255,255,255,0.72)" stroke-width="4.2" stroke-linecap="round"/>
        <path d="M62 56 Q80 48 96 52" fill="none" stroke="rgba(218,246,255,0.55)" stroke-width="2.5" stroke-linecap="round"/>
      `;

    const headpiece = isSnow
      ? `
        <!-- 白雪公主：经典立体大红丝绸发箍 + 可爱蝴蝶结 -->
        <path d="M47 60 Q90 25 133 60" fill="none" stroke="url(#c3d-red-bow)" stroke-width="7" stroke-linecap="round"/>
        <g transform="translate(90 36) rotate(-5)">
          <path d="M-2 0 C-12 -14, -26 -10, -24 2 C-22 12, -10 10, -2 3 Z" fill="url(#c3d-red-bow)" stroke="#ffb8b8" stroke-width="0.9"/>
          <path d="M2 0 C12 -14, 26 -10, 24 2 C22 12, 10 10, 2 3 Z" fill="url(#c3d-red-bow)" stroke="#ffb8b8" stroke-width="0.9"/>
          <ellipse cx="0" cy="1" rx="5.5" ry="5" fill="#e63946" stroke="#ffd2d2" stroke-width="0.9"/>
          <ellipse cx="-12" cy="-3" rx="4.5" ry="2" fill="rgba(255,255,255,0.34)" transform="rotate(-14 -12 -3)"/>
          <ellipse cx="12" cy="-3" rx="4.5" ry="2" fill="rgba(255,255,255,0.34)" transform="rotate(14 12 -3)"/>
        </g>
      `
      : `
        <!-- 冰雪公主：璀璨 3D 冰晶雪花王冠 -->
        <g transform="translate(0 -2) rotate(-4 90 36)">
          <path d="M64 44 L62 24 L76 33 L90 12 L104 33 L118 24 L116 44 Q90 49 64 44 Z" fill="url(#c3d-ice-tiara)" stroke="#ffffff" stroke-width="1.3" stroke-linejoin="round"/>
          <!-- 中央冰钻星芒 -->
          <path d="M90 18 L93 26 L100 28 L93 30 L90 38 L87 30 L80 28 L87 26 Z" fill="#ffffff"/>
          <circle cx="62" cy="22" r="3.2" fill="#e4fcff" stroke="#ffffff" stroke-width="0.9"/>
          <circle cx="90" cy="10" r="4" fill="#9bf2ff" stroke="#ffffff" stroke-width="1.1"/>
          <circle cx="118" cy="22" r="3.2" fill="#e4fcff" stroke="#ffffff" stroke-width="0.9"/>
        </g>
      `;

    const earringColor = isSnow ? '#ffd866' : '#9ff2ff';

    return `
      <div class="c3d-scene" data-mood="idle" data-persona="${isSnow ? 'snow' : 'ice'}">
        <div class="c3d-bg-glow"></div>
        <div class="c3d-sparkle-ring" aria-hidden="true"></div>

        <div class="c3d-rig">
          <!-- Layer 0: 3D 地面投影 -->
          <div class="c3d-layer c3d-shadow-layer">
            <div class="c3d-floor-shadow"></div>
          </div>

          <!-- Layer 1: 后发、披风与公主礼服 -->
          <div class="c3d-layer c3d-body-layer">
            <svg viewBox="0 0 180 180" class="c3d-svg" aria-hidden="true">
              <defs>
                <radialGradient id="c3d-ice-cape" cx="50%" cy="20%" r="75%">
                  <stop offset="0%" stop-color="rgba(220,250,255,0.92)"/>
                  <stop offset="55%" stop-color="rgba(116,214,248,0.82)"/>
                  <stop offset="100%" stop-color="rgba(64,158,218,0.75)"/>
                </radialGradient>
                <radialGradient id="c3d-ice-dress" cx="38%" cy="22%" r="74%">
                  <stop offset="0%" stop-color="#a8f3ff"/>
                  <stop offset="48%" stop-color="#3eb4e5"/>
                  <stop offset="100%" stop-color="#196ba4"/>
                </radialGradient>
                <radialGradient id="c3d-ice-mesh" cx="35%" cy="30%" r="70%">
                  <stop offset="0%" stop-color="#e8fdff"/>
                  <stop offset="100%" stop-color="#7fd8f7"/>
                </radialGradient>
                <radialGradient id="c3d-ice-hair" cx="36%" cy="22%" r="74%">
                  <stop offset="0%" stop-color="#ffffff"/>
                  <stop offset="42%" stop-color="#f7eed1"/>
                  <stop offset="82%" stop-color="#dfce99"/>
                  <stop offset="100%" stop-color="#bfa86f"/>
                </radialGradient>
                <radialGradient id="c3d-snow-cape" cx="40%" cy="25%" r="75%">
                  <stop offset="0%" stop-color="#f76c6c"/>
                  <stop offset="55%" stop-color="#cc2936"/>
                  <stop offset="100%" stop-color="#7c131d"/>
                </radialGradient>
                <radialGradient id="c3d-snow-dress" cx="38%" cy="25%" r="74%">
                  <stop offset="0%" stop-color="#4e79d6"/>
                  <stop offset="55%" stop-color="#25489c"/>
                  <stop offset="100%" stop-color="#142961"/>
                </radialGradient>
                <linearGradient id="c3d-gold-skirt" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#fff4b8"/>
                  <stop offset="55%" stop-color="#f8cb46"/>
                  <stop offset="100%" stop-color="#cf9218"/>
                </linearGradient>
                <linearGradient id="c3d-white-silk" x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stop-color="#ffffff"/>
                  <stop offset="100%" stop-color="#ece5dc"/>
                </linearGradient>
                <radialGradient id="c3d-snow-hair" cx="35%" cy="22%" r="75%">
                  <stop offset="0%" stop-color="#483f59"/>
                  <stop offset="48%" stop-color="#221c2c"/>
                  <stop offset="100%" stop-color="#0f0b15"/>
                </radialGradient>
              </defs>
              ${backHairAndCape}
              ${gownLayer}
            </svg>
          </div>

          <!-- Layer 2: 3D 精致立体头部 + 闪亮耳坠 + 飘逸前发 -->
          <div class="c3d-layer c3d-head-layer">
            <svg viewBox="0 0 180 180" class="c3d-svg" aria-hidden="true">
              <defs>
                <radialGradient id="c3d-princess-skin" cx="37%" cy="28%" r="68%">
                  <stop offset="0%" stop-color="#fff9f4"/>
                  <stop offset="48%" stop-color="#ffe4cf"/>
                  <stop offset="84%" stop-color="#f5be98"/>
                  <stop offset="100%" stop-color="#db9872"/>
                </radialGradient>
                <radialGradient id="c3d-princess-cheek" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stop-color="rgba(255,126,144,0.58)"/>
                  <stop offset="100%" stop-color="rgba(255,126,144,0)"/>
                </radialGradient>
              </defs>
              <!-- 小巧耳朵 + 宝石小耳坠 -->
              <ellipse cx="44" cy="86" rx="8.5" ry="10.5" fill="url(#c3d-princess-skin)"/>
              <circle cx="43" cy="96" r="3.4" fill="${earringColor}" stroke="#ffffff" stroke-width="1"/>
              <ellipse cx="136" cy="86" rx="8.5" ry="10.5" fill="url(#c3d-princess-skin)"/>
              <circle cx="137" cy="96" r="3.4" fill="${earringColor}" stroke="#ffffff" stroke-width="1"/>
              <!-- 立体瓷肌小圆脸 -->
              <ellipse cx="90" cy="84" rx="46" ry="44" fill="url(#c3d-princess-skin)"/>
              <!-- 右下柔光 Rim Light -->
              <path d="M124 107 A44 42 0 0 1 60 119" fill="none" stroke="rgba(180,235,255,0.52)" stroke-width="3" stroke-linecap="round"/>
              <!-- 额头瓷感镜面高光 -->
              <ellipse cx="74" cy="60" rx="14" ry="7" fill="rgba(255,255,255,0.42)" transform="rotate(-16 74 60)"/>
              <!-- 粉嫩公主腮红 -->
              <ellipse cx="60" cy="96" rx="12" ry="7" fill="url(#c3d-princess-cheek)"/>
              <ellipse cx="120" cy="96" rx="12" ry="7" fill="url(#c3d-princess-cheek)"/>
              ${frontHair}
            </svg>
          </div>

          <!-- Layer 3: 3D 冰晶王冠 / 大红蝴蝶结头饰 -->
          <div class="c3d-layer c3d-crown-layer">
            <svg viewBox="0 0 180 180" class="c3d-svg" aria-hidden="true">
              <defs>
                <linearGradient id="c3d-ice-tiara" x1="15%" y1="0%" x2="85%" y2="100%">
                  <stop offset="0%" stop-color="#ffffff"/>
                  <stop offset="42%" stop-color="#b4f4ff"/>
                  <stop offset="80%" stop-color="#53c2f0"/>
                  <stop offset="100%" stop-color="#2282c2"/>
                </linearGradient>
                <linearGradient id="c3d-red-bow" x1="10%" y1="0%" x2="90%" y2="100%">
                  <stop offset="0%" stop-color="#ff7575"/>
                  <stop offset="48%" stop-color="#e02b36"/>
                  <stop offset="100%" stop-color="#8c111b"/>
                </linearGradient>
              </defs>
              ${headpiece}
            </svg>
          </div>

          <!-- Layer 4: 3D 灵动公主五官（翘睫毛宝石眼 + 实时口型唇瓣） -->
          <div class="c3d-layer c3d-face-layer">
            <svg viewBox="0 0 180 180" class="c3d-svg" aria-hidden="true">
              <defs>
                <radialGradient id="c3d-iris-ice" cx="45%" cy="55%" r="58%">
                  <stop offset="0%" stop-color="#8cf4ff"/>
                  <stop offset="52%" stop-color="#268ad6"/>
                  <stop offset="100%" stop-color="#0e3b78"/>
                </radialGradient>
                <radialGradient id="c3d-iris-snow" cx="45%" cy="55%" r="58%">
                  <stop offset="0%" stop-color="#d89252"/>
                  <stop offset="55%" stop-color="#703816"/>
                  <stop offset="100%" stop-color="#2a1106"/>
                </radialGradient>
              </defs>

              <!-- 纤细弯眉 -->
              <g class="c3d-brows">
                <path class="c3d-brow c3d-brow-l" d="M60 68 Q71 62 81 66" fill="none" stroke="${browColor}" stroke-width="2.8" stroke-linecap="round"/>
                <path class="c3d-brow c3d-brow-r" d="M99 66 Q109 62 120 68" fill="none" stroke="${browColor}" stroke-width="2.8" stroke-linecap="round"/>
              </g>

              <!-- 正常灵动大眼（蓝宝石 / 琥珀棕虹膜 + 俏皮眼睫毛 + 眼球跟随） -->
              <g class="c3d-eyes-normal">
                <g class="c3d-eye-socket c3d-eye-l">
                  <ellipse cx="71" cy="83" rx="11.2" ry="12.6" fill="#ffffff" stroke="#e4b8a0" stroke-width="1"/>
                  <g class="c3d-pupil-group">
                    <circle cx="72" cy="84" r="7.4" fill="url(#${irisGradId})"/>
                    <circle cx="72" cy="84.5" r="3.6" fill="#18121e"/>
                    <circle cx="69" cy="80" r="2.9" fill="#ffffff"/>
                    <circle cx="74.8" cy="87.2" r="1.4" fill="rgba(255,255,255,0.9)"/>
                  </g>
                  <!-- 上眼线与俏皮小睫毛 -->
                  <path d="M59 80 Q71 68 82 78" fill="none" stroke="#2c1d24" stroke-width="2.7" stroke-linecap="round"/>
                  <path d="M60 79 L55 75 M63 75 L59 71" fill="none" stroke="#2c1d24" stroke-width="2" stroke-linecap="round"/>
                </g>
                <g class="c3d-eye-socket c3d-eye-r">
                  <ellipse cx="109" cy="83" rx="11.2" ry="12.6" fill="#ffffff" stroke="#e4b8a0" stroke-width="1"/>
                  <g class="c3d-pupil-group">
                    <circle cx="110" cy="84" r="7.4" fill="url(#${irisGradId})"/>
                    <circle cx="110" cy="84.5" r="3.6" fill="#18121e"/>
                    <circle cx="107" cy="80" r="2.9" fill="#ffffff"/>
                    <circle cx="112.8" cy="87.2" r="1.4" fill="rgba(255,255,255,0.9)"/>
                  </g>
                  <path d="M98 78 Q109 68 121 80" fill="none" stroke="#2c1d24" stroke-width="2.7" stroke-linecap="round"/>
                  <path d="M120 79 L125 75 M117 75 L121 71" fill="none" stroke="#2c1d24" stroke-width="2" stroke-linecap="round"/>
                </g>
              </g>

              <!-- 闪亮星星眼（绝杀/妙手） -->
              <g class="c3d-eyes-star">
                <path d="M71 70 L74.4 79 L83.5 82.5 L74.4 86 L71 95 L67.6 86 L58.5 82.5 L67.6 79 Z" fill="#ffb703" stroke="#fff5c0" stroke-width="1.2"/>
                <path d="M109 70 L112.4 79 L121.5 82.5 L112.4 86 L109 95 L105.6 86 L96.5 82.5 L105.6 79 Z" fill="#ffb703" stroke="#fff5c0" stroke-width="1.2"/>
              </g>

              <!-- 弯弯月牙笑眼（带小睫毛） -->
              <g class="c3d-eyes-happy">
                <path d="M60 84 Q71 72 82 84" fill="none" stroke="#2c1d24" stroke-width="3.6" stroke-linecap="round"/>
                <path d="M60 82 L56 79" fill="none" stroke="#2c1d24" stroke-width="2" stroke-linecap="round"/>
                <path d="M98 84 Q109 72 120 84" fill="none" stroke="#2c1d24" stroke-width="3.6" stroke-linecap="round"/>
                <path d="M120 82 L124 79" fill="none" stroke="#2c1d24" stroke-width="2" stroke-linecap="round"/>
              </g>

              <!-- 惊呆大圆眼（不妙呀） -->
              <g class="c3d-eyes-shock">
                <circle cx="71" cy="83" r="13.5" fill="#ffffff" stroke="#d98c68" stroke-width="1.4"/>
                <circle cx="71" cy="83" r="4" fill="url(#${irisGradId})"/>
                <circle cx="71" cy="83" r="2" fill="#18121e"/>
                <circle cx="109" cy="83" r="13.5" fill="#ffffff" stroke="#d98c68" stroke-width="1.4"/>
                <circle cx="109" cy="83" r="4" fill="url(#${irisGradId})"/>
                <circle cx="109" cy="83" r="2" fill="#18121e"/>
              </g>

              <!-- 闭眼打瞌睡（长睫毛向下） -->
              <g class="c3d-eyes-sleep">
                <path d="M60 84 Q71 91 82 84" fill="none" stroke="#36242b" stroke-width="3.2" stroke-linecap="round"/>
                <path d="M63 87 L60 90 M71 89 L71 92" fill="none" stroke="#36242b" stroke-width="1.6" stroke-linecap="round"/>
                <path d="M98 84 Q109 91 120 84" fill="none" stroke="#36242b" stroke-width="3.2" stroke-linecap="round"/>
                <path d="M117 87 L120 90 M109 89 L109 92" fill="none" stroke="#36242b" stroke-width="1.6" stroke-linecap="round"/>
              </g>

              <!-- 小巧翘鼻 -->
              <ellipse cx="90" cy="94.5" rx="2.8" ry="2" fill="#e59c76"/>

              <!-- 粉嫩唇瓣与实时口型 -->
              <g class="c3d-mouth-wrap">
                <path class="c3d-mouth-idle" d="M78 104 Q90 113 102 104" fill="none" stroke="#d44d66" stroke-width="3.4" stroke-linecap="round"/>
                <path class="c3d-mouth-bigsmile" d="M75 102 Q90 121 105 102 Z" fill="#c93b55" stroke="#9e243c" stroke-width="1.6" stroke-linejoin="round"/>
                <path class="c3d-mouth-bigsmile-tongue" d="M82 110 Q90 115 98 110 Q90 105 82 110 Z" fill="#ff94a8"/>
                <path class="c3d-mouth-think" d="M81 108 Q90 104 99 109" fill="none" stroke="#c94961" stroke-width="3.2" stroke-linecap="round"/>
                <ellipse class="c3d-mouth-shock" cx="90" cy="109" rx="9.2" ry="11" fill="#b8324c" stroke="#851c32" stroke-width="1.8"/>
                <ellipse class="c3d-mouth-sleep" cx="90" cy="107" rx="4" ry="3.2" fill="#d9687c"/>
                <ellipse class="c3d-mouth-talk" cx="90" cy="107" rx="8.5" ry="6.5" fill="#c43852" stroke="#8f1e35" stroke-width="1.6"/>
              </g>
            </svg>
          </div>

          <!-- Layer 5: 3D 悬浮魔法小手 -->
          <div class="c3d-layer c3d-hands-layer">
            <div class="c3d-hand c3d-hand-l" aria-hidden="true"></div>
            <div class="c3d-hand c3d-hand-r" aria-hidden="true"></div>
          </div>

          <!-- Layer 6: 3D 飘浮魔法特效与声波 -->
          <div class="c3d-layer c3d-fx-layer" aria-hidden="true">
            <span class="c3d-fx c3d-fx-1"></span>
            <span class="c3d-fx c3d-fx-2"></span>
            <span class="c3d-fx c3d-fx-3"></span>
            <div class="c3d-voice-waves">
              <span></span><span></span><span></span>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  const FX_PRESETS_BY_PERSONA = {
    ice: {
      idle: ['❄️', '✨', ''],
      brilliant: ['❄️', '👑', '🎉'],
      excellent: ['❄️', '✨', '🌟'],
      good: ['👍', '❄️', ''],
      inaccuracy: ['❓', '💭', ''],
      blunder: ['💦', '❗', '❄️'],
      sleeping: ['💤', 'z', 'Z'],
      poke: ['😄', '❄️', '🎵'],
    },
    snow: {
      idle: ['✨', '🍎', ''],
      brilliant: ['✨', '👑', '🎉'],
      excellent: ['⭐', '✨', '🌟'],
      good: ['👍', '✨', ''],
      inaccuracy: ['❓', '💭', ''],
      blunder: ['💦', '❗', '⚡'],
      sleeping: ['💤', 'z', 'Z'],
      poke: ['😄', '🍎', '🎵'],
    },
  };

  class Coach3D {
    constructor(mountEl, opts) {
      this.mountEl = mountEl;
      this.opts = opts || {};
      this.persona = this.opts.persona === 'snow' ? 'snow' : 'ice';
      this.mood = 'idle';
      this.speaking = false;
      this.targetRx = 0;
      this.targetRy = -8;
      this.currRx = 0;
      this.currRy = -8;
      this.pupilX = -1.6;
      this.pupilY = 0;
      this.targetPupilX = -1.6;
      this.targetPupilY = 0;
      this.talkPhase = 0;
      this.talkTargetAmp = 0;
      this.talkAmp = 0;
      this.rafId = null;
      this.blinkTimer = null;
      this.pokeTimer = null;
      this.eventsBound = false;
      this.reducedMotion =
        typeof global.matchMedia === 'function' &&
        global.matchMedia('(prefers-reduced-motion: reduce)').matches;

      this.voice = new CoachVoice({
        onSpeakStart: () => this.setSpeaking(true),
        onSyllable: () => {
          this.talkTargetAmp = 0.65 + Math.random() * 0.55;
        },
        onSpeakEnd: () => this.setSpeaking(false),
      });

      if (this.mountEl) {
        this._mount();
      }
    }

    _mount() {
      this._renderCharacter();
      if (!this.eventsBound) {
        this._bindEvents();
        this.eventsBound = true;
      }
      this._scheduleBlink();
      this._startLoop();
    }

    _renderCharacter() {
      if (!this.mountEl) return;
      this.mountEl.innerHTML = build3DCharacterMarkup(this.persona);
      this.sceneEl = this.mountEl.querySelector('.c3d-scene');
      this.rigEl = this.mountEl.querySelector('.c3d-rig');
      this.mouthTalkEl = this.mountEl.querySelector('.c3d-mouth-talk');
      this.pupils = Array.from(this.mountEl.querySelectorAll('.c3d-pupil-group'));
      this.eyesNormalEl = this.mountEl.querySelector('.c3d-eyes-normal');
      this.fxEls = [
        this.mountEl.querySelector('.c3d-fx-1'),
        this.mountEl.querySelector('.c3d-fx-2'),
        this.mountEl.querySelector('.c3d-fx-3'),
      ];
      this.setMood(this.mood, false);
      if (this.speaking && this.sceneEl) {
        this.sceneEl.classList.add('is-speaking');
      }
    }

    setPersona(persona, animate) {
      const next = persona === 'snow' ? 'snow' : 'ice';
      if (next === this.persona && this.sceneEl) return;
      this.persona = next;
      this._renderCharacter();
      if (animate && this.rigEl) {
        this.rigEl.classList.remove('c3d-react');
        void this.rigEl.offsetWidth;
        this.rigEl.classList.add('c3d-react');
      }
    }

    _bindEvents() {
      this._onPointerMove = (e) => {
        if (this.mood === 'sleeping' || !this.mountEl) return;
        const rect = this.mountEl.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const nx = Math.max(-1, Math.min(1, (e.clientX - cx) / 420));
        const ny = Math.max(-1, Math.min(1, (e.clientY - cy) / 300));
        this.targetRy = nx * 16;
        this.targetRx = -ny * 10;
        this.targetPupilX = nx * 2.8;
        this.targetPupilY = ny * 2.2;
      };

      this._onClick = () => {
        if (this.mood === 'sleeping') return;
        this.poke();
        if (typeof this.opts.onPoke === 'function') {
          this.opts.onPoke();
        }
      };

      this._onVisibility = () => {
        if (typeof document !== 'undefined' && document.hidden) {
          this._stopLoop();
        } else {
          this._startLoop();
        }
      };

      if (typeof global.addEventListener === 'function') {
        global.addEventListener('pointermove', this._onPointerMove, { passive: true });
      }
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', this._onVisibility);
      }
      this.mountEl.addEventListener('click', this._onClick);
    }

    lookAtSquare(row, col, flipped) {
      if (this.mood === 'sleeping') return;
      const vr = flipped ? 7 - row : row;
      const vc = flipped ? 7 - col : col;
      this.targetRy = -14 + (vc / 7) * 8;
      this.targetRx = ((3.5 - vr) / 3.5) * 9;
      this.targetPupilX = -2.4 + (vc / 7) * 1.4;
      this.targetPupilY = ((vr - 3.5) / 3.5) * 2.1;
    }

    setMood(mood, triggerPop) {
      const next = mood || 'idle';
      this.mood = next;
      if (!this.sceneEl) return;
      this.sceneEl.dataset.mood = next;

      const personaFx = FX_PRESETS_BY_PERSONA[this.persona] || FX_PRESETS_BY_PERSONA.ice;
      const fx = personaFx[next] || personaFx.idle;
      for (let i = 0; i < this.fxEls.length; i++) {
        if (this.fxEls[i]) this.fxEls[i].textContent = fx[i] || '';
      }

      if (next === 'sleeping') {
        this.targetRx = -14;
        this.targetRy = 0;
        this.setSpeaking(false);
      } else if (next === 'inaccuracy') {
        this.targetRx = 4;
        this.targetRy = -12;
      } else if (next === 'blunder') {
        this.targetRx = 11;
        this.targetRy = -8;
      } else if (next === 'brilliant') {
        this.targetRx = 6;
        this.targetRy = -4;
      }

      if (triggerPop && this.rigEl) {
        this.rigEl.classList.remove('c3d-react');
        void this.rigEl.offsetWidth;
        this.rigEl.classList.add('c3d-react');
      }
    }

    poke() {
      if (this.mood === 'sleeping' || !this.sceneEl) return;
      const prevMood = this.mood;
      if (this.pokeTimer) clearTimeout(this.pokeTimer);
      this.sceneEl.dataset.mood = 'poke';
      const personaFx = FX_PRESETS_BY_PERSONA[this.persona] || FX_PRESETS_BY_PERSONA.ice;
      const fx = personaFx.poke;
      for (let i = 0; i < this.fxEls.length; i++) {
        if (this.fxEls[i]) this.fxEls[i].textContent = fx[i] || '';
      }
      if (this.rigEl) {
        this.rigEl.classList.remove('c3d-react');
        void this.rigEl.offsetWidth;
        this.rigEl.classList.add('c3d-react');
      }
      this.pokeTimer = setTimeout(() => {
        if (this.mood !== 'sleeping') {
          this.setMood(prevMood === 'poke' ? 'idle' : prevMood, false);
        }
      }, 950);
    }

    setSpeaking(active) {
      this.speaking = !!active;
      if (this.sceneEl) {
        this.sceneEl.classList.toggle('is-speaking', this.speaking);
      }
      if (!this.speaking) {
        this.talkTargetAmp = 0;
      }
    }

    speak(text, opts) {
      return this.voice.speak(text, opts);
    }

    stopVoice() {
      this.voice.stop();
    }

    setVoiceEnabled(val) {
      this.voice.setEnabled(val);
    }

    _scheduleBlink() {
      if (this.blinkTimer) clearTimeout(this.blinkTimer);
      const delay = 2600 + Math.random() * 2600;
      this.blinkTimer = setTimeout(() => {
        if (this.eyesNormalEl && this.mood !== 'sleeping') {
          this.eyesNormalEl.classList.add('is-blinking');
          setTimeout(() => {
            if (this.eyesNormalEl) this.eyesNormalEl.classList.remove('is-blinking');
          }, 135);
        }
        this._scheduleBlink();
      }, delay);
    }

    _startLoop() {
      if (this.rafId || this.reducedMotion || typeof global.requestAnimationFrame !== 'function') return;
      const tick = (now) => {
        this.rafId = global.requestAnimationFrame(tick);
        const t = now * 0.001;

        const idleBreathY = this.mood === 'sleeping' ? Math.sin(t * 1.4) * 2.5 : Math.sin(t * 2.4) * 3.2;
        const idleRotZ =
          this.mood === 'inaccuracy'
            ? -10 + Math.sin(t * 1.8) * 2.2
            : this.mood === 'sleeping'
              ? Math.sin(t * 1.1) * 4
              : Math.sin(t * 1.5) * 2.6;
        const talkNod = this.speaking ? Math.sin(t * 13) * 2.8 * Math.max(0.35, this.talkAmp) : 0;

        this.currRx += (this.targetRx - this.currRx) * 0.09;
        this.currRy += (this.targetRy - this.currRy) * 0.09;
        this.pupilX += (this.targetPupilX - this.pupilX) * 0.14;
        this.pupilY += (this.targetPupilY - this.pupilY) * 0.14;

        if (this.rigEl) {
          this.rigEl.style.transform =
            `translateY(${idleBreathY.toFixed(2)}px) ` +
            `rotateX(${(this.currRx + talkNod).toFixed(2)}deg) ` +
            `rotateY(${this.currRy.toFixed(2)}deg) ` +
            `rotateZ(${idleRotZ.toFixed(2)}deg)`;
        }

        for (let i = 0; i < this.pupils.length; i++) {
          this.pupils[i].setAttribute(
            'transform',
            `translate(${this.pupilX.toFixed(2)} ${this.pupilY.toFixed(2)})`
          );
        }

        if (this.mouthTalkEl) {
          if (this.speaking) {
            const liveLevel = this.voice ? this.voice.getAudioLevel() : -1;
            let target;
            if (liveLevel >= 0) {
              target = liveLevel;
            } else {
              this.talkPhase += 0.34;
              const wave = 0.45 + 0.55 * Math.abs(Math.sin(this.talkPhase) * Math.cos(this.talkPhase * 0.63));
              target = Math.max(wave, this.talkTargetAmp);
              this.talkTargetAmp *= 0.86;
            }
            this.talkAmp += (target - this.talkAmp) * 0.38;
            const ry = 2.4 + this.talkAmp * 8.2;
            const rx = 7.4 + (1 - this.talkAmp * 0.22) * 3.0;
            this.mouthTalkEl.setAttribute('rx', rx.toFixed(2));
            this.mouthTalkEl.setAttribute('ry', ry.toFixed(2));
          } else {
            this.talkAmp *= 0.7;
          }
        }
      };
      this.rafId = global.requestAnimationFrame(tick);
    }

    _stopLoop() {
      if (this.rafId && typeof global.cancelAnimationFrame === 'function') {
        global.cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }
  }

  const Coach3DModule = {
    Coach3D,
    CoachVoice,
    sanitizeForSpeech,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Coach3DModule;
  } else {
    global.ChessCoach3D = Coach3DModule;
  }
})(typeof window !== 'undefined' ? window : globalThis);
