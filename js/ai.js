(function (global) {
  'use strict';

  const PIECE_WEIGHT = {
    p: 100,
    n: 320,
    b: 330,
    r: 500,
    q: 900,
    k: 20000,
  };

  // Piece-Square Tables (from White's perspective, row 0 = rank 8, row 7 = rank 1)
  const PST = {
    p: [
      [0,  0,  0,  0,  0,  0,  0,  0],
      [50, 50, 50, 50, 50, 50, 50, 50],
      [10, 10, 20, 30, 30, 20, 10, 10],
      [5,  5, 10, 27, 27, 10,  5,  5],
      [0,  0,  0, 24, 24,  0,  0,  0],
      [5, -5,-10,  0,  0,-10, -5,  5],
      [5, 10, 10,-22,-22, 10, 10,  5],
      [0,  0,  0,  0,  0,  0,  0,  0],
    ],
    n: [
      [-50,-40,-30,-30,-30,-30,-40,-50],
      [-40,-20,  0,  0,  0,  0,-20,-40],
      [-30,  0, 10, 15, 15, 10,  0,-30],
      [-30,  5, 15, 20, 20, 15,  5,-30],
      [-30,  0, 15, 20, 20, 15,  0,-30],
      [-30,  5, 10, 15, 15, 10,  5,-30],
      [-40,-20,  0,  5,  5,  0,-20,-40],
      [-50,-40,-30,-30,-30,-30,-40,-50],
    ],
    b: [
      [-20,-10,-10,-10,-10,-10,-10,-20],
      [-10,  0,  0,  0,  0,  0,  0,-10],
      [-10,  0,  5, 10, 10,  5,  0,-10],
      [-10,  5,  5, 10, 10,  5,  5,-10],
      [-10,  0, 10, 10, 10, 10,  0,-10],
      [-10, 10, 10, 10, 10, 10, 10,-10],
      [-10,  5,  0,  0,  0,  0,  5,-10],
      [-20,-10,-10,-10,-10,-10,-10,-20],
    ],
    r: [
      [0,  0,  0,  0,  0,  0,  0,  0],
      [5, 10, 10, 10, 10, 10, 10,  5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [-5,  0,  0,  0,  0,  0,  0, -5],
      [0,  0,  0,  5,  5,  0,  0,  0],
    ],
    q: [
      [-20,-10,-10, -5, -5,-10,-10,-20],
      [-10,  0,  0,  0,  0,  0,  0,-10],
      [-10,  0,  5,  5,  5,  5,  0,-10],
      [-5,   0,  5,  5,  5,  5,  0, -5],
      [0,    0,  5,  5,  5,  5,  0, -5],
      [-10,  5,  5,  5,  5,  5,  0,-10],
      [-10,  0,  5,  0,  0,  0,  0,-10],
      [-20,-10,-10, -5, -5,-10,-10,-20],
    ],
    kMid: [
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-30,-40,-40,-50,-50,-40,-40,-30],
      [-20,-30,-30,-40,-40,-30,-30,-20],
      [-10,-20,-20,-20,-20,-20,-20,-10],
      [20,  20,  0,  0,  0,  0, 20, 20],
      [20,  30, 10,  0,  0, 10, 30, 20],
    ],
    kEnd: [
      [-50,-40,-30,-20,-20,-30,-40,-50],
      [-30,-20,-10,  0,  0,-10,-20,-30],
      [-30,-10, 20, 30, 30, 20,-10,-30],
      [-30,-10, 30, 40, 40, 30,-10,-30],
      [-30,-10, 30, 40, 40, 30,-10,-30],
      [-30,-10, 20, 30, 30, 20,-10,-30],
      [-30,-30,  0,  0,  0,  0,-30,-30],
      [-50,-30,-30,-30,-30,-30,-30,-50],
    ],
  };

  function evaluateBoard(engine) {
    let score = 0; // positive = good for white
    let nonPawnMaterial = 0;
    let whiteBishops = 0;
    let blackBishops = 0;

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = engine.board[r][c];
        if (!p) continue;
        if (p.type !== 'p' && p.type !== 'k') {
          nonPawnMaterial += PIECE_WEIGHT[p.type];
        }
        if (p.type === 'b') {
          if (p.color === 'w') whiteBishops++;
          else blackBishops++;
        }
      }
    }

    const isEndgame = nonPawnMaterial <= 2600;

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = engine.board[r][c];
        if (!p) continue;
        const pstRow = p.color === 'w' ? r : 7 - r;
        let val = PIECE_WEIGHT[p.type];
        if (p.type === 'k') {
          val += isEndgame ? PST.kEnd[pstRow][c] : PST.kMid[pstRow][c];
        } else {
          val += PST[p.type][pstRow][c];
        }
        if (p.color === 'w') score += val;
        else score -= val;
      }
    }

    // Bishop pair bonus
    if (whiteBishops >= 2) score += 30;
    if (blackBishops >= 2) score -= 30;

    return score;
  }

  function scoreMoveForOrdering(move) {
    let s = 0;
    if (move.captured) {
      s += 10 * PIECE_WEIGHT[move.captured.type] - PIECE_WEIGHT[move.piece.type];
    }
    if (move.promotion) {
      s += PIECE_WEIGHT[move.promotion] * 8;
    }
    if (move.isCastle) {
      s += 60;
    }
    // Slight preference for central destinations
    const centerDist = Math.abs(move.to.row - 3.5) + Math.abs(move.to.col - 3.5);
    s += Math.round((7 - centerDist) * 4);
    return s;
  }

  function orderMoves(moves) {
    return moves.sort((a, b) => scoreMoveForOrdering(b) - scoreMoveForOrdering(a));
  }

  const MATE_SCORE = 100000;

  function quiescence(engine, alpha, beta, qDepth, deadline) {
    const colorSign = engine.turn === 'w' ? 1 : -1;
    const standPat = evaluateBoard(engine) * colorSign;

    if (qDepth <= 0 || Date.now() > deadline) {
      return standPat;
    }
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;

    const allMoves = engine.getAllLegalMoves(engine.turn);
    if (allMoves.length === 0) {
      if (engine.isInCheck(engine.turn)) {
        return -MATE_SCORE;
      }
      return 0;
    }

    const tacticalMoves = allMoves.filter((m) => m.captured || m.promotion);
    orderMoves(tacticalMoves);

    for (let i = 0; i < tacticalMoves.length; i++) {
      const m = tacticalMoves[i];
      const undo = engine.makeSearchMove(m);
      const score = -quiescence(engine, -beta, -alpha, qDepth - 1, deadline);
      engine.unmakeSearchMove(m, undo);

      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  function negamax(engine, depth, alpha, beta, ply, deadline, useQuiescence, maxQDepth) {
    if (Date.now() > deadline) {
      const sign = engine.turn === 'w' ? 1 : -1;
      return evaluateBoard(engine) * sign;
    }

    const moves = engine.getAllLegalMoves(engine.turn);
    if (moves.length === 0) {
      if (engine.isInCheck(engine.turn)) {
        return -(MATE_SCORE - ply);
      }
      return 0; // Stalemate
    }

    if (engine.halfMoveClock >= 100 || engine.isInsufficientMaterial()) {
      return 0;
    }

    if (depth <= 0) {
      if (useQuiescence) {
        return quiescence(engine, alpha, beta, maxQDepth || 3, deadline);
      }
      const sign = engine.turn === 'w' ? 1 : -1;
      return evaluateBoard(engine) * sign;
    }

    orderMoves(moves);

    let best = -Infinity;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const undo = engine.makeSearchMove(m);
      const score = -negamax(engine, depth - 1, -beta, -alpha, ply + 1, deadline, useQuiescence, maxQDepth);
      engine.unmakeSearchMove(m, undo);

      if (score > best) best = score;
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }

    return best;
  }

  function findBestMove(engine, level) {
    const searchEngine = engine.clone();
    const moves = searchEngine.getAllLegalMoves(searchEngine.turn);
    if (moves.length === 0) return null;
    if (moves.length === 1) return moves[0];

    orderMoves(moves);

    let config;
    if (typeof level === 'number' && Number.isFinite(level)) {
      const elo = Math.max(400, Math.min(3000, Math.round(level)));
      if (elo < 800) {
        const t = (elo - 400) / 400;
        config = { depth: 1, useQ: false, jitter: Math.round(240 - t * 90), timeMs: 220, blunderChance: Number((0.46 - t * 0.22).toFixed(2)) };
      } else if (elo < 1300) {
        const t = (elo - 800) / 500;
        config = { depth: t > 0.55 ? 2 : 1, useQ: t > 0.7, jitter: Math.round(135 - t * 95), timeMs: 360, blunderChance: Number((0.20 * (1 - t)).toFixed(2)) };
      } else if (elo < 1900) {
        const t = (elo - 1300) / 600;
        config = { depth: 2, useQ: true, jitter: Math.round(32 - t * 22), timeMs: 700, blunderChance: 0 };
      } else {
        const t = Math.min(1, (elo - 1900) / 1100);
        config = { depth: 3, useQ: true, jitter: Math.round(10 * (1 - t)), timeMs: Math.round(1000 + t * 500), blunderChance: 0 };
      }
    } else {
      config = {
        novice: { depth: 1, useQ: false, jitter: 210, timeMs: 220,  blunderChance: 0.40 },
        easy:   { depth: 1, useQ: false, jitter: 120, timeMs: 300,  blunderChance: 0.18 },
        medium: { depth: 2, useQ: true,  jitter: 22,  timeMs: 700,  blunderChance: 0 },
        hard:   { depth: 3, useQ: true,  jitter: 6,   timeMs: 1400, blunderChance: 0 },
        hint:   { depth: 3, useQ: true,  jitter: 0,   timeMs: 850,  blunderChance: 0 },
      }[level || 'medium'] || { depth: 2, useQ: true, jitter: 20, timeMs: 700, blunderChance: 0 };
    }

    const deadline = Date.now() + config.timeMs;
    const scored = [];

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const undo = searchEngine.makeSearchMove(m);

      // Avoid repeating position if winning
      const posKey = searchEngine.getPositionKey();
      const repCount = engine.positionCounts[posKey] || 0;

      let score = -negamax(
        searchEngine,
        config.depth - 1,
        -Infinity,
        Infinity,
        1,
        deadline,
        config.useQ
      );

      if (repCount >= 2 && score > 50) {
        score -= 120;
      }

      searchEngine.unmakeSearchMove(m, undo);

      const noise = config.jitter > 0 ? (Math.random() - 0.5) * config.jitter : 0;
      scored.push({ move: m, rawScore: score, sortScore: score + noise });
    }

    scored.sort((a, b) => b.sortScore - a.sortScore);

    // For beginner level, sometimes pick a top-4 playable move so kids have fun winning!
    if (config.blunderChance > 0 && Math.random() < config.blunderChance && scored.length > 1) {
      // Never miss a forced mate-in-1 if it's hard/medium; in easy, pick among top few moves
      const poolSize = Math.min(4, scored.length);
      const pick = Math.floor(Math.random() * poolSize);
      return scored[pick].move;
    }

    return scored[0].move;
  }

  function analyzeHint(engine, move) {
    if (!move) return null;
    const EngineCtor = engine.constructor;
    const fromSq = EngineCtor.coordToAlgebraic(move.from.row, move.from.col);
    const toSq = EngineCtor.coordToAlgebraic(move.to.row, move.to.col);

    const sim = engine.clone();
    const rec = sim.makeMove(move.from.row, move.from.col, move.to.row, move.to.col, move.promotion || 'q');

    let kind = 'solid';
    if (rec && rec.givesCheckmate) kind = 'checkmate';
    else if (move.isCastle === 'K') kind = 'castleK';
    else if (move.isCastle === 'Q') kind = 'castleQ';
    else if (move.promotion) kind = 'promote';
    else if (rec && rec.givesCheck) kind = 'check';
    else if (move.captured) kind = 'capture';
    else {
      const isCenter = move.to.row >= 2 && move.to.row <= 5 && move.to.col >= 2 && move.to.col <= 5;
      if ((move.piece.type === 'n' || move.piece.type === 'b') && isCenter) kind = 'develop';
      else if (move.piece.type === 'p' && isCenter) kind = 'centerPawn';
    }

    return {
      kind,
      pieceType: move.piece.type,
      fromSq,
      toSq,
      capturedType: move.captured ? move.captured.type : null,
      promotion: move.promotion || null,
    };
  }

  function explainMoveChinese(engine, move) {
    if (!move) return '';
    const info = analyzeHint(engine, move);
    if (global.ChessI18n && typeof global.ChessI18n.formatHint === 'function') {
      return global.ChessI18n.formatHint(info);
    }
    const EngineCtor = engine.constructor;
    const names = EngineCtor.PIECE_NAMES_ZH;
    const moveLabel = `${names[info.pieceType]} ${info.fromSq} → ${info.toSq}`;

    if (info.kind === 'checkmate') return `推荐走法：${moveLabel}，可以直接绝杀获胜！`;
    if (info.kind === 'castleK') return '推荐走法：王车短易位，让国王躲到安全角落，同时把车开出来！';
    if (info.kind === 'castleQ') return '推荐走法：王车长易位，既保护国王又让车占领中路！';
    if (info.kind === 'promote') return `推荐走法：${moveLabel}，把小兵升变成强大的「${names[info.promotion]}」！`;
    if (info.kind === 'check') return `推荐走法：${moveLabel}，可以「将军」给对方施加压力！`;
    if (info.kind === 'capture') return `推荐走法：${moveLabel}，吃掉对方的「${names[info.capturedType]}」扩大优势！`;
    if (info.kind === 'develop') return `推荐走法：${moveLabel}，积极出子并控制棋盘中心！`;
    if (info.kind === 'centerPawn') return `推荐走法：${moveLabel}，推进小兵争夺中心空间！`;
    return `推荐走法：${moveLabel}，这是一步稳健的好棋。`;
  }

  function evaluatePositionFast(engine, depth, maxMs, qDepth) {
    if (!engine) return 0;
    const moves = engine.getAllLegalMoves(engine.turn);
    if (moves.length === 0) {
      if (engine.isInCheck(engine.turn)) {
        return engine.turn === 'w' ? -MATE_SCORE : MATE_SCORE;
      }
      return 0;
    }
    if (engine.halfMoveClock >= 100 || engine.isInsufficientMaterial()) {
      return 0;
    }
    const d = Math.max(1, Math.min(3, Number(depth) || 2));
    const q = Math.max(0, Math.min(3, qDepth !== undefined ? Number(qDepth) : 1));
    const deadline = Date.now() + Math.max(6, Number(maxMs) || 20);
    const sign = engine.turn === 'w' ? 1 : -1;
    const clone = engine.clone();
    const scoreMover = negamax(clone, d, -Infinity, Infinity, 0, deadline, q > 0, q);
    return scoreMover * sign;
  }

  const ChessAI = {
    findBestMove,
    evaluateBoard,
    evaluatePositionFast,
    analyzeHint,
    explainMoveChinese,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ChessAI;
  } else {
    global.ChessAI = ChessAI;
  }
})(typeof window !== 'undefined' ? window : globalThis);
