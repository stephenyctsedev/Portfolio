import { describe, it, expect } from 'vitest';
import { createGame, fromState, canStackOnCascade, canPlaceOnFoundation, isSafe, MAX_GAME } from './engine.js';
import { card } from '../shared/deck.js';

const full = (suit, upTo = 13) => Array.from({ length: upTo }, (_, i) => `${suit}${i + 1}`);
const empty8 = () => [[], [], [], [], [], [], [], []];
const ids = (pile) => pile.map((c) => c.id);

describe('deal', () => {
  it('deals 8 face-up cascades of 7,7,7,7,6,6,6,6 from a numbered game', () => {
    const g = createGame({ number: 1 });
    expect(g.cascades.map((c) => c.length)).toEqual([7, 7, 7, 7, 6, 6, 6, 6]);
    const all = g.cascades.flat();
    expect(new Set(all.map((c) => c.id)).size).toBe(52);
    expect(all.every((c) => c.faceUp)).toBe(true);
    expect(g.cells).toEqual([null, null, null, null]);
    expect(g.number).toBe(1);
  });
  it('gives the same layout for the same number and a different one for another', () => {
    const a = createGame({ number: 11982 }).cascades.map(ids);
    expect(createGame({ number: 11982 }).cascades.map(ids)).toEqual(a);
    expect(createGame({ number: 11983 }).cascades.map(ids)).not.toEqual(a);
    expect(MAX_GAME).toBe(1000000);
  });
});

describe('rules', () => {
  it('builds cascades down in alternating colours, anything on an empty one', () => {
    expect(canStackOnCascade(card('H5'), [])).toBe(true);
    expect(canStackOnCascade(card('H5'), [card('S6')])).toBe(true);
    expect(canStackOnCascade(card('H5'), [card('D6')])).toBe(false);
    expect(canStackOnCascade(card('H5'), [card('S7')])).toBe(false);
  });
  it('builds foundations up by suit from the ace', () => {
    expect(canPlaceOnFoundation(card('C1'), [])).toBe(true);
    expect(canPlaceOnFoundation(card('C2'), [])).toBe(false);
    expect(canPlaceOnFoundation(card('C2'), [card('C1')])).toBe(true);
    expect(canPlaceOnFoundation(card('D2'), [card('C1')])).toBe(false);
  });
});

describe('moves', () => {
  it('limits supermoves by free cells and empty columns, halving for an empty target', () => {
    const cascades = empty8();
    cascades[0] = ['S9', 'H8', 'C7', 'D6', 'S5', 'H4', 'C3'];
    cascades[1] = ['D10'];
    cascades[2] = ['D2'];
    cascades[3] = ['D3'];
    cascades[4] = ['D4'];
    cascades[5] = ['D5'];
    cascades[6] = ['D7'];
    const g = fromState({ cascades, cells: ['C13', 'H13', null, null] });
    expect(g.maxMovable(false)).toBe(6);
    expect(g.maxMovable(true)).toBe(3);
    expect(g.moveStack({ type: 'cascade', col: 0, index: 0 }, { type: 'cascade', col: 1 })).toBeNull();
    expect(g.moveStack({ type: 'cascade', col: 0, index: 1 }, { type: 'cascade', col: 7 })).toBeNull();
    expect(g.moveStack({ type: 'cascade', col: 0, index: 4 }, { type: 'cascade', col: 7 })).toEqual({ kind: 'cascadeToCascade', count: 3 });
    expect(ids(g.cascades[7])).toEqual(['S5', 'H4', 'C3']);
    expect(g.moves).toBe(1);
  });
  it('moves only runs: a broken sequence cannot be picked up', () => {
    const cascades = empty8();
    cascades[0] = ['S9', 'S8', 'H7'];
    cascades[1] = ['H10'];
    const g = fromState({ cascades });
    expect(g.peek({ type: 'cascade', col: 0, index: 0 })).toEqual([]);
    expect(ids(g.peek({ type: 'cascade', col: 0, index: 1 }))).toEqual(['S8', 'H7']);
    expect(g.moveStack({ type: 'cascade', col: 0, index: 0 }, { type: 'cascade', col: 1 })).toBeNull();
  });
  it('uses free cells one card at a time', () => {
    const cascades = empty8();
    cascades[0] = ['S9', 'H8'];
    cascades[1] = ['C9'];
    const g = fromState({ cascades, cells: [null, 'D4', null, null] });
    expect(g.moveStack({ type: 'cascade', col: 0, index: 0 }, { type: 'cell', index: 0 })).toBeNull();
    expect(g.moveStack({ type: 'cascade', col: 0, index: 1 }, { type: 'cell', index: 1 })).toBeNull();
    expect(g.moveStack({ type: 'cascade', col: 0, index: 1 }, { type: 'cell', index: 0 })).toEqual({ kind: 'cascadeToCell', count: 1 });
    expect(g.cells[0].id).toBe('H8');
    expect(g.moveStack({ type: 'cell', index: 0 }, { type: 'cascade', col: 1 })).toEqual({ kind: 'cellToCascade', count: 1 });
    expect(g.cells[0]).toBeNull();
    expect(g.toFreeCell({ type: 'cascade', col: 1, index: 1 })).toEqual({ kind: 'cascadeToCell', count: 1 });
    expect(g.cells[0].id).toBe('H8');
  });
  it('never takes cards back off a foundation', () => {
    const cascades = empty8();
    cascades[0] = ['H2'];
    const g = fromState({ cascades, foundations: [['S1'], [], [], []] });
    expect(g.peek({ type: 'foundation', index: 0 })).toEqual([]);
    expect(g.moveStack({ type: 'foundation', index: 0 }, { type: 'cascade', col: 1 })).toBeNull();
  });
  it('sends single cards home with autoToFoundation', () => {
    const cascades = empty8();
    cascades[0] = ['C5', 'D1'];
    const g = fromState({ cascades, cells: ['S2', null, null, null], foundations: [['S1'], [], [], []] });
    expect(g.autoToFoundation({ type: 'cell', index: 0 })).toEqual({ kind: 'cellToFoundation', count: 1 });
    expect(g.autoToFoundation({ type: 'cascade', col: 0, index: 1 })).toEqual({ kind: 'cascadeToFoundation', count: 1 });
    expect(g.autoToFoundation({ type: 'cascade', col: 0, index: 0 })).toBeNull();
  });
});

