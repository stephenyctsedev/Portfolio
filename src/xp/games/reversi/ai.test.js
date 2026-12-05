import { describe, it, expect } from 'vitest';
import { chooseMove, LEVELS, evaluate } from './ai.js';
import { initialBoard, legalMoves, applyMove, countDiscs, parseBoard as boardOf, BLACK, WHITE, EMPTY } from './engine.js';
import { mulberry32 } from '../shared/deck.js';

/** Play `plies` random legal moves from the start; returns the board and the side to move. */
function randomPosition(seed, plies) {
  const random = mulberry32(seed);
  let board = initialBoard();
  let player = BLACK;
  for (let n = 0; n < plies; n++) {
    let moves = legalMoves(board, player);
    if (!moves.length) { player = -player; moves = legalMoves(board, player); if (!moves.length) break; }
    board = applyMove(board, player, moves[Math.floor(random() * moves.length)]).board;
    player = -player;
  }
  if (!legalMoves(board, player).length) player = -player;
  return { board, player };
}

/** Plain minimax to the end of the game, no pruning: the reference the exact solver must match. */
function bruteForce(board, player) {
  const moves = legalMoves(board, player);
  if (!moves.length) {
    if (!legalMoves(board, -player).length) { const { black, white } = countDiscs(board); return Math.sign((black - white) * player); }
    return -bruteForce(board, -player);
  }
  let best = -Infinity;
  for (const m of moves) best = Math.max(best, -bruteForce(applyMove(board, player, m).board, -player));
  return best;
}

describe('Reversi computer player', () => {
  it('always returns a legal move at every level', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { board, player } = randomPosition(seed, 8 + (seed % 40));
      const legal = legalMoves(board, player);
      if (!legal.length) continue;
      for (const level of Object.keys(LEVELS)) {
        const { index } = chooseMove(board, player, { level, random: mulberry32(seed), nodeBudget: 2000 });
        expect(legal).toContain(index);
      }
    }
  }, 20000);
  it('takes a free corner', () => {
    // Black can take a1 (flipping b1) or play f6; the corner should win at any searching level.
    const board = boardOf(['.WB.....', '........', '........', '...BW...', '...WB...', '........', '........', '........']);
    for (const level of ['intermediate', 'expert']) expect(chooseMove(board, BLACK, { level }).index).toBe(0);
  });
  it('is deterministic for a given seed', () => {
    const { board, player } = randomPosition(77, 20);
    for (const level of Object.keys(LEVELS)) {
      const a = chooseMove(board, player, { level, random: mulberry32(5) });
      const b = chooseMove(board, player, { level, random: mulberry32(5) });
      expect(a).toEqual(b);
    }
  });
  it('plays endgames perfectly at Expert, matching a full search', () => {
    let checked = 0;
    for (let seed = 1; checked < 12 && seed < 400; seed++) {
      const { board, player } = randomPosition(seed, 54);
      const empties = board.filter((v) => v === EMPTY).length;
      if (empties > 9 || !legalMoves(board, player).length) continue;
      const best = bruteForce(board, player);
      const { index, depth } = chooseMove(board, player, { level: 'expert' });
      expect(depth).toBe(empties);
      expect(-bruteForce(applyMove(board, player, index).board, -player)).toBe(best);
      checked++;
    }
    expect(checked).toBe(12);
  });
  it('never searches past its node budget and still answers', () => {
    const { board, player } = randomPosition(3, 20);
    for (const nodeBudget of [1, 500, 20000]) {
      const res = chooseMove(board, player, { level: 'expert', nodeBudget });
      expect(res.nodes).toBeLessThanOrEqual(nodeBudget);
      expect(legalMoves(board, player)).toContain(res.index);
    }
  });
  it('keeps Expert within the default budget from the opening', () => {
    const res = chooseMove(initialBoard(), BLACK, { level: 'expert' });
    expect(res.depth).toBe(5);
    expect(res.nodes).toBeLessThan(200000);
  });
  it('returns -1 with no legal move and scores corners for their owner', () => {
    const board = boardOf(['B.W.....', '........', '........', '........', '........', '........', '........', '........']);
    expect(chooseMove(board, BLACK).index).toBe(-1);
    expect(evaluate(board, BLACK)).toBeGreaterThan(evaluate(board, WHITE));
  });
});
