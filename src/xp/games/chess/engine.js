// Chess rules. Pure: no DOM, no timers.
//
// Squares are 0..63, index = row * 8 + col, with row 0 at the top (rank 8) and col 0 the a-file:
// a8 is 0 and h1 is 63, the same layout as Reversi. Pieces are signed numbers on an Int8Array(64):
// White positive, Black negative. Moves are packed into one integer (see `encode`) so the search can
// generate hundreds of thousands of them without allocating objects.
import { mulberry32 } from '../shared/deck.js';

export const WHITE = 1;
export const BLACK = -1;
export const EMPTY = 0;
export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const PIECE_NAMES = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const LETTERS = ' PNBRQK';
const FILES = 'abcdefgh';

const FLAG_DOUBLE = 1 << 15;
const FLAG_EP = 1 << 16;
const FLAG_CASTLE = 1 << 17;

// Castling rights: one bit each for White king side, White queen side, Black king side, Black queen side.
const WK = 1;
const WQ = 2;
const BK = 4;
const BQ = 8;

// ---- precomputed geometry ----
const onBoard = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const leapers = (deltas) => Array.from({ length: 64 }, (_, s) => deltas
  .map(([dr, dc]) => [(s >> 3) + dr, (s & 7) + dc])
  .filter(([r, c]) => onBoard(r, c))
  .map(([r, c]) => r * 8 + c));
const sliders = (dirs) => Array.from({ length: 64 }, (_, s) => dirs.map(([dr, dc]) => {
  const ray = [];
  for (let r = (s >> 3) + dr, c = (s & 7) + dc; onBoard(r, c); r += dr, c += dc) ray.push(r * 8 + c);
  return ray;
}).filter((ray) => ray.length));

const KNIGHT_TARGETS = leapers([[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]);
const KING_TARGETS = leapers([[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]);
const ROOK_RAYS = sliders([[-1, 0], [1, 0], [0, -1], [0, 1]]);
const BISHOP_RAYS = sliders([[-1, -1], [-1, 1], [1, -1], [1, 1]]);

/** Moving from or to these squares takes castling rights away (king and rook home squares). */
const CASTLE_MASK = new Int8Array(64).fill(15);
CASTLE_MASK[60] = 15 & ~(WK | WQ);
CASTLE_MASK[63] = 15 & ~WK;
CASTLE_MASK[56] = 15 & ~WQ;
CASTLE_MASK[4] = 15 & ~(BK | BQ);
CASTLE_MASK[7] = 15 & ~BK;
CASTLE_MASK[0] = 15 & ~BQ;

// ---- Zobrist keys: 32-bit, from a fixed seed so hashes are stable between runs ----
const zrand = mulberry32(0x5eed);
const zint = () => Math.floor(zrand() * 0x100000000) | 0;
const Z_PIECE = Int32Array.from({ length: 13 * 64 }, zint);
const Z_CASTLE = Int32Array.from({ length: 16 }, zint);
const Z_EP = Int32Array.from({ length: 8 }, zint);
const Z_TURN = zint();
const zp = (piece, sq) => Z_PIECE[(piece + 6) * 64 + sq];

// ---- squares and moves ----
export const squareName = (sq) => `${FILES[sq & 7]}${8 - (sq >> 3)}`;
export function parseSquare(name) {
  const m = /^([a-h])([1-8])$/.exec(name);
  return m ? (8 - Number(m[2])) * 8 + FILES.indexOf(m[1]) : -1;
}
/** Light squares are the ones where row + col is even: a8 and h1 are light. */
export const isLightSquare = (sq) => (((sq >> 3) + (sq & 7)) & 1) === 0;

const encode = (from, to, promo = 0, flags = 0) => from | (to << 6) | (promo << 12) | flags;
export const moveFrom = (m) => m & 63;
export const moveTo = (m) => (m >> 6) & 63;
export const movePromo = (m) => (m >> 12) & 7;
export const isCastle = (m) => (m & FLAG_CASTLE) !== 0;
export const isEnPassant = (m) => (m & FLAG_EP) !== 0;
/** 'e2e4' / 'e7e8q' style text, used by tests and debugging. */
export const moveToUci = (m) => `${squareName(moveFrom(m))}${squareName(moveTo(m))}${movePromo(m) ? 'nbrq'[movePromo(m) - 2] : ''}`;

// ---- positions ----
function computeHash(pos) {
  let h = 0;
  for (let s = 0; s < 64; s++) if (pos.board[s]) h ^= zp(pos.board[s], s);
  h ^= Z_CASTLE[pos.castling];
  if (pos.ep >= 0) h ^= Z_EP[pos.ep & 7];
  if (pos.turn === BLACK) h ^= Z_TURN;
  return h;
}

export function parseFen(fen) {
  const [placement = '', active = 'w', castle = '-', ep = '-', half = '0', full = '1'] = String(fen).trim().split(/\s+/);
  const rows = placement.split('/');
  if (rows.length !== 8) throw new Error(`Bad FEN: ${fen}`);
  const board = new Int8Array(64);
  rows.forEach((row, r) => {
    let c = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '8') { c += Number(ch); continue; }
      const type = 'pnbrqk'.indexOf(ch.toLowerCase()) + 1;
      if (!type || c > 7) throw new Error(`Bad FEN: ${fen}`);
      board[r * 8 + c] = ch === ch.toLowerCase() ? -type : type;
      c++;
    }
    if (c !== 8) throw new Error(`Bad FEN: ${fen}`);
  });
  const kings = [board.indexOf(KING), board.indexOf(-KING)];
  if (kings.includes(-1) || board.filter((p) => p === KING).length !== 1 || board.filter((p) => p === -KING).length !== 1) throw new Error(`Bad FEN: ${fen}`);
  let castling = 0;
  if (castle.includes('K') && board[60] === KING && board[63] === ROOK) castling |= WK;
  if (castle.includes('Q') && board[60] === KING && board[56] === ROOK) castling |= WQ;
  if (castle.includes('k') && board[4] === -KING && board[7] === -ROOK) castling |= BK;
  if (castle.includes('q') && board[4] === -KING && board[0] === -ROOK) castling |= BQ;
  const pos = {
    board, kings, castling,
    turn: active === 'b' ? BLACK : WHITE,
    ep: ep === '-' ? -1 : parseSquare(ep),
    halfmove: Number(half) || 0,
    fullmove: Number(full) || 1,
    hash: 0,
  };
  pos.hash = computeHash(pos);
  return pos;
}

