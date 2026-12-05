// Reversi computer player: negamax with alpha-beta pruning and iterative deepening under a node budget.
// Pure: no DOM, no timers. Randomness only through the `random` function passed in.
import { legalMoves, applyMove, countDiscs, EMPTY } from './engine.js';

export const LEVELS = {
  beginner: { name: 'Beginner', depth: 1, randomness: 0.25 },
  intermediate: { name: 'Intermediate', depth: 3 },
  expert: { name: 'Expert', depth: 5, exactAt: 10 },
};

/** Square values: corners are gold, the squares that hand a corner to the opponent are poison. */
export const WEIGHTS = Int16Array.from([
  100, -20, 10, 5, 5, 10, -20, 100,
  -20, -50, -2, -2, -2, -2, -50, -20,
  10, -2, 1, 1, 1, 1, -2, 10,
  5, -2, 1, 1, 1, 1, -2, 5,
  5, -2, 1, 1, 1, 1, -2, 5,
  10, -2, 1, 1, 1, 1, -2, 10,
  -20, -50, -2, -2, -2, -2, -50, -20,
  100, -20, 10, 5, 5, 10, -20, 100,
]);
const CORNERS = [0, 7, 56, 63];
const WIN = 10000;
const OUT_OF_BUDGET = Symbol('out of budget');

/** Final score from `player`'s side: a win always beats any heuristic value. */
function terminal(board, player) {
  const { black, white } = countDiscs(board);
  const diff = (black - white) * player;
  return diff === 0 ? 0 : Math.sign(diff) * WIN + diff;
}

export function evaluate(board, player) {
  let positional = 0;
  for (let i = 0; i < 64; i++) positional += WEIGHTS[i] * board[i];
  const mobility = legalMoves(board, player).length - legalMoves(board, -player).length;
  let corners = 0;
  for (const c of CORNERS) corners += board[c];
  return positional * player + 5 * mobility + 25 * corners * player;
}

const byWeight = (moves) => moves.slice().sort((a, b) => WEIGHTS[b] - WEIGHTS[a] || a - b);

/**
 * Pick a move for `player`. Returns `{ index, nodes, depth }`; `index` is -1 when there is no legal
 * move. Searches deeper and deeper until `depth` (or, near the end, to the last square) and keeps
 * the answer of the deepest search that finished inside `nodeBudget`.
 */
export function chooseMove(board, player, { level = 'intermediate', random = Math.random, nodeBudget = 200000 } = {}) {
  const cfg = typeof level === 'string' ? (LEVELS[level] ?? LEVELS.intermediate) : level;
  const moves = byWeight(legalMoves(board, player));
  if (!moves.length) return { index: -1, nodes: 0, depth: 0 };
  if (cfg.randomness && random() < cfg.randomness) return { index: moves[Math.floor(random() * moves.length)], nodes: 0, depth: 0 };
  if (moves.length === 1) return { index: moves[0], nodes: 0, depth: 0 };

  let empties = 0;
  for (let i = 0; i < 64; i++) if (board[i] === EMPTY) empties++;
  const exact = Boolean(cfg.exactAt) && empties <= cfg.exactAt;
  const maxDepth = exact ? empties : cfg.depth;
  let nodes = 0;

  function negamax(b, p, depth, alpha, beta) {
    if (nodes >= nodeBudget) throw OUT_OF_BUDGET;
    nodes++;
    const own = legalMoves(b, p);
    if (!own.length) {
      if (!legalMoves(b, -p).length) return terminal(b, p);
      return -negamax(b, -p, depth, -beta, -alpha); // a pass costs no depth; the other side can move
    }
    if (depth === 0) return exact ? terminal(b, p) : evaluate(b, p);
    let best = -Infinity;
    for (const m of byWeight(own)) {
      const v = -negamax(applyMove(b, p, m).board, -p, depth - 1, -beta, -alpha);
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    return best;
  }

  let bestIndex = moves[0];
  let doneDepth = 0;
  for (let depth = 1; depth <= maxDepth; depth++) {
    try {
      let alpha = -Infinity;
      let choice = moves[0];
      for (const m of moves) {
        const v = -negamax(applyMove(board, player, m).board, -player, depth - 1, -Infinity, -alpha);
        if (v > alpha) { alpha = v; choice = m; }
      }
      bestIndex = choice;
      doneDepth = depth;
    } catch (err) {
      if (err !== OUT_OF_BUDGET) throw err;
      break;
    }
  }
  return { index: bestIndex, nodes, depth: doneDepth };
}
