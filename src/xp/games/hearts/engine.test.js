import { describe, it, expect } from 'vitest';
import { createMatch, fromState, passDirection, passTarget, power, pointsOf } from './engine.js';
import { card, mulberry32 } from '../shared/deck.js';

const suit = (s, ranks) => ranks.map((r) => `${s}${r}`);
const ids = (cards) => cards.map((c) => c.id);
/** Four 13-card hands covering the whole deck: South gets 2♣ so it leads. */
const fixedHands = () => [
  [...suit('C', [2, 3, 4, 5]), ...suit('D', [2, 3, 4]), ...suit('S', [2, 3, 4]), ...suit('H', [2, 3, 4])],
  [...suit('C', [6, 7, 8]), ...suit('D', [5, 6, 7, 8]), ...suit('S', [5, 6, 7]), ...suit('H', [5, 6, 7])],
  [...suit('C', [9, 10, 11]), ...suit('D', [9, 10, 11]), ...suit('S', [8, 9, 10, 11]), ...suit('H', [8, 9, 10])],
  [...suit('C', [12, 13, 1]), ...suit('D', [12, 13, 1]), ...suit('S', [12, 13, 1]), ...suit('H', [11, 12, 13, 1])],
];

describe('Hearts setup', () => {
  it('deals 13 cards to each seat from one deck', () => {
    const m = createMatch({ random: mulberry32(1) });
    expect(m.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(new Set(m.hands.flat().map((c) => c.id)).size).toBe(52);
    expect(m.phase).toBe('passing');
  });
  it('rotates the pass left, right, across, then holds', () => {
    expect([0, 1, 2, 3, 4].map(passDirection)).toEqual(['left', 'right', 'across', 'hold', 'left']);
    expect(passTarget(0, 'left')).toBe(1);
    expect(passTarget(0, 'right')).toBe(3);
    expect(passTarget(0, 'across')).toBe(2);
    expect(passTarget(3, 'left')).toBe(0);
  });
  it('swaps exactly three cards with the right seat and starts with the 2 of clubs', () => {
    const m = fromState({ hands: fixedHands() });
    const picks = m.hands.map((h) => ids(h.slice(-3)));
    expect(m.pass([picks[0], picks[1], picks[2], ['bad']])).toBe(false);
    expect(m.pass(picks)).toBe(true);
    expect(ids(m.hands[1])).toEqual(expect.arrayContaining(picks[0]));
    expect(m.received[1]).toEqual(picks[0]);
    expect(m.hands.every((h) => h.length === 13)).toBe(true);
    expect(m.phase).toBe('playing');
    expect(m.turn).toBe(m.hands.findIndex((h) => h.some((c) => c.id === 'C2')));
    expect(ids(m.legalPlays(m.turn))).toEqual(['C2']);
  });
  it('skips passing on a hold hand', () => {
    const m = fromState({ hands: fixedHands(), handNumber: 3 });
    m.startHand();
    expect(m.phase).toBe('playing');
  });
});

describe('Hearts play', () => {
  const playing = (over = {}) => fromState({ hands: fixedHands(), phase: 'playing', ...over });
  it('makes players follow suit and keeps points off the first trick', () => {
    const hands = fixedHands();
    hands[1] = [...suit('D', [5, 6, 7, 8, 9]), ...suit('S', [5, 6, 7, 12]), ...suit('H', [5, 6, 7, 8])];
    hands[2] = [...suit('C', [6, 7, 8, 9, 10, 11]), ...suit('D', [10, 11]), ...suit('S', [8, 9, 10, 11]), 'H9'];
    const m = playing({ hands });
    m.play(0, 'C2');
    expect(ids(m.legalPlays(1))).toEqual([...suit('D', [5, 6, 7, 8, 9]), ...suit('S', [5, 6, 7])]); // void in clubs: no hearts, no Q♠
    expect(m.play(1, 'H5')).toBeNull();
    expect(m.whyIllegal(1, 'S12')).toBe('No hearts or queen of spades on the first trick.');
    m.play(1, 'D5');
    expect(ids(m.legalPlays(2))).toEqual(suit('C', [6, 7, 8, 9, 10, 11]));
    expect(m.whyIllegal(2, 'D10')).toBe('You have to follow the suit that was led.');
  });
  it('lets a hand of nothing but points play them on the first trick', () => {
    const hands = fixedHands();
    hands[1] = [...suit('H', [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]), 'S12'];
    hands[0] = [...suit('C', [2, 3, 4, 5, 6, 7, 8]), ...suit('D', [2, 3, 4, 5, 6, 7])];
    const m = playing({ hands });
    m.play(0, 'C2');
    expect(m.legalPlays(1)).toHaveLength(13);
  });
  it('keeps hearts from being led until broken, unless the hand is all hearts', () => {
    const m = playing({ firstTrick: false, leader: 0, turn: 0 });
    expect(m.legalPlays(0).some((c) => c.suit === 'H')).toBe(false);
    expect(m.whyIllegal(0, 'H2')).toBe('Hearts can’t be led until one has been played.');
    const allHearts = fixedHands();
    allHearts[3] = suit('H', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    const h = fromState({ hands: allHearts, phase: 'playing', firstTrick: false, leader: 3, turn: 3 });
    expect(h.legalPlays(3)).toHaveLength(13);
    const broken = playing({ firstTrick: false, heartsBroken: true, leader: 0, turn: 0 });
    expect(broken.legalPlays(0).some((c) => c.suit === 'H')).toBe(true);
  });
  it('gives the trick to the highest card of the led suit, who leads next', () => {
    const m = playing();
    m.play(0, 'C2');
    m.play(1, 'C8');
    m.play(2, 'C11');
    const res = m.play(3, 'C1');
    expect(res).toEqual({ trickDone: true, winner: 3 });
    expect(m.turn).toBe(3);
    expect(ids(m.taken[3])).toEqual(['C2', 'C8', 'C11', 'C1']);
    expect(m.lastTrick.winner).toBe(3);
    expect(m.firstTrick).toBe(false);
    expect(power(card('S1'))).toBe(14);
    expect(pointsOf(card('S12'))).toBe(13);
  });
  it('breaks hearts when one is discarded', () => {
    const hands = fixedHands();
    hands[1] = [...suit('D', [5, 6, 7, 8]), ...suit('S', [5, 6, 7]), ...suit('H', [5, 6, 7])];
    const m = playing({ hands, firstTrick: false, leader: 0, turn: 0 });
    m.play(0, 'C2');
    m.play(1, 'H5');
    expect(m.heartsBroken).toBe(true);
  });
});

describe('Hearts scoring', () => {
  /** A match one trick from the end of the hand, with the points already taken as given. */
  const lastTrick = (taken, scores = [0, 0, 0, 0]) => fromState({
    hands: [['C2'], ['C3'], ['C4'], ['C5']], phase: 'playing', firstTrick: false, leader: 0, turn: 0, taken, scores,
  });
  it('scores one per heart and 13 for the queen of spades', () => {
    const m = lastTrick([suit('H', [1, 2, 3]), ['S12', 'H4'], [], suit('H', [5, 6, 7, 8, 9, 10, 11, 12, 13])]);
    ['C2', 'C3', 'C4', 'C5'].forEach((id, seat) => m.play(seat, id));
    expect(m.phase).toBe('handOver');
    expect(m.handPoints()).toEqual([3, 14, 0, 9]);
    expect(m.endHand()).toEqual({ points: [3, 14, 0, 9], moon: null });
    expect(m.scores).toEqual([3, 14, 0, 9]);
    expect(m.phase).toBe('passing');
    expect(m.hands.every((h) => h.length === 13)).toBe(true);
  });
  it('gives 26 to everyone else when one player shoots the moon', () => {
    const m = lastTrick([[], [...suit('H', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]), 'S12'], [], []]);
    ['C2', 'C3', 'C4', 'C5'].forEach((id, seat) => m.play(seat, id));
    expect(m.endHand()).toEqual({ points: [26, 0, 26, 26], moon: 1 });
  });
  it('shows a seat only its own hand', () => {
    const m = fromState({ hands: fixedHands(), phase: 'playing' });
    const view = m.viewFor(1);
    expect(Object.isFrozen(view)).toBe(true);
    expect(ids(view.hand)).toEqual(ids(m.hands[1]));
    expect(JSON.stringify(view)).not.toContain('"C2"'); // South's card
    expect(view.legal).toEqual([]);
  });
  it('ends at 100 with the lowest score winning, ties sharing', () => {
    const m = lastTrick([['S12'], [], [], []], [90, 70, 95, 70]);
    ['C2', 'C3', 'C4', 'C5'].forEach((id, seat) => m.play(seat, id));
    m.endHand();
    expect(m.scores).toEqual([103, 70, 95, 70]);
    expect(m.phase).toBe('gameOver');
    expect(m.winners).toEqual([1, 3]);
  });
  it('carries on to the next hand below 100, passing right on hand two', () => {
    const m = lastTrick([['S12'], [], [], []], [80, 70, 85, 70]);
    ['C2', 'C3', 'C4', 'C5'].forEach((id, seat) => m.play(seat, id));
    m.endHand();
    expect(m.scores).toEqual([93, 70, 85, 70]);
    expect(m.phase).toBe('passing');
    expect(passDirection(m.handNumber)).toBe('right');
  });
});
