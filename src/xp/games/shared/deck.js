// Playing-card primitives shared by every card game. Pure: no DOM, no timers.
export const SUITS = ['S', 'H', 'D', 'C'];
export const isRed = (suit) => suit === 'H' || suit === 'D';

const ID = /^([SHDC])(\d{1,2})(?::(\d+))?$/;

/** 'H12' or, for multi-deck games, 'H12:2' (second copy). The id keeps its suffix so DOM lookups stay unique. */
export function card(id, faceUp = true) {
  const m = ID.exec(id);
  if (!m) throw new Error(`Bad card id: ${id}`);
  return { id, suit: m[1], rank: Number(m[2]), faceUp };
}

/**
 * `decks` copies of every suit in `suits`, face down. Ids get a `:<copy>` suffix only when a suit
 * appears more than once, so the default single deck keeps the plain ids Solitaire has always used.
 */
export function createDeck({ decks = 1, suits = SUITS } = {}) {
  const out = [];
  for (let copy = 1; copy <= decks; copy++) {
    for (const suit of suits) {
      for (let rank = 1; rank <= 13; rank++) out.push(card(decks > 1 ? `${suit}${rank}:${copy}` : `${suit}${rank}`, false));
    }
  }
  return out;
}

export function shuffle(cards, random = Math.random) {
  const out = cards.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Small seeded PRNG so tests and "game numbers" are reproducible. */
export function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