export function toFen(pos) {
  const rows = [];
  for (let r = 0; r < 8; r++) {
    let row = '';
    let gap = 0;
    for (let c = 0; c < 8; c++) {
      const p = pos.board[r * 8 + c];
      if (!p) { gap++; continue; }
      if (gap) { row += gap; gap = 0; }
      const letter = LETTERS[Math.abs(p)];
      row += p > 0 ? letter : letter.toLowerCase();
    }
    rows.push(gap ? row + gap : row);
  }
  const castle = [[WK, 'K'], [WQ, 'Q'], [BK, 'k'], [BQ, 'q']].filter(([bit]) => pos.castling & bit).map(([, ch]) => ch).join('') || '-';
  return `${rows.join('/')} ${pos.turn === WHITE ? 'w' : 'b'} ${castle} ${pos.ep >= 0 ? squareName(pos.ep) : '-'} ${pos.halfmove} ${pos.fullmove}`;
}

/** Everything that decides whether two positions repeat: pieces, side to move, castling and en passant. */
export const positionKey = (pos) => toFen(pos).split(' ').slice(0, 4).join(' ');

export function clonePosition(pos) {
  return { ...pos, board: pos.board.slice(), kings: pos.kings.slice() };
}

// ---- attacks ----
/** Whether `sq` is attacked by any piece of colour `by`. Allocates nothing. */
export function isAttacked(board, sq, by) {
  const r = sq >> 3;
  const c = sq & 7;
  const pr = r + by; // White pawns attack upwards, so a white attacker sits one row below
  if (pr >= 0 && pr < 8) {
    const pawn = PAWN * by;
    if (c > 0 && board[pr * 8 + c - 1] === pawn) return true;
    if (c < 7 && board[pr * 8 + c + 1] === pawn) return true;
  }
  const knight = KNIGHT * by;
  for (const t of KNIGHT_TARGETS[sq]) if (board[t] === knight) return true;
  const king = KING * by;
  for (const t of KING_TARGETS[sq]) if (board[t] === king) return true;
  const queen = QUEEN * by;
  const rook = ROOK * by;
  for (const ray of ROOK_RAYS[sq]) {
    for (const t of ray) { const p = board[t]; if (p) { if (p === rook || p === queen) return true; break; } }
  }
  const bishop = BISHOP * by;
  for (const ray of BISHOP_RAYS[sq]) {
    for (const t of ray) { const p = board[t]; if (p) { if (p === bishop || p === queen) return true; break; } }
  }
  return false;
}

export const inCheck = (pos) => isAttacked(pos.board, pos.kings[pos.turn === WHITE ? 0 : 1], -pos.turn);

