// Reversi rules. Pure: no DOM, no timers. Boards are Int8Array(64), index = row * 8 + col, row 0 at the top.
export const EMPTY = 0;
export const BLACK = 1;
export const WHITE = -1;
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

/** The standard four-disc start: White on d4 and e5, Black on e4 and d5. Black moves first. */
export function initialBoard() {
  const b = new Int8Array(64);
  b[27] = WHITE; b[28] = BLACK;
  b[35] = BLACK; b[36] = WHITE;
  return b;
}

export function flipsFor(board, player, index) {
  if (board[index] !== EMPTY) return [];
  const row = Math.floor(index / 8);
  const col = index % 8;
  const out = [];
  for (const [dr, dc] of DIRS) {
    const line = [];
    let r = row + dr;
    let c = col + dc;
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === -player) {
      line.push(r * 8 + c);
      r += dr;
      c += dc;
    }
    if (line.length && r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === player) out.push(...line);
  }
  return out;
}

/** Whether `index` flips at least one disc. Allocates nothing: the search calls this millions of times. */
export function isLegal(board, player, index) {
  if (board[index] !== EMPTY) return false;
  const row = index >> 3;
  const col = index & 7;
  for (const [dr, dc] of DIRS) {
    let r = row + dr;
    let c = col + dc;
    let seen = false;
    while (r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === -player) { seen = true; r += dr; c += dc; }
    if (seen && r >= 0 && r < 8 && c >= 0 && c < 8 && board[r * 8 + c] === player) return true;
  }
  return false;
}

export function legalMoves(board, player) {
  const out = [];
  for (let i = 0; i < 64; i++) if (isLegal(board, player, i)) out.push(i);
  return out;
}

/** A new board with the move made, or null if it flips nothing. Never mutates `board`. */
export function applyMove(board, player, index) {
  const flips = flipsFor(board, player, index);
  if (!flips.length) return null;
  const next = board.slice();
  next[index] = player;
  for (const f of flips) next[f] = player;
  return { board: next, flips };
}

export function countDiscs(board) {
  let black = 0;
  let white = 0;
  for (const v of board) { if (v === BLACK) black++; else if (v === WHITE) white++; }
  return { black, white };
}

/** A board from 8 strings of 'B', 'W' and '.', top row first. Handy for fixtures and puzzles. */
export const parseBoard = (rows) => Int8Array.from(rows.join('').split('').map((ch) => (ch === 'B' ? BLACK : ch === 'W' ? WHITE : EMPTY)));

/** 'd3' style name for a square, used in labels and the status bar. */
export const squareName = (index) => `${'abcdefgh'[index % 8]}${Math.floor(index / 8) + 1}`;

export function createGame({ human = BLACK } = {}) {
  return fromBoard(initialBoard(), BLACK, { human });
}

export function fromBoard(board, turn = BLACK, { human = BLACK } = {}) {
  const game = { board: Int8Array.from(board), turn, human, lastMove: -1, state: 'playing', winner: null, history: [] };

  function finish() {
    const { black, white } = countDiscs(game.board);
    game.state = 'over';
    game.winner = Math.sign(black - white);
  }

  /**
   * Play `index` for the side to move. Returns the flipped squares and whether the other side had to
   * pass (the turn then stays with the mover), or null for an illegal move.
   */
  function play(index) {
    if (game.state !== 'playing') return null;
    const result = applyMove(game.board, game.turn, index);
    if (!result) return null;
    game.history.push({ board: game.board, turn: game.turn, lastMove: game.lastMove });
    game.board = result.board;
    game.lastMove = index;
    const mover = game.turn;
    let passed = false;
    if (legalMoves(game.board, -mover).length) game.turn = -mover;
    else if (legalMoves(game.board, mover).length) passed = true;
    else finish();
    return { flips: result.flips, passed };
  }

  /** Take back the human's last move and everything the computer did after it. */
  function undoPair() {
    let i = game.history.length - 1;
    while (i >= 0 && game.history[i].turn !== game.human) i--;
    if (i < 0) return false;
    Object.assign(game, game.history[i]);
    game.history.length = i;
    game.state = 'playing';
    game.winner = null;
    return true;
  }

  if (!legalMoves(game.board, game.turn).length) {
    if (legalMoves(game.board, -game.turn).length) game.turn = -game.turn;
    else finish();
  }

  return Object.assign(game, {
    play, undoPair,
    moves: () => (game.state === 'playing' ? legalMoves(game.board, game.turn) : []),
    score: () => countDiscs(game.board),
  });
}
