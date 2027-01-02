'use strict';

const assert = require('node:assert/strict');
const ChessEngine = require('../js/engine.js');
const ChessAI = require('../js/ai.js');

function perft(engine, depth) {
  if (depth === 0) return 1;
  const moves = engine.getAllLegalMoves(engine.turn);
  if (depth === 1) return moves.length;
  let nodes = 0;
  for (let i = 0; i < moves.length; i++) {
    const undo = engine.makeSearchMove(moves[i]);
    nodes += perft(engine, depth - 1);
    engine.unmakeSearchMove(moves[i], undo);
  }
  return nodes;
}

// 1. Standard starting position Perft (depths 1-4)
{
  const e = new ChessEngine();
  assert.equal(perft(e, 1), 20);
  assert.equal(perft(e, 2), 400);
  assert.equal(perft(e, 3), 8902);
  assert.equal(perft(e, 4), 197281);
}

// 2. Kiwipete Perft (depths 1-3)
{
  const e = new ChessEngine();
  e.loadFEN('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  assert.equal(perft(e, 1), 48);
  assert.equal(perft(e, 2), 2039);
  assert.equal(perft(e, 3), 97862);
}

// 3. Position 3 En Passant horizontal pin Perft (depths 1-4)
{
  const e = new ChessEngine();
  e.loadFEN('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1');
  assert.equal(perft(e, 1), 14);
  assert.equal(perft(e, 2), 191);
  assert.equal(perft(e, 3), 2812);
  assert.equal(perft(e, 4), 43238);
}

// 4. Fool's Mate, Undo, Castling, En Passant, Promotion & Stalemate
{
  const e = new ChessEngine();
  assert.ok(e.makeMove(6, 5, 5, 5)); // f3
  assert.ok(e.makeMove(1, 4, 3, 4)); // e5
  assert.ok(e.makeMove(6, 6, 4, 6)); // g4
  const mate = e.makeMove(0, 3, 4, 7); // Qh4#
  assert.ok(mate && mate.givesCheckmate);
  assert.equal(e.getGameStatus().status, 'checkmate');
  assert.equal(e.getGameStatus().winner, 'b');
  e.undoMove();
  assert.equal(e.getGameStatus().isOver, false);

  const stale = new ChessEngine();
  stale.loadFEN('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.equal(stale.getGameStatus().status, 'stalemate');

  const promo = new ChessEngine();
  promo.loadFEN('8/4P3/8/8/8/8/6k1/4K3 w - - 0 1');
  assert.equal(promo.isPromotionMove(1, 4, 0, 4), true);
  const pr = promo.makeMove(1, 4, 0, 4, 'q');
  assert.equal(pr.promotion, 'q');
  assert.equal(promo.getPiece(0, 4).type, 'q');
}

// 5. Built-in ChessAI numeric Elo fallback across 400..3000
{
  const e = new ChessEngine();
  for (const elo of [450, 900, 1600, 2600]) {
    const move = ChessAI.findBestMove(e, elo);
    assert.ok(move && move.from && move.to, `Expected legal move at ${elo} Elo`);
  }
}

console.log('PASS tests/engine.test.js (Perft + special rules + ChessAI Elo)');
