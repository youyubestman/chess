'use strict';

const assert = require('node:assert/strict');

global.ChessEngine = require('../js/engine.js');
global.ChessAI = require('../js/ai.js');
global.ChessCoachLines = require('../js/coach_lines.js');
global.ChessI18n = require('../js/i18n.js');
const ChessCoach = require('../js/coach.js');
const ChessStockfish = require('../js/stockfish_adapter.js');

// 1. Unified Stockfish eval override inside ChessCoach.evaluateMove
{
  const e = new global.ChessEngine();
  const rec = e.makeMove(6, 4, 4, 4); // e2 -> e4
  const evGood = ChessCoach.evaluateMove(e, rec, {
    perspectiveColor: 'w',
    stockfishEval: { beforeBestCp: 35, beforeBestMove: rec, afterPlayedCp: 30 },
  });
  assert.ok(evGood && (evGood.tier === 'excellent' || evGood.tier === 'good'));
  assert.equal(evGood.loss, 5);

  const evBlunder = ChessCoach.evaluateMove(e, rec, {
    perspectiveColor: 'w',
    stockfishEval: { beforeBestCp: 40, beforeBestMove: null, afterPlayedCp: -320 },
  });
  assert.equal(evBlunder.tier, 'blunder');
  assert.equal(evBlunder.loss, 360);
}

// 2. MY-perspective opponent moves
{
  const e = new global.ChessEngine();
  e.makeMove(6, 5, 5, 5); // f3
  e.makeMove(1, 4, 3, 4); // e5
  e.makeMove(6, 6, 4, 6); // g4
  const mate = e.makeMove(0, 3, 4, 7); // Qh4#
  const ev = ChessCoach.evaluateMove(e, mate, { perspectiveColor: 'w' });
  assert.equal(ev.perspective, 'opponent');
  assert.equal(ev.flavor, 'oppCheckmate');
  assert.equal(ev.showBoardBadge, false);
}

// 3. Pin detection & LLM context grounding (c3 pinned pawn)
{
  const e = new global.ChessEngine();
  e.loadFEN('6k1/2B2p1p/p1p2p2/2q1p3/3r3P/P1P2R2/1P2QP2/2K5 w - - 0 1');
  const ctx = ChessCoach.buildLLMContext(e, { gameMode: 'teach', mySide: 'w' });
  assert.ok(
    ctx.pinnedPieces.some((p) => p.includes('c3') && p.includes('c5')),
    'Expected c3 absolute pin by Black Queen on c5'
  );
}

// 4. Board arrow & square highlight extraction from AI coach replies
{
  const e = new global.ChessEngine();
  const vis1 = ChessCoach.extractBoardVisualsFromReply(e, '建议走马 g1 → f3，控制中心！');
  assert.equal(vis1.arrows.length, 1);
  assert.deepEqual(vis1.arrows[0].from, { row: 7, col: 6 });
  assert.deepEqual(vis1.arrows[0].to, { row: 5, col: 5 });

  const vis2 = ChessCoach.extractBoardVisualsFromReply(e, '推荐 Nf3 积极出子，小心 e2 格！');
  assert.equal(vis2.arrows.length, 1);
  assert.deepEqual(vis2.arrows[0].to, { row: 5, col: 5 });
  assert.ok(vis2.squares.some((s) => s.row === 6 && s.col === 4));
}

// 5. Standard PGN export
{
  const e = new global.ChessEngine();
  e.makeMove(6, 4, 4, 4); // 1. e4
  e.makeMove(1, 4, 3, 4); // 1... e5
  e.makeMove(7, 6, 5, 5); // 2. Nf3
  const pgn = ChessCoach.exportPGN(e, { white: 'Dad', black: 'Son' });
  assert.ok(pgn.includes('[White "Dad"]'));
  assert.ok(pgn.includes('1. e4 e5 2. Nf3 *'));
}

// 6. Stockfish 400-3000 Elo profiles & preset mapping
{
  assert.equal(ChessStockfish.clampElo(100), 400);
  assert.equal(ChessStockfish.clampElo(9999), 3000);
  assert.equal(ChessStockfish.eloToPreset(600), 'novice');
  assert.equal(ChessStockfish.eloToPreset(1000), 'easy');
  assert.equal(ChessStockfish.eloToPreset(1600), 'medium');
  assert.equal(ChessStockfish.eloToPreset(2400), 'hard');
  assert.equal(ChessStockfish.eloToPreset(1850), null);
  const low = ChessStockfish.buildEloProfile(850);
  assert.equal(low.limitStrength, false);
  assert.ok(low.lowElo && low.lowElo.targetElo === 850);
  const high = ChessStockfish.buildEloProfile(1850);
  assert.equal(high.limitStrength, true);
  assert.equal(high.elo, 1850);
  assert.equal(high.skill, 20);
}

// 7. Game-end & record Elo performance estimation (calibration + speed)
{
  const ChessPGNLibrary = require('../js/pgn_library.js');

  // Fool's Mate: White blunders mate-in-1 -> low Elo; Black mates -> much higher Elo
  const fools = ChessPGNLibrary.parsePGN('1. f3 e5 2. g4 Qh4# 0-1');
  const foolsElo = ChessCoach.estimateGameElo(fools);
  assert.ok(foolsElo.white && foolsElo.black);
  assert.ok(foolsElo.black.elo - foolsElo.white.elo >= 500, `Expected Black >> White in Fool's Mate, got W=${foolsElo.white.elo} B=${foolsElo.black.elo}`);
  assert.ok(foolsElo.white.elo <= 1100, `White Fool's Mate Elo too high: ${foolsElo.white.elo}`);

  // Paul Morphy Opera Game (33 plies): fast (< 150ms) and Morphy rates clearly higher than opponent
  const opera = ChessPGNLibrary.parsePGN(ChessPGNLibrary.CLASSIC_GAMES.find((g) => g.id === 'c07_opera_game').pgn);
  const t0 = performance.now();
  const operaElo = ChessCoach.estimateGameElo(opera);
  const dt = performance.now() - t0;
  assert.ok(dt < 300, `Opera Game Elo estimation too slow: ${Math.round(dt)}ms`);
  assert.ok(operaElo.white.elo > operaElo.black.elo, `Expected Morphy > Duke, got W=${operaElo.white.elo} B=${operaElo.black.elo}`);
  assert.ok(operaElo.white.elo >= 1400 && operaElo.white.elo <= 2800);
  assert.ok(operaElo.white.accuracy >= 12 && operaElo.white.accuracy <= 99);

  // Live ChessEngine instance also works directly
  const live = new global.ChessEngine();
  live.makeMove(6, 4, 4, 4);
  live.makeMove(1, 4, 3, 4);
  const liveElo = ChessCoach.estimateGameElo(live);
  assert.ok(liveElo.white && liveElo.black && liveElo.plies === 2);
}

console.log('PASS tests/coach.test.js (Stockfish eval, MY-perspective, pins, arrows, PGN, Elo estimator)');
