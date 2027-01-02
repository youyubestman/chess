'use strict';

const assert = require('node:assert/strict');
const ChessEngine = require('../js/engine.js');
const ChessCoach = require('../js/coach.js');
const ChessPGNLibrary = require('../js/pgn_library.js');

const LANGS = ['zh', 'ja', 'en', 'fr', 'de', 'es'];

// 1. Verify all 12 curated classic kids-teaching games parse cleanly and match outcomes
assert.equal(ChessPGNLibrary.CLASSIC_GAMES.length, 12, 'Expected 12 curated classic games');
const seenIds = new Set();

for (const game of ChessPGNLibrary.CLASSIC_GAMES) {
  assert.ok(game.id && !seenIds.has(game.id), `Duplicate or missing classic game id: ${game.id}`);
  seenIds.add(game.id);
  assert.ok(ChessPGNLibrary.CLASSIC_CATEGORIES.includes(game.category), `Invalid category: ${game.category}`);

  for (const field of ['title', 'lesson']) {
    for (const lang of LANGS) {
      const txt = game[field] && game[field][lang];
      assert.ok(typeof txt === 'string' && txt.trim().length >= 4, `Missing ${game.id}.${field}.${lang}`);
    }
  }

  const parsed = ChessPGNLibrary.parsePGN(game.pgn);
  assert.equal(parsed.ok, true, `Classic game ${game.id} failed to parse: ${parsed.error}`);
  assert.ok(parsed.moves.length >= 4, `Classic game ${game.id} should have at least 4 plies`);

  // Verify checkmate games actually end in checkmate!
  const eng = new ChessEngine(parsed.initialFen);
  for (const m of parsed.moves) {
    assert.ok(eng.makeMove(m.fr, m.fc, m.tr, m.tc, m.p), `Move failed in ${game.id}`);
  }
  if (game.pgn.includes('#')) {
    const status = eng.getGameStatus();
    assert.equal(status.status, 'checkmate', `Expected checkmate in ${game.id}, got ${status.status}`);
  }

  // Round-trip export -> re-parse must produce identical final FEN
  const exported = ChessPGNLibrary.buildPGN({
    title: game.title.en,
    white: game.white,
    black: game.black,
    result: game.result,
    initialFen: parsed.initialFen,
    moves: parsed.moves,
  });
  const reparsed = ChessPGNLibrary.parsePGN(exported);
  assert.equal(reparsed.ok, true, `Round-trip failed for ${game.id}`);
  assert.equal(reparsed.finalFen, parsed.finalFen, `Round-trip FEN mismatch for ${game.id}`);
}

// 2. Verify PGN with comments, nested variations, NAGs, UCI moves, and multi-game files
{
  const messyPgn = `[Event "Study Chapter 1"]
[White "Kid"]
[Black "Dad"]
[Result "1-0"]

1. e4 {Best by test!} e5 (1... c5 2. Nf3 (2. Nc3 Nc6)) 2. Qh5 $1 Nc6 3. Bc4 Nf6?? 4. Qxf7# 1-0

[Event "Study Chapter 2"]
[SetUp "1"]
[FEN "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1"]
[Result "1-0"]

1. e1e8 1-0`;

  const multi = ChessPGNLibrary.parseMultiPGN(messyPgn);
  assert.equal(multi.length, 2, 'Expected 2 games from multi-PGN');
  assert.equal(multi[0].title, 'Study Chapter 1');
  assert.equal(multi[0].moves.length, 7);
  assert.equal(multi[1].title, 'Study Chapter 2');
  assert.equal(multi[1].initialFen, '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1');
  assert.equal(multi[1].moves.length, 1);

  // Verify ChessCoach.exportPGN also preserves custom initialFen
  const customEng = new ChessEngine(multi[1].initialFen);
  customEng.makeMove(7, 4, 0, 4);
  const exportedCustom = ChessCoach.exportPGN(customEng, { event: 'Back Rank' });
  assert.ok(exportedCustom.includes('[SetUp "1"]'));
  assert.ok(exportedCustom.includes('[FEN "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1"]'));
  const reparsedCustom = ChessPGNLibrary.parsePGN(exportedCustom);
  assert.equal(reparsedCustom.ok, true);
  assert.equal(reparsedCustom.moves.length, 1);
}

// 3. Direct FEN paste & invalid FEN / illegal move detection
{
  const fenRes = ChessPGNLibrary.parsePGN('r5k1/5p1p/5P1Q/8/8/8/6PP/6K1 w - - 0 1');
  assert.equal(fenRes.ok, true);
  assert.equal(fenRes.moves.length, 0);

  const badMove = ChessPGNLibrary.parsePGN('1. e4 e5 2. Ke8');
  assert.equal(badMove.ok, false);
  assert.equal(badMove.badToken, 'Ke8');

  const noKing = ChessPGNLibrary.validateCustomFEN('8/8/8/8/8/8/8/4K3 w - - 0 1');
  assert.equal(noKing.ok, false);

  const pawnOnRank8 = ChessPGNLibrary.validateCustomFEN('4P2k/8/8/8/8/8/8/4K3 w - - 0 1');
  assert.equal(pawnOnRank8.ok, false);
}

// 4. Random chess game generator (all 3 styles produce valid legal games)
for (const style of ['opening', 'tactical', 'balanced']) {
  const gen = ChessPGNLibrary.generateRandomGame({ style });
  assert.equal(gen.ok, true);
  assert.ok(gen.moves.length >= 6, `Random game (${style}) too short: ${gen.moves.length}`);
  const sim = new ChessEngine(gen.initialFen);
  for (const m of gen.moves) {
    assert.ok(sim.makeMove(m.fr, m.fc, m.tr, m.tc, m.p), `Random move illegal in style=${style}`);
  }
  assert.equal(sim.toFEN(), gen.finalFen);
}

