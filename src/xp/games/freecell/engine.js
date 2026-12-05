// FreeCell rules. Pure: no DOM, no timers. The last element of every pile is its top card.
import { card, createDeck, shuffle, mulberry32, isRed } from '../shared/deck.js';

/** Game numbers run 1..MAX_GAME and seed our own shuffle, so "Game #N" is always the same deal. */
export const MAX_GAME = 1000000;

export function canStackOnCascade(c, column) {
  if (column.length === 0) return true;
  const top = column[column.length - 1];
  return isRed(top.suit) !== isRed(c.suit) && top.rank === c.rank + 1;
}

export function canPlaceOnFoundation(c, pile) {
  if (pile.length === 0) return c.rank === 1;
  const top = pile[pile.length - 1];
  return top.suit === c.suit && top.rank === c.rank - 1;
}

/** A descending run in alternating colours: the only thing that moves as a unit. */
export function isRun(cards) {
  for (let i = 1; i < cards.length; i++) {
    if (cards[i].rank !== cards[i - 1].rank - 1 || isRed(cards[i].suit) === isRed(cards[i - 1].suit)) return false;
  }
  return true;
}

const foundationRank = (foundations, suit) => foundations.find((p) => p.length && p[0].suit === suit)?.length ?? 0;

/**
 * Safe to send home automatically: aces and twos always; any other card once both foundations of
 * the opposite colour hold its rank − 1, so no card that could still need it as a target is left.
 */
export function isSafe(c, foundations) {
  if (c.rank <= 2) return true;
  const opposite = isRed(c.suit) ? ['S', 'C'] : ['H', 'D'];
  return opposite.every((suit) => foundationRank(foundations, suit) >= c.rank - 1);
}

export function createGame({ number = 1 } = {}) {
  const deck = shuffle(createDeck(), mulberry32(number));
  const cascades = Array.from({ length: 8 }, () => []);
  deck.forEach((c, i) => { c.faceUp = true; cascades[i % 8].push(c); });
  return fromState({ number, cascades });
}

const clone = (value) => JSON.parse(JSON.stringify(value));
const capitalize = (s) => s[0].toUpperCase() + s.slice(1);

