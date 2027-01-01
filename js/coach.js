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
    const playedScore = quickEvalAfterMove(afterClone, mover, 1);

    // 2. Evaluate best alternative before this move
    const { bestMove, bestScore } = findBestMoveFast(before);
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
      variantSeed,
    };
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

  const ChessCoach = {
    evaluateMove,
    pickFreshSeed,
    classifyTargetsForSquare,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ChessCoach;
  } else {
    global.ChessCoach = ChessCoach;
  }
})(typeof window !== 'undefined' ? window : globalThis);