describe('safe auto-play', () => {
  it('always sends aces and twos, and higher cards once both opposite colours hold rank - 1', () => {
    const piles = (...lists) => lists.map((l) => l.map((id) => card(id)));
    const foundations = piles(['S1'], [], [], []);
    expect(isSafe(card('H1'), foundations)).toBe(true);
    expect(isSafe(card('S2'), foundations)).toBe(true);
    expect(isSafe(card('H3'), piles(['S1', 'S2'], ['H1', 'H2'], [], []))).toBe(false);
    expect(isSafe(card('H3'), piles(['S1', 'S2'], ['H1', 'H2'], ['C1', 'C2'], []))).toBe(true);
  });
  it('plays every safe card in one sweep and counts it as part of the move for undo', () => {
    const cascades = empty8();
    cascades[0] = ['H2', 'S1'];
    cascades[1] = ['C2', 'H1'];
    cascades[2] = ['D9', 'C1'];
    cascades[3] = ['S3'];
    const g = fromState({ cascades });
    const rec = g.moveStack({ type: 'cascade', col: 3, index: 0 }, { type: 'cell', index: 0 });
    expect(rec).not.toBeNull();
    const auto = g.safeAutoMoves();
    expect(auto.map((r) => r.id).sort()).toEqual(['C1', 'C2', 'H1', 'H2', 'S1'].sort());
    expect(g.foundations.flat()).toHaveLength(5);
    expect(g.undo()).toBe(true);
    expect(ids(g.cascades[3])).toEqual(['S3']);
    expect(ids(g.cascades[0])).toEqual(['H2', 'S1']);
    expect(g.foundations.flat()).toHaveLength(0);
    expect(g.undo()).toBe(false);
  });
});

describe('end states', () => {
  // Every top card and every free-cell card is black, no ace is showing and no column is empty:
  // nothing can stack, nothing can go home, and there is nowhere to park a card.
  const jammed = () => [['H2', 'S5'], ['D2', 'C5'], ['H3', 'S7'], ['D3', 'C7'], ['H4', 'S9'], ['D4', 'C9'], ['H5', 'S11'], ['D5', 'C11']];
  it('detects a position with no legal moves', () => {
    const g = fromState({ cascades: jammed(), cells: ['S3', 'C3', 'S13', 'C13'] });
    expect(g.hasLegalMoves()).toBe(false);
    const open = fromState({ cascades: [['S13'], [], [], [], [], [], [], []] });
    expect(open.hasLegalMoves()).toBe(true);
  });
  it('marks a stuck game after the move that jams it, and undo frees it', () => {
    const cascades = jammed();
    cascades[7].push('S12');
    const g = fromState({ cascades, cells: ['S3', 'C3', 'S13', null] });
    expect(g.state).toBe('playing');
    expect(g.moveStack({ type: 'cascade', col: 7, index: 2 }, { type: 'cell', index: 3 })).not.toBeNull();
    expect(g.state).toBe('stuck');
    expect(g.undo()).toBe(true);
    expect(g.state).toBe('playing');
  });
  it('wins when all 52 cards are home', () => {
    const cascades = empty8();
    cascades[0] = ['C13'];
    const g = fromState({ cascades, foundations: [full('S'), full('H'), full('D'), full('C', 12)] });
    g.autoToFoundation({ type: 'cascade', col: 0, index: 0 });
    expect(g.state).toBe('won');
    expect(g.cardsLeft()).toBe(0);
  });
});
