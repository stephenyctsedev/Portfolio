// Computer players for Hearts. They see only what a seat at the table could see (engine viewFor):
// their own hand, the cards on the table, and every card already played.
import { power, isQueenOfSpades, pointsOf } from './engine.js';

const byPowerAsc = (a, b) => power(a) - power(b);
const highest = (cards) => cards.reduce((best, c) => (power(c) > power(best) ? c : best));
const lowest = (cards) => cards.reduce((best, c) => (power(c) < power(best) ? c : best));

/** How much a card wants to leave the hand when passing. Higher goes first. */
function passDanger(c, hand) {
  const suitCount = hand.filter((x) => x.suit === c.suit).length;
  const lowSpades = hand.filter((x) => x.suit === 'S' && x.rank !== 1 && x.rank < 12).length;
  if (isQueenOfSpades(c)) return lowSpades >= 4 ? 0 : 100; // four low spades guard her
  if (c.suit === 'S' && (c.rank === 13 || c.rank === 1)) return lowSpades >= 4 ? 5 : 80;
  if (c.id === 'C2') return -1;
  if (c.suit === 'H') return 20 + power(c);
  // A short side suit is worth emptying: a void lets you discard points later.
  return power(c) + (suitCount <= 3 ? 12 : 0);
}

/** Three card ids to pass. The direction does not change the choice; it is there for future tuning. */
export function choosePass(hand, direction) {
  return hand.slice()
    .sort((a, b) => passDanger(b, hand) - passDanger(a, hand) || power(b) - power(a))
    .slice(0, 3)
    .map((c) => c.id);
}

/** One card id from `view.legal`. */
export function choosePlay(view) {
  const legal = view.legal;
  if (legal.length === 1) return legal[0].id;
  const queenOut = !view.played.includes('S12');
  const holdsQueen = view.hand.some(isQueenOfSpades);

  // Leading.
  if (!view.trick.length) {
    const spadesBelowQueen = legal.filter((c) => c.suit === 'S' && c.rank !== 1 && c.rank < 12);
    if (queenOut && !holdsQueen && spadesBelowQueen.length) return lowest(spadesBelowQueen).id; // smoke out the queen
    const safe = legal.filter((c) => !(queenOut && c.suit === 'S' && power(c) >= 12));
    return lowest(safe.length ? safe : legal).id;
  }

  const led = view.trick[0].card.suit;
  const following = legal[0].suit === led && legal.every((c) => c.suit === led);
  if (following) {
    const top = Math.max(...view.trick.filter((t) => t.card.suit === led).map((t) => power(t.card)));
    const under = legal.filter((c) => power(c) < top);
    if (under.length) return highest(under).id; // duck as high as possible
    const last = view.trick.length === 3;
    const trickPoints = view.trick.reduce((n, t) => n + pointsOf(t.card), 0);
    if (last && trickPoints === 0) {
      // Winning anyway and the trick is clean: get rid of the biggest card, but never hand yourself the queen.
      const notQueen = legal.filter((c) => !isQueenOfSpades(c));
      return highest(notQueen.length ? notQueen : legal).id;
    }
    const notQueen = legal.filter((c) => !isQueenOfSpades(c));
    return lowest(notQueen.length ? notQueen : legal).id;
  }

  // Void in the led suit: dump the most dangerous card.
  const queen = legal.find(isQueenOfSpades);
  if (queen) return queen.id;
  const bigSpades = legal.filter((c) => c.suit === 'S' && power(c) > 12);
  if (queenOut && !holdsQueen && bigSpades.length) return highest(bigSpades).id;
  const hearts = legal.filter((c) => c.suit === 'H');
  if (hearts.length) return highest(hearts).id;
  return legal.slice().sort(byPowerAsc).at(-1).id;
}
