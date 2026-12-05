import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createWindowManager } from '../../WindowManager.js';
import { createMenus } from '../../Menu.js';
import { fromState } from './engine.js';
import { openHearts } from './Hearts.js';
import { mulberry32 } from '../shared/deck.js';

const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
const suit = (s, ranks) => ranks.map((r) => `${s}${r}`);
/** South holds every low card, so it leads the 2 of clubs and rarely wins a trick. */
const fixedHands = () => [
  [...suit('C', [2, 3, 4, 5]), ...suit('D', [2, 3, 4]), ...suit('S', [2, 3, 4]), ...suit('H', [2, 3, 4])],
  [...suit('C', [6, 7, 8]), ...suit('D', [5, 6, 7, 8]), ...suit('S', [5, 6, 7]), ...suit('H', [5, 6, 7])],
  [...suit('C', [9, 10, 11]), ...suit('D', [9, 10, 11]), ...suit('S', [8, 9, 10, 11]), ...suit('H', [8, 9, 10])],
  [...suit('C', [12, 13, 1]), ...suit('D', [12, 13, 1]), ...suit('S', [12, 13, 1]), ...suit('H', [11, 12, 13, 1])],
];
/** One card each, South to lead the last trick of the hand, with points already taken. */
const lastTrick = (taken, scores = [0, 0, 0, 0]) => () => fromState({
  hands: [['C2'], ['C3'], ['C4'], ['C5']], phase: 'playing', firstTrick: false, leader: 0, turn: 0, taken, scores,
});
const allPoints = [...suit('H', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]), 'S12'];