// 5. Daily Play-Time Statistics & Analysis Engine
{
  const nowLocal = new Date(2027, 0, 10, 15, 0, 0).getTime(); // 2027-01-10 15:00 local
  const dayStart = (day, h = 10, m = 0) => new Date(2027, 0, day, h, m, 0).getTime();

  const sampleRecords = [
    // Today (Jan 10): 2 self games (teach 6m + ai 4m), one with AI cost
    {
      id: 'g1',
      source: 'self',
      gameMode: 'teach',
      completed: true,
      result: '1-0',
      startedAt: dayStart(10, 9, 0),
      endedAt: dayStart(10, 9, 6),
      activeDurationMs: 360000,
      dailyActiveMs: { '2027-01-10': 360000 },
      moves: new Array(24).fill({}),
      aiUsage: { calls: 3, totalTokens: 2100, costUsd: 0.0042 },
    },
    {
      id: 'g2',
      source: 'self',
      gameMode: 'ai',
      completed: false,
      result: '*',
      startedAt: dayStart(10, 14, 0),
      updatedAt: dayStart(10, 14, 4),
      dailyActiveMs: { '2027-01-10': 240000 },
      moves: new Array(12).fill({}),
    },
    // Multi-day resumed game: started Jan 8 (3m), resumed & finished Jan 9 (7m) -> 10m total across 2 days!
    {
      id: 'g3',
      source: 'self',
      gameMode: 'pvp',
      completed: true,
      result: '0-1',
      startedAt: dayStart(8, 20, 0),
      endedAt: dayStart(9, 10, 7),
      activeDurationMs: 600000,
      dailyActiveMs: { '2027-01-08': 180000, '2027-01-09': 420000 },
      moves: new Array(30).fill({}),
    },
    // Legacy record on Jan 5 (5 days ago) without activeDurationMs, left open 12 hours on 4 moves -> must cap!
    {
      id: 'g4_legacy',
      source: 'self',
      gameMode: 'teach',
      completed: true,
      result: '1-0',
      startedAt: dayStart(5, 8, 0),
      endedAt: dayStart(5, 20, 0), // 12h overnight gap
      moves: new Array(4).fill({}), // maxSane = 4 * 180_000 = 720_000 (12m), NOT 12 hours!
    },
    // Imported classic game on Jan 10 -> MUST be excluded by default
    {
      id: 'g5_import',
      source: 'classic',
      completed: true,
      result: '1-0',
      startedAt: dayStart(10, 11, 0),
      endedAt: dayStart(10, 11, 30),
      moves: new Array(33).fill({}),
    },
  ];

  // Legacy overnight idle guard check
  const legDur = ChessPGNLibrary.estimateRecordDuration(sampleRecords[3]);
  assert.equal(legDur.totalMs, 720000, `Legacy 12h overnight gap must be capped at 12m, got ${legDur.totalMs}`);

  // Record date matching on multi-day game
  assert.equal(ChessPGNLibrary.recordMatchesDateKey(sampleRecords[2], '2027-01-08'), true);
  assert.equal(ChessPGNLibrary.recordMatchesDateKey(sampleRecords[2], '2027-01-09'), true);
  assert.equal(ChessPGNLibrary.recordMatchesDateKey(sampleRecords[2], '2027-01-10'), false);

  // 7-day range (Jan 4 .. Jan 10), self-played only
  const st7 = ChessPGNLibrary.analyzeDailyPlayStats(sampleRecords, { range: '7d', includeExternal: false, now: nowLocal });
  assert.equal(st7.days.length, 7);
  assert.equal(st7.todayKey, '2027-01-10');
  assert.equal(st7.summary.todayDurationMs, 600000); // 6m + 4m = 10m (excludes 30m classic import!)
  assert.equal(st7.summary.todayGames, 2);
  assert.equal(st7.summary.totalGames, 4); // g1, g2, g3, g4_legacy
  assert.equal(st7.summary.completedGames, 3);
  assert.equal(st7.summary.activeDays, 4); // Jan 5, Jan 8, Jan 9, Jan 10
  assert.equal(st7.summary.currentStreakDays, 3); // Jan 8, Jan 9, Jan 10 consecutive!
  assert.equal(st7.summary.bestStreakDays, 3);
  assert.equal(st7.summary.totalDurationMs, 600000 + 600000 + 720000); // 1,920,000 ms (32 min)
  assert.equal(st7.summary.peakDay.dateKey, '2027-01-05'); // 12m > 10m
  assert.equal(st7.summary.totalAiTokens, 2100);
  assert.ok(Math.abs(st7.summary.totalAiCostUsd - 0.0042) < 1e-8);
  assert.equal(st7.modeBreakdown.teach.games, 2);
  assert.equal(st7.modeBreakdown.pvp.durationMs, 600000);
  assert.equal(st7.activeDayList[0].dateKey, '2027-01-10'); // newest first

  // Include external toggle adds the 30m imported classic game
  const stInc = ChessPGNLibrary.analyzeDailyPlayStats(sampleRecords, { range: '7d', includeExternal: true, now: nowLocal });
  assert.equal(stInc.summary.totalGames, 5);
  assert.equal(stInc.summary.todayDurationMs, 600000 + 1800000);
}

console.log('PASS tests/pgn_library.test.js (12 classic games × 6 langs, PGN/FEN parser, random generators, daily play-time analytics)');