// ---- move generation ----
function pushPawnMove(out, from, to, promoting, capturesOnly) {
  if (!promoting) { out.push(encode(from, to)); return; }
  out.push(encode(from, to, QUEEN));
  if (capturesOnly) return; // the search only looks at queening in its capture-only pass
  out.push(encode(from, to, KNIGHT), encode(from, to, ROOK), encode(from, to, BISHOP));
}

/** Pseudo-legal moves (the king may be left in check). `capturesOnly` adds captures and queening only. */
function generate(pos, out, capturesOnly) {
  const { board, turn } = pos;
  const dir = -8 * turn;
  const startRow = turn === WHITE ? 6 : 1;
  const lastRow = turn === WHITE ? 0 : 7;
  for (let s = 0; s < 64; s++) {
    const p = board[s] * turn;
    if (p <= 0) continue;
    if (p === PAWN) {
      const one = s + dir;
      const promoting = one >> 3 === lastRow;
      if (board[one] === EMPTY && (!capturesOnly || promoting)) {
        pushPawnMove(out, s, one, promoting, capturesOnly);
        if (!capturesOnly && s >> 3 === startRow && board[one + dir] === EMPTY) out.push(encode(s, one + dir, 0, FLAG_DOUBLE));
      }
      const c = s & 7;
      for (let dc = -1; dc <= 1; dc += 2) {
        if (c + dc < 0 || c + dc > 7) continue;
        const t = one + dc;
        if (board[t] * turn < 0) pushPawnMove(out, s, t, promoting, capturesOnly);
        else if (t === pos.ep) out.push(encode(s, t, 0, FLAG_EP));
      }
    } else if (p === KNIGHT || p === KING) {
      for (const t of (p === KNIGHT ? KNIGHT_TARGETS : KING_TARGETS)[s]) {
        const q = board[t] * turn;
        if (q < 0 || (q === 0 && !capturesOnly)) out.push(encode(s, t));
      }
    } else {
      const rays = p === BISHOP ? BISHOP_RAYS[s] : p === ROOK ? ROOK_RAYS[s] : null;
      for (const set of rays ? [rays] : [ROOK_RAYS[s], BISHOP_RAYS[s]]) {
        for (const ray of set) {
          for (const t of ray) {
            const q = board[t] * turn;
            if (q > 0) break;
            if (q < 0) { out.push(encode(s, t)); break; }
            if (!capturesOnly) out.push(encode(s, t));
          }
        }
      }
    }
  }
  if (capturesOnly || !pos.castling) return;
  const enemy = -turn;
  if (turn === WHITE) {
    if ((pos.castling & WK) && !board[61] && !board[62] && !isAttacked(board, 60, enemy) && !isAttacked(board, 61, enemy) && !isAttacked(board, 62, enemy)) out.push(encode(60, 62, 0, FLAG_CASTLE));
    if ((pos.castling & WQ) && !board[59] && !board[58] && !board[57] && !isAttacked(board, 60, enemy) && !isAttacked(board, 59, enemy) && !isAttacked(board, 58, enemy)) out.push(encode(60, 58, 0, FLAG_CASTLE));
  } else {
    if ((pos.castling & BK) && !board[5] && !board[6] && !isAttacked(board, 4, enemy) && !isAttacked(board, 5, enemy) && !isAttacked(board, 6, enemy)) out.push(encode(4, 6, 0, FLAG_CASTLE));
    if ((pos.castling & BQ) && !board[3] && !board[2] && !board[1] && !isAttacked(board, 4, enemy) && !isAttacked(board, 3, enemy) && !isAttacked(board, 2, enemy)) out.push(encode(4, 2, 0, FLAG_CASTLE));
  }
}

const ROOK_HOP = { 62: [63, 61], 58: [56, 59], 6: [7, 5], 2: [0, 3] };

/**
 * Make `m` on `pos` in place and return what `unmakeMove` needs to put it back. The move must come
 * from `legalMoves` (or the pseudo-legal generator); nothing is checked here.
 */
