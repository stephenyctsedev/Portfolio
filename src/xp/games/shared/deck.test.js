import { describe, it, expect } from 'vitest';
import { SUITS, card, createDeck, shuffle, mulberry32, isRed } from './deck.js';

describe('shared deck', () => {
  it('builds one 52-card deck in suit-major order by default', () => {
    const ids = createDeck().map((c) => c.id);
    expect(ids).toHaveLength(52);
    expect(ids.slice(0, 3)).toEqual(['S1', 'S2', 'S3']);
    expect(ids[13]).toBe('H1');
    expect(ids[51]).toBe('C13');
    expect(createDeck().every((c) => !c.faceUp)).toBe(true);
  });
  it('builds an 8-copy one-suit deck with unique ids', () => {
    const deck = createDeck({ decks: 8, suits: ['S'] });
    expect(deck).toHaveLength(104);
    expect(new Set(deck.map((c) => c.id)).size).toBe(104);
    expect(deck.every((c) => c.suit === 'S')).toBe(true);
  });
  it('builds a two-deck set with every card twice and unique ids', () => {
    const deck = createDeck({ decks: 2 });
    expect(deck).toHaveLength(104);
    expect(new Set(deck.map((c) => c.id)).size).toBe(104);
    const counts = new Map();
    for (const c of deck) counts.set(`${c.suit}${c.rank}`, (counts.get(`${c.suit}${c.rank}`) ?? 0) + 1);
    expect([...counts.values()].every((n) => n === 2)).toBe(true);
    expect(counts.size).toBe(52);
  });
  it('parses ids with and without a copy suffix', () => {
    expect(card('H12:3')).toEqual({ id: 'H12:3', suit: 'H', rank: 12, faceUp: true });
    expect(card('H1').rank).toBe(1);
    expect(card('C10', false)).toEqual({ id: 'C10', suit: 'C', rank: 10, faceUp: false });
  });
  it('keeps the seeded helpers', () => {
    expect(SUITS).toEqual(['S', 'H', 'D', 'C']);
    expect(isRed('H')).toBe(true);
    expect(isRed('S')).toBe(false);
    const a = shuffle(createDeck(), mulberry32(9)).map((c) => c.id);
    expect(shuffle(createDeck(), mulberry32(9)).map((c) => c.id)).toEqual(a);
  });
});
