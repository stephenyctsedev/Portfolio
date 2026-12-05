// Hearts rules for four players. Pure: no DOM, no timers.
// Seats: 0 South (the player), 1 West, 2 North, 3 East. Play goes 0 → 1 → 2 → 3 (clockwise).
import { card, createDeck, shuffle } from '../shared/deck.js';

export const SEATS = ['You', 'West', 'North', 'East'];
export const GAME_OVER_AT = 100;
const DIRECTIONS = ['left', 'right', 'across', 'hold'];
const SUIT_ORDER = { C: 0, D: 1, S: 2, H: 3 };

/** Aces are high in Hearts. */
export const power = (c) => (c.rank === 1 ? 14 : c.rank);
export const isQueenOfSpades = (c) => c.suit === 'S' && c.rank === 12;
export const pointsOf = (c) => (c.suit === 'H' ? 1 : isQueenOfSpades(c) ? 13 : 0);
export const passDirection = (handNumber) => DIRECTIONS[handNumber % 4];
export function passTarget(seat, direction) {
  const offset = { left: 1, across: 2, right: 3 }[direction];
  return offset === undefined ? seat : (seat + offset) % 4;
}
/** Suits clubs, diamonds, spades, hearts; low to high within a suit. */
export const sortHand = (hand) => hand.sort((a, b) => SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit] || power(a) - power(b));

const ids = (cards) => cards.map((c) => c.id);

export function createMatch({ random = Math.random } = {}) {
  const match = fromState({ random });
  match.startHand();
  return match;
}

/**
 * Explicit state, for tests and for createMatch. `hands` are id lists; with `phase: 'playing'` the
 * leader and turn default to whoever holds the 2 of clubs.
 */