export function makeMove(pos, m) {
  const b = pos.board;
  const from = m & 63;
  const to = (m >> 6) & 63;
  const piece = b[from];
  const turn = pos.turn;
  const undo = { captured: b[to], castling: pos.castling, ep: pos.ep, halfmove: pos.halfmove, hash: pos.hash };
  let h = pos.hash ^ zp(piece, from);
  if (undo.captured) h ^= zp(undo.captured, to);
  if (m & FLAG_EP) {
    const cap = to + 8 * turn;
    undo.captured = b[cap];
    b[cap] = EMPTY;
    h ^= zp(undo.captured, cap);
  }
  const promo = (m >> 12) & 7;
  const placed = promo ? promo * turn : piece;
  b[to] = placed;
  b[from] = EMPTY;
  h ^= zp(placed, to);
  if (m & FLAG_CASTLE) {
    const [rf, rt] = ROOK_HOP[to];
    const rook = b[rf];
    b[rt] = rook;
    b[rf] = EMPTY;
    h ^= zp(rook, rf) ^ zp(rook, rt);
  }
  if (piece === KING * turn) pos.kings[turn === WHITE ? 0 : 1] = to;
  h ^= Z_CASTLE[pos.castling];
  pos.castling &= CASTLE_MASK[from] & CASTLE_MASK[to];
  h ^= Z_CASTLE[pos.castling];
  if (pos.ep >= 0) h ^= Z_EP[pos.ep & 7];
  pos.ep = -1;
  if (m & FLAG_DOUBLE) {
    // Only record the en passant square when an enemy pawn could actually take, so positions repeat as players expect.
    const c = to & 7;
    const enemyPawn = -PAWN * turn;
    if ((c > 0 && b[to - 1] === enemyPawn) || (c < 7 && b[to + 1] === enemyPawn)) {
      pos.ep = (from + to) >> 1;
      h ^= Z_EP[pos.ep & 7];
    }
  }
  pos.halfmove = piece === PAWN * turn || undo.captured ? 0 : pos.halfmove + 1;
  if (turn === BLACK) pos.fullmove++;
  pos.turn = -turn;
  pos.hash = h ^ Z_TURN;
  return undo;
}

export function unmakeMove(pos, m, undo) {
  const b = pos.board;
  const from = m & 63;
  const to = (m >> 6) & 63;
  const turn = -pos.turn;
  pos.turn = turn;
  const piece = (m >> 12) & 7 ? PAWN * turn : b[to];
  b[from] = piece;
  if (m & FLAG_EP) {
    b[to] = EMPTY;
    b[to + 8 * turn] = undo.captured;
  } else {
    b[to] = undo.captured;
  }
  if (m & FLAG_CASTLE) {
    const [rf, rt] = ROOK_HOP[to];
    b[rf] = b[rt];
    b[rt] = EMPTY;
  }
  if (piece === KING * turn) pos.kings[turn === WHITE ? 0 : 1] = from;
  pos.castling = undo.castling;
  pos.ep = undo.ep;
  pos.halfmove = undo.halfmove;
  pos.hash = undo.hash;
  if (turn === BLACK) pos.fullmove--;
}

/** Legal moves for the side to move. `capturesOnly` keeps captures, en passant and queening. */
export function legalMoves(pos, capturesOnly = false) {
  const pseudo = [];
  generate(pos, pseudo, capturesOnly);
  const out = [];
  const me = pos.turn;
  const k = me === WHITE ? 0 : 1;
  for (const m of pseudo) {
    const undo = makeMove(pos, m);
    if (!isAttacked(pos.board, pos.kings[k], -me)) out.push(m);
    unmakeMove(pos, m, undo);
  }
  return out;
}

/** Leaf-node count to `depth`: the standard check that move generation is exactly right. */
export function perft(pos, depth) {
  if (depth === 0) return 1;
  const moves = legalMoves(pos);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) {
    const undo = makeMove(pos, m);
    n += perft(pos, depth - 1);
    unmakeMove(pos, m, undo);
  }
  return n;
}

/** Neither side can ever mate: bare kings, one minor piece, or bishops that all stand on one colour. */
export function insufficientMaterial(board) {
  let minors = 0;
  let knights = 0;
  let lightBishops = 0;
  let darkBishops = 0;
  for (let s = 0; s < 64; s++) {
    const t = Math.abs(board[s]);
    if (t === PAWN || t === ROOK || t === QUEEN) return false;
    if (t === KNIGHT) { knights++; minors++; }
    if (t === BISHOP) { minors++; if (isLightSquare(s)) lightBishops++; else darkBishops++; }
  }
  if (minors <= 1) return true;
  return knights === 0 && (lightBishops === 0 || darkBishops === 0);
}

