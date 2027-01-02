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

// 7. Game-end & record Elo performance estimation (v2 Win%-Loss + Opponent Anchoring + SF19 pipeline)
{
  const ChessPGNLibrary = require('../js/pgn_library.js');

  assert.equal(ChessCoach.ELO_MODEL_VERSION, 2);
  assert.equal(typeof ChessStockfish.evaluateGamePositions, 'function');

  // Very short unfinished game (1. e4 e5): must NOT hallucinate an Elo rating
  const liveShort = new global.ChessEngine();
  liveShort.makeMove(6, 4, 4, 4);
  liveShort.makeMove(1, 4, 3, 4);
  const shortElo = ChessCoach.estimateGameElo(liveShort);
  assert.equal(shortElo.version, 2);
  assert.equal(shortElo.needsMoreMoves, true);
  assert.equal(shortElo.white, null);
  assert.equal(shortElo.black, null);
  assert.equal(shortElo.plies, 2);

  // Fool's Mate: White blunders mate-in-1 -> low Elo; Black mates -> realistically capped (not 2000 Master!)
  const fools = ChessPGNLibrary.parsePGN('1. f3 e5 2. g4 Qh4# 0-1');
  const foolsElo = ChessCoach.estimateGameElo(fools);
  assert.equal(foolsElo.needsMoreMoves, false);
  assert.ok(foolsElo.white && foolsElo.black);
  assert.ok(foolsElo.white.elo <= 600, `White Fool's Mate Elo too high: ${foolsElo.white.elo}`);
  assert.ok(foolsElo.black.elo <= 1400, `Black Fool's Mate Elo over-inflated: ${foolsElo.black.elo}`);
  assert.ok(
    foolsElo.black.elo - foolsElo.white.elo >= 600,
    `Expected Black >> White in Fool's Mate, got W=${foolsElo.white.elo} B=${foolsElo.black.elo}`
  );

  // Scholar's Mate: realistic short-game cap for White & low Elo for Black
  const scholars = ChessPGNLibrary.parsePGN(ChessPGNLibrary.CLASSIC_GAMES.find((g) => g.id === 'c01_scholars_mate').pgn);
  const scholarsElo = ChessCoach.estimateGameElo(scholars);
  assert.ok(scholarsElo.white.elo <= 1550, `White Scholar's Mate over-inflated: ${scholarsElo.white.elo}`);
  assert.ok(scholarsElo.black.elo <= 650, `Black Scholar's Mate too high: ${scholarsElo.black.elo}`);

  // Paul Morphy Opera Game (33 plies): Morphy rates master-level and far ahead of Duke
  const opera = ChessPGNLibrary.parsePGN(ChessPGNLibrary.CLASSIC_GAMES.find((g) => g.id === 'c07_opera_game').pgn);
  const t0 = performance.now();
  const operaElo = ChessCoach.estimateGameElo(opera);
  const dt = performance.now() - t0;
  assert.ok(dt < 450, `Opera Game Elo estimation too slow: ${Math.round(dt)}ms`);
  assert.ok(
    operaElo.white.elo - operaElo.black.elo >= 500,
    `Expected Morphy >> Duke, got W=${operaElo.white.elo} B=${operaElo.black.elo}`
  );
  assert.ok(operaElo.white.elo >= 1900 && operaElo.white.elo <= 2800, `Morphy Elo out of range: ${operaElo.white.elo}`);

  // Anderssen's Immortal Game: winner Anderssen rates >= Kieseritzky
  const immortal = ChessPGNLibrary.parsePGN(ChessPGNLibrary.CLASSIC_GAMES.find((g) => g.id === 'c09_immortal_game').pgn);
  const immortalElo = ChessCoach.estimateGameElo(immortal);
  assert.ok(
    immortalElo.white.elo >= immortalElo.black.elo,
    `Expected Anderssen >= Kieseritzky, got W=${immortalElo.white.elo} B=${immortalElo.black.elo}`
  );

  // Opponent-anchored performance rating vs 600 Elo Novice Bot
  const winVs600 = ChessCoach.estimateGameElo(opera, { botSide: 'b', botElo: 600 });
  assert.ok(winVs600.white.elo >= 750 && winVs600.white.elo <= 1120, `Win vs 600 bot Elo unrealistic: ${winVs600.white.elo}`);
  assert.ok(winVs600.black.elo >= 480 && winVs600.black.elo <= 720, `600 bot Elo drifted too far: ${winVs600.black.elo}`);

  const loseVs600 = ChessCoach.estimateGameElo(opera, { botSide: 'w', botElo: 600 });
  assert.ok(loseVs600.black.elo <= 580, `Loss vs 600 bot should stay <= 580, got ${loseVs600.black.elo}`);
  assert.ok(loseVs600.white.elo >= 480 && loseVs600.white.elo <= 720, `600 bot Elo drifted too far: ${loseVs600.white.elo}`);

  // Unified Stockfish 19 timeline scorer (GM clean game vs Beginner blunder game)
  const mkTl = (movesPerSide, winner, endedByMate) => ({
    plies: movesPerSide * 2,
    isOver: Boolean(winner),
    winner,
    endedByMate,
    movesMeta: Array.from({ length: movesPerSide * 2 }, (_, i) => ({
      ply: i,
      mover: i % 2 === 0 ? 'w' : 'b',
      wasForced: false,
      givesCheck: false,
      givesCheckmate: false,
    })),
  });
  const gmTimeline = Array.from({ length: 41 }, (_, i) => i * 8);
  const gmElo = ChessCoach.computeEloFromPositionEvals(gmTimeline, mkTl(20, 'w', false), { source: 'stockfish' });
  assert.equal(gmElo.source, 'stockfish');
  assert.ok(gmElo.white.elo >= 2450 && gmElo.white.accuracy >= 95, `GM Stockfish eval too low: ${JSON.stringify(gmElo.white)}`);

  const begTimeline = [0, -180, 90, -240, 160, -300, 220, -400, 100, -450, 280, -350, 400, -200, 500, -150, 650, 200, 800, 600, 10000];
  const begElo = ChessCoach.computeEloFromPositionEvals(begTimeline, mkTl(10, 'w', true), { source: 'stockfish' });
  assert.equal(begElo.source, 'stockfish');
  assert.ok(begElo.white.elo <= 650 && begElo.black.elo <= 550, `Beginner blunder game rated too high: W=${begElo.white.elo} B=${begElo.black.elo}`);
  assert.ok(begElo.white.blunders >= 5 && begElo.black.blunders >= 5);
}

