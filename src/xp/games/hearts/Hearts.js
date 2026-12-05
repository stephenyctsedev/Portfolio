import './hearts.css';
import { createMatch, passDirection, passTarget, GAME_OVER_AT } from './engine.js';
import { choosePass, choosePlay } from './ai.js';
import { cardEl, rankLabel, SUIT_GLYPH } from '../shared/cards.js';
import { getCardBack, openDeckDialog } from '../shared/deckPreference.js';
import { createStats, statsText } from '../shared/stats.js';
import { attachMenubar } from '../../Menu.js';

const STATS_KEY = 'xpcomputer.hearts.stats';
const PLAY_MS = 450;
const TRICK_MS = 700;
const NAMES = ['You', 'West', 'North', 'East'];
const SEAT_CLASS = ['south', 'west', 'north', 'east'];
const HAND_STEP = 24;
const BACK_STEP = 12;
const RANK_NAMES = { 1: 'ace', 11: 'jack', 12: 'queen', 13: 'king' };
const SUIT_NAMES = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };

const short = (c) => `${rankLabel(c.rank)}${SUIT_GLYPH[c.suit]}`;
const longName = (c) => `${RANK_NAMES[c.rank] ?? c.rank} of ${SUIT_NAMES[c.suit]}`;
const listing = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
const passLabel = (dir) => `Pass ${dir[0].toUpperCase()}${dir.slice(1)}`;

