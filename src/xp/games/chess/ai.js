// Chess computer player: negamax with alpha-beta pruning, iterative deepening, a capture-only
// quiescence search and check extensions, under a node budget. Pure: no DOM, no timers. Randomness
// only through the `random` function passed in, and the clock only through `now`.
import {
  legalMoves, makeMove, unmakeMove, inCheck, insufficientMaterial, clonePosition,
  moveFrom, moveTo, movePromo, isEnPassant,
  PAWN, BISHOP, ROOK, KING,
} from './engine.js';

/**
 * `noise` is the most, in centipawns, that a level may misjudge a move by: Beginner trades a pawn
 * away now and then, Intermediate mostly varies its openings, Expert plays its best move.
 */
export const LEVELS = {
  beginner: { name: 'Beginner', depth: 1, noise: 120, nodes: 20000 },
  intermediate: { name: 'Intermediate', depth: 3, noise: 15, nodes: 100000 },
  expert: { name: 'Expert', depth: 6, noise: 0, nodes: 400000 },
};

export const VALUES = [0, 100, 320, 330, 500, 900, 0];
export const MATE = 100000;
const PHASE = [0, 0, 1, 1, 2, 4, 0]; // 24 at the start; 0 with only kings and pawns left
const OUT_OF_BUDGET = Symbol('out of budget');

// Piece-square tables from White's point of view (index 0 = a8), built from simple rules rather
// than copied from anywhere: knights and bishops like the centre, pawns like to advance in the
// middle, rooks like the seventh rank, and the king hides early and centralises late.
const centre = (s) => Math.abs((s >> 3) - 3.5) + Math.abs((s & 7) - 3.5); // 1 in the middle, 7 in a corner
const table = (fn) => Int16Array.from({ length: 64 }, (_, s) => Math.round(fn(s >> 3, s & 7, s)));
const PST = [
  null,
  table((r, c) => {
    if (r === 0 || r === 7) return 0;
    const advance = 6 - r; // 0 on the home row, 5 one step from queening
    const middle = c === 3 || c === 4 ? 1 : c === 2 || c === 5 ? 0.5 : 0;
    return advance * advance * 3 + middle * (advance === 0 ? -15 : 10 + advance * 2);
  }),
  table((r, c, s) => 30 - 10 * centre(s)),
  table((r, c, s) => 12 - 4 * centre(s) + (r === 7 ? -6 : 0)),
  table((r, c) => (r === 1 ? 15 : 0) + (c === 3 || c === 4 ? 5 : c === 0 || c === 7 ? -3 : 0)),
  table((r, c, s) => 6 - 2 * centre(s)),
  null, // the king blends the two tables below by game phase
];
const KING_EARLY = table((r, c) => {
  if (r === 7) return [15, 25, 10, 0, 0, 10, 25, 15][c];
  if (r === 6) return [5, 5, -5, -15, -15, -5, 5, 5][c];
  return -25 - 10 * (5 - r);
});
const KING_LATE = table((r, c, s) => 28 - 9 * centre(s));

/** Static score in centipawns from the side to move's point of view. */
export function evaluate(pos) {
  const b = pos.board;
  let score = 0;
  let phase = 0;
  const bishops = [0, 0];
  const material = [0, 0];
  for (let s = 0; s < 64; s++) {
    const p = b[s];
    if (!p) continue;
    const type = p > 0 ? p : -p;
    phase += PHASE[type];
    if (type === KING) continue;
    const side = p > 0 ? 0 : 1;
    const v = VALUES[type] + PST[type][p > 0 ? s : s ^ 56];
    score += p > 0 ? v : -v;
    if (type === BISHOP) bishops[side]++;
    if (type !== PAWN) material[side] += VALUES[type];
  }
  if (bishops[0] >= 2) score += 30;
  if (bishops[1] >= 2) score -= 30;
  const early = Math.min(phase, 24);
  const [wk, bk] = pos.kings;
  const kingTerm = (sq) => (KING_EARLY[sq] * early + KING_LATE[sq] * (24 - early)) / 24;
  score += kingTerm(wk) - kingTerm(bk ^ 56);
  // Mop-up: when one side has only its king, drive it to the edge and bring the other king close.
  for (const [strong, weak, sign] of [[0, 1, 1], [1, 0, -1]]) {
    if (material[weak] === 0 && material[strong] >= VALUES[ROOK]) {
      const loser = pos.kings[weak];
      const dist = Math.abs((wk >> 3) - (bk >> 3)) + Math.abs((wk & 7) - (bk & 7));
      score += sign * (12 * centre(loser) + 4 * (14 - dist));
    }
  }
  return Math.round(score * pos.turn) || 0; // rounded the same from either side; never -0
}

/**
 * Pick a move for the side to move in `position` (never modified). Returns
 * `{ move, score, nodes, depth }`; `move` is -1 when there is no legal move. Searches deeper and
 * deeper up to the level's depth and keeps the answer of the deepest search that finished inside
 * `nodeBudget` (the level's own budget by default) and `timeLimitMs`, if given. `history` holds
 * the hashes of earlier positions in the game (oldest first), so the search can see a repetition
 * coming.
 */
