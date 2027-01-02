'use strict';

const assert = require('node:assert/strict');
const ChessEngine = require('../js/engine.js');
const ChessAI = require('../js/ai.js');
const ChessPuzzles = require('../js/puzzles.js');

const LANGS = ['zh', 'ja', 'en', 'fr', 'de', 'es'];
const MATE_PUZZLES = new Set([
  'p01_queen_kiss',
  'p02_back_rank',
  'p03_bishop_queen_mate',
  'p09_promotion_mate',
  'p10_ladder_mate2',
  'p11_queen_sac_mate2',
  'p12_smothered_combo',
]);

function parseUci(uci) {
  const s = String(uci).toLowerCase();
  const from = ChessEngine.algebraicToCoord(s.slice(0, 2));
  const to = ChessEngine.algebraicToCoord(s.slice(2, 4));
  const promo = s.length >= 5 ? s[4] : undefined;
  return { from, to, promo };
}

assert.equal(ChessPuzzles.PUZZLES.length, 12, 'Expected 12 curated teaching puzzles');

const seenIds = new Set();
for (const puzzle of ChessPuzzles.PUZZLES) {
  assert.ok(puzzle.id && !seenIds.has(puzzle.id), `Duplicate or missing puzzle id: ${puzzle.id}`);
  seenIds.add(puzzle.id);
  assert.ok(ChessPuzzles.CHAPTERS.includes(puzzle.chapter), `Unknown chapter: ${puzzle.chapter}`);
  assert.ok(puzzle.steps.length % 2 === 1, `Puzzle ${puzzle.id} must end on a player move (odd step count)`);

  // 1. Verify 6-language copy completeness
  for (const field of ['title', 'goal', 'hint']) {
    for (const lang of LANGS) {
      const text = puzzle[field] && puzzle[field][lang];
      assert.ok(typeof text === 'string' && text.trim().length >= 4, `Missing ${puzzle.id}.${field}.${lang}`);
    }
  }

  // 2. Verify FEN loads cleanly and side to move matches playerColor
  const engine = new ChessEngine();
  engine.loadFEN(puzzle.fen);
  assert.equal(engine.turn, puzzle.playerColor, `Side to move mismatch in ${puzzle.id}`);
  const initialStatus = engine.getGameStatus();
  assert.equal(initialStatus.isOver, false, `Puzzle ${puzzle.id} starts already over`);

  // Verify ALL alternative solution UCIs (e.g. e7e8q and e7e8r)
  const variants = Array.isArray(puzzle.steps[0]) ? puzzle.steps[0] : [puzzle.steps[0]];
  for (const firstUci of variants) {
    const sim = new ChessEngine();
    sim.loadFEN(puzzle.fen);
    const startEval = ChessAI.evaluateBoard(sim, puzzle.playerColor);

    const sequence = [firstUci, ...puzzle.steps.slice(1)];
    for (let i = 0; i < sequence.length; i++) {
      const uci = ChessPuzzles.getPrimaryStepUci(sequence[i]);
      const { from, to, promo } = parseUci(uci);
      assert.ok(from && to, `Invalid UCI "${uci}" in ${puzzle.id}`);

      const legalMoves = sim.getAllLegalMoves(sim.turn);
      const match = legalMoves.find(
        (m) =>
          m.from.row === from.row &&
          m.from.col === from.col &&
          m.to.row === to.row &&
          m.to.col === to.col &&
          (!promo || !m.promotion || m.promotion === promo)
      );
      assert.ok(match, `Step ${i} (${uci}) is NOT legal in puzzle ${puzzle.id} (FEN: ${sim.toFEN()})`);

      // For scripted opponent replies (odd indices), verify Mate-in-2 replies are strictly forced
      if (i % 2 === 1 && MATE_PUZZLES.has(puzzle.id)) {
        assert.equal(
          legalMoves.length,
          1,
          `Mate-in-2 puzzle ${puzzle.id} step ${i} should have a forced unique opponent reply, found ${legalMoves.length}`
        );
      }

      const moved = sim.makeMove(from.row, from.col, to.row, to.col, promo || 'q');
      assert.ok(moved, `makeMove failed for ${puzzle.id} step ${i} (${uci})`);
    }

    const endStatus = sim.getGameStatus();
    if (MATE_PUZZLES.has(puzzle.id)) {
      assert.equal(
        endStatus.status,
        'checkmate',
        `Expected checkmate at end of ${puzzle.id} (${firstUci}), got ${endStatus.status}`
      );
      assert.equal(endStatus.winner, puzzle.playerColor, `Winner mismatch in ${puzzle.id}`);
    } else {
      const endEval = ChessAI.evaluateBoard(sim, puzzle.playerColor);
      assert.ok(
        endEval - startEval >= 350,
        `Tactical puzzle ${puzzle.id} should clearly gain material (delta=${endEval - startEval})`
      );
    }
  }
}

console.log(`PASS tests/puzzles.test.js (12 puzzles × 6 langs, legal moves, forced replies & outcomes verified)`);