// 8. AI Coach model pricing, token accumulator & USD cost formatter
{
  const lunaRate = ChessCoach.resolveModelPricing('gpt-6-luna');
  assert.equal(lunaRate.inputPer1M, 0.1);
  assert.equal(lunaRate.outputPer1M, 0.5);
  assert.equal(lunaRate.isFallbackRate, false);

  const astraRate = ChessCoach.resolveModelPricing('gpt-6.3-astra-2026-12');
  assert.equal(astraRate.inputPer1M, 8.0);
  assert.equal(astraRate.cachedInputPer1M, 0.4);
  assert.equal(astraRate.outputPer1M, 40.0);

  // Cached input discount accuracy: 1,000,000 total input (500k uncached @ $8 + 500k cached @ $0.40) + 100k output @ $40
  // = $4.00 + $0.20 + $4.00 = $8.20
  const calc = ChessCoach.calculateCallCostUsd('gpt-6.3-astra', {
    inputTokens: 1000000,
    cachedTokens: 500000,
    outputTokens: 100000,
    totalTokens: 1100000,
  });
  assert.ok(Math.abs(calc.costUsd - 8.2) < 1e-6, `Expected $8.20, got ${calc.costUsd}`);

  // Custom model price override
  const customRate = ChessCoach.resolveModelPricing('my-relay-model', { inputPer1M: 1.5, outputPer1M: 6.0 });
  assert.equal(customRate.inputPer1M, 1.5);
  assert.equal(customRate.outputPer1M, 6.0);
  assert.equal(customRate.isCustomRate, true);

  // Multi-model per-game accumulation (gpt-6-luna + gpt-6.2-sol + whisper-1)
  let acc = ChessCoach.createEmptyAiUsage();
  acc = ChessCoach.recordAiUsageCall(acc, 'gpt-6-luna', { inputTokens: 1000, outputTokens: 200, cachedTokens: 0, totalTokens: 1200 });
  // 1000 * 0.1/1e6 + 200 * 0.5/1e6 = 0.0001 + 0.0001 = $0.0002
  assert.equal(acc.calls, 1);
  assert.equal(acc.totalTokens, 1200);
  assert.ok(Math.abs(acc.costUsd - 0.0002) < 1e-8);
  assert.equal(acc.primaryModel, 'gpt-6-luna');

  acc = ChessCoach.recordAiUsageCall(acc, 'gpt-6.2-sol', { inputTokens: 2000, outputTokens: 500, cachedTokens: 0, totalTokens: 2500 });
  // + 2000 * 2/1e6 + 500 * 10/1e6 = + 0.004 + 0.005 = + $0.009 -> total $0.0092
  assert.equal(acc.calls, 2);
  assert.equal(acc.totalTokens, 3700);
  assert.ok(Math.abs(acc.costUsd - 0.0092) < 1e-8);
  assert.equal(acc.primaryModel, 'gpt-6.2-sol');
  assert.equal(Object.keys(acc.models).length, 2);

  // Whisper duration pricing (30s @ $0.006/min = $0.003)
  acc = ChessCoach.recordAiUsageCall(acc, 'whisper-1', { durationSec: 30 });
  assert.equal(acc.calls, 3);
  assert.ok(Math.abs(acc.costUsd - 0.0122) < 1e-7);

  // USD & unit price formatting
  assert.equal(ChessCoach.formatUsdCost(0), '$0.00');
  assert.equal(ChessCoach.formatUsdCost(0.000042), '$0.00004');
  assert.equal(ChessCoach.formatUsdCost(0.0092), '$0.0092');
  assert.equal(ChessCoach.formatUsdCost(1.486), '$1.49');
  assert.equal(ChessCoach.formatModelUnitPrice('gpt-6-luna'), '$0.10 / $0.50 / 1M');
  assert.equal(ChessCoach.formatModelUnitPrice('whisper-1'), '$0.006/min');

  // DeepSeek V4.1 Flash & V4 Pro pricing + prompt_cache_hit_tokens discount
  const dsFlash = ChessCoach.resolveModelPricing('deepseek-flash');
  assert.equal(dsFlash.inputPer1M, 0.15);
  assert.equal(dsFlash.cachedInputPer1M, 0.003);
  assert.equal(dsFlash.outputPer1M, 0.6);
  const dsPro = ChessCoach.resolveModelPricing('deepseek-v4-pro');
  assert.equal(dsPro.inputPer1M, 0.66);
  assert.equal(dsPro.outputPer1M, 1.98);
  assert.equal(ChessCoach.formatModelUnitPrice('deepseek-flash'), '$0.15 / $0.60 / 1M');
  // 1M input (500k cached @ $0.003 + 500k uncached @ $0.15) + 1M output @ $0.60 = $0.0015 + $0.075 + $0.60 = $0.6765
  const dsCalc = ChessCoach.calculateCallCostUsd('deepseek-flash', {
    inputTokens: 1000000,
    cachedTokens: 500000,
    outputTokens: 1000000,
    totalTokens: 2000000,
  });
  assert.ok(Math.abs(dsCalc.costUsd - 0.6765) < 1e-6, `Expected DeepSeek Flash $0.6765, got ${dsCalc.costUsd}`);
}

console.log('PASS tests/coach.test.js (Stockfish eval, MY-perspective, pins, arrows, PGN, v2 calibrated Elo, AI USD cost)');