/** Build a game from explicit piles. Entries may be ids ('H12') or card objects; every card is face up. */
export function fromState({ number = 0, cascades = [[], [], [], [], [], [], [], []], cells = [null, null, null, null], foundations = [[], [], [], []], moves = 0 } = {}) {
  const norm = (c) => (c === null ? null : typeof c === 'string' ? card(c) : { ...c, faceUp: true });
  const game = {
    number, moves, state: 'playing',
    cascades: cascades.map((col) => col.map(norm)),
    cells: cells.map(norm),
    foundations: foundations.map((pile) => pile.map(norm)),
    history: [],
  };

  const cardsLeft = () => 52 - game.foundations.reduce((n, p) => n + p.length, 0);
  const isWon = () => cardsLeft() === 0;

  function peek(loc) {
    if (!loc) return [];
    if (loc.type === 'cascade') {
      const run = game.cascades[loc.col]?.slice(loc.index) ?? [];
      return run.length && isRun(run) ? run : [];
    }
    if (loc.type === 'cell') return game.cells[loc.index] ? [game.cells[loc.index]] : [];
    return []; // cards never come back off a foundation
  }

  function locate(id) {
    for (let col = 0; col < 8; col++) {
      const index = game.cascades[col].findIndex((c) => c.id === id);
      if (index >= 0) return { type: 'cascade', col, index };
    }
    const cell = game.cells.findIndex((c) => c?.id === id);
    if (cell >= 0) return { type: 'cell', index: cell };
    const f = game.foundations.findIndex((p) => p.some((c) => c.id === id));
    return f >= 0 ? { type: 'foundation', index: f } : null;
  }

  function maxMovable(toEmptyColumn) {
    const freeCells = game.cells.filter((c) => c === null).length;
    const emptyColumns = game.cascades.filter((c) => c.length === 0).length - (toEmptyColumn ? 1 : 0);
    return (freeCells + 1) * 2 ** Math.max(0, emptyColumns);
  }

  const sameLoc = (a, b) => a.type === b.type && (a.type === 'cascade' ? a.col === b.col : a.index === b.index);

  /** The cards `source` would move to `target`, or null if the move is illegal. Never mutates. */
  function check(source, target) {
    if (!source || !target || sameLoc(source, target)) return null;
    const cards = peek(source);
    if (!cards.length) return null;
    if (target.type === 'foundation') {
      return cards.length === 1 && canPlaceOnFoundation(cards[0], game.foundations[target.index]) ? cards : null;
    }
    if (target.type === 'cell') {
      return cards.length === 1 && game.cells[target.index] === null ? cards : null;
    }
    if (target.type === 'cascade') {
      const column = game.cascades[target.col];
      if (!column || !canStackOnCascade(cards[0], column)) return null;
      return cards.length <= maxMovable(column.length === 0) ? cards : null;
    }
    return null;
  }

  /** Why a move fails because of its size, for the status bar; null when size is not the problem. */
  function tooManyCards(source, target) {
    const cards = peek(source);
    if (target?.type !== 'cascade' || cards.length < 2) return null;
    const column = game.cascades[target.col];
    if (!canStackOnCascade(cards[0], column)) return null;
    const max = maxMovable(column.length === 0);
    return cards.length > max ? { count: cards.length, max } : null;
  }

  function take(source, count) {
    if (source.type === 'cascade') return game.cascades[source.col].splice(game.cascades[source.col].length - count, count);
    const c = game.cells[source.index];
    game.cells[source.index] = null;
    return [c];
  }
  function put(target, cards) {
    if (target.type === 'cascade') game.cascades[target.col].push(...cards);
    else if (target.type === 'cell') game.cells[target.index] = cards[0];
    else game.foundations[target.index].push(...cards);
  }

  function hasLegalMoves() {
    const sources = [];
    game.cascades.forEach((col, c) => { for (let i = 0; i < col.length; i++) sources.push({ type: 'cascade', col: c, index: i }); });
    game.cells.forEach((_, i) => sources.push({ type: 'cell', index: i }));
    const targets = [
      ...game.foundations.map((_, i) => ({ type: 'foundation', index: i })),
      ...game.cells.map((_, i) => ({ type: 'cell', index: i })),
      ...game.cascades.map((_, c) => ({ type: 'cascade', col: c })),
    ];
    return sources.some((s) => targets.some((t) => check(s, t)));
  }

  function refreshState() {
    if (isWon()) game.state = 'won';
    else game.state = hasLegalMoves() ? 'playing' : 'stuck';
  }

  function moveStack(source, target) {
    if (game.state !== 'playing') return null;
    const cards = check(source, target);
    if (!cards) return null;
    game.history.push(clone({ cascades: game.cascades, cells: game.cells, foundations: game.foundations, moves: game.moves }));
    put(target, take(source, cards.length));
    game.moves++;
    refreshState();
    return { kind: `${source.type}To${capitalize(target.type)}`, count: cards.length };
  }

  function autoToFoundation(source) {
    const cards = peek(source);
    if (cards.length !== 1) return null;
    const index = game.foundations.findIndex((pile) => canPlaceOnFoundation(cards[0], pile));
    return index < 0 ? null : moveStack(source, { type: 'foundation', index });
  }

  function toFreeCell(source) {
    const index = game.cells.indexOf(null);
    return index < 0 ? null : moveStack(source, { type: 'cell', index });
  }

  /** Send every safe card home. Part of the move that triggered it: no undo entry of its own. */
  function safeAutoMoves() {
    if (game.state !== 'playing') return [];
    const done = [];
    let progress = true;
    while (progress) {
      progress = false;
      const sources = [
        ...game.cells.map((c, i) => (c ? { type: 'cell', index: i } : null)),
        ...game.cascades.map((col, c) => (col.length ? { type: 'cascade', col: c, index: col.length - 1 } : null)),
      ].filter(Boolean);
      for (const source of sources) {
        const [c] = peek(source);
        if (!isSafe(c, game.foundations)) continue;
        const index = game.foundations.findIndex((pile) => canPlaceOnFoundation(c, pile));
        if (index < 0) continue;
        put({ type: 'foundation', index }, take(source, 1));
        done.push({ kind: 'auto', id: c.id, from: source, to: { type: 'foundation', index } });
        progress = true;
        break;
      }
    }
    if (done.length) refreshState();
    return done;
  }

  function undo() {
    const snapshot = game.history.pop();
    if (!snapshot) return false;
    Object.assign(game, snapshot);
    game.state = 'playing';
    return true;
  }

  refreshState();
  return Object.assign(game, { peek, locate, maxMovable, check, tooManyCards, moveStack, autoToFoundation, toFreeCell, safeAutoMoves, hasLegalMoves, undo, isWon, cardsLeft });
}