/** Standard Algebraic Notation for `m`, with + or # appended. `legal` saves regenerating the moves. */
export function toSan(pos, m, legal = legalMoves(pos)) {
  const from = moveFrom(m);
  const to = moveTo(m);
  const piece = pos.board[from];
  const type = Math.abs(piece);
  let san;
  if (m & FLAG_CASTLE) {
    san = (to & 7) === 6 ? 'O-O' : 'O-O-O';
  } else {
    const capture = pos.board[to] !== EMPTY || (m & FLAG_EP) !== 0;
    if (type === PAWN) {
      san = `${capture ? `${FILES[from & 7]}x` : ''}${squareName(to)}${movePromo(m) ? `=${LETTERS[movePromo(m)]}` : ''}`;
    } else {
      const rivals = legal.filter((o) => moveTo(o) === to && moveFrom(o) !== from && pos.board[moveFrom(o)] === piece);
      let which = '';
      if (rivals.length) {
        if (!rivals.some((o) => (moveFrom(o) & 7) === (from & 7))) which = FILES[from & 7];
        else if (!rivals.some((o) => moveFrom(o) >> 3 === from >> 3)) which = String(8 - (from >> 3));
        else which = squareName(from);
      }
      san = `${LETTERS[type]}${which}${capture ? 'x' : ''}${squareName(to)}`;
    }
  }
  const undo = makeMove(pos, m);
  const check = inCheck(pos);
  const mate = check && legalMoves(pos).length === 0;
  unmakeMove(pos, m, undo);
  return san + (mate ? '#' : check ? '+' : '');
}

// ---- a game: the rules plus history, results and undo, for the window ----

export function createGame({ human = WHITE, fen = START_FEN } = {}) {
  const pos = parseFen(fen);
  const game = {
    pos, human,
    state: 'playing',
    result: null, // 'checkmate' | 'stalemate' | 'repetition' | 'fifty' | 'material'
    winner: null, // WHITE, BLACK, or 0 for a draw
    history: [], // { move, undo, san, turn }
    lastMove: null,
    startTurn: pos.turn,
    startFullmove: pos.fullmove,
  };
  const keys = [positionKey(pos)];
  let legal = legalMoves(pos);

  function settle() {
    legal = legalMoves(pos);
    if (!legal.length) {
      game.state = 'over';
      if (inCheck(pos)) { game.result = 'checkmate'; game.winner = -pos.turn; } else { game.result = 'stalemate'; game.winner = 0; }
    } else if (insufficientMaterial(pos.board)) {
      game.state = 'over'; game.result = 'material'; game.winner = 0;
    } else if (keys.filter((k) => k === keys[keys.length - 1]).length >= 3) {
      game.state = 'over'; game.result = 'repetition'; game.winner = 0;
    } else if (pos.halfmove >= 100) {
      game.state = 'over'; game.result = 'fifty'; game.winner = 0;
    } else {
      game.state = 'playing'; game.result = null; game.winner = null;
    }
  }

  const find = (from, to, promo) => legal.find((m) => moveFrom(m) === from && moveTo(m) === to && (!movePromo(m) || movePromo(m) === (promo || QUEEN)));

  /** Play `move` (a packed move from `moves()`). Returns what happened, or null if it isn't legal now. */
  function playMove(move) {
    if (game.state !== 'playing' || !legal.includes(move)) return null;
    const san = toSan(pos, move, legal);
    const turn = pos.turn;
    const undo = makeMove(pos, move);
    keys.push(positionKey(pos));
    game.history.push({ move, undo, san, turn });
    game.lastMove = { from: moveFrom(move), to: moveTo(move) };
    settle();
    return { move, san, captured: undo.captured, check: inCheck(pos), castle: isCastle(move), promo: movePromo(move) };
  }

  /** Play from → to. `promo` picks the piece a pawn becomes (a queen if left out). */
  function play(from, to, promo) {
    const move = find(from, to, promo);
    return move === undefined ? null : playMove(move);
  }

  function takeBack() {
    const last = game.history.pop();
    unmakeMove(pos, last.move, last.undo);
    keys.pop();
    const prev = game.history[game.history.length - 1];
    game.lastMove = prev ? { from: moveFrom(prev.move), to: moveTo(prev.move) } : null;
    return last;
  }

  /** Take back the human's last move and everything the computer did after it. */
  function undoPair() {
    if (!game.history.some((h) => h.turn === game.human)) return false;
    while (takeBack().turn !== game.human);
    settle();
    return true;
  }

  settle();

  return Object.assign(game, {
    play, playMove, undoPair,
    turn: () => pos.turn,
    moves: () => (game.state === 'playing' ? legal.slice() : []),
    /** Destination squares for the piece on `from`, or [] when it can't move. */
    targets: (from) => (game.state === 'playing' ? [...new Set(legal.filter((m) => moveFrom(m) === from).map(moveTo))] : []),
    isPromotion: (from, to) => legal.some((m) => moveFrom(m) === from && moveTo(m) === to && movePromo(m) !== 0),
    inCheck: () => inCheck(pos),
    /** Zobrist hashes of every position so far, oldest first, for the search's repetition check. */
    hashes: () => [...game.history.map((h) => h.undo.hash), pos.hash],
    fen: () => toFen(pos),
  });
}
