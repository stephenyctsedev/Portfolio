import { describe, it, expect } from 'vitest';
import {
  parseFen, toFen, positionKey, perft, legalMoves, makeMove, unmakeMove, toSan, inCheck, insufficientMaterial,
  createGame, squareName, parseSquare, moveToUci, isLightSquare, START_FEN, WHITE, BLACK,
} from './engine.js';
import { mulberry32 } from '../shared/deck.js';

const sq = parseSquare;
const uci = (pos) => legalMoves(pos).map(moveToUci).sort();
const sanOf = (fen, text) => {
  const pos = parseFen(fen);
  const m = legalMoves(pos).find((x) => moveToUci(x) === text);
  expect(m, text).toBeDefined();
  return toSan(pos, m);
};
/** Play a line of moves written as from-to squares; returns the game. */
function playLine(game, line) {
  for (const step of line.split(' ')) {
    const result = game.play(sq(step.slice(0, 2)), sq(step.slice(2, 4)), step[4] ? ' pnbrqk'.indexOf(step[4]) : undefined);
    expect(result, step).not.toBeNull();
  }
  return game;
}

// Leaf counts that every correct move generator reproduces. The positions exercise castling through
// and out of check, en passant (including the pinned case), promotions and underpromotions.
const PERFT = [
  ['start position', START_FEN, [20, 400, 8902, 197281]],
  ['"Kiwipete"', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['rook endgame with en passant pins', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['promotions and checks', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['a promoted-into-check line', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
];

describe('chess move generation', () => {
  for (const [name, fen, counts] of PERFT) {
    it(`matches the published perft counts: ${name}`, () => {
      const pos = parseFen(fen);
      counts.forEach((n, i) => expect(perft(pos, i + 1)).toBe(n));
      expect(toFen(pos)).toBe(fen); // make/unmake left nothing behind
    });
  }

  it('names squares from White\'s side, a8 first', () => {
    expect(squareName(0)).toBe('a8');
    expect(squareName(63)).toBe('h1');
    expect(sq('e4')).toBe(36);
    expect(sq('z9')).toBe(-1);
    expect(isLightSquare(sq('a8')) && isLightSquare(sq('h1')) && !isLightSquare(sq('a1'))).toBe(true);
  });

  it('rejects malformed FEN', () => {
    expect(() => parseFen('8/8/8 w - - 0 1')).toThrow();
    expect(() => parseFen('8/8/8/8/8/8/8/8 w - - 0 1')).toThrow(); // no kings
    expect(() => parseFen('rnbqkbnr/pppppppp/9/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toThrow();
  });

  it('keeps the incremental hash equal to a from-scratch hash through random games', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const random = mulberry32(seed);
      const pos = parseFen(START_FEN);
      const line = [];
      for (let ply = 0; ply < 80; ply++) {
        const moves = legalMoves(pos);
        if (!moves.length) break;
        const m = moves[Math.floor(random() * moves.length)];
        line.push([m, makeMove(pos, m)]);
        expect(pos.hash).toBe(parseFen(toFen(pos)).hash);
      }
      while (line.length) { const [m, u] = line.pop(); unmakeMove(pos, m, u); }
      expect(toFen(pos)).toBe(START_FEN);
      expect(pos.hash).toBe(parseFen(START_FEN).hash);
    }
  });

  it('castles only with the right intact and without passing through check', () => {
    expect(uci(parseFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'))).toEqual(expect.arrayContaining(['e1g1', 'e1c1']));
    // A black rook on f8 covers f1, so White can't castle king side; queen side is still fine.
    const covered = uci(parseFen('r3kr2/8/8/8/8/8/8/R3K2R w KQq - 0 1'));
    expect(covered).not.toContain('e1g1');
    expect(covered).toContain('e1c1');
    // Out of check is never allowed.
    expect(uci(parseFen('r3k2r/8/8/8/8/8/4r3/R3K2R w KQkq - 0 1')).filter((m) => m === 'e1g1' || m === 'e1c1')).toEqual([]);
    // b1 may be attacked: only the king's path matters for queen-side castling.
    expect(uci(parseFen('1r2k3/8/8/8/8/8/8/R3K3 w Q - 0 1'))).toContain('e1c1');
  });

  it('takes castling rights away when a king or rook moves or a rook is captured', () => {
    // Rxa8+ costs White its queen-side right (the rook left a1) and Black its own (the rook on a8 is gone).
    const game = playLine(createGame({ fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1' }), 'a1a8');
    expect(game.fen()).toBe('R3k2r/8/8/8/8/8/8/4K2R b Kk - 0 1');
    playLine(game, 'e8d7');
    expect(game.fen()).toBe('R6r/3k4/8/8/8/8/8/4K2R w K - 1 2');
  });

  it('records en passant only when it can be taken, and lets the pawn take it', () => {
    const game = playLine(createGame(), 'e2e4');
    expect(game.fen()).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    playLine(game, 'a7a6 e4e5 d7d5');
    expect(game.fen()).toContain(' d6 ');
    const result = game.play(sq('e5'), sq('d6'));
    expect(result.san).toBe('exd6');
    expect(result.captured).toBe(-1);
    expect(game.fen()).toBe('rnbqkbnr/1pp1pppp/p2P4/8/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3');
  });

  it('writes standard algebraic notation', () => {
    expect(sanOf(START_FEN, 'g1f3')).toBe('Nf3');
    expect(sanOf('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1')).toBe('O-O');
    expect(sanOf('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'e8c8')).toBe('O-O-O');
    // Knights on b1 and f1 can both reach d2: name the file. Rooks on a1 and a5 share a file: name the rank.
    expect(sanOf('4k3/8/8/R7/8/8/8/RN2KN2 w - - 0 1', 'b1d2')).toBe('Nbd2');
    expect(sanOf('4k3/8/8/R7/8/8/8/RN2KN2 w - - 0 1', 'a1a3')).toBe('R1a3');
    // Queens on e4, h4 and h1 all reach e1: file when it is enough, then rank, then the whole square.
    expect(sanOf('8/8/k7/8/4Q2Q/8/8/K6Q w - - 0 1', 'e4e1')).toBe('Qee1');
    expect(sanOf('8/8/k7/8/4Q2Q/8/8/K6Q w - - 0 1', 'h1e1')).toBe('Q1e1');
    expect(sanOf('8/8/k7/8/4Q2Q/8/8/K6Q w - - 0 1', 'h4e1')).toBe('Qh4e1');
    expect(sanOf('4k3/1P6/8/8/8/8/8/4K3 w - - 0 1', 'b7b8q')).toBe('b8=Q+');
    expect(sanOf('2r1k3/1P6/8/8/8/8/8/4K3 w - - 0 1', 'b7c8n')).toBe('bxc8=N');
    expect(sanOf('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8')).toBe('Ra8#');
  });
});

describe('chess game', () => {
  it('starts with White to move, 20 moves and nothing to undo', () => {
    const game = createGame();
    expect(game.turn()).toBe(WHITE);
    expect(game.moves()).toHaveLength(20);
    expect(game.targets(sq('g1')).map(squareName).sort()).toEqual(['f3', 'h3']);
    expect(game.targets(sq('e4'))).toEqual([]);
    expect(game.undoPair()).toBe(false);
    expect(game.play(sq('e2'), sq('e5'))).toBeNull();
  });

  it('ends in checkmate (the fool\'s mate)', () => {
    const game = playLine(createGame({ human: WHITE }), 'f2f3 e7e5 g2g4 d8h4');
    expect(game.state).toBe('over');
    expect(game.result).toBe('checkmate');
    expect(game.winner).toBe(BLACK);
    expect(game.history.map((h) => h.san)).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
    expect(game.inCheck()).toBe(true);
    expect(game.moves()).toEqual([]);
  });

  it('ends in stalemate', () => {
    const game = playLine(createGame({ fen: '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1' }), 'g1g6');
    expect(game.result).toBe('stalemate');
    expect(game.winner).toBe(0);
  });

  it('draws on the third repetition', () => {
    const game = createGame();
    playLine(game, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1');
    expect(game.state).toBe('playing');
    playLine(game, 'f6g8');
    expect(game.result).toBe('repetition');
  });

  it('draws after fifty moves without a capture or pawn move', () => {
    const game = playLine(createGame({ fen: '4k3/8/8/8/8/8/R7/4K3 w - - 99 80' }), 'a2b2');
    expect(game.result).toBe('fifty');
    // ...unless that hundredth half-move is mate.
    const mate = playLine(createGame({ fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 99 80' }), 'a1a8');
    expect(mate.result).toBe('checkmate');
  });

  it('draws when neither side can mate', () => {
    const game = playLine(createGame({ fen: '4k3/8/8/8/8/8/3r4/3BK3 w - - 0 1' }), 'e1d2');
    expect(game.result).toBe('material');
    expect(insufficientMaterial(parseFen('4k3/8/8/8/8/8/8/2B1KB2 w - - 0 1').board)).toBe(false); // bishops on both colours
    expect(insufficientMaterial(parseFen('4kb2/8/8/8/8/8/8/2B1K3 w - - 0 1').board)).toBe(true); // c1 and f8 are both dark
    expect(insufficientMaterial(parseFen('4k3/8/8/8/8/8/8/1NN1K3 w - - 0 1').board)).toBe(false);
  });

  it('promotes to the piece asked for, or a queen', () => {
    const game = createGame({ fen: '7k/1P6/8/8/8/8/8/4K3 w - - 0 1' });
    expect(game.isPromotion(sq('b7'), sq('b8'))).toBe(true);
    expect(game.isPromotion(sq('e1'), sq('e2'))).toBe(false);
    expect(game.play(sq('b7'), sq('b8'), 2).san).toBe('b8=N');
    const queen = createGame({ fen: '7k/1P6/8/8/8/8/8/4K3 w - - 0 1' });
    expect(queen.play(sq('b7'), sq('b8')).san).toBe('b8=Q+');
  });

  it('takes back the human\'s move and the reply', () => {
    const game = playLine(createGame({ human: WHITE }), 'e2e4 e7e5 g1f3 b8c6');
    expect(game.undoPair()).toBe(true);
    expect(game.fen()).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
    expect(game.lastMove).toEqual({ from: sq('e7'), to: sq('e5') });
    // Undo also reopens a finished game.
    const mated = playLine(createGame({ human: BLACK }), 'f2f3 e7e5 g2g4 d8h4');
    expect(mated.undoPair()).toBe(true);
    expect(mated.state).toBe('playing');
    expect(mated.history).toHaveLength(3);
  });

  it('keeps a key that ignores move counters, for repetitions', () => {
    const a = parseFen('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    const b = parseFen('4k3/8/8/8/8/8/8/4K3 w - - 12 40');
    expect(positionKey(a)).toBe(positionKey(b));
    expect(a.hash).toBe(b.hash);
    expect(inCheck(a)).toBe(false);
  });
});
