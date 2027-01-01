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

  // 4 calibrated difficulty presets for both AI Practice & Teaching Mode (UCI_Elo: 1320..3190, Skill: 0..20)
  // Note: novice & easy disable UCI_LimitStrength so kids can play smoothly below the 1320 Elo floor.
  const LEVEL_PROFILES = {
    novice: { limitStrength: false, elo: 1320, skill: 0, depth: 2, movetime: 110, multiPV: 1 },
    teach: { limitStrength: false, elo: 1320, skill: 0, depth: 2, movetime: 110, multiPV: 1 },
    easy: { limitStrength: false, elo: 1320, skill: 2, depth: 5, movetime: 200, multiPV: 1 },
    medium: { limitStrength: true, elo: 1600, skill: 10, depth: 10, movetime: 450, multiPV: 1 },
    hard: { limitStrength: true, elo: 2450, skill: 20, depth: 15, movetime: 950, multiPV: 1 },
    hint: { limitStrength: false, elo: 3190, skill: 20, depth: 12, movetime: 520, multiPV: 3 },
    analyze: { limitStrength: false, elo: 3190, skill: 20, depth: 11, movetime: 380, multiPV: 3 },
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
      send(`setoption name UCI_LimitStrength value ${p.limitStrength ? 'true' : 'false'}`);
      if (p.limitStrength) {
        send(`setoption name UCI_Elo value ${p.elo}`);
      }
      send(`setoption name Skill Level value ${p.skill}`);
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

  function runSearch(engine, profileName, customProfile) {
    if (!engine) return Promise.resolve(null);
    const profile = Object.assign(
      {},
      LEVEL_PROFILES[profileName] || LEVEL_PROFILES.medium,
      customProfile || {}
    );
    const positionCmd = buildPositionCommand(engine);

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

  async function findBestMove(engine, level) {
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

    const res = await runSearch(engine, level || 'medium');
    if (!res || !res.bestmove) return null;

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
    formatCandidateForLLM,
    uciToCoords,
    uciToLegalMove,
    buildPositionCommand,
    parseInfoLine,
    LEVEL_PROFILES,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ChessStockfish;
  } else {
    global.ChessStockfish = ChessStockfish;
  }
})(typeof window !== 'undefined' ? window : globalThis);
