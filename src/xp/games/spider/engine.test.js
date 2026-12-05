import { describe, it, expect } from 'vitest';
import { createGame, fromState, START_SCORE } from './engine.js';
import { card, mulberry32 } from '../shared/deck.js';

const empty10 = () => Array.from({ length: 10 }, () => []);
const down = (id) => card(id, false);
const run = (suit, from, to, copy = '') => { const out = []; for (let r = from; r >= to; r--) out.push(`${suit}${r}${copy}`); return out; };
const filler = (n, prefix = 'C') => Array.from({ length: n }, (_, i) => down(`${prefix}${(i % 13) + 1}:${i + 1}`));

describe('deal', () => {
  it.each([[1, ['S']], [2, ['H', 'S']], [4, ['C', 'D', 'H', 'S']]])('deals %i-suit games with 104 unique cards', (suits, expected) => {
    const g = createGame({ suits, random: mulberry32(3) });
    const all = [...g.tableau.flat(), ...g.stock];
    expect(all).toHaveLength(104);
    expect(new Set(all.map((c) => c.id)).size).toBe(104);
    expect([...new Set(all.map((c) => c.suit))].sort()).toEqual(expected);
    expect(g.tableau.map((c) => c.length)).toEqual([6, 6, 6, 6, 5, 5, 5, 5, 5, 5]);
    for (const col of g.tableau) col.forEach((c, i) => expect(c.faceUp).toBe(i === col.length - 1));
    expect(g.stock).toHaveLength(50);
    expect(g.score).toBe(START_SCORE);
  });
});

describe('moves', () => {
  it('moves one-suit runs only, onto any suit one rank higher or an empty column', () => {
    const t = empty10();
    t[0] = [down('D2'), 'S9', 'H8', 'H7']; // H8-H7 is the movable run; S9 breaks the suit
    t[1] = ['C9'];
    t[2] = ['S10'];
    for (let c = 3; c < 10; c++) t[c] = ['D1'];
    t[9] = [];
    const g = fromState({ tableau: t });
    expect(g.movableFrom(0)).toBe(2);
    expect(g.peek({ type: 'tableau', col: 0, index: 1 })).toEqual([]);
    expect(g.moveStack({ type: 'tableau', col: 0, index: 1 }, { type: 'tableau', col: 2 })).toBeNull();
    expect(g.moveStack({ type: 'tableau', col: 0, index: 2 }, { type: 'tableau', col: 1 })).toEqual({ kind: 'move', count: 2, flipped: false, completedRun: null });
    expect(g.tableau[1].map((c) => c.id)).toEqual(['C9', 'H8', 'H7']);
    expect(g.moveStack({ type: 'tableau', col: 0, index: 1 }, { type: 'tableau', col: 9 })).toEqual({ kind: 'move', count: 1, flipped: true, completedRun: null });
    expect(g.tableau[0][0].faceUp).toBe(true);
    expect(g.score).toBe(START_SCORE - 2);
    expect(g.moves).toBe(2);
  });
  it('undoes a move together with its score', () => {
    const t = empty10();
    t[0] = ['S5'];
    t[1] = ['H6'];
    const g = fromState({ tableau: t });
    g.moveStack({ type: 'tableau', col: 0, index: 0 }, { type: 'tableau', col: 1 });
    expect(g.undo()).toBe(true);
    expect(g.tableau[0].map((c) => c.id)).toEqual(['S5']);
    expect(g.score).toBe(START_SCORE);
    expect(g.undo()).toBe(false);
  });
});