export function fromState({
  random = Math.random, hands = null, scores = [0, 0, 0, 0], handNumber = 0, phase = 'passing',
  trick = [], heartsBroken = false, firstTrick = true, taken = null, leader = null, turn = null, history = [],
} = {}) {
  const m = {
    scores: scores.slice(), handNumber, phase, heartsBroken, firstTrick, history: history.map((h) => h.slice()),
    hands: (hands ?? [[], [], [], []]).map((h) => sortHand(h.map((c) => (typeof c === 'string' ? card(c) : { ...c })))),
    trick: trick.map(({ seat, card: c }) => ({ seat, card: typeof c === 'string' ? card(c) : { ...c } })),
    taken: (taken ?? [[], [], [], []]).map((t) => t.map((c) => (typeof c === 'string' ? card(c) : { ...c }))),
    played: [], received: [[], [], [], []], lastTrick: null, winners: [],
    leader: 0, turn: 0,
  };
  const holderOf = (id) => m.hands.findIndex((h) => h.some((c) => c.id === id));

  function beginPlay() {
    m.phase = 'playing';
    m.leader = holderOf('C2');
    if (m.leader < 0) m.leader = 0;
    m.turn = m.leader;
    m.trick = [];
    m.firstTrick = true;
    m.heartsBroken = false;
  }

  function startHand() {
    const deck = shuffle(createDeck(), random);
    m.hands = [0, 1, 2, 3].map((s) => sortHand(deck.slice(s * 13, s * 13 + 13).map((c) => ({ ...c, faceUp: true }))));
    m.taken = [[], [], [], []];
    m.played = [];
    m.received = [[], [], [], []];
    m.lastTrick = null;
    if (passDirection(m.handNumber) === 'hold') beginPlay();
    else m.phase = 'passing';
  }

  /** All four seats pass at once. Each selection is three ids from that seat's own hand. */
  function pass(selections) {
    if (m.phase !== 'passing' || selections?.length !== 4) return false;
    const direction = passDirection(m.handNumber);
    const ok = selections.every((sel, seat) => sel.length === 3 && new Set(sel).size === 3 && sel.every((id) => m.hands[seat].some((c) => c.id === id)));
    if (!ok) return false;
    const outgoing = selections.map((sel, seat) => {
      const picked = m.hands[seat].filter((c) => sel.includes(c.id));
      m.hands[seat] = m.hands[seat].filter((c) => !sel.includes(c.id));
      return picked;
    });
    outgoing.forEach((cards, seat) => {
      const to = passTarget(seat, direction);
      m.hands[to].push(...cards);
      m.received[to] = ids(cards);
    });
    m.hands.forEach(sortHand);
    beginPlay();
    return true;
  }

  function legalPlays(seat) {
    if (m.phase !== 'playing' || seat !== m.turn) return [];
    const hand = m.hands[seat];
    if (!m.trick.length) {
      if (m.firstTrick) { const two = hand.filter((c) => c.id === 'C2'); if (two.length) return two; }
      if (!m.heartsBroken) { const safe = hand.filter((c) => c.suit !== 'H'); if (safe.length) return safe; }
      return hand.slice();
    }
    const led = m.trick[0].card.suit;
    const follow = hand.filter((c) => c.suit === led);
    if (follow.length) return follow;
    if (m.firstTrick) { const clean = hand.filter((c) => !pointsOf(c)); if (clean.length) return clean; }
    return hand.slice();
  }

  /** Why a card the player tried is not allowed, in plain words. */
  function whyIllegal(seat, id) {
    const c = m.hands[seat].find((x) => x.id === id);
    if (!c || m.phase !== 'playing' || seat !== m.turn) return 'Wait for your turn.';
    if (legalPlays(seat).some((x) => x.id === id)) return null;
    if (!m.trick.length && m.firstTrick) return 'The 2 of clubs leads the first trick.';
    if (!m.trick.length) return 'Hearts can’t be led until one has been played.';
    if (m.hands[seat].some((x) => x.suit === m.trick[0].card.suit)) return 'You have to follow the suit that was led.';
    return 'No hearts or queen of spades on the first trick.';
  }

  const trickWinner = (trick) => {
    const led = trick[0].card.suit;
    return trick.filter((t) => t.card.suit === led).reduce((best, t) => (power(t.card) > power(best.card) ? t : best)).seat;
  };

  function play(seat, id) {
    if (!legalPlays(seat).some((c) => c.id === id)) return null;
    const hand = m.hands[seat];
    const c = hand.splice(hand.findIndex((x) => x.id === id), 1)[0];
    m.trick.push({ seat, card: c });
    m.played.push(c.id);
    if (c.suit === 'H') m.heartsBroken = true;
    m.turn = (seat + 1) % 4;
    if (m.trick.length < 4) return { trickDone: false, winner: null };
    const winner = trickWinner(m.trick);
    m.taken[winner].push(...m.trick.map((t) => t.card));
    m.lastTrick = { cards: m.trick, winner };
    m.trick = [];
    m.leader = m.turn = winner;
    m.firstTrick = false;
    if (m.hands.every((h) => h.length === 0)) m.phase = 'handOver';
    return { trickDone: true, winner };
  }

  const handPoints = () => m.taken.map((t) => t.reduce((n, c) => n + pointsOf(c), 0));

  /** Score a finished hand. Shooting the moon (all 26 points) gives everyone else 26 instead. */
  function endHand() {
    if (m.phase !== 'handOver') return null;
    const points = handPoints();
    const shooter = points.indexOf(26);
    const added = shooter >= 0 ? points.map((_, s) => (s === shooter ? 0 : 26)) : points;
    m.scores = m.scores.map((s, i) => s + added[i]);
    m.history.push(added);
    m.handNumber++;
    if (Math.max(...m.scores) >= GAME_OVER_AT) {
      const low = Math.min(...m.scores);
      m.winners = m.scores.flatMap((s, i) => (s === low ? [i] : []));
      m.phase = 'gameOver';
    } else {
      startHand();
    }
    return { points: added, moon: shooter >= 0 ? shooter : null };
  }

  /** Only what `seat` can see: its own hand, the table, and what has been played and taken. */
  function viewFor(seat) {
    return Object.freeze({
      seat,
      hand: m.hands[seat].map((c) => ({ ...c })),
      legal: legalPlays(seat).map((c) => ({ ...c })),
      trick: m.trick.map((t) => ({ seat: t.seat, card: { ...t.card } })),
      played: m.played.slice(),
      heartsBroken: m.heartsBroken,
      firstTrick: m.firstTrick,
      takenPoints: handPoints(),
      tricksLeft: m.hands[seat].length,
    });
  }

  if (phase === 'playing') {
    m.leader = leader ?? holderOf('C2');
    if (m.leader < 0) m.leader = 0;
    m.turn = turn ?? (m.leader + m.trick.length) % 4;
  }

  return Object.assign(m, { startHand, pass, legalPlays, whyIllegal, play, handPoints, endHand, viewFor });
}