describe('Hearts window', () => {
  let ctx, played, mem, queue;
  const schedule = (fn) => { queue.push(fn); return queue.length; };
  const cancel = (id) => { queue[id - 1] = null; };
  const runOne = () => { const i = queue.findIndex(Boolean); const fn = queue[i]; queue[i] = null; fn(); };
  const runAll = () => { while (queue.some(Boolean)) runOne(); };
  beforeEach(() => {
    document.body.innerHTML = '<div id="screen"><div id="layer"></div></div>';
    played = [];
    queue = [];
    mem = new Map();
    ctx = {
      wm: createWindowManager(document.querySelector('#layer')),
      menus: createMenus(document.querySelector('#screen')),
      dialogs: { message: vi.fn(() => Promise.resolve('No')) },
      sounds: { play: (n) => played.push(n) },
      storage: { get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v) },
    };
  });
  afterEach(() => ctx.wm.closeAll());
  const open = (extra = {}) => openHearts(ctx, { schedule, cancel, random: mulberry32(7), reducedMotion: true, ...extra });
  const hand = (win) => [...win.el.querySelectorAll('.ht-south .ht-card')];
  const handCard = (win, id) => win.el.querySelector(`.ht-south .ht-card[data-id="${id}"]`);
  const slot = (win, seat) => win.el.querySelector(`.ht-slot-${seat} .ht-card`)?.dataset.id ?? null;
  const message = (win) => win.el.querySelector('.ht-message').textContent;
  const sheet = () => ctx.wm.windows.find((w) => w.el.querySelector('.ht-sheet'));

  it('passes three chosen cards and tells you what came back', () => {
    const win = open();
    const pass = win.el.querySelector('.ht-pass');
    expect(hand(win)).toHaveLength(13);
    expect(pass.textContent).toBe('Pass Left');
    expect(pass.disabled).toBe(true);
    expect(message(win)).toBe('Choose 3 cards to pass to West.');
    const picks = hand(win).slice(-4).map((el) => el.dataset.id);
    picks.slice(0, 3).forEach((id) => handCard(win, id).click());
    expect(pass.disabled).toBe(false);
    expect(win.el.querySelectorAll('.ht-south .ht-card.selected')).toHaveLength(3);
    handCard(win, picks[3]).click();
    expect(message(win)).toContain('exactly three');
    handCard(win, picks[0]).click();
    expect(message(win)).toBe('Choose 1 card to pass to West.');
    handCard(win, picks[0]).click();
    pass.click();
    expect(hand(win)).toHaveLength(13);
    picks.slice(0, 3).forEach((id) => expect(handCard(win, id)).toBeNull());
    expect(win.el.querySelectorAll('.ht-south .ht-card.received')).toHaveLength(3);
    expect(message(win)).toMatch(/^East passed you .+, .+ and .+\./);
    expect(pass.hidden).toBe(true);
    runAll();
    expect(message(win)).toMatch(/^East passed you .+ (Lead the 2♣ to start|Your turn)\.$/);
    expect(openHearts(ctx)).toBe(win);
  });

  it('plays a trick at the computers’ pace and explains illegal cards', () => {
    const win = open({ setup: () => fromState({ hands: fixedHands(), phase: 'playing', handNumber: 3 }) });
    expect(message(win)).toBe('Lead the 2♣ to start.');
    expect(handCard(win, 'D2').classList.contains('illegal')).toBe(true);
    handCard(win, 'D2').click();
    expect(message(win)).toBe('The 2 of clubs leads the first trick.');
    expect(played).toEqual(['error']);
    handCard(win, 'C2').click();
    expect(slot(win, 'south')).toBe('C2');
    expect(hand(win)).toHaveLength(12);
    handCard(win, 'C3').click(); // not your turn: ignored
    expect(hand(win)).toHaveLength(12);
    runOne();
    expect(slot(win, 'west')).toBe('C6');
    runOne();
    runOne();
    expect(slot(win, 'east')).toBe('C1');
    expect(win.el.querySelector('.ht-slot-east .ht-card').classList.contains('won')).toBe(true);
    runOne(); // the finished trick is cleared and East leads
    expect(played).toEqual(['error', 'trick']);
    expect(slot(win, 'south')).toBeNull();
    runOne();
    expect(slot(win, 'east')).toBe('C12');
    expect(message(win)).toBe('Your turn.');
    expect(win.el.querySelector('.ht-south').classList.contains('turn')).toBe(true);
  });

  it('chooses and plays cards from the keyboard', () => {
    const win = open();
    const first = hand(win)[0];
    expect(first.tabIndex).toBe(0);
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    const second = hand(win)[1];
    expect(second.tabIndex).toBe(0);
    expect(document.activeElement).toBe(second);
    second.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(win.el.querySelectorAll('.ht-south .ht-card.selected')).toHaveLength(1);
    expect(document.activeElement).toBe(handCard(win, second.dataset.id));
    expect(handCard(win, second.dataset.id).getAttribute('aria-pressed')).toBe('true');
  });

  it('shows the score sheet after a hand, then deals the next', async () => {
    const win = open({ setup: lastTrick([suit('H', [1, 2, 3]), ['S12', 'H4'], [], []]) });
    handCard(win, 'C2').click();
    runAll();
    const dlg = sheet();
    expect(dlg.title ?? dlg.el.querySelector('.title-bar-text').textContent).toBe('Score Sheet');
    const cells = [...dlg.el.querySelectorAll('.ht-total td')].map((td) => td.textContent);
    expect(cells).toEqual(['3', '14', '0', '0']);
    expect(dlg.el.querySelectorAll('.ht-scores tbody tr')).toHaveLength(1);
    expect(message(win)).toBe('Hand 1 is over.');
    expect(hand(win)).toHaveLength(13); // the next hand is dealt behind the sheet…
    hand(win)[0].click();
    expect(win.el.querySelectorAll('.ht-south .ht-card.selected')).toHaveLength(0); // …but waits for it to close
    dlg.el.querySelector('[data-result="OK"]').click();
    await flush();
    expect(win.el.querySelector('.ht-pass').textContent).toBe('Pass Right');
    expect(message(win)).toBe('Choose 3 cards to pass to East.');
    expect(win.el.querySelector('.ht-west .ht-name').textContent).toBe('West 14');
  });

  it('announces a moon shot', () => {
    const win = open({ setup: lastTrick([allPoints, [], [], []]) });
    handCard(win, 'C2').click();
    runAll();
    expect(sheet().el.querySelector('.ht-sheet-note').textContent).toBe('You shot the moon! Everyone else takes 26 points.');
    expect([...sheet().el.querySelectorAll('.ht-total td')].map((td) => td.textContent)).toEqual(['0', '26', '26', '26']);
  });

  it('ends the game at 100 and records a win for the lowest score', async () => {
    const win = open({ setup: lastTrick([[], ['S12'], [], []], [10, 95, 50, 60]) });
    handCard(win, 'C2').click();
    runAll();
    sheet().close();
    await flush();
    expect(ctx.dialogs.message.mock.calls[0][0].text).toBe('You win with 10 points!\n\nPlay again?');
    expect(played).toContain('win');
    expect(JSON.parse(mem.get('xpcomputer.hearts.stats'))).toMatchObject({ played: 1, won: 1 });
    expect(win.el.querySelector('.ht-handno').textContent).toBe('Hand 1');
  });

  it('names the winners when you lose, ties included', async () => {
    const win = open({ setup: lastTrick([['S12'], [], [], []], [90, 70, 95, 70]) });
    handCard(win, 'C2').click();
    runAll();
    sheet().close();
    await flush();
    expect(ctx.dialogs.message.mock.calls[0][0].text).toBe('West and East win with 70 points. You finished on 103.\n\nPlay again?');
    expect(JSON.parse(mem.get('xpcomputer.hearts.stats'))).toMatchObject({ played: 1, won: 0 });
  });

  it('counts a new game over one you have started as a loss', () => {
    const win = open({ setup: () => fromState({ hands: fixedHands(), phase: 'playing', handNumber: 3 }) });
    win.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
    expect(mem.get('xpcomputer.hearts.stats')).toBeUndefined();
    handCard(win, 'C2').click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
    expect(JSON.parse(mem.get('xpcomputer.hearts.stats'))).toMatchObject({ played: 1, won: 0 });
    expect(queue.filter(Boolean)).toHaveLength(0); // the old game's computer turn was cancelled
  });

  it('does nothing if a computer turn fires after the window closed', () => {
    const captured = [];
    const win = open({ schedule: (fn) => { captured.push(fn); return captured.length; }, cancel: () => {}, setup: () => fromState({ hands: fixedHands(), phase: 'playing', handNumber: 3 }) });
    handCard(win, 'C2').click();
    expect(captured).toHaveLength(1);
    const spy = vi.spyOn(document, 'removeEventListener');
    win.close();
    expect(spy.mock.calls.some(([type]) => type === 'keydown')).toBe(true);
    spy.mockRestore();
    expect(() => captured[0]()).not.toThrow();
    expect(captured).toHaveLength(1);
  });

  it('keeps the computers’ hands face down', () => {
    const win = open();
    const backs = win.el.querySelectorAll('.ht-west .ht-card');
    expect(backs).toHaveLength(13);
    expect([...backs].every((el) => el.classList.contains('face-down') && el.dataset.id === 'back')).toBe(true);
    expect(win.el.querySelector('.ht-west .ht-hand').getAttribute('aria-label')).toBe('West: 13 cards');
  });
});