describe('dealing from the stock', () => {
  it('refuses while a column is empty or the stock is empty', () => {
    const t = empty10();
    for (let c = 0; c < 9; c++) t[c] = ['S1'];
    expect(fromState({ tableau: t, stock: filler(10) }).canDeal()).toEqual({ ok: false, reason: 'empty-column' });
    t[9] = ['S2'];
    expect(fromState({ tableau: t }).canDeal()).toEqual({ ok: false, reason: 'empty-stock' });
    expect(fromState({ tableau: t }).deal()).toBeNull();
  });
  it('puts one face-up card on every column and costs a point', () => {
    const t = empty10().map((_, c) => [`S${c + 1}`]);
    const g = fromState({ tableau: t, stock: filler(20) });
    expect(g.deal()).toEqual({ kind: 'deal', completedRuns: [] });
    expect(g.tableau.every((col) => col.length === 2 && col[1].faceUp)).toBe(true);
    expect(g.stock).toHaveLength(10);
    expect(g.score).toBe(START_SCORE - 1);
  });
});

describe('completed runs', () => {
  it('lifts a finished King-to-Ace suit, scores 100, flips the card under it and forgets undo', () => {
    const t = empty10();
    t[0] = [down('D4'), ...run('S', 13, 2)];
    t[1] = ['S1'];
    const g = fromState({ tableau: t });
    const rec = g.moveStack({ type: 'tableau', col: 1, index: 0 }, { type: 'tableau', col: 0 });
    expect(rec.completedRun).toBe('S');
    expect(g.completed).toEqual(['S']);
    expect(g.tableau[0].map((c) => c.id)).toEqual(['D4']);
    expect(g.tableau[0][0].faceUp).toBe(true);
    expect(g.score).toBe(START_SCORE - 1 + 100);
    expect(g.undo()).toBe(false);
  });
  it('wins on the eighth run', () => {
    const t = empty10();
    t[0] = run('H', 13, 2);
    t[1] = ['H1'];
    const g = fromState({ tableau: t, completed: ['S', 'S', 'S', 'S', 'S', 'S', 'S'] });
    g.moveStack({ type: 'tableau', col: 1, index: 0 }, { type: 'tableau', col: 0 });
    expect(g.state).toBe('won');
    expect(g.moveStack({ type: 'tableau', col: 0, index: 0 }, { type: 'tableau', col: 1 })).toBeNull();
  });
  it('keeps duplicate cards apart by their copy suffix', () => {
    const t = empty10();
    t[0] = ['S7:1'];
    t[1] = ['S7:2'];
    t[2] = ['S8:1'];
    const g = fromState({ tableau: t });
    expect(g.locate('S7:2')).toEqual({ type: 'tableau', col: 1, index: 0 });
    g.moveStack(g.locate('S7:2'), { type: 'tableau', col: 2 });
    expect(g.tableau[2].map((c) => c.id)).toEqual(['S8:1', 'S7:2']);
  });
});

describe('hints', () => {
  it('ranks building a suit above other moves and skips sideways shuffles', () => {
    const t = empty10();
    t[0] = [down('D3'), 'S6'];
    t[1] = ['H7'];
    t[2] = ['S7'];
    t[3] = ['D9', 'C8'];   // C8 already sits on a 9: moving it to another 9 is sideways
    t[4] = ['H9'];
    for (let c = 5; c < 10; c++) t[c] = ['D1'];
    const g = fromState({ tableau: t });
    const hints = g.hints();
    expect(hints[0]).toEqual({ source: { type: 'tableau', col: 0, index: 1 }, target: { type: 'tableau', col: 2 }, kind: 'suit' });
    // S6 onto H7 turns up D3; H7 or S7 onto C8 would empty a column. All rank below the suit build.
    expect(hints.map((h) => h.kind)).toEqual(['suit', 'reveal', 'reveal', 'reveal']);
    expect(hints.some((h) => h.source.col === 3)).toBe(false);
  });
  it('can come up empty', () => {
    const g = fromState({ tableau: [['S1'], ['S1:2'], ['H1'], ['H1:2'], ['S3'], ['S3:2'], ['H3'], ['H3:2'], ['S5'], ['S5:2']] });
    expect(g.hints()).toEqual([]);
  });
});
