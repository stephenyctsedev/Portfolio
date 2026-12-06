import { describe, it, expect } from 'vitest';
import { chooseMove, evaluate, materialBalance, LEVELS, MATE } from './ai.js';
import { parseFen, toFen, legalMoves, makeMove, moveTo, moveToUci, createGame, START_FEN, WHITE, QUEEN } from './engine.js';
import { mulberry32 } from '../shared/deck.js';

/** Play `plies` random legal moves from the start; returns the position. */
function randomPosition(seed, plies) {
  const random = mulberry32(seed);
  const pos = parseFen(START_FEN);
  for (let n = 0; n < plies; n++) {
    const moves = legalMoves(pos);
    if (!moves.length) break;
    makeMove(pos, moves[Math.floor(random() * moves.length)]);
  }
  return pos;
}

/** The same position with the colours swapped and the board turned upside down. */
function mirrorFen(fen) {
  const [placement, turn, castle, ep, ...rest] = fen.split(' ');
  const swap = (s) => s.replace(/[a-z]/gi, (ch) => (ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase()));
  const castling = castle === '-' ? '-' : [...swap(castle)].sort((a, b) => 'KQkq'.indexOf(a) - 'KQkq'.indexOf(b)).join('');
  return [swap(placement.split('/').reverse().join('/')), turn === 'w' ? 'b' : 'w', castling, ep === '-' ? '-' : `${ep[0]}${9 - Number(ep[1])}`, ...rest].join(' ');
}

const best = (fen, opts) => moveToUci(chooseMove(parseFen(fen), { random: mulberry32(7), ...opts }).move);

describe('chess computer player', () => {
  it('always returns a legal move at every level', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const pos = randomPosition(seed, 6 + (seed % 50));
      const legal = legalMoves(pos);
      if (!legal.length) continue;
      const before = toFen(pos);
      for (const level of Object.keys(LEVELS)) {
        const { move } = chooseMove(pos, { level, random: mulberry32(seed), nodeBudget: 3000 });
        expect(legal).toContain(move);
      }
      expect(toFen(pos)).toBe(before); // the search works on a copy
    }
  }, 20000);

  it('finds mate in one at every level, and never settles for stalemate', () => {
    for (const level of Object.keys(LEVELS)) {
      expect(best('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', { level })).toBe('a1a8');
      // Qg6 would stalemate; only Qg7, guarded by the king, mates.
      const { move, score } = chooseMove(parseFen('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1'), { level, random: mulberry32(3) });
      expect(moveToUci(move)).toBe('g1g7');
      expect(score).toBe(MATE - 1);
    }
  });

  it('takes a hanging queen and saves its own', () => {
    for (const level of ['intermediate', 'expert']) {
      expect(best('4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1', { level })).toBe('c3d5');
      // Black's queen on d4 is attacked by the e3 pawn: wherever it goes, White must not be able to take it.
      const pos = parseFen('4k3/8/8/8/3q4/4P3/8/4K3 b - - 0 1');
      const { move } = chooseMove(pos, { level, random: mulberry32(1) });
      makeMove(pos, move);
      expect(legalMoves(pos).every((m) => pos.board[moveTo(m)] !== -QUEEN)).toBe(true);
    }
  });

  it('mates with king and rook against a lone king at Expert', () => {
    const game = createGame({ fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1' });
    while (game.state === 'playing' && game.history.length < 100) {
      game.playMove(chooseMove(game.pos, { level: 'expert', random: mulberry32(1), history: game.hashes().slice(0, -1), nodeBudget: 20000 }).move);
    }
    expect(game.result).toBe('checkmate');
    expect(game.winner).toBe(WHITE);
  }, 20000);

  it('scores a position the same from either side of the board', () => {
    expect(evaluate(parseFen(START_FEN))).toBe(0);
    for (let seed = 1; seed <= 30; seed++) {
      const fen = toFen(randomPosition(seed, 10 + seed));
      expect(evaluate(parseFen(mirrorFen(fen))), fen).toBe(evaluate(parseFen(fen)));
    }
  });

  it('is deterministic for a given seed', () => {
    const pos = randomPosition(11, 12);
    for (const level of Object.keys(LEVELS)) {
      const a = chooseMove(pos, { level, random: mulberry32(5), nodeBudget: 20000 });
      const b = chooseMove(pos, { level, random: mulberry32(5), nodeBudget: 20000 });
      expect(a).toEqual(b);
    }
  });

  it('never searches past its node budget or its time limit, and still answers', () => {
    const pos = randomPosition(3, 16);
    for (const nodeBudget of [1, 500, 20000]) {
      const res = chooseMove(pos, { level: 'expert', nodeBudget });
      expect(res.nodes).toBeLessThanOrEqual(nodeBudget);
      expect(legalMoves(pos)).toContain(res.move);
    }
    let clock = 0;
    const timed = chooseMove(pos, { level: 'expert', nodeBudget: 1e9, timeLimitMs: 50, now: () => (clock += 10) });
    expect(timed.nodes).toBeLessThanOrEqual(1024 * 6);
    expect(legalMoves(pos)).toContain(timed.move);
  });

  it('counts a position seen earlier in the game as a draw, so the side behind walks into it', () => {
    // Black is a queen down. Say the position after ...Kf7 already came up four plies ago: repeating
    // it scores 0, far better than anything else Black has.
    const root = parseFen('4k3/8/8/8/8/8/3Q4/4K3 b - - 20 40');
    const after = parseFen('4k3/8/8/8/8/8/3Q4/4K3 b - - 20 40');
    makeMove(after, legalMoves(after).find((m) => moveToUci(m) === 'e8f7'));
    expect(chooseMove(root, { level: 'expert', nodeBudget: 20000 }).score).toBeLessThan(-500);
    const { move, score } = chooseMove(root, { level: 'expert', nodeBudget: 20000, history: [after.hash, 1, 2] });
    expect(moveToUci(move)).toBe('e8f7');
    expect(score).toBe(0);
  });

  it('returns -1 with no legal move', () => {
    expect(chooseMove(parseFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).move).toBe(-1);
    expect(materialBalance(parseFen(START_FEN).board)).toBe(0);
  });
});