export function openHearts(ctx, {
  setup = null,
  schedule = (fn, ms) => setTimeout(fn, ms),
  cancel = (id) => clearTimeout(id),
  random = Math.random,
  reducedMotion = false,
} = {}) {
  const { wm, dialogs, menus, sounds, storage } = ctx;
  const existing = wm.find('hearts')[0];
  if (existing) { existing.focus(); return existing; }

  const stats = createStats(storage, STATS_KEY);
  let back = getCardBack(storage);
  let match = null;
  let selected = new Set(); // cards picked to pass
  let received = new Set(); // cards just passed to you; raised until you play
  let receivedNote = '';
  let shownTrick = null; // a finished trick held on the table for a moment
  let pending = null;
  let closed = false;
  let token = 0;
  let focusId = null;
  let started = false; // you have passed or played, so leaving now counts as a loss
  let sheetOpen = false;

  const body = document.createElement('div');
  body.className = `ht${reducedMotion ? ' ht-reduced' : ''}`;
  body.innerHTML = `
    <div class="ht-menubar"></div>
    <div class="ht-table">
      ${SEAT_CLASS.map((cls, seat) => `<div class="ht-seat ht-${cls}" data-seat="${seat}"><div class="ht-name"></div><div class="ht-hand"${seat === 0 ? ' role="group" aria-label="Your hand"' : ''}></div></div>`).join('')}
      <div class="ht-trick">${SEAT_CLASS.map((cls, seat) => `<div class="ht-slot ht-slot-${cls}" data-seat="${seat}"></div>`).join('')}</div>
      <button type="button" class="ht-pass" disabled>Pass</button>
    </div>
    <div class="status-bar ht-status"><p class="status-bar-field ht-message"></p><p class="status-bar-field ht-handno"></p></div>`;
  const q = (sel) => body.querySelector(sel);
  const seatEl = (seat) => q(`.ht-seat[data-seat="${seat}"]`);
  const handEl = seatEl(0).querySelector('.ht-hand');
  const passBtn = q('.ht-pass');

  const win = wm.open({
    appId: 'hearts', title: 'Hearts', icon: 'hearts', width: 680, height: 600, minWidth: 680, minHeight: 600, resizable: false, content: body,
    onClose: () => { closed = true; stopTimer(); document.removeEventListener('keydown', onDocumentKeyDown); },
  });

  const say = (text) => { q('.ht-message').textContent = text; };
  const myTurn = () => match.phase === 'playing' && match.turn === 0 && pending === null && !shownTrick;

  // ---- drawing ----
  function render() {
    const hadFocus = handEl.contains(document.activeElement);
    const legal = myTurn() ? new Set(match.legalPlays(0).map((c) => c.id)) : null;
    const hand = match.hands[0];
    if (!hand.some((c) => c.id === focusId)) focusId = hand[0]?.id ?? null;
    handEl.replaceChildren(...hand.map((c, i) => {
      const el = cardEl(c, { back, className: 'card ht-card' });
      el.style.left = `${i * HAND_STEP}px`;
      el.tabIndex = c.id === focusId ? 0 : -1;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', longName(c));
      el.classList.toggle('selected', selected.has(c.id));
      el.classList.toggle('received', received.has(c.id));
      el.classList.toggle('illegal', Boolean(legal) && !legal.has(c.id));
      if (match.phase === 'passing') el.setAttribute('aria-pressed', String(selected.has(c.id)));
      return el;
    }));
    handEl.style.width = `${71 + Math.max(0, hand.length - 1) * HAND_STEP}px`;
    if (hadFocus) handEl.querySelector('[tabindex="0"]')?.focus();

    for (let seat = 1; seat < 4; seat++) {
      const el = seatEl(seat).querySelector('.ht-hand');
      const n = match.hands[seat].length;
      el.replaceChildren(...Array.from({ length: n }, (_, i) => {
        const c = cardEl({ id: 'back', faceUp: false }, { back, className: 'card ht-card' });
        if (seat === 2) c.style.left = `${i * BACK_STEP}px`; else c.style.top = `${i * BACK_STEP}px`;
        return c;
      }));
      el.setAttribute('aria-label', `${NAMES[seat]}: ${n} card${n === 1 ? '' : 's'}`);
      const span = 71 + Math.max(0, n - 1) * BACK_STEP;
      if (seat === 2) el.style.width = `${span}px`; else el.style.height = `${span}px`;
    }

    SEAT_CLASS.forEach((_, seat) => {
      const name = seatEl(seat).querySelector('.ht-name');
      name.innerHTML = `<span>${NAMES[seat]}</span> <b>${match.scores[seat]}</b>`;
      seatEl(seat).classList.toggle('turn', match.phase === 'playing' && !shownTrick && match.turn === seat);
    });

    const trick = shownTrick ? shownTrick.cards : match.trick;
    body.querySelectorAll('.ht-slot').forEach((slot) => slot.replaceChildren());
    trick.forEach(({ seat, card: c }, i) => {
      const el = cardEl(c, { back, className: 'card ht-card' });
      el.style.zIndex = String(i + 1);
      el.setAttribute('aria-label', `${NAMES[seat]}: ${longName(c)}`);
      if (shownTrick && shownTrick.winner === seat) el.classList.add('won');
      q(`.ht-slot[data-seat="${seat}"]`).append(el);
    });

    const passing = match.phase === 'passing';
    passBtn.hidden = !passing;
    if (passing) {
      passBtn.textContent = passLabel(passDirection(match.handNumber));
      passBtn.disabled = selected.size !== 3;
    }
    q('.ht-handno').textContent = `Hand ${match.history.length + (match.phase === 'gameOver' ? 0 : 1)}`;
  }

  // ---- flow ----
  function stopTimer() {
    if (pending !== null) cancel(pending);
    pending = null;
  }
  function later(fn, ms) {
    const myToken = token;
    pending = schedule(() => {
      pending = null;
      if (closed || myToken !== token) return;
      fn();
    }, ms);
  }

  function yourTurnText() {
    const base = !match.trick.length ? (match.firstTrick ? `Lead the 2${SUIT_GLYPH.C} to start.` : 'Your lead.') : 'Your turn.';
    return received.size ? `${receivedNote} ${base}` : base;
  }
  function passPrompt() {
    const dir = passDirection(match.handNumber);
    const to = NAMES[passTarget(0, dir)];
    const left = 3 - selected.size;
    return left ? `Choose ${left} card${left === 1 ? '' : 's'} to pass to ${to}.` : `Click ${passLabel(dir)} to give them to ${to}.`;
  }

  /** Let whoever is next act: the computer after a short pause, or wait for you. */
  function step() {
    stopTimer();
    if (closed || match.phase !== 'playing') return;
    render();
    if (match.turn === 0) { say(yourTurnText()); return; }
    later(() => {
      if (match.phase !== 'playing' || match.turn === 0) return;
      const seat = match.turn;
      playCard(seat, choosePlay(match.viewFor(seat)));
    }, PLAY_MS);
  }

  function playCard(seat, id) {
    const res = match.play(seat, id);
    if (!res) return false;
    if (!res.trickDone) { step(); return true; }
    shownTrick = match.lastTrick;
    render();
    later(() => {
      shownTrick = null;
      sounds.play('trick');
      if (match.phase === 'handOver') finishHand(); else step();
    }, TRICK_MS);
    return true;
  }

  function beginHand() {
    selected.clear();
    received.clear();
    shownTrick = null;
    if (match.phase === 'passing') { render(); say(passPrompt()); return; }
    say('No passing this hand.');
    step();
  }

  function newMatch() {
    if (started && match && match.phase !== 'gameOver') stats.recordLoss();
    token++;
    stopTimer();
    started = false;
    match = setup ? setup() : createMatch({ random });
    beginHand();
  }

  async function finishHand() {
    const result = match.endHand();
    const myToken = token;
    const shooter = result.moon;
    const note = shooter === null ? '' : `${shooter === 0 ? 'You' : NAMES[shooter]} shot the moon! Everyone else takes 26 points.`;
    render();
    say(note || `Hand ${match.history.length} is over.`);
    await scoreSheet(note);
    if (closed || myToken !== token) return;
    if (match.phase === 'gameOver') gameOver();
    else beginHand();
  }

  async function gameOver() {
    const myToken = ++token;
    started = false;
    const { winners, scores } = match;
    const low = scores[winners[0]];
    const youWon = winners.includes(0);
    let text;
    if (youWon) {
      stats.recordWin();
      sounds.play('win');
      const others = winners.filter((s) => s !== 0).map((s) => NAMES[s]);
      text = others.length ? `You tie for the win with ${listing(others)} on ${low} points.` : `You win with ${low} points!`;
    } else {
      stats.recordLoss();
      sounds.play('error');
      text = `${listing(winners.map((s) => NAMES[s]))} win${winners.length > 1 ? '' : 's'} with ${low} points. You finished on ${scores[0]}.`;
    }
    say(text);
    render();
    const again = await dialogs.message({ title: 'Hearts', kind: 'question', owner: win, buttons: ['Yes', 'No'], text: `${text}\n\nPlay again?` });
    if (myToken !== token || closed) return;
    if (again === 'Yes') newMatch();
  }

  function doPass() {
    if (sheetOpen || match.phase !== 'passing' || selected.size !== 3) return;
    const dir = passDirection(match.handNumber);
    const picks = [[...selected], ...[1, 2, 3].map((s) => choosePass(match.hands[s], dir))];
    if (!match.pass(picks)) return;
    started = true;
    selected.clear();
    received = new Set(match.received[0]);
    const from = [1, 2, 3].find((s) => passTarget(s, dir) === 0);
    const got = match.received[0].map((id) => match.hands[0].find((c) => c.id === id));
    receivedNote = `${NAMES[from]} passed you ${listing(got.map(short))}.`;
    say(receivedNote);
    step();
  }

  function chooseCard(id) {
    if (!match || closed || sheetOpen) return;
    if (match.phase === 'passing') {
      if (selected.has(id)) selected.delete(id);
      else if (selected.size < 3) selected.add(id);
      else { say('You pass exactly three cards. Click a raised card to put it back.'); return; }
      render();
      say(passPrompt());
      return;
    }
    if (!myTurn()) return;
    const why = match.whyIllegal(0, id);
    if (why) { say(why); sounds.play('error'); return; }
    const hand = match.hands[0];
    const i = hand.findIndex((c) => c.id === id);
    focusId = (hand[i + 1] ?? hand[i - 1])?.id ?? null;
    received.clear();
    started = true;
    playCard(0, id);
  }

  // ---- score sheet ----
  function scoreSheet(note = '') {
    return new Promise((resolve) => {
      const content = document.createElement('div');
      content.className = 'xp-msgbox ht-sheet';
      const row = (label, values, cls = '') => `<tr${cls ? ` class="${cls}"` : ''}><th scope="row">${label}</th>${values.map((v) => `<td>${v}</td>`).join('')}</tr>`;
      content.innerHTML = `${note ? `<p class="ht-sheet-note">${note}</p>` : ''}
        <div class="ht-scores-wrap"><table class="ht-scores">
          <thead><tr><th scope="col">Hand</th>${NAMES.map((n) => `<th scope="col">${n}</th>`).join('')}</tr></thead>
          <tbody>${match.history.map((h, i) => row(i + 1, h)).join('')}</tbody>
          <tfoot>${row('Total', match.scores, 'ht-total')}</tfoot>
        </table></div>
        <p class="ht-sheet-hint">The game ends when someone reaches ${GAME_OVER_AT}. Lowest score wins.</p>
        <div class="xp-msgbox-buttons"><button type="button" class="default" data-result="OK">OK</button></div>`;
      sheetOpen = true;
      const dlg = wm.open({
        appId: 'dialog', title: 'Score Sheet', icon: 'hearts', dialog: true, width: 340,
        height: 172 + Math.min(match.history.length, 9) * 20 + (note ? 30 : 0),
        x: win.bounds.x + 170, y: win.bounds.y + 110, content,
        onClose: () => { sheetOpen = false; resolve(); },
      });
      const ok = content.querySelector('[data-result="OK"]');
      ok.addEventListener('click', () => dlg.close());
      ok.focus();
    });
  }

  async function statisticsDialog() {
    const answer = await dialogs.message({ title: 'Hearts Statistics', owner: win, text: `${statsText(stats.get())}\n\nA tie for the lowest score counts as a win. A game you leave unfinished counts as played, not won.`, buttons: ['Reset', 'OK'], defaultButton: 1 });
    if (answer === 'Reset') stats.reset();
  }

  // ---- input ----
  handEl.addEventListener('click', (e) => {
    const el = e.target.closest('.ht-card');
    if (el) { focusId = el.dataset.id; chooseCard(el.dataset.id); }
  });
  handEl.addEventListener('keydown', (e) => {
    const el = e.target.closest('.ht-card');
    if (!el) return;
    const cards = [...handEl.querySelectorAll('.ht-card')];
    const i = cards.indexOf(el);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const next = cards[Math.min(cards.length - 1, Math.max(0, i + (e.key === 'ArrowLeft' ? -1 : 1)))];
      el.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
      focusId = next.dataset.id;
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      chooseCard(el.dataset.id);
    }
  });
  passBtn.addEventListener('click', doPass);
  function onDocumentKeyDown(e) {
    if (!win.isFocused) return;
    if (e.key === 'F2') { e.preventDefault(); newMatch(); }
  }
  document.addEventListener('keydown', onDocumentKeyDown);

  attachMenubar(q('.ht-menubar'), menus, {
    Game: () => [
      { label: 'New Game', shortcut: 'F2', action: newMatch },
      { separator: true },
      { label: 'Score Sheet...', disabled: !match?.history.length, action: () => scoreSheet() },
      { label: 'Statistics...', action: statisticsDialog },
      { label: 'Deck...', action: () => openDeckDialog({ wm, owner: win, storage, icon: 'hearts', onChange: (i) => { back = i; render(); } }) },
      { separator: true },
      { label: 'Exit', action: () => win.close() },
    ],
    Help: [{ label: 'About Hearts', action: () => dialogs.message({ title: 'About Hearts', owner: win, text: `Hearts against three computer players: West, North and East.\n\nEach hand, pass three cards (left, right, across, then no pass), then play thirteen tricks. Follow suit if you can. Every heart you take costs a point and the queen of spades costs 13, unless you take all of them, which gives everyone else 26 instead. The game ends when someone reaches ${GAME_OVER_AT}, and the lowest score wins.\n\nClick a card, or use the arrow keys and Enter. F2 starts a new game.` }) }],
  });

  newMatch();
  return win;
}
