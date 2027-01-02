/*
 * Stockfish 19 Lite Single-Threaded WASM Web Worker Adapter
 * - Runs completely client-side in a background Web Worker (no COOP/COEP or SharedArrayBuffer required)
 * - Mobile-friendly: 1.8 MB WASM, 16 MB Hash, lazy-loaded only when AI / Teaching / Hint needs it
 * - Gracefully falls back to built-in ChessAI if WASM/Worker is unavailable or still downloading
 */
(function (global) {
  'use strict';

  const WORKER_SCRIPT_URL = 'vendor/stockfish/stockfish-19-lite-single.js';
  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

  const ELO_MIN = 400;
  const ELO_MAX = 3000;
  const ELO_STEP = 50;
  const SF_NATIVE_ELO_MIN = 1320;
  const SF_NATIVE_ELO_MAX = 3190;

  // Canonical 4 preset anchors mapped directly onto the continuous 400-3000 Elo scale
  const PRESET_ELO = {
    novice: 600,
    teach: 600,
    easy: 1000,
    medium: 1600,
    hard: 2400,
  };

  function clampElo(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n)) return PRESET_ELO.medium;
    return Math.max(ELO_MIN, Math.min(ELO_MAX, Math.round(n)));
  }

  function presetToElo(level) {
    if (typeof level === 'number' && Number.isFinite(level)) return clampElo(level);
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

  function buildEloProfile(rawElo) {
    const elo = clampElo(rawElo);

    // Native Stockfish 19 calibrated strength limiting (1320..3000 Elo)
    if (elo >= SF_NATIVE_ELO_MIN) {
      const u = Math.max(0, Math.min(1, (elo - SF_NATIVE_ELO_MIN) / (ELO_MAX - SF_NATIVE_ELO_MIN)));
      return {
        limitStrength: true,
        elo: Math.min(SF_NATIVE_ELO_MAX, elo),
        skill: 20,
        depth: Math.round(8 + u * 9), // 8 at 1320 -> 17 at 3000
        movetime: Math.round(280 + u * 920), // 280ms -> 1200ms
        multiPV: 1,
        lowElo: null,
      };
    }

    // Sub-1320 Elo calibration (400..1319 Elo) via shallow MultiPV + human-like temperature sampling
    const t = Math.max(0, Math.min(1, (elo - ELO_MIN) / (SF_NATIVE_ELO_MIN - ELO_MIN)));
    const multiPV = elo < 800 ? 6 : elo < 1100 ? 4 : 3;
    const tempCp = Math.round(255 * Math.pow(1 - t, 1.45) + 18); // ~273cp at 400 -> ~20cp near 1300
    const casualSlipChance = elo < 950 ? Number((0.28 * Math.pow(1 - (elo - ELO_MIN) / 550, 1.4)).toFixed(3)) : 0;
    return {
      limitStrength: false,
      elo: SF_NATIVE_ELO_MIN,
      skill: Math.round(t * 4), // 0..4
      depth: Math.round(2 + t * 4), // 2..6
      movetime: Math.round(95 + t * 185), // 95ms..280ms
      multiPV,
      lowElo: {
        targetElo: elo,
        tempCp,
        casualSlipChance,
      },
    };
  }

  // Named profiles (used by presets, Hint, and AI Coach MultiPV analysis)
  const LEVEL_PROFILES = {
    novice: buildEloProfile(PRESET_ELO.novice),
    teach: buildEloProfile(PRESET_ELO.teach),
    easy: buildEloProfile(PRESET_ELO.easy),
    medium: buildEloProfile(PRESET_ELO.medium),
    hard: buildEloProfile(PRESET_ELO.hard),
    hint: { limitStrength: false, elo: SF_NATIVE_ELO_MAX, skill: 20, depth: 12, movetime: 520, multiPV: 3, lowElo: null },
    analyze: { limitStrength: false, elo: SF_NATIVE_ELO_MAX, skill: 20, depth: 11, movetime: 380, multiPV: 3, lowElo: null },
    coachEval: { limitStrength: false, elo: SF_NATIVE_ELO_MAX, skill: 20, depth: 9, movetime: 180, multiPV: 2, lowElo: null },
    gameReview: { limitStrength: false, elo: SF_NATIVE_ELO_MAX, skill: 20, depth: 8, movetime: 55, multiPV: 1, lowElo: null },
  };

  let worker = null;
  let status = 'idle'; // 'idle' | 'loading' | 'ready' | 'failed'
  let readyPromise = null;
  let activeJob = null;
  let jobSeq = 0;
  let lastConfigSig = '';
  const pendingQueue = [];

  function isSupported() {
    if (typeof global === 'undefined') return false;
    if (typeof global.Worker !== 'function') return false;
    if (typeof global.WebAssembly !== 'object') return false;
    if (global.location && global.location.protocol === 'file:') return false;
    return true;
  }

  function moveRecordToUCI(rec) {
    if (!rec || !rec.from || !rec.to) return '';
    const f = FILES[rec.from.col] + String(8 - rec.from.row);
    const t = FILES[rec.to.col] + String(8 - rec.to.row);
    const promo = rec.promotion ? String(rec.promotion).toLowerCase() : '';
    return f + t + promo;
  }

  function uciToCoords(uci) {
    if (typeof uci !== 'string' || uci.length < 4 || uci === '(none)') return null;
    const fc = FILES.indexOf(uci[0]);
    const fr = 8 - parseInt(uci[1], 10);
    const tc = FILES.indexOf(uci[2]);
    const tr = 8 - parseInt(uci[3], 10);
    if (fc < 0 || tc < 0 || fr < 0 || fr > 7 || tr < 0 || tr > 7) return null;
    const promo = uci.length >= 5 && 'qrbn'.includes(uci[4].toLowerCase()) ? uci[4].toLowerCase() : null;
    return {
      from: { row: fr, col: fc },
      to: { row: tr, col: tc },
      promotion: promo,
    };
  }

  function uciToLegalMove(engine, uci) {
    const coords = uciToCoords(uci);
    if (!coords || !engine) return null;
    const legal = engine.getAllLegalMoves(engine.turn);
    for (let i = 0; i < legal.length; i++) {
      const m = legal[i];
      if (
        m.from.row === coords.from.row &&
        m.from.col === coords.from.col &&
        m.to.row === coords.to.row &&
        m.to.col === coords.to.col &&
        (!coords.promotion || m.promotion === coords.promotion)
      ) {
        return m;
      }
    }
    return null;
  }

  function buildPositionCommand(engine) {
    if (!engine) return 'position startpos';
    // Prefer startpos + move list so Stockfish tracks exact threefold repetition history
    const hist = Array.isArray(engine.history) ? engine.history : [];
    const fen = typeof engine.toFEN === 'function' ? engine.toFEN() : '';
    if (hist.length === 0) {
      return fen ? `position fen ${fen}` : 'position startpos';
    }
    // Verify history started from standard startpos (first move snapshot matches rank 1/8)
    const firstSnap = hist[0] && hist[0].snapshot;
    const fromStart =
      firstSnap &&
      firstSnap.fullMoveNumber === 1 &&
      firstSnap.turn === 'w' &&
      firstSnap.castling &&
      firstSnap.castling.wK &&
      firstSnap.castling.wQ &&
      firstSnap.castling.bK &&
      firstSnap.castling.bQ;

    if (fromStart) {
      const uciMoves = [];
      for (let i = 0; i < hist.length; i++) {
        const u = moveRecordToUCI(hist[i]);
        if (!u) return fen ? `position fen ${fen}` : 'position startpos';
        uciMoves.push(u);
      }
      return `position startpos moves ${uciMoves.join(' ')}`;
    }
    return fen ? `position fen ${fen}` : 'position startpos';
  }

  function parseInfoLine(line) {
    if (!line || !line.startsWith('info ')) return null;
    const pvIdx = line.indexOf(' pv ');
    if (pvIdx === -1) return null;
    const pvMoves = line
      .slice(pvIdx + 4)
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (pvMoves.length === 0) return null;

    const depthMatch = line.match(/\bdepth (\d+)/);
    const mpvMatch = line.match(/\bmultipv (\d+)/);
    const cpMatch = line.match(/\bscore cp (-?\d+)/);
    const mateMatch = line.match(/\bscore mate (-?\d+)/);

    let scoreType = 'cp';
    let scoreValue = 0;
    if (mateMatch) {
      scoreType = 'mate';
      scoreValue = parseInt(mateMatch[1], 10);
    } else if (cpMatch) {
      scoreType = 'cp';
      scoreValue = parseInt(cpMatch[1], 10);
    }

    return {
      depth: depthMatch ? parseInt(depthMatch[1], 10) : 0,
      multipv: mpvMatch ? parseInt(mpvMatch[1], 10) : 1,
      scoreType,
      scoreValue,
      moveUci: pvMoves[0],
      pv: pvMoves.slice(0, 6),
    };
  }

  function send(cmd) {
    if (worker) {
      worker.postMessage(cmd);
    }
  }

  function finishActiveJob(result) {
    const job = activeJob;
    activeJob = null;
    if (job) {
      if (job.timeoutId) clearTimeout(job.timeoutId);
      job.resolve(result);
    }
    pumpQueue();
  }

  function pumpQueue() {
    if (activeJob || status !== 'ready' || pendingQueue.length === 0) return;
    const job = pendingQueue.shift();
    if (job.cancelled) {
      job.resolve(null);
      pumpQueue();
      return;
    }
    activeJob = job;

    const p = job.profile;
    const cfgSig = `${p.limitStrength ? 1 : 0}|${p.elo}|${p.skill}|${p.multiPV}`;
    if (cfgSig !== lastConfigSig) {
      send(`setoption name MultiPV value ${p.multiPV}`);
      if (p.limitStrength) {
        // Set Skill Level to 20 first so UCI_LimitStrength + UCI_Elo governs strength cleanly
        send('setoption name Skill Level value 20');
        send('setoption name UCI_LimitStrength value true');
        send(`setoption name UCI_Elo value ${p.elo}`);
      } else {
        send('setoption name UCI_LimitStrength value false');
        send(`setoption name Skill Level value ${p.skill}`);
      }
      lastConfigSig = cfgSig;
    }

    send(job.positionCmd);
    const goParts = ['go'];
    if (p.depth) goParts.push(`depth ${p.depth}`);
    if (p.movetime) goParts.push(`movetime ${p.movetime}`);
    send(goParts.join(' '));

    const maxWait = Math.max(2500, (p.movetime || 500) + 2500);
    job.timeoutId = setTimeout(() => {
      if (activeJob === job) {
        job.timedOut = true;
        send('stop');
        // Safety hard-fallback if worker is unresponsive
        setTimeout(() => {
          if (activeJob === job) {
            finishActiveJob(null);
          }
        }, 600);
      }
    }, maxWait);
  }

  function handleWorkerMessage(rawLine) {
    const text = typeof rawLine === 'string' ? rawLine : String(rawLine || '');
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      if (status === 'loading') {
        if (line === 'uciok') {
          send('setoption name Hash value 16');
          send('isready');
        } else if (line === 'readyok') {
          status = 'ready';
          if (readyPromise && readyPromise._resolve) {
            readyPromise._resolve(true);
          }
          pumpQueue();
        }
        continue;
      }

      if (!activeJob) continue;

      if (line.startsWith('info ')) {
        const parsed = parseInfoLine(line);
        if (parsed) {
          activeJob.lines.set(parsed.multipv, parsed);
        }
      } else if (line.startsWith('bestmove ')) {
        const bestUci = line.split(/\s+/)[1] || '';
        if (activeJob.cancelled) {
          finishActiveJob(null);
        } else {
          const ranked = Array.from(activeJob.lines.values()).sort((a, b) => a.multipv - b.multipv);
          finishActiveJob({
            bestmove: bestUci,
            lines: ranked,
          });
        }
      }
    }
  }

  function init() {
    if (status === 'ready') return Promise.resolve(true);
    if (status === 'failed') return Promise.resolve(false);
    if (readyPromise) return readyPromise;
    if (!isSupported()) {
      status = 'failed';
      return Promise.resolve(false);
    }

    status = 'loading';
    let resolveFn;
    readyPromise = new Promise((resolve) => {
      resolveFn = resolve;
    });
    readyPromise._resolve = resolveFn;

    const initTimer = setTimeout(() => {
      if (status === 'loading') {
        status = 'failed';
        if (worker) {
          try {
            worker.terminate();
          } catch (_) {}
          worker = null;
        }
        resolveFn(false);
      }
    }, 15000);

    try {
      worker = new global.Worker(WORKER_SCRIPT_URL);
      worker.onmessage = (ev) => {
        handleWorkerMessage(ev && ev.data);
        if (status === 'ready') clearTimeout(initTimer);
      };
      worker.onerror = () => {
        clearTimeout(initTimer);
        status = 'failed';
        try {
          if (worker) worker.terminate();
        } catch (_) {}
        worker = null;
        resolveFn(false);
        if (activeJob) finishActiveJob(null);
        while (pendingQueue.length > 0) {
          const j = pendingQueue.shift();
          j.resolve(null);
        }
      };
      send('uci');
    } catch (_) {
      clearTimeout(initTimer);
      status = 'failed';
      resolveFn(false);
    }

    return readyPromise;
  }

  function cancelActiveSearch() {
    while (pendingQueue.length > 0) {
      const j = pendingQueue.shift();
      j.cancelled = true;
      j.resolve(null);
    }
    if (activeJob) {
      activeJob.cancelled = true;
      send('stop');
    }
  }

  function resolveSearchProfile(levelOrElo, customProfile) {
    let base;
    if (typeof levelOrElo === 'number' && Number.isFinite(levelOrElo)) {
      base = buildEloProfile(levelOrElo);
    } else if (typeof levelOrElo === 'string' && LEVEL_PROFILES[levelOrElo]) {
      base = LEVEL_PROFILES[levelOrElo];
    } else if (typeof levelOrElo === 'string' && /^\d+$/.test(levelOrElo.trim())) {
      base = buildEloProfile(Number(levelOrElo));
    } else {
      base = LEVEL_PROFILES.medium;
    }
    return Object.assign({}, base, customProfile || {});
  }

  function runSearchByPositionCmd(positionCmd, levelOrElo, customProfile) {
    if (!positionCmd) return Promise.resolve(null);
    const profile = resolveSearchProfile(levelOrElo, customProfile);

    return init().then((ok) => {
      if (!ok || status !== 'ready') return null;
      return new Promise((resolve) => {
        const job = {
          id: ++jobSeq,
          positionCmd,
          profile,
          lines: new Map(),
          cancelled: false,
          timeoutId: null,
          resolve,
        };
        pendingQueue.push(job);
        pumpQueue();
      });
    });
  }

  function runSearch(engine, levelOrElo, customProfile) {
    if (!engine) return Promise.resolve(null);
    const positionCmd = buildPositionCommand(engine);
    return runSearchByPositionCmd(positionCmd, levelOrElo, customProfile);
  }

  function lineScoreCp(line) {
    if (!line) return 0;
    if (line.scoreType === 'mate') {
      return line.scoreValue > 0 ? 10000 - line.scoreValue * 10 : -10000 - line.scoreValue * 10;
    }
    return Number(line.scoreValue) || 0;
  }

  function pickMoveForLowElo(engine, res, lowEloCfg) {
    const lines = Array.isArray(res.lines) ? res.lines : [];
    const candidates = [];
    for (let i = 0; i < lines.length; i++) {
      const legal = uciToLegalMove(engine, lines[i].moveUci);
      if (legal) {
        candidates.push({
          move: legal,
          uci: lines[i].moveUci,
          line: lines[i],
          cp: lineScoreCp(lines[i]),
        });
      }
    }
    if (candidates.length === 0) return null;

    // Even very low Elo usually spots an immediate mate-in-1 when Elo >= 550
    if (candidates[0].line.scoreType === 'mate' && candidates[0].line.scoreValue === 1 && lowEloCfg.targetElo >= 550) {
      return candidates[0];
    }

    // Occasional casual slip at novice Elo (400..900) so young kids can capture & attack
    if (lowEloCfg.casualSlipChance > 0 && Math.random() < lowEloCfg.casualSlipChance) {
      const legalAll = engine.getAllLegalMoves(engine.turn);
      if (legalAll.length > 1) {
        const nonTop = candidates.length > 1 ? candidates.slice(1) : [];
        if (nonTop.length > 0 && Math.random() < 0.72) {
          return nonTop[Math.floor(Math.random() * nonTop.length)];
        }
        const randMove = legalAll[Math.floor(Math.random() * legalAll.length)];
        return { move: randMove, uci: moveRecordToUCI(randMove), line: candidates[0].line, cp: candidates[0].cp };
      }
    }

    // Softmax temperature sampling over top MultiPV candidates
    const bestCp = candidates[0].cp;
    const temp = Math.max(15, lowEloCfg.tempCp || 80);
    const weights = candidates.map((c) => {
      const diff = Math.min(0, c.cp - bestCp);
      // Avoid throwing away a forced checkmate loss unless very low Elo
      if (c.line.scoreType === 'mate' && c.line.scoreValue < 0 && lowEloCfg.targetElo >= 750) {
        return 0.01;
      }
      return Math.exp(Math.max(-12, diff / temp));
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * total;
    for (let i = 0; i < candidates.length; i++) {
      r -= weights[i];
      if (r <= 0) return candidates[i];
    }
    return candidates[0];
  }

  async function findBestMove(engine, levelOrElo) {
    if (!engine) return null;
    const moves = engine.getAllLegalMoves(engine.turn);
    if (moves.length === 0) return null;
    if (moves.length === 1) return { move: moves[0], engineName: 'Stockfish 19' };

    // Cancel any older queued search so we only think about the latest board
    cancelActiveSearch();

    // If Stockfish is still downloading on first visit, don't block the player > 1.8s — fall back smoothly
    if (status !== 'ready') {
      const ready = await Promise.race([
        init(),
        new Promise((resolve) => setTimeout(() => resolve(false), 1800)),
      ]);
      if (!ready) return null;
    }

    const profile = resolveSearchProfile(levelOrElo || 'medium');
    const res = await runSearch(engine, levelOrElo || 'medium');
    if (!res || !res.bestmove) return null;

    if (profile.lowElo && res.lines && res.lines.length > 1) {
      const picked = pickMoveForLowElo(engine, res, profile.lowElo);
      if (picked && picked.move) {
        return {
          move: picked.move,
          uci: picked.uci,
          scoreType: picked.line ? picked.line.scoreType : 'cp',
          scoreValue: picked.line ? picked.line.scoreValue : 0,
          depth: picked.line ? picked.line.depth : 0,
          engineName: 'Stockfish 19',
        };
      }
    }

    const legalMove = uciToLegalMove(engine, res.bestmove);
    if (!legalMove) return null;

    const topLine = res.lines && res.lines[0] ? res.lines[0] : null;
    return {
      move: legalMove,
      uci: res.bestmove,
      scoreType: topLine ? topLine.scoreType : 'cp',
      scoreValue: topLine ? topLine.scoreValue : 0,
      depth: topLine ? topLine.depth : 0,
      engineName: 'Stockfish 19',
    };
  }

  async function analyzePosition(engine, opts) {
    if (!engine) return null;
    if (status !== 'ready') {
      const ready = await Promise.race([
        init(),
        new Promise((resolve) => setTimeout(() => resolve(false), 1200)),
      ]);
      if (!ready) return null;
    }

    const profileName = (opts && opts.profile) || 'hint';
    const res = await runSearch(engine, profileName, opts && opts.override);
    if (!res || !res.bestmove) return null;

    const candidates = [];
    const lines = res.lines || [];
    for (let i = 0; i < lines.length; i++) {
      const item = lines[i];
      const legalMove = uciToLegalMove(engine, item.moveUci);
      if (!legalMove) continue;
      candidates.push({
        move: legalMove,
        uci: item.moveUci,
        depth: item.depth,
        scoreType: item.scoreType,
        scoreValue: item.scoreValue,
        pv: item.pv,
      });
    }

    if (candidates.length === 0) {
      const bestLegal = uciToLegalMove(engine, res.bestmove);
      if (bestLegal) {
        candidates.push({
          move: bestLegal,
          uci: res.bestmove,
          depth: 0,
          scoreType: 'cp',
          scoreValue: 0,
          pv: [res.bestmove],
        });
      }
    }

    if (candidates.length === 0) return null;
    return {
      bestMove: candidates[0].move,
      candidates,
      engineName: 'Stockfish 19',
    };
  }

  /**
   * Sequentially evaluates a full game's position timeline (`N + 1` positions) with Stockfish 19
   * at full strength (`UCI_LimitStrength = false`, `Skill Level = 20`, even `depth = 8`),
   * returning a White-perspective centipawn array for `ChessCoach.computeEloFromPositionEvals`.
   * Cancellable at any step via `opts.shouldCancel()`.
   */
  async function evaluateGamePositions(positions, opts) {
    if (!Array.isArray(positions) || positions.length < 2) return null;
    if (!isSupported()) return null;

    const options = opts || {};
    if (status !== 'ready') {
      const ready = await Promise.race([
        init(),
        new Promise((resolve) => setTimeout(() => resolve(false), Number(options.initTimeoutMs) || 4500)),
      ]);
      if (!ready) return null;
    }

    const total = positions.length;
    const depth = Number(options.depth) || 8;
    const movetime = Number(options.movetime) || (total > 60 ? 38 : 55);
    const whiteCpTimeline = new Array(total);

    for (let i = 0; i < total; i++) {
      if (typeof options.shouldCancel === 'function' && options.shouldCancel()) {
        return null;
      }
      const item = positions[i];
      const fen = typeof item === 'string' ? item : item && item.fen;
      const terminalCp = item && typeof item === 'object' ? item.terminalCp : null;

      if (terminalCp !== null && terminalCp !== undefined) {
        whiteCpTimeline[i] = Number(terminalCp) || 0;
      } else if (fen) {
        const res = await runSearchByPositionCmd(`position fen ${fen}`, 'gameReview', {
          depth,
          movetime,
        });
        if (!res) return null;
        if (typeof options.shouldCancel === 'function' && options.shouldCancel()) {
          return null;
        }
        const topLine = res.lines && res.lines[0] ? res.lines[0] : null;
        const moverCp = topLine ? lineScoreCp(topLine) : 0;
        const turn =
          item && typeof item === 'object' && (item.turn === 'w' || item.turn === 'b')
            ? item.turn
            : fen.split(/\s+/)[1] === 'b'
              ? 'b'
              : 'w';
        whiteCpTimeline[i] = turn === 'w' ? moverCp : -moverCp;
      } else {
        whiteCpTimeline[i] = 0;
      }

      if (typeof options.onProgress === 'function') {
        try {
          options.onProgress(i + 1, total);
        } catch (_) {}
      }
    }

    return whiteCpTimeline;
  }

  function formatCandidateForLLM(candidate) {
    if (!candidate || !candidate.move) return '';
    const m = candidate.move;
    const PIECE_EN = { k: 'King', q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight', p: 'Pawn' };
    let moveStr;
    if (m.isCastle === 'K') moveStr = 'O-O';
    else if (m.isCastle === 'Q') moveStr = 'O-O-O';
    else {
      const from = FILES[m.from.col] + String(8 - m.from.row);
      const to = FILES[m.to.col] + String(8 - m.to.row);
      moveStr = `${PIECE_EN[m.piece.type] || 'Piece'} ${from} -> ${to}`;
      if (m.captured) moveStr += ` (captures ${PIECE_EN[m.captured.type] || m.captured.type})`;
      if (m.promotion) moveStr += ` (promotes to ${PIECE_EN[m.promotion] || m.promotion})`;
    }
    let evalTag;
    if (candidate.scoreType === 'mate') {
      evalTag =
        candidate.scoreValue > 0
          ? `Stockfish mate in ${candidate.scoreValue}`
          : `opponent mate in ${Math.abs(candidate.scoreValue)}`;
    } else {
      const pawns = (candidate.scoreValue / 100).toFixed(2);
      evalTag = `Stockfish d${candidate.depth || '?'} eval ${candidate.scoreValue >= 0 ? '+' : ''}${pawns}`;
    }
    return `${moveStr} [${evalTag}]`;
  }

  function getStatus() {
    return status;
  }

  const ChessStockfish = {
    init,
    getStatus,
    isSupported,
    cancelActiveSearch,
    findBestMove,
    analyzePosition,
    evaluateGamePositions,
    formatCandidateForLLM,
    uciToCoords,
    uciToLegalMove,
    buildPositionCommand,
    parseInfoLine,
    ELO_MIN,
    ELO_MAX,
    ELO_STEP,
    PRESET_ELO,
    clampElo,
    presetToElo,
    eloToPreset,
    buildEloProfile,
    LEVEL_PROFILES,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ChessStockfish;
  } else {
    global.ChessStockfish = ChessStockfish;
  }
})(typeof window !== 'undefined' ? window : globalThis);
