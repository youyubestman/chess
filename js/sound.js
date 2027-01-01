(function (global) {
  'use strict';

  class SoundManager {
    constructor() {
      this.enabled = true;
      this.ctx = null;
    }

    ensureContext() {
      if (!this.enabled) return null;
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setEnabled(val) {
      this.enabled = !!val;
    }

    // Crisp wooden piece tap
    playWoodTap(startTime, freq, duration, volume) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const t = startTime || ctx.currentTime;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(45, freq * 0.36), t + duration);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(volume, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, t + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + duration + 0.01);

      // Subtle short filtered noise transient for tactile wooden "clack"
      const bufferSize = Math.floor(ctx.sampleRate * 0.035);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.22));
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq * 3.2, t);
      filter.Q.setValueAtTime(1.8, t);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(volume * 0.45, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      noise.start(t);
      noise.stop(t + 0.04);
    }

    playMove() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.playWoodTap(ctx.currentTime, 240, 0.075, 0.22);
    }

    playCapture() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      this.playWoodTap(now, 185, 0.09, 0.28);
      this.playWoodTap(now + 0.025, 310, 0.07, 0.18);
    }

    playCastle() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      this.playWoodTap(now, 230, 0.075, 0.22);
      this.playWoodTap(now + 0.11, 275, 0.075, 0.22);
    }

    playCheck() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [587.33, 783.99]; // D5 -> G5 alert chime
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t = now + idx * 0.09;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.16, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.24);
      });
    }

    playPromote() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const t = now + idx * 0.065;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.14, t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.24);
      });
    }

    playWin() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        const t = now + idx * 0.11;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.18, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t + (idx === 3 ? 0.55 : 0.25));
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.6);
      });
    }

    playDraw() {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      [440, 392].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t = now + idx * 0.16;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.14, t + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.38);
      });
    }

    // 搞笑助教卡通反馈音效（绝杀小号 / 闪星叮咚 / 思考弹簧 / 不妙滑哨 / 戳一戳咯咯笑）
    playCoachSFX(tier) {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      const playTone = (type, startFreq, endFreq, offset, dur, vol) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        const t = now + offset;
        osc.frequency.setValueAtTime(startFreq, t);
        if (endFreq && endFreq !== startFreq) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
        }
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(vol, t + Math.min(0.015, dur * 0.25));
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      };

      if (tier === 'brilliant') {
        // 欢呼小号三连音 + 闪亮高音
        playTone('triangle', 523.25, 523.25, 0.0, 0.11, 0.13);
        playTone('triangle', 659.25, 659.25, 0.08, 0.11, 0.13);
        playTone('triangle', 783.99, 783.99, 0.16, 0.12, 0.14);
        playTone('sine', 1046.5, 1174.66, 0.24, 0.28, 0.15);
      } else if (tier === 'excellent') {
        // 亮晶晶双叮咚
        playTone('sine', 659.25, 659.25, 0.0, 0.12, 0.12);
        playTone('sine', 987.77, 1046.5, 0.08, 0.22, 0.12);
      } else if (tier === 'good') {
        // 轻快木琴啵啵声
        playTone('sine', 523.25, 587.33, 0.0, 0.09, 0.1);
        playTone('sine', 659.25, 659.25, 0.07, 0.12, 0.1);
      } else if (tier === 'inaccuracy') {
        // 俏皮疑惑「嗯？」弹簧弯音
        playTone('sine', 370, 290, 0.0, 0.12, 0.11);
        playTone('sine', 290, 415, 0.1, 0.16, 0.11);
      } else if (tier === 'blunder') {
        // 经典搞笑卡通滑哨「呜哇~」
        playTone('sawtooth', 620, 195, 0.0, 0.32, 0.07);
        playTone('triangle', 310, 175, 0.16, 0.24, 0.11);
      } else if (tier === 'poke') {
        // 戳一戳可爱咯咯双气泡声
        playTone('sine', 540, 760, 0.0, 0.08, 0.11);
        playTone('sine', 680, 960, 0.09, 0.09, 0.11);
      }
    }
  }

  global.ChessSound = new SoundManager();
})(window);
