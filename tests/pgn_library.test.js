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

console.log('PASS tests/pgn_library.test.js (12 classic games × 6 langs, multi-PGN/SAN/UCI/FEN parser, custom FEN & 3 random generators)');
