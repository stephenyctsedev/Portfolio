import { describe, it, expect } from 'vitest';
import { createMatch, fromState, passDirection } from './engine.js';
import { choosePass, choosePlay } from './ai.js';
import { mulberry32 } from '../shared/deck.js';

const suit = (s, ranks) => ranks.map((r) => `${s}${r}`);
/** A match where `seat` is about to act on `trick`, holding `hand`. Other hands are irrelevant to the choice. */
const spot = (hand, trick, { played = [], heartsBroken = false } = {}) => {
  const seat = trick.length;
  const hands = [[], [], [], []];
  hands[seat] = hand;
  const m = fromState({ hands, phase: 'playing', firstTrick: false, heartsBroken, leader: 0, trick: trick.map((id, s) => ({ seat: s, card: id })) });
  m.played = [...played, ...trick];
  return m.viewFor(seat);
};

describe('Hearts computer players', () => {
  it('passes the queen of spades, high spades and high hearts', () => {
    const hand = fromState({ hands: [[...suit('S', [12, 13, 1]), ...suit('H', [1, 2]), ...suit('C', [2, 3, 4, 5, 6, 7, 8, 9])], [], [], []] }).hands[0];
    expect(choosePass(hand, 'left').sort()).toEqual(['S1', 'S12', 'S13']);
    const longSpades = fromState({ hands: [[...suit('S', [2, 3, 4, 5, 12]), ...suit('H', [1, 13]), ...suit('C', [2, 3, 4, 5, 6, 7])], [], [], []] }).hands[0];
    expect(choosePass(longSpades, 'left')).toEqual(expect.arrayContaining(['H1', 'H13']));
    expect(choosePass(longSpades, 'left')).not.toContain('S12'); // guarded by four low spades
  });
  it('ducks under the winning card, and dumps the queen when void', () => {
    expect(choosePlay(spot(suit('D', [3, 9, 13]), ['D10']))).toBe('D9');
    expect(choosePlay(spot([...suit('S', [12, 2]), 'H5'], ['D10'], { heartsBroken: true }))).toBe('S12');
    expect(choosePlay(spot(suit('H', [4, 11]), ['D10'], { heartsBroken: true }))).toBe('H11');
  });
  it('takes a clean last trick with its biggest card, but never with the queen', () => {
    expect(choosePlay(spot(suit('C', [11, 13]), ['C5', 'C7', 'C9']))).toBe('C13');
    expect(choosePlay(spot(suit('S', [12, 13]), ['S5', 'S7', 'S9']))).toBe('S13');
  });
  it('leads low spades to smoke out the queen', () => {
    expect(choosePlay(spot([...suit('S', [3, 13]), ...suit('D', [2])], []))).toBe('S3');
    expect(choosePlay(spot([...suit('S', [13]), ...suit('D', [2, 9])], []))).toBe('D2');
  });
  it('always makes legal moves and finishes 500 seeded hands', () => {
    for (let seed = 1; seed <= 500; seed++) {
      const m = createMatch({ random: mulberry32(seed) });
      if (m.phase === 'passing') {
        const picks = m.hands.map((h) => choosePass(h, passDirection(m.handNumber)));
        picks.forEach((p, s) => {
          expect(new Set(p).size).toBe(3);
          expect(p.every((id) => m.hands[s].some((c) => c.id === id))).toBe(true);
        });
        expect(m.pass(picks)).toBe(true);
      }
      for (let turn = 0; turn < 52; turn++) {
        const seat = m.turn;
        const id = choosePlay(m.viewFor(seat));
        expect(m.play(seat, id), `seed ${seed} turn ${turn}`).not.toBeNull();
      }
      expect(m.phase).toBe('handOver');
      expect(m.handPoints().reduce((a, b) => a + b, 0)).toBe(26);
    }
  });
});
