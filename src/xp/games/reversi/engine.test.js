import { describe, it, expect } from 'vitest';
import { initialBoard, legalMoves, flipsFor, applyMove, countDiscs, createGame, fromBoard, squareName, parseBoard, BLACK, WHITE, EMPTY } from './engine.js';

const boardOf = parseBoard;

describe('Reversi rules', () => {
  it('opens with four legal moves for Black that each flip one disc', () => {
    const b = initialBoard();
    expect(countDiscs(b)).toEqual({ black: 2, white: 2 });
    expect(legalMoves(b, BLACK).map(squareName)).toEqual(['d3', 'c4', 'f5', 'e6']);
    for (const m of legalMoves(b, BLACK)) expect(flipsFor(b, BLACK, m)).toHaveLength(1);
  });
  it('flips along every direction and only lines that end on your own disc', () => {
    const b = boardOf([
      'B.B.B...',
      '.WWW....',
      'BW.WB...',
      '.WWW....',
      'B.B.W...',
      '........',
      '........',
      '........',
    ]);
    const flips = flipsFor(b, BLACK, 18).sort((x, y) => x - y);
    // Seven of the eight lines close on a black disc; the one ending on e5 (white) does not.
    expect(flips).toEqual([9, 10, 11, 17, 19, 25, 26]);
    const after = applyMove(b, BLACK, 18).board;
    expect(after[18]).toBe(BLACK);
    expect(after[27]).toBe(WHITE);
    expect(b[18]).toBe(EMPTY); // the input board is untouched
    expect(applyMove(b, BLACK, 63)).toBeNull();
  });
  it('stops a line at the board edge', () => {
    const b = boardOf(['WWWWWWW.', '........', '........', '........', '........', '........', '........', '........']);
    expect(flipsFor(b, BLACK, 7)).toEqual([]);
  });
});

describe('Reversi game', () => {
  it('alternates turns and reports the score', () => {
    const g = createGame();
    expect(g.play(19)).toEqual({ flips: [27], passed: false });
    expect(g.turn).toBe(WHITE);
    expect(g.score()).toEqual({ black: 4, white: 1 });
    expect(g.play(0)).toBeNull();
  });
  it('passes the turn back when the other side has no move', () => {
    // After Black takes b1, White's only disc (b6) sits against the edge-bound a6: White cannot
    // outflank anything, while Black can still play c6.
    const g = fromBoard(boardOf(['.WB.....', '........', '........', '........', '........', 'BW......', '........', '........']), BLACK);
    expect(g.play(0)).toEqual({ flips: [1], passed: true });
    expect(g.turn).toBe(BLACK);
    expect(g.state).toBe('playing');
    expect(g.moves().map(squareName)).toEqual(['c6']);
  });
  it('ends when neither side can move and names the winner, or a draw', () => {
    const g = fromBoard(boardOf(['.WB.....', '........', '........', '........', '........', '........', '........', '........']), BLACK);
    g.play(0);
    expect(g.state).toBe('over');
    expect(g.winner).toBe(BLACK);
    expect(g.moves()).toEqual([]);
    const draw = fromBoard(boardOf(['B.W.....', '........', '........', '........', '........', '........', '........', '........']), BLACK);
    expect(draw.state).toBe('over');
    expect(draw.winner).toBe(0);
  });
  it('takes back the human move and the computer reply together', () => {
    const g = createGame({ human: BLACK });
    g.play(19);
    g.play(legalMoves(g.board, WHITE)[0]);
    const beforeSecondMove = Array.from(g.board);
    g.play(legalMoves(g.board, BLACK)[0]);
    g.play(legalMoves(g.board, WHITE)[0]);
    expect(g.undoPair()).toBe(true);
    expect(Array.from(g.board)).toEqual(beforeSecondMove);
    expect(g.turn).toBe(BLACK);
    expect(g.undoPair()).toBe(true);
    expect(Array.from(g.board)).toEqual(Array.from(initialBoard()));
    expect(g.undoPair()).toBe(false);
  });
});
