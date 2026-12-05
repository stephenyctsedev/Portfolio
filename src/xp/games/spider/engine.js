// Spider Solitaire rules. Pure: no DOM, no timers. The last element of every pile is its top card.
import { card, createDeck, shuffle } from '../shared/deck.js';

/** 104 cards at every difficulty: eight suit-sets drawn from one, two or four suits. */
export const DIFFICULTY = {
  1: { decks: 8, suits: ['S'] },
  2: { decks: 4, suits: ['S', 'H'] },
  4: { decks: 2, suits: ['S', 'H', 'D', 'C'] },
};
export const START_SCORE = 500;
export const RUN_BONUS = 100;
const COLUMNS = 10;

export function createGame({ suits = 1, random = Math.random } = {}) {
  const deck = shuffle(createDeck(DIFFICULTY[suits] ?? DIFFICULTY[1]), random);
  const tableau = Array.from({ length: COLUMNS }, () => []);
  let k = 0;
  for (let col = 0; col < COLUMNS; col++) {
    const n = col < 4 ? 6 : 5;
    for (let i = 0; i < n; i++) {
      const c = deck[k++];
      c.faceUp = i === n - 1;
      tableau[col].push(c);
    }
  }
  return fromState({ suits, tableau, stock: deck.slice(k) });
}

const clone = (value) => JSON.parse(JSON.stringify(value));

/**
 * Build a game from explicit piles. Tableau entries may be ids (face up) or card objects; stock
 * entries are always face down and are dealt from the end, ten at a time.
 */
export function fromState({ suits = 1, tableau = Array.from({ length: COLUMNS }, () => []), stock = [], completed = [], score = START_SCORE, moves = 0 } = {}) {
  const norm = (c, faceUp) => (typeof c === 'string' ? card(c, faceUp) : { ...c });
  const game = {
    suits, score, moves, state: 'playing', history: [],
    tableau: tableau.map((col) => col.map((c) => norm(c, true))),
    stock: stock.map((c) => ({ ...norm(c, false), faceUp: false })),
    completed: completed.slice(),
  };

  /** Index where the movable run on top of a column starts: face-up, one suit, descending by one. */
  function movableFrom(col) {
    const column = game.tableau[col];
    if (!column?.length) return -1;
    let i = column.length - 1;
    while (i > 0) {
      const below = column[i - 1];
      const here = column[i];
      if (!below.faceUp || below.suit !== here.suit || below.rank !== here.rank + 1) break;
      i--;
    }
    return i;
  }

  function peek(loc) {
    if (loc?.type !== 'tableau') return [];
    const column = game.tableau[loc.col];
    if (!column || loc.index < movableFrom(loc.col) || loc.index >= column.length) return [];
    return column.slice(loc.index);
  }

  function locate(id) {
    for (let col = 0; col < COLUMNS; col++) {
      const index = game.tableau[col].findIndex((c) => c.id === id);
      if (index >= 0) return { type: 'tableau', col, index };
    }
    return game.stock.some((c) => c.id === id) ? { type: 'stock' } : null;
  }

  const canDrop = (cards, col) => {
    const column = game.tableau[col];
    if (!column) return false;
    if (!column.length) return true;
    const top = column[column.length - 1];
    return top.faceUp && top.rank === cards[0].rank + 1;
  };

  function flipTop(col) {
    const top = game.tableau[col][game.tableau[col].length - 1];
    if (top && !top.faceUp) { top.faceUp = true; return true; }
    return false;
  }

  /** Lift a finished King-to-Ace run of one suit off `col`. Returns its suit, or null. */
  function collect(col) {
    const column = game.tableau[col];
    if (column.length < 13) return null;
    const run = column.slice(-13);
    const suit = run[0].suit;
    if (!run.every((c, i) => c.faceUp && c.suit === suit && c.rank === 13 - i)) return null;
    column.splice(column.length - 13, 13);
    game.completed.push(suit);
    game.score += RUN_BONUS;
    flipTop(col);
    return suit;
  }

  const snapshot = () => game.history.push(clone({ tableau: game.tableau, stock: game.stock, completed: game.completed, score: game.score, moves: game.moves }));
  function afterCollect(suits) {
    if (suits.length) game.history = []; // a finished run (and its bonus) cannot be undone and farmed
    if (game.completed.length === 8) game.state = 'won';
  }

  function moveStack(source, target) {
    if (game.state !== 'playing' || source?.type !== 'tableau' || target?.type !== 'tableau' || source.col === target.col) return null;
    const cards = peek(source);
    if (!cards.length || !canDrop(cards, target.col)) return null;
    snapshot();
    game.tableau[source.col].splice(source.index, cards.length);
    game.tableau[target.col].push(...cards);
    const flipped = flipTop(source.col);
    game.score--;
    game.moves++;
    const completedRun = collect(target.col);
    afterCollect(completedRun ? [completedRun] : []);
    return { kind: 'move', count: cards.length, flipped, completedRun };
  }

  function canDeal() {
    if (!game.stock.length) return { ok: false, reason: 'empty-stock' };
    if (game.tableau.some((col) => col.length === 0)) return { ok: false, reason: 'empty-column' };
    return { ok: true, reason: null };
  }

  function deal() {
    if (game.state !== 'playing' || !canDeal().ok) return null;
    snapshot();
    for (let col = 0; col < COLUMNS; col++) {
      const c = game.stock.pop();
      c.faceUp = true;
      game.tableau[col].push(c);
    }
    game.score--;
    game.moves++;
    const runs = [];
    for (let col = 0; col < COLUMNS; col++) { const suit = collect(col); if (suit) runs.push(suit); }
    afterCollect(runs);
    return { kind: 'deal', completedRuns: runs };
  }

  /**
   * Useful moves, best first: building onto the same suit, then moves that turn up a face-down card
   * or empty a column, then any other legal move. Moves that only shuffle a run sideways between two
   * cards of the same rank, and moves of a whole column into an empty one, are left out.
   */
  function hints() {
    const out = [];
    for (let from = 0; from < COLUMNS; from++) {
      const column = game.tableau[from];
      const start = movableFrom(from);
      if (start < 0) continue;
      for (let index = start; index < column.length; index++) {
        const cards = column.slice(index);
        const below = column[index - 1];
        const lateral = below?.faceUp && below.rank === cards[0].rank + 1;
        for (let to = 0; to < COLUMNS; to++) {
          if (to === from || !canDrop(cards, to)) continue;
          const target = game.tableau[to];
          const top = target[target.length - 1];
          let kind;
          if (top && top.suit === cards[0].suit) kind = 'suit';
          else if (index !== start) continue; // splitting a run only pays when it builds a suit
          else if (!top) { if (index === 0) continue; kind = 'empty'; }
          else if (lateral) continue;
          else kind = index === 0 || !below.faceUp ? 'reveal' : 'other';
          out.push({ source: { type: 'tableau', col: from, index }, target: { type: 'tableau', col: to }, kind });
        }
      }
    }
    const rank = { suit: 0, reveal: 1, other: 2, empty: 3 };
    return out.sort((a, b) => rank[a.kind] - rank[b.kind]);
  }

  function undo() {
    const s = game.history.pop();
    if (!s) return false;
    Object.assign(game, s);
    game.state = 'playing';
    return true;
  }

  return Object.assign(game, { movableFrom, peek, locate, moveStack, canDeal, deal, hints, undo });
}
