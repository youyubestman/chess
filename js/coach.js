/*
 * 搞笑虚拟助教评估模块：根据每一步落子进行轻量级棋力评估，
 * 结合具体棋子与局面特征输出丰富多变的场景标签（20 种趣味情境）与 5 级评价。
 */
(function (global) {
  'use strict';

  const PIECE_VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

  // 记录最近用过的台词编号，避免短时间内重复同一句
  const recentVariantByFlavor = Object.create(null);

  function pickFreshSeed(flavor, poolSize) {
    const size = Math.max(1, poolSize || 8);
    const recent = recentVariantByFlavor[flavor] || [];
    const candidates = [];
    for (let i = 0; i < size; i++) {
      if (!recent.includes(i)) candidates.push(i);
    }
    const chosen =
      candidates.length > 0
        ? candidates[Math.floor(Math.random() * candidates.length)]
        : Math.floor(Math.random() * size);

    recent.push(chosen);
    const keep = Math.max(1, Math.min(size - 1, 5));
    while (recent.length > keep) recent.shift();
    recentVariantByFlavor[flavor] = recent;
    return chosen;
  }

  function quickEvalAfterMove(engine, moverColor, depth) {
    const sign = moverColor === 'w' ? 1 : -1;
    const status = engine.getGameStatus();
    if (status.isOver) {
      if (status.status === 'checkmate') {
        return status.winner === moverColor ? 99000 : -99000;
      }
      return 0;
    }

    const oppMoves = engine.getAllLegalMoves(engine.turn);
    if (oppMoves.length === 0) return 0;

    // 1-ply opponent response check (fast & catches hanging pieces and mate-in-1!)
    if (depth <= 1) {
      let worstForMover = Infinity;
      const deadline = Date.now() + 90;
      for (let i = 0; i < oppMoves.length; i++) {
        if (i > 12 && Date.now() > deadline) break;
        const om = oppMoves[i];
        const undo = engine.makeSearchMove(om);
        const oppReplies = engine.getAllLegalMoves(engine.turn);
        let sc;
        if (oppReplies.length === 0) {
          sc = engine.isInCheck(engine.turn) ? -98000 : 0;
        } else {
          let base = global.ChessAI.evaluateBoard(engine) * sign;
          if (om.captured) {
            let bestRecap = base;
            for (let j = 0; j < oppReplies.length; j++) {
              const rm = oppReplies[j];
              if (rm.to.row === om.to.row && rm.to.col === om.to.col) {
                const u2 = engine.makeSearchMove(rm);
                const rScore = global.ChessAI.evaluateBoard(engine) * sign;
                engine.unmakeSearchMove(rm, u2);
                if (rScore > bestRecap) bestRecap = rScore;
              }
            }
            sc = bestRecap;
          } else {
            sc = base;
          }
        }
        engine.unmakeSearchMove(om, undo);
        if (sc < worstForMover) worstForMover = sc;
      }
      return worstForMover === Infinity ? global.ChessAI.evaluateBoard(engine) * sign : worstForMover;
    }

    return global.ChessAI.evaluateBoard(engine) * sign;
  }

  function findBestMoveFast(beforeEngine) {
    const moves = beforeEngine.getAllLegalMoves(beforeEngine.turn);
    if (moves.length === 0) return { bestMove: null, bestScore: 0 };

    moves.sort((a, b) => {
      const sa = (a.captured ? PIECE_VAL[a.captured.type] * 10 - PIECE_VAL[a.piece.type] : 0) + (a.promotion ? 800 : 0);
      const sb = (b.captured ? PIECE_VAL[b.captured.type] * 10 - PIECE_VAL[b.piece.type] : 0) + (b.promotion ? 800 : 0);
      return sb - sa;
    });

    const mover = beforeEngine.turn;
    const deadline = Date.now() + 260;
    let bestMove = moves[0];
    let bestScore = -Infinity;

    for (let i = 0; i < moves.length; i++) {
      if (i > 10 && Date.now() > deadline) break;
      const m = moves[i];
      const undo = beforeEngine.makeSearchMove(m);
      const sc = quickEvalAfterMove(beforeEngine, mover, 1);
      beforeEngine.unmakeSearchMove(m, undo);
      if (sc > bestScore) {
        bestScore = sc;
        bestMove = m;
      }
    }
    return { bestMove, bestScore };
  }

  function reconstructBeforeEngine(engine, moveRecord) {
    const EngineCtor = engine.constructor;
    const before = new EngineCtor();
    const snap = moveRecord.snapshot;
    if (!snap) return null;
    before.board = snap.board.map((row) => row.map((p) => (p ? { color: p.color, type: p.type } : null)));
    before.turn = snap.turn;
    before.castling = Object.assign({}, snap.castling);
    before.enPassant = snap.enPassant ? { row: snap.enPassant.row, col: snap.enPassant.col } : null;
    before.halfMoveClock = snap.halfMoveClock;
    before.fullMoveNumber = snap.fullMoveNumber;
    return before;
  }

  function sameMoveCoords(a, b) {
    return (
      Boolean(a && b) &&
      a.from.row === b.from.row &&
      a.from.col === b.from.col &&
      a.to.row === b.to.row &&
      a.to.col === b.to.col
    );
  }

  function pickPieceFlavor(pieceType, fallbackFlavor) {
    // 约 60% 概率结合具体棋子性格吐槽，40% 概率穿插通用夸奖，让对局话术更有层次
    if (Math.random() < 0.38) return fallbackFlavor;
    if (pieceType === 'n') return 'knightHop';
    if (pieceType === 'b') return 'bishopSlide';
    if (pieceType === 'r') return 'rookCharge';
    if (pieceType === 'p') return 'pawnMarch';
    return fallbackFlavor;
  }

  function evaluateMove(engine, moveRecord, options) {
    if (!engine || !moveRecord || !global.ChessAI) return null;
    const before = reconstructBeforeEngine(engine, moveRecord);
    if (!before) return null;

    const opts = options || {};
    const perspectiveColor = opts.perspectiveColor === 'w' || opts.perspectiveColor === 'b' ? opts.perspectiveColor : null;
    const mover = moveRecord.color;
    const isOpponentMove = Boolean(perspectiveColor && mover !== perspectiveColor);
    const wasInCheck = before.isInCheck(mover);
    const moveIndex = engine.history.length;

    // 1. Evaluate played move (reconstruct exact post-move board if engine has moved on)
    const latestRec =
      engine.history && engine.history.length > 0 ? engine.history[engine.history.length - 1] : null;
    let afterClone;
    if (latestRec === moveRecord) {
      afterClone = engine.clone();
    } else {
      afterClone = before.clone();
      afterClone.makeMove(
        moveRecord.from.row,
        moveRecord.from.col,
        moveRecord.to.row,
        moveRecord.to.col,
        moveRecord.promotion || 'q'
      );
    }
    const sfEval = opts.stockfishEval && typeof opts.stockfishEval === 'object' ? opts.stockfishEval : null;
    let playedScore;
    let bestMove;
    let bestScore;

    if (
      sfEval &&
      Number.isFinite(sfEval.beforeBestCp) &&
      Number.isFinite(sfEval.afterPlayedCp)
    ) {
      // Unified Stockfish 19 scoring (eliminates shallow JS vs Stockfish discrepancies!)
      playedScore = sfEval.afterPlayedCp;
      bestScore = sfEval.beforeBestCp;
      bestMove = sfEval.beforeBestMove || null;
      if (!bestMove) {
        bestMove = findBestMoveFast(before).bestMove;
      }
    } else {
      // Fast local fallback when Stockfish WASM is still loading or unavailable
      playedScore = quickEvalAfterMove(afterClone, mover, 1);
      const fastBest = findBestMoveFast(before);
      bestMove = fastBest.bestMove;
      bestScore = fastBest.bestScore;
    }

    const loss = Math.max(0, bestScore - playedScore);
    const playedBest = sameMoveCoords(moveRecord, bestMove);
    const pType = moveRecord.piece.type;

    // 2.5 若为对手落子（人机/联机），完全站在「我方视角」反应；对手常规静默着法不打断我方点评
    if (isOpponentMove) {
      let tier = null;
      let flavor = null;
      let badgeKey = null;

      if (moveRecord.givesCheckmate) {
        tier = 'blunder';
        flavor = 'oppCheckmate';
        badgeKey = 'coachBadge_oppDefeat';
      } else if (moveRecord.captured && moveRecord.captured.type === 'q' && loss < 260) {
        tier = 'blunder';
        flavor = 'oppCaptureQueen';
        badgeKey = 'coachBadge_oppAlert';
      } else if (moveRecord.givesCheck) {
        tier = 'blunder';
        flavor = 'oppCheck';
        badgeKey = 'coachBadge_oppAlert';
      } else if (loss >= 260 || (playedScore <= -90000 && bestScore > -50000)) {
        // 对手走漏/送子！开心提醒我方抓机会！
        tier = 'excellent';
        flavor = 'oppBlunder';
        badgeKey = 'coachBadge_oppChance';
      } else if (moveRecord.promotion) {
        tier = 'inaccuracy';
        flavor = 'oppPromote';
        badgeKey = 'coachBadge_oppWarn';
      } else if (moveRecord.captured) {
        tier = 'inaccuracy';
        flavor = 'oppCapture';
        badgeKey = 'coachBadge_oppWarn';
      } else {
        // 对手普通应招：不抢占我方棋子角标，不替对手鼓掌，保持安静专注我方
        return null;
      }

      const poolSize =
        global.ChessCoachLines && typeof global.ChessCoachLines.getPoolSize === 'function'
          ? global.ChessCoachLines.getPoolSize(flavor)
          : 5;
      const variantSeed = pickFreshSeed(flavor, poolSize);

      return {
        moveIndex,
        color: mover,
        perspective: 'opponent',
        showBoardBadge: false,
        badgeKey,
        to: { row: moveRecord.to.row, col: moveRecord.to.col },
        pieceType: pType,
        capturedType: moveRecord.captured ? moveRecord.captured.type : null,
        tier,
        flavor,
        loss: Math.round(loss),
        variantSeed,
      };
    }

    // 3. Classify tier & rich piece-aware playful flavor tag (我方落子或双人同屏)
    let tier = 'good';
    let flavor = 'good';

    if (moveRecord.givesCheckmate) {
      tier = 'brilliant';
      flavor = 'checkmate';
    } else if (moveRecord.isEnPassant && loss <= 100) {
      tier = 'brilliant';
      flavor = 'enPassant';
    } else if (playedScore <= -90000 && bestScore > -50000) {
      tier = 'blunder';
      flavor = 'walkedIntoMate';
    } else if (loss >= 260) {
      tier = 'blunder';
      flavor = 'blunder';
    } else if (loss >= 110) {
      tier = 'inaccuracy';
      flavor = 'inaccuracy';
    } else if (moveRecord.promotion) {
      tier = 'excellent';
      flavor = 'promote';
    } else if (moveRecord.captured && moveRecord.captured.type === 'q' && loss <= 80) {
      tier = 'brilliant';
      flavor = 'captureQueen';
    } else if (moveRecord.isCastle && loss <= 70) {
      tier = 'excellent';
      flavor = 'castle';
    } else if (moveRecord.givesCheck && loss <= 60) {
      tier = 'excellent';
      flavor = 'check';
    } else if (moveIndex <= 4 && pType === 'q' && !moveRecord.captured && !moveRecord.givesCheck) {
      tier = loss >= 80 ? 'inaccuracy' : 'good';
      flavor = 'earlyQueen';
    } else if (moveIndex <= 6 && loss <= 65 && !moveRecord.captured && !wasInCheck) {
      tier = playedBest ? 'excellent' : 'good';
      flavor = pType === 'p' ? 'openingPawn' : 'openingPiece';
    } else if ((playedBest || loss <= 22) && (moveRecord.captured || wasInCheck || bestScore - playedScore <= 10)) {
      tier = 'excellent';
      if (wasInCheck) flavor = 'escapeCheck';
      else if (moveRecord.captured) flavor = 'goodCapture';
      else flavor = pickPieceFlavor(pType, 'excellent');
    } else if (loss <= 65) {
      tier = 'good';
      if (wasInCheck) flavor = 'escapeCheck';
      else if (moveRecord.captured) flavor = 'goodCapture';
      else flavor = pickPieceFlavor(pType, 'good');
    } else {
      tier = 'inaccuracy';
      flavor = 'inaccuracy';
    }

    const poolSize =
      global.ChessCoachLines && typeof global.ChessCoachLines.getPoolSize === 'function'
        ? global.ChessCoachLines.getPoolSize(flavor)
        : 6;
    const variantSeed = pickFreshSeed(flavor, poolSize);

    return {
      moveIndex,
      color: mover,
      perspective: 'self',
      showBoardBadge: true,
      to: { row: moveRecord.to.row, col: moveRecord.to.col },
      pieceType: pType,
      capturedType: moveRecord.captured ? moveRecord.captured.type : null,
      tier, // 'brilliant' | 'excellent' | 'good' | 'inaccuracy' | 'blunder'
      flavor,
      loss: Math.round(loss),
      playedScore: Math.round(playedScore),
      bestScore: Math.round(bestScore),
      bestMove:
        bestMove && !playedBest
          ? {
              from: { row: bestMove.from.row, col: bestMove.from.col },
              to: { row: bestMove.to.row, col: bestMove.to.col },
              pieceType: bestMove.piece ? bestMove.piece.type : null,
              capturedType: bestMove.captured ? bestMove.captured.type : null,
              promotion: bestMove.promotion || null,
            }
          : null,
      variantSeed,
    };
  }

  const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const PIECE_EN = { k: 'King', q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight', p: 'Pawn' };
  const PIECE_CODE = { k: 'K', q: 'Q', r: 'R', b: 'B', n: 'N', p: 'P' };

  function sqName(row, col) {
    return `${FILES[col] || '?'}${8 - row}`;
  }

  function formatMoveCompact(m) {
    if (!m || !m.from || !m.to) return '';
    if (m.isCastle === 'K') return 'O-O';
    if (m.isCastle === 'Q') return 'O-O-O';
    const pType = (m.piece && m.piece.type) || m.pieceType || 'p';
    const pLabel = PIECE_EN[pType] || 'Piece';
    const capType = (m.captured && m.captured.type) || m.capturedType || null;
    const from = sqName(m.from.row, m.from.col);
    const to = sqName(m.to.row, m.to.col);
    let out = `${pLabel} ${from} -> ${to}`;
    if (capType) out += ` (captures ${PIECE_EN[capType] || capType})`;
    if (m.promotion) out += ` (promotes to ${PIECE_EN[m.promotion] || m.promotion})`;
    if (m.givesCheckmate) out += ' #checkmate';
    else if (m.givesCheck) out += ' +check';
    return out;
  }

  function describeBoardPieces(engine) {
    const white = [];
    const black = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = engine.getPiece(r, c);
        if (!p) continue;
        const token = `${PIECE_CODE[p.type] || '?'}${sqName(r, c)}`;
        if (p.color === 'w') white.push(token);
        else black.push(token);
      }
    }
    return `White: ${white.join(', ')} | Black: ${black.join(', ')}`;
  }

  function computeMaterialSummary(engine) {
    const vals = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    let w = 0;
    let b = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = engine.getPiece(r, c);
        if (!p) continue;
        if (p.color === 'w') w += vals[p.type] || 0;
        else b += vals[p.type] || 0;
      }
    }
    const diff = w - b;
    if (diff === 0) return `Material equal (White ${w} vs Black ${b})`;
    return diff > 0
      ? `White ahead by +${diff} points (White ${w} vs Black ${b})`
      : `Black ahead by +${-diff} points (White ${w} vs Black ${b})`;
  }

  function findPinnedPieces(engine) {
    const pins = [];
    const colors = ['w', 'b'];
    const clone = engine.clone();
    for (const color of colors) {
      if (clone.isInCheck(color)) continue;
      let kingPos = null;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = clone.board[r][c];
          if (p && p.color === color && p.type === 'k') {
            kingPos = { row: r, col: c };
            break;
          }
        }
        if (kingPos) break;
      }
      if (!kingPos) continue;

      const sideName = color === 'w' ? 'White' : 'Black';
      const oppName = color === 'w' ? 'Black' : 'White';
      const oppColor = color === 'w' ? 'b' : 'w';
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = clone.board[r][c];
          if (!p || p.color !== color || p.type === 'k') continue;
          const dr = r - kingPos.row;
          const dc = c - kingPos.col;
          const aligned = dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc);
          if (!aligned) continue;

          // Temporarily lift piece to see if the King becomes exposed to an enemy slider
          clone.board[r][c] = null;
          const exposed = clone.isInCheck(color);
          clone.board[r][c] = p;
          if (!exposed) continue;

          // Trace ray beyond (r, c) to find the exact pinning enemy slider
          const stepR = dr === 0 ? 0 : dr > 0 ? 1 : -1;
          const stepC = dc === 0 ? 0 : dc > 0 ? 1 : -1;
          let pr = r + stepR;
          let pc = c + stepC;
          let pinnerDesc = `${oppName} slider`;
          while (pr >= 0 && pr < 8 && pc >= 0 && pc < 8) {
            const q = clone.board[pr][pc];
            if (q) {
              if (q.color === oppColor) {
                pinnerDesc = `${oppName} ${PIECE_EN[q.type]} on ${sqName(pr, pc)}`;
              }
              break;
            }
            pr += stepR;
            pc += stepC;
          }
          pins.push(
            `${sideName} ${PIECE_EN[p.type]} on ${sqName(r, c)} is absolutely pinned to ${sideName} King on ${sqName(kingPos.row, kingPos.col)} by ${pinnerDesc}`
          );
          if (pins.length >= 4) return pins;
        }
      }
    }
    return pins;
  }

  function findHangingPieces(engine) {
    const hanging = [];
    const clone = engine.clone();
    const colors = ['w', 'b'];
    for (const color of colors) {
      const opp = color === 'w' ? 'b' : 'w';
      const sideName = color === 'w' ? 'White' : 'Black';
      const oppName = opp === 'w' ? 'White' : 'Black';
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = clone.board[r][c];
          if (!p || p.color !== color || p.type === 'k') continue;
          const attacked = clone.isSquareAttacked(r, c, opp);
          if (!attacked) continue;
          const defended = clone.isSquareAttacked(r, c, color);
          if (!defended) {
            hanging.push(`${sideName} ${PIECE_EN[p.type]} on ${sqName(r, c)} is undefended and attacked by ${oppName}`);
            if (hanging.length >= 6) return hanging;
          }
        }
      }
    }
    return hanging;
  }

  function findTopMovesFast(engine, limit) {
    if (!engine || !global.ChessAI) return [];
    const clone = engine.clone();
    const moves = clone.getAllLegalMoves(clone.turn);
    if (moves.length === 0) return [];
    const mover = clone.turn;

    moves.sort((a, b) => {
      const sa = (a.captured ? PIECE_VAL[a.captured.type] * 10 - PIECE_VAL[a.piece.type] : 0) + (a.promotion ? 800 : 0);
      const sb = (b.captured ? PIECE_VAL[b.captured.type] * 10 - PIECE_VAL[b.piece.type] : 0) + (b.promotion ? 800 : 0);
      return sb - sa;
    });

    const scored = [];
    const deadline = Date.now() + 200;
    for (let i = 0; i < moves.length; i++) {
      if (i > 12 && Date.now() > deadline) break;
      const m = moves[i];
      const undo = clone.makeSearchMove(m);
      const sc = quickEvalAfterMove(clone, mover, 1);
      clone.unmakeSearchMove(m, undo);
      scored.push({ move: m, score: sc });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit || 3).map((item) => {
      const pawns = (item.score / 100).toFixed(1);
      const scoreTag =
        item.score >= 90000
          ? 'mate threat'
          : item.score <= -90000
            ? 'allows mate'
            : `eval ${item.score >= 0 ? '+' : ''}${pawns}`;
      return `${formatMoveCompact(item.move)} [${scoreTag}]`;
    });
  }

  function buildLLMContext(engine, options) {
    if (!engine) return {};
    const opts = options || {};
    const status = engine.getGameStatus();
    const recent = (engine.history || []).slice(-10).map((m, idx, arr) => {
      const ply = engine.history.length - arr.length + idx + 1;
      const num = Math.ceil(ply / 2);
      const prefix = m.color === 'w' ? `${num}.` : `${num}...`;
      return `${prefix} ${formatMoveCompact(m)}`;
    });

    const ctx = {
      fen: typeof engine.toFEN === 'function' ? engine.toFEN() : '',
      turn: engine.turn,
      moveNumber: engine.fullMoveNumber || 1,
      inCheck: engine.isInCheck(engine.turn),
      gameMode: opts.gameMode || 'pvp',
      mySide: opts.mySide || null,
      perspective: opts.perspective || 'self',
      gameStatus: status.isOver ? `${status.status}${status.winner ? ` (winner: ${status.winner === 'w' ? 'White' : 'Black'})` : ''}` : 'ongoing',
      materialSummary: computeMaterialSummary(engine),
      pieces: describeBoardPieces(engine),
      recentMoves: recent,
      hangingPieces: findHangingPieces(engine),
      pinnedPieces: findPinnedPieces(engine),
      topMoves: status.isOver ? [] : findTopMovesFast(engine, 3),
    };

    if (opts.evalResult && opts.lastMoveRecord) {
      const ev = opts.evalResult;
      const rec = opts.lastMoveRecord;
      ctx.lastMove = {
        notation: formatMoveCompact(rec),
        side: rec.color,
        tier: ev.tier,
        flavor: ev.flavor,
        centipawnLoss: ev.loss || 0,
        betterAlternative: ev.bestMove ? formatMoveCompact(ev.bestMove) : '',
        evalNote:
          ev.loss >= 260
            ? 'major tactical mistake'
            : ev.loss >= 110
              ? 'slight inaccuracy'
              : 'solid or strong move',
      };
    }

    if (opts.hintMove) {
      ctx.hintMove = {
        notation: formatMoveCompact(opts.hintMove),
        reason: opts.hintReason || '',
      };
    }

    return ctx;
  }

  /**
   * 教学对战模式：评估当前选中棋子的每一个合法落点，分类为：
   * - 'danger'（🔴 ⚠️ 危险格：走过去会被白吃、严重亏子，或放任对手一步绝杀）
   * - 'good'  （🟢 ⭐ 好走法：安全且占优/安全吃子/易位/安全将军/升变）
   * - 'neutral'（⚪ 普通安全格）
   */
  function classifyTargetsForSquare(engine, legalTargets) {
    const result = new Map();
    if (!engine || !Array.isArray(legalTargets) || legalTargets.length === 0 || !global.ChessAI) {
      return result;
    }

    const mover = engine.turn;
    const sign = mover === 'w' ? 1 : -1;
    const clone = engine.clone();
    const baselineScore = global.ChessAI.evaluateBoard(clone) * sign;

    // 去重（兵升变到同一格有 4 种选子，优先以升后评估）
    const uniqueMoves = new Map();
    for (let i = 0; i < legalTargets.length; i++) {
      const m = legalTargets[i];
      const key = `${m.to.row},${m.to.col}`;
      const existing = uniqueMoves.get(key);
      if (!existing || m.promotion === 'q') {
        uniqueMoves.set(key, m);
      }
    }

    const analyzed = [];

    for (const [key, m] of uniqueMoves.entries()) {
      const undo = clone.makeSearchMove(m);
      const oppMoves = clone.getAllLegalMoves(clone.turn);
      const givesCheck = clone.isInCheck(clone.turn);

      // 0. 一步绝杀对手：无条件顶级好走法
      if (oppMoves.length === 0 && givesCheck) {
        clone.unmakeSearchMove(m, undo);
        analyzed.push({
          key,
          move: m,
          level: 'good',
          reason: 'checkmate',
          score: 99000,
          isDanger: false,
          minSwing: 99000,
          givesCheck: true,
        });
        continue;
      }

      const movedType = m.promotion || m.piece.type;
      const movedVal = PIECE_VAL[movedType] || 100;
      const capturedVal = m.captured ? PIECE_VAL[m.captured.type] || 0 : 0;

      let allowsMateIn1 = false;
      let minSwing = capturedVal;
      const deadline = Date.now() + 35;

      // 1. 扫描对手针对落点的吃子反击 & 一步绝杀威胁
      for (let i = 0; i < oppMoves.length; i++) {
        if (i > 18 && Date.now() > deadline) break;
        const om = oppMoves[i];
        const hitsDest = om.to.row === m.to.row && om.to.col === m.to.col;

        const uOpp = clone.makeSearchMove(om);
        const moverInCheck = clone.isInCheck(mover);
        let myReplies = null;

        if (moverInCheck) {
          myReplies = clone.getAllLegalMoves(mover);
          if (myReplies.length === 0) {
            allowsMateIn1 = true;
          }
        }

        if (hitsDest) {
          if (!myReplies) myReplies = clone.getAllLegalMoves(mover);
          let canRecapture = false;
          for (let j = 0; j < myReplies.length; j++) {
            if (myReplies[j].to.row === m.to.row && myReplies[j].to.col === m.to.col) {
              canRecapture = true;
              break;
            }
          }
          const attackerVal = PIECE_VAL[om.piece.type] || 100;
          let swing;
          if (!canRecapture) {
            // 白送！我方无法回吃
            swing = capturedVal - movedVal;
          } else if (attackerVal < movedVal) {
            // 我方能回吃，但对方用更便宜的棋子换掉我方大子（亏子）
            swing = capturedVal - movedVal + attackerVal;
          } else {
            // 等价或有利互换
            swing = capturedVal;
          }
          if (swing < minSwing) minSwing = swing;
        }

        clone.unmakeSearchMove(om, uOpp);
        if (allowsMateIn1) break;
      }

      const boardScore = global.ChessAI.evaluateBoard(clone) * sign;
      const effectiveScore = minSwing < 0 ? boardScore + minSwing : boardScore;
      const isDanger = allowsMateIn1 || minSwing <= -90;

      clone.unmakeSearchMove(m, undo);

      analyzed.push({
        key,
        move: m,
        level: isDanger ? 'danger' : 'neutral',
        reason: allowsMateIn1 ? 'mate' : minSwing <= -90 ? 'hanging' : 'safe',
        score: effectiveScore,
        isDanger,
        minSwing,
        givesCheck,
      });
    }

    // 2. 在所有安全走法中标出「好走法（绿格）」
    let bestSafeScore = -Infinity;
    for (let i = 0; i < analyzed.length; i++) {
      if (!analyzed[i].isDanger && analyzed[i].score > bestSafeScore) {
        bestSafeScore = analyzed[i].score;
      }
    }

    for (let i = 0; i < analyzed.length; i++) {
      const item = analyzed[i];
      if (!item.isDanger && item.level !== 'good') {
        const m = item.move;
        const isTacticalGood =
          item.minSwing >= 80 ||
          Boolean(m.isCastle) ||
          Boolean(m.promotion) ||
          item.givesCheck;
        const isTopPositional =
          bestSafeScore > -Infinity &&
          item.score >= bestSafeScore - 22 &&
          item.score >= baselineScore - 40;
        if (isTacticalGood || isTopPositional) {
          item.level = 'good';
          item.reason = isTacticalGood ? 'tactical' : 'best';
        }
      }
      result.set(item.key, {
        level: item.level, // 'good' | 'danger' | 'neutral'
        reason: item.reason,
      });
    }

    return result;
  }

  const COORD_FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

  function parseSquareCoord(str) {
    if (typeof str !== 'string' || str.length !== 2) return null;
    const col = COORD_FILES.indexOf(str[0].toLowerCase());
    const rank = parseInt(str[1], 10);
    if (col < 0 || Number.isNaN(rank) || rank < 1 || rank > 8) return null;
    return { row: 8 - rank, col };
  }

  function sameCoord(a, b) {
    return Boolean(a && b && a.row === b.row && a.col === b.col);
  }

  /**
   * Extracts validated board arrows & danger/focus square highlights from an AI Coach reply.
   * Cross-checked against real legal moves and board state so bogus coordinates are never drawn.
   */
  function extractBoardVisualsFromReply(engine, replyText, options) {
    const arrows = [];
    const squares = [];
    if (!engine || typeof replyText !== 'string' || !replyText.trim()) {
      return { arrows, squares };
    }

    const opts = options || {};
    const text = replyText;
    const legalNow = engine.getAllLegalMoves(engine.turn);
    const candidateMoves = Array.isArray(opts.candidateMoves) ? opts.candidateMoves : [];
    const seenArrows = new Set();
    const seenSquares = new Set();

    function pushArrow(from, to, tone) {
      if (!from || !to || sameCoord(from, to) || arrows.length >= 2) return;
      const key = `${from.row},${from.col}-${to.row},${to.col}`;
      if (seenArrows.has(key)) return;
      seenArrows.add(key);
      arrows.push({ from, to, tone: tone || 'good' });
    }

    function pushSquare(sq, tone) {
      if (!sq || squares.length >= 3) return;
      const key = `${sq.row},${sq.col}`;
      if (seenSquares.has(key)) return;
      seenSquares.add(key);
      squares.push({ row: sq.row, col: sq.col, tone: tone || 'focus' });
    }

    // 1. Explicit castling mentions (O-O / O-O-O)
    if (/\bO-O-O\b|0-0-0/i.test(text)) {
      const m = legalNow.find((x) => x.isCastle === 'Q');
      if (m) pushArrow(m.from, m.to, 'good');
    } else if (/\bO-O\b|0-0/i.test(text)) {
      const m = legalNow.find((x) => x.isCastle === 'K');
      if (m) pushArrow(m.from, m.to, 'good');
    }

    // 2. Explicit coordinate pairs: e2 -> e4, e2→e4, e2-e4, e2 to e4, e2到e4, e2からe4
    const pairRe = /\b([a-h][1-8])\s*(?:->|→|—|-|to|到|から|vers|nach|a)\s*([a-h][1-8])\b/gi;
    let mPair;
    while ((mPair = pairRe.exec(text)) !== null) {
      const from = parseSquareCoord(mPair[1]);
      const to = parseSquareCoord(mPair[2]);
      if (!from || !to) continue;
      const isLegal = legalNow.some((m) => sameCoord(m.from, from) && sameCoord(m.to, to));
      const pieceAtFrom = engine.getPiece(from.row, from.col);
      if (isLegal) {
        pushArrow(from, to, 'good');
      } else if (pieceAtFrom) {
        // Opponent threat arrow (e.g. opponent Rook/Queen attacking our square)
        const tone = pieceAtFrom.color !== engine.turn ? 'danger' : 'good';
        pushArrow(from, to, tone);
      }
    }

    // 3. Collect single mentioned squares (e.g. Nf3, 马 f3, c3, f7)
    const mentionedSquares = [];
    const singleRe = /(?<![a-z0-9])(?:([KQRBN])x?)?([a-h][1-8])(?![a-z0-9])/gi;
    let mSq;
    while ((mSq = singleRe.exec(text)) !== null) {
      const pieceLetter = mSq[1] ? mSq[1].toLowerCase() : null;
      const coord = parseSquareCoord(mSq[2]);
      if (coord) mentionedSquares.push({ coord, pieceLetter });
    }

    const endpointSet = new Set();
    arrows.forEach((a) => {
      endpointSet.add(`${a.from.row},${a.from.col}`);
      endpointSet.add(`${a.to.row},${a.to.col}`);
    });

    // Try matching mentioned destination square to a Stockfish topMove or unique legal move
    for (let i = 0; i < mentionedSquares.length; i++) {
      const { coord, pieceLetter } = mentionedSquares[i];
      const key = `${coord.row},${coord.col}`;
      if (endpointSet.has(key)) continue;

      if (arrows.length < 2) {
        const fromTop = candidateMoves.find(
          (cm) =>
            cm &&
            cm.move &&
            sameCoord(cm.move.to, coord) &&
            (!pieceLetter || cm.move.piece.type === pieceLetter)
        );
        if (fromTop) {
          pushArrow(fromTop.move.from, fromTop.move.to, 'good');
          endpointSet.add(`${fromTop.move.from.row},${fromTop.move.from.col}`);
          endpointSet.add(key);
          continue;
        }
        if (pieceLetter) {
          const matchingLegal = legalNow.filter(
            (lm) => lm.piece.type === pieceLetter && sameCoord(lm.to, coord)
          );
          if (matchingLegal.length === 1) {
            pushArrow(matchingLegal[0].from, matchingLegal[0].to, 'good');
            endpointSet.add(`${matchingLegal[0].from.row},${matchingLegal[0].from.col}`);
            endpointSet.add(key);
            continue;
          }
        }
      }

      // Otherwise highlight as a danger or focus square
      const occ = engine.getPiece(coord.row, coord.col);
      const dangerKeywords = /危险|被吃|悬空|牵制|将军|威胁|盯|hang|pin|danger|threat|check|attack|危険|狙/i;
      const tone = occ && dangerKeywords.test(text) ? 'danger' : 'focus';
      pushSquare(coord, tone);
    }

    return { arrows, squares };
  }

  function moveToSAN(beforeEngine, rec) {
    if (!rec) return '';
    let san = '';
    if (rec.isCastle === 'K') {
      san = 'O-O';
    } else if (rec.isCastle === 'Q') {
      san = 'O-O-O';
    } else {
      const toStr = COORD_FILES[rec.to.col] + String(8 - rec.to.row);
      const fromFile = COORD_FILES[rec.from.col];
      const fromRank = String(8 - rec.from.row);
      const pType = rec.piece.type;
      if (pType === 'p') {
        if (rec.captured) san += `${fromFile}x`;
        san += toStr;
      } else {
        san += pType.toUpperCase();
        if (beforeEngine) {
          const peers = beforeEngine
            .getAllLegalMoves(rec.color)
            .filter(
              (m) =>
                m.piece.type === pType &&
                m.to.row === rec.to.row &&
                m.to.col === rec.to.col &&
                (m.from.row !== rec.from.row || m.from.col !== rec.from.col)
            );
          if (peers.length > 0) {
            const sameFile = peers.some((m) => m.from.col === rec.from.col);
            const sameRank = peers.some((m) => m.from.row === rec.from.row);
            if (!sameFile) san += fromFile;
            else if (!sameRank) san += fromRank;
            else san += fromFile + fromRank;
          }
        }
        if (rec.captured) san += 'x';
        san += toStr;
      }
      if (rec.promotion) san += `=${rec.promotion.toUpperCase()}`;
    }
    if (rec.givesCheckmate) san += '#';
    else if (rec.givesCheck) san += '+';
    return san;
  }

  function exportPGN(engine, meta) {
    if (!engine) return '';
    const info = meta || {};
    const status = engine.getGameStatus();
    let result = '*';
    if (status.isOver) {
      if (status.winner === 'w') result = '1-0';
      else if (status.winner === 'b') result = '0-1';
      else result = '1/2-1/2';
    }
    const now = new Date();
    const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
    const cleanTag = (v, fb) => String(v || fb).replace(/["\r\n]+/g, ' ').trim();
    const EngineCtor = global.ChessEngine || (typeof require === 'function' ? require('./engine.js') : null);
    const startFen = engine.initialFen || (EngineCtor ? EngineCtor.INITIAL_FEN : '');
    const isCustomStart = Boolean(startFen && EngineCtor && startFen !== EngineCtor.INITIAL_FEN);
    const headers = [
      `[Event "${cleanTag(info.event, 'Family Chess')}"]`,
      `[Site "https://chess.iduqian.com"]`,
      `[Date "${dateStr}"]`,
      `[White "${cleanTag(info.white, 'White')}"]`,
      `[Black "${cleanTag(info.black, 'Black')}"]`,
      `[Result "${result}"]`,
    ];
    if (isCustomStart) {
      headers.push(`[SetUp "1"]`);
      headers.push(`[FEN "${cleanTag(startFen, EngineCtor.INITIAL_FEN)}"]`);
    }

    const replay = new EngineCtor(startFen);
    const tokens = [];
    const hist = Array.isArray(engine.history) ? engine.history : [];
    for (let i = 0; i < hist.length; i++) {
      const rec = hist[i];
      const moveNum = replay.fullMoveNumber;
      const side = replay.turn;
      const san = moveToSAN(replay, rec);
      if (side === 'w') tokens.push(`${moveNum}. ${san}`);
      else if (i === 0) tokens.push(`${moveNum}... ${san}`);
      else tokens.push(san);
      replay.makeMove(rec.from.row, rec.from.col, rec.to.row, rec.to.col, rec.promotion || null);
    }
    tokens.push(result);
    return `${headers.join('\n')}\n\n${tokens.join(' ')}\n`;
  }

  function getEloRankKey(rawElo) {
    const elo = Number(rawElo) || 800;
    if (elo < 800) return 'eloTierNovice';
    if (elo < 1200) return 'eloTierEasy';
    if (elo < 1500) return 'eloTierClub';
    if (elo < 1900) return 'eloTierAdvanced';
    if (elo < 2500) return 'eloTierMaster';
    return 'eloTierGrandmaster';
  }

  function quickTacticalScoreForElo(sim, AIEngine, mover, checkOppMate) {
    const sign = mover === 'w' ? 1 : -1;
    const opp = mover === 'w' ? 'b' : 'w';
    const oppInCheck = sim.isInCheck(opp);
    if (oppInCheck) {
      const oppLegal = sim.getAllLegalMoves(opp);
      if (oppLegal.length === 0) return 9000; // Delivered checkmate!
    }

    let score = AIEngine.evaluateBoard(sim) * sign;

    // Fast hanging-piece / worst-capture penalty (O(64), microseconds!)
    let worstHang = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = sim.board[r][c];
        if (!p || p.color !== mover || p.type === 'k') continue;
        if (!sim.isSquareAttacked(r, c, opp)) continue;
        const val = PIECE_VAL[p.type] || 100;
        const defended = sim.isSquareAttacked(r, c, mover);
        const risk = defended ? Math.max(0, val - 260) * 0.55 : val * 0.88;
        if (risk > worstHang) worstHang = risk;
      }
    }
    score -= worstHang;

    // Optionally check if opponent now has immediate Mate-in-1 (catches Fool's/Scholar's blunders!)
    if (checkOppMate) {
      const oppMoves = sim.getAllLegalMoves(opp);
      if (oppMoves.length === 0) {
        return oppInCheck ? 9000 : 0; // Checkmate or stalemate
      }
      for (let i = 0; i < oppMoves.length; i++) {
        const om = oppMoves[i];
        const u = sim.makeSearchMove(om);
        let mates = false;
        if (sim.isInCheck(mover) && sim.getAllLegalMoves(mover).length === 0) {
          mates = true;
        }
        sim.unmakeSearchMove(om, u);
        if (mates) return -9000;
      }
    }

    return score;
  }

  function estimateGameElo(input, options) {
    const EngineCtor = global.ChessEngine || (typeof require === 'function' ? require('./engine.js') : null);
    const AIEngine = global.ChessAI || (typeof require === 'function' ? require('./ai.js') : null);
    if (!EngineCtor || !AIEngine || !input) return null;

    const opts = options || {};
    let startFen = EngineCtor.INITIAL_FEN;
    let rawMoves = [];
    let winner = opts.winner || null;
    let endedByMate = false;

    if (typeof input.toFEN === 'function' && Array.isArray(input.history)) {
      startFen = input.initialFen || EngineCtor.INITIAL_FEN;
      rawMoves = input.history.map((m) => ({
        fr: m.from.row,
        fc: m.from.col,
        tr: m.to.row,
        tc: m.to.col,
        p: m.promotion || null,
      }));
      const st = input.getGameStatus();
      if (st.isOver) {
        winner = st.winner || null;
        endedByMate = st.status === 'checkmate';
      }
    } else if (typeof input === 'object') {
      startFen = input.initialFen || EngineCtor.INITIAL_FEN;
      rawMoves = Array.isArray(input.moves) ? input.moves : [];
      if (!winner && input.result === '1-0') winner = 'w';
      else if (!winner && input.result === '0-1') winner = 'b';
    }

    if (rawMoves.length === 0) {
      return { white: null, black: null, plies: 0 };
    }

    const sim = new EngineCtor(startFen);
    const plyLog = [];
    const evalAfterPly = [];
    const initialEvalW = AIEngine.evaluateBoard(sim);

    const maxPlies = Math.min(rawMoves.length, 100);
    for (let ply = 0; ply < maxPlies; ply++) {
      const rm = rawMoves[ply];
      const mover = sim.turn;
      const legal = sim.getAllLegalMoves(mover);
      const fr = rm.fr !== undefined ? rm.fr : rm.from && rm.from.row;
      const fc = rm.fc !== undefined ? rm.fc : rm.from && rm.from.col;
      const tr = rm.tr !== undefined ? rm.tr : rm.to && rm.to.row;
      const tc = rm.tc !== undefined ? rm.tc : rm.to && rm.to.col;
      const promo = rm.p || rm.promotion || null;

      const played = legal.find(
        (m) =>
          m.from.row === fr &&
          m.from.col === fc &&
          m.to.row === tr &&
          m.to.col === tc &&
          (!m.promotion || m.promotion === (promo || 'q'))
      );
      if (!played) break;

      let cpl = 0;
      let playedScore = 0;
      let bestScore = 0;
      if (legal.length > 1) {
        // Evaluate actual played move (including immediate mate-in-1 danger check)
        const uPlayed = sim.makeSearchMove(played);
        playedScore = quickTacticalScoreForElo(sim, AIEngine, mover, true);
        sim.unmakeSearchMove(played, uPlayed);

        // Sort top candidate moves for fast best-move benchmark
        const cands = legal.slice().sort((a, b) => {
          const sa =
            (a.captured ? (PIECE_VAL[a.captured.type] || 100) * 6 - (PIECE_VAL[a.piece.type] || 100) : 0) +
            (a.promotion ? 800 : 0) +
            (a.isCastle ? 120 : 0);
          const sb =
            (b.captured ? (PIECE_VAL[b.captured.type] || 100) * 6 - (PIECE_VAL[b.piece.type] || 100) : 0) +
            (b.promotion ? 800 : 0) +
            (b.isCastle ? 120 : 0);
          return sb - sa;
        });

        bestScore = playedScore;
        const limit = Math.min(cands.length, 14);
        for (let i = 0; i < limit; i++) {
          const cand = cands[i];
          if (cand === played) continue;
          const u = sim.makeSearchMove(cand);
          const sc = quickTacticalScoreForElo(sim, AIEngine, mover, i < 3);
          sim.unmakeSearchMove(cand, u);
          if (sc > bestScore) bestScore = sc;
        }

        if (playedScore >= 8000) {
          cpl = 0;
        } else if (playedScore <= -8000 && bestScore > -8000) {
          cpl = 360;
        } else if (bestScore >= 8000 && playedScore < 8000) {
          cpl = 240;
        } else {
          const cBest = Math.max(-1200, Math.min(1200, bestScore));
          const cPlayed = Math.max(-1200, Math.min(1200, playedScore));
          cpl = Math.min(450, Math.max(0, cBest - cPlayed));
        }
      }

      const rec = sim.applyLegalMove(played);
      const stAfter = sim.getGameStatus();
      const postEvalW =
        stAfter.status === 'checkmate'
          ? stAfter.winner === 'w'
            ? 9000
            : -9000
          : AIEngine.evaluateBoard(sim);
      evalAfterPly.push(postEvalW);
      plyLog.push({
        ply,
        mover,
        cpl,
        givesCheck: Boolean(rec && rec.givesCheck),
        wasForced: legal.length <= 1,
      });
    }

    const endSt = sim.getGameStatus();
    if (endSt.isOver) {
      if (!winner && endSt.winner) winner = endSt.winner;
      if (endSt.status === 'checkmate') endedByMate = true;
    }

    // Hindsight tactical sacrifice & mating-net pass:
    // Rewards genuine tactical sacrifices (e.g. Opera Game Qb8+, Legal's Mate Nxe5, Immortal Game)
    // instead of penalizing them as 1-ply hanging pieces!
    const totalPlies = plyLog.length;
    const stats = {
      w: { sumCpl: 0, count: 0, blunders: 0, mistakes: 0 },
      b: { sumCpl: 0, count: 0, blunders: 0, mistakes: 0 },
    };

    for (let i = 0; i < totalPlies; i++) {
      const entry = plyLog[i];
      let cpl = entry.cpl;
      const sign = entry.mover === 'w' ? 1 : -1;
      const prevEvalMover = (i === 0 ? initialEvalW : evalAfterPly[i - 1]) * sign;

      if (cpl > 40 && !entry.wasForced) {
        // 1. Part of a winning checkmate combination (within final 6 plies, or final 10 plies with check)
        if (
          endedByMate &&
          winner === entry.mover &&
          (totalPlies - 1 - i <= 6 || (entry.givesCheck && totalPlies - 1 - i <= 10))
        ) {
          cpl = 0;
        } else {
          // 2. Tactical sacrifice that recovers material / gains advantage 2–4 plies later
          let recovered = false;
          for (let j = i + 2; j <= Math.min(totalPlies - 1, i + 4); j += 2) {
            if (evalAfterPly[j] * sign >= prevEvalMover - 35) {
              recovered = true;
              break;
            }
          }
          if (recovered) {
            cpl = Math.round(cpl * (entry.givesCheck ? 0.12 : 0.28));
          }
        }
      }

      // If this non-forced move walked into an imminent checkmate loss, reflect tactical danger
      if (!entry.wasForced && endedByMate && winner && winner !== entry.mover && totalPlies - 1 - i <= 5) {
        cpl = Math.max(cpl, 145);
      }

      const bucket = stats[entry.mover];
      bucket.sumCpl += cpl;
      bucket.count++;
      if (cpl >= 160) bucket.blunders++;
      else if (cpl >= 70) bucket.mistakes++;
    }

    const buildSide = (side) => {
      const s = stats[side];
      if (s.count === 0) return null;
      const acpl = s.sumCpl / s.count;
      const accuracy = Math.round(Math.max(12, Math.min(99, 103.1668 * Math.exp(-0.0044 * acpl) - 3.1668)));

      let elo = 420 + 2360 * Math.exp(-0.0115 * acpl);
      if (winner === side) {
        elo += endedByMate ? 180 : 110;
      } else if (winner && winner !== side) {
        elo -= endedByMate ? 180 : 110;
      }

      // Short-game confidence dampening so 2-4 move games stay grounded while full games reach true range
      const conf = Math.min(1, s.count / 12);
      const weight = 0.25 + 0.75 * conf;
      const prior = winner === side ? 1380 : winner && winner !== side ? 650 : 1120;
      elo = elo * weight + prior * (1 - weight);

      // Gentle bot Elo anchor when playing against a known Elo AI/Teaching Bot
      if (opts.botSide === side && Number.isFinite(Number(opts.botElo))) {
        const bElo = Math.max(400, Math.min(3000, Number(opts.botElo)));
        elo = elo * 0.65 + bElo * 0.35;
      }

      const rounded = Math.max(400, Math.min(2800, Math.round(elo / 10) * 10));
      return {
        elo: rounded,
        accuracy,
        acpl: Math.round(acpl),
        moves: s.count,
        blunders: s.blunders,
        tierKey: getEloRankKey(rounded),
      };
    };

    return {
      white: buildSide('w'),
      black: buildSide('b'),
      plies: stats.w.count + stats.b.count,
    };
  }

  const ChessCoach = {
    evaluateMove,
    pickFreshSeed,
    classifyTargetsForSquare,
    buildLLMContext,
    extractBoardVisualsFromReply,
    exportPGN,
    estimateGameElo,
    getEloRankKey,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ChessCoach;
  } else {
    global.ChessCoach = ChessCoach;
  }
})(typeof window !== 'undefined' ? window : globalThis);