export function chooseMove(position, {
  level = 'intermediate',
  random = Math.random,
  nodeBudget,
  timeLimitMs = Infinity,
  now = () => Date.now(),
  history = [],
} = {}) {
  const cfg = typeof level === 'string' ? (LEVELS[level] ?? LEVELS.intermediate) : level;
  const budget = nodeBudget ?? cfg.nodes ?? 100000;
  const pos = clonePosition(position);
  const rootMoves = legalMoves(pos);
  if (!rootMoves.length) return { move: -1, score: inCheck(pos) ? -MATE : 0, nodes: 0, depth: 0 };
  if (rootMoves.length === 1) return { move: rootMoves[0], score: 0, nodes: 0, depth: 0 };

  const noise = cfg.noise ?? 0;
  const jitter = new Map(rootMoves.map((m) => [m, noise ? Math.round((random() * 2 - 1) * noise) : 0]));
  const deadline = now() + timeLimitMs;
  const killers = [];
  const stack = [...history.slice(-100), pos.hash]; // hashes along the game and the current line
  let nodes = 0;

  function tick() {
    if (nodes >= budget) throw OUT_OF_BUDGET;
    nodes++;
    if ((nodes & 1023) === 0 && now() > deadline) throw OUT_OF_BUDGET;
  }

  function isDraw() {
    if (pos.halfmove >= 100 || insufficientMaterial(pos.board)) return true;
    const top = stack.length - 1;
    for (let i = top - 2; i >= 0 && i >= top - pos.halfmove; i -= 2) if (stack[i] === pos.hash) return true;
    return false;
  }

  function moveScore(m, ply) {
    const victim = isEnPassant(m) ? PAWN : Math.abs(pos.board[moveTo(m)]);
    const promo = movePromo(m);
    if (victim) return 100000 + VALUES[victim] * 10 - Math.abs(pos.board[moveFrom(m)]) + (promo ? VALUES[promo] : 0);
    if (promo) return 90000 + VALUES[promo];
    const k = killers[ply];
    if (k && k[0] === m) return 80000;
    if (k && k[1] === m) return 79000;
    const piece = pos.board[moveFrom(m)];
    const type = Math.abs(piece);
    if (type === KING) return 0;
    const flip = piece > 0 ? 0 : 56;
    return PST[type][moveTo(m) ^ flip] - PST[type][moveFrom(m) ^ flip];
  }
  function ordered(moves, ply) {
    const scored = moves.map((m) => ({ m, s: moveScore(m, ply) }));
    scored.sort((a, b) => b.s - a.s);
    return scored.map((x) => x.m);
  }

  function quiesce(alpha, beta, ply) {
    tick();
    const stand = evaluate(pos);
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    for (const m of ordered(legalMoves(pos, true), ply)) {
      const undo = makeMove(pos, m);
      const v = -quiesce(-beta, -alpha, ply + 1);
      unmakeMove(pos, m, undo);
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }

  function search(depth, alpha, beta, ply) {
    tick();
    if (isDraw()) return 0;
    const checked = inCheck(pos);
    if (checked && ply < 2 * cfg.depth + 4) depth++; // look one move further at a check
    if (depth <= 0) return quiesce(alpha, beta, ply);
    const moves = legalMoves(pos);
    if (!moves.length) return checked ? -MATE + ply : 0;
    let best = -Infinity;
    for (const m of ordered(moves, ply)) {
      const undo = makeMove(pos, m);
      stack.push(pos.hash);
      const v = -search(depth - 1, -beta, -alpha, ply + 1);
      stack.pop();
      unmakeMove(pos, m, undo);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) {
        if (!pos.board[moveTo(m)] && !movePromo(m) && !isEnPassant(m)) {
          const k = killers[ply] ?? (killers[ply] = [0, 0]);
          if (k[0] !== m) { k[1] = k[0]; k[0] = m; }
        }
        break;
      }
    }
    return best;
  }

  /**
   * One full-width pass over the root moves. A move only needs an exact score if its jitter could
   * still carry it past the best one, so the window opens `2 × noise` below the best score so far.
   */
  function searchRoot(depth, order) {
    let bestTrue = -Infinity;
    let best = { move: order[0], score: -Infinity, rank: -Infinity };
    const scores = new Map();
    for (const m of order) {
      const floor = bestTrue === -Infinity ? -Infinity : bestTrue - 2 * noise;
      const undo = makeMove(pos, m);
      stack.push(pos.hash);
      const v = -search(depth - 1, -Infinity, -floor, 1);
      stack.pop();
      unmakeMove(pos, m, undo);
      scores.set(m, v);
      if (v > bestTrue) bestTrue = v;
      if (v <= floor) continue;
      const decided = Math.abs(v) > MATE - 1000; // never blur a forced mate
      const rank = decided ? v * 2 : v + jitter.get(m);
      if (rank > best.rank) best = { move: m, score: v, rank };
    }
    return { ...best, scores };
  }

  let order = ordered(rootMoves, 0);
  let result = { move: order[0], score: 0, depth: 0 };
  for (let depth = 1; depth <= cfg.depth; depth++) {
    try {
      const pass = searchRoot(depth, order);
      result = { move: pass.move, score: pass.score || 0, depth }; // negamax hands back -0 for a draw
      order = order.slice().sort((a, b) => (b === pass.move) - (a === pass.move) || pass.scores.get(b) - pass.scores.get(a));
      if (pass.score > MATE - 1000) break; // a forced mate: deeper search won't find a shorter one
    } catch (err) {
      if (err !== OUT_OF_BUDGET) throw err;
      break;
    }
  }
  return { ...result, nodes };
}

/** Material balance in pawns for display: positive when White is ahead. */
export function materialBalance(board) {
  let total = 0;
  for (const p of board) if (p) total += Math.sign(p) * VALUES[Math.abs(p)];
  return total / 100;
}
