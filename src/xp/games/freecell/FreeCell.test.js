import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createWindowManager } from '../../WindowManager.js';
import { createMenus } from '../../Menu.js';
import { fromState } from './engine.js';
import { openFreeCell } from './FreeCell.js';

const full = (suit, upTo = 13) => Array.from({ length: upTo }, (_, i) => `${suit}${i + 1}`);
const cols = (...first) => [...first, ...Array(8 - first.length).fill([])].map((c) => [...c]);
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

describe('FreeCell window', () => {
  let ctx, played, mem;
  beforeEach(() => {
    document.body.innerHTML = '<div id="screen"><div id="layer"></div></div>';
    document.elementFromPoint = () => null; // jsdom has no layout; tests that drop stub this
    played = [];
    mem = new Map([['xpcomputer.freecell.options', JSON.stringify({ autoPlay: false })]]);
    ctx = {
      wm: createWindowManager(document.querySelector('#layer')),
      menus: createMenus(document.querySelector('#screen')),
      dialogs: { message: vi.fn(() => Promise.resolve('No')) },
      sounds: { play: (n) => played.push(n) },
      storage: { get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v) },
    };
  });
  // Windows left open would keep their document key handlers, and their storage closures read
  // the `mem` of whichever test runs next.
  afterEach(() => ctx.wm.closeAll());
  const open = (dealer, extra = {}) => openFreeCell(ctx, { dealer, reducedMotion: true, ...extra });
  const pointer = (el, type, init = {}) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, ...init }));
  const cardIn = (win, id) => win.el.querySelector(`.fc-card[data-id="${id}"]`);
  const dragTo = (win, id, zoneEl) => {
    pointer(cardIn(win, id), 'pointerdown', { clientX: 5, clientY: 5 });
    document.elementFromPoint = () => zoneEl;
    pointer(zoneEl, 'pointerup', { clientX: 200, clientY: 200 });
    document.elementFromPoint = () => null;
  };
  const key = (k, extra = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...extra }));
  const stats = () => JSON.parse(mem.get('xpcomputer.freecell.stats') ?? '{}');

  it('deals a numbered game of 52 face-up cards and puts the number in the title', () => {
    const win = open(null, { random: () => 0 });
    expect(win.title).toBe('FreeCell Game #1');
    expect(win.el.querySelectorAll('.fc-col .fc-card')).toHaveLength(52);
    expect(win.el.querySelectorAll('.fc-cell')).toHaveLength(4);
    expect(win.el.querySelector('.fc-left').textContent).toBe('Cards left: 52');
    expect(openFreeCell(ctx)).toBe(win);
  });

  it('plays safe cards home on deal when Auto Play is on', () => {
    mem.set('xpcomputer.freecell.options', JSON.stringify({ autoPlay: true }));
    const win = open(() => fromState({ number: 5, cascades: cols(['S9', 'H1'], ['C4']) }));
    expect(win.el.querySelector('.fc-foundation .fc-card').dataset.id).toBe('H1');
    expect(win.el.querySelector('.fc-left').textContent).toBe('Cards left: 51');
  });

  it('drags onto a legal column, and puts an illegal drop back', () => {
    const win = open(() => fromState({ cascades: cols(['H12'], ['S13'], ['H13']) }));
    dragTo(win, 'H12', win.el.querySelector('.fc-col[data-col="2"]'));
    expect(win.el.querySelectorAll('.fc-col[data-col="0"] .fc-card')).toHaveLength(1);
    dragTo(win, 'H12', win.el.querySelector('.fc-col[data-col="1"]'));
    expect(win.el.querySelectorAll('.fc-col[data-col="1"] .fc-card')).toHaveLength(2);
    expect(played).toContain('cardPlace');
  });

  it('explains a run that is too long for the free space', () => {
    const win = open(() => fromState({
      cascades: [['S9', 'H8', 'C7', 'D6', 'S5'], ['D10'], ['C2'], ['C3'], ['C4'], ['C5'], ['C6'], ['C8']],
      cells: ['H13', 'D13', 'S13', null],
    }));
    dragTo(win, 'S9', win.el.querySelector('.fc-col[data-col="1"]'));
    expect(win.el.querySelectorAll('.fc-col[data-col="1"] .fc-card')).toHaveLength(1);
    expect(win.el.querySelector('.fc-hint').textContent).toBe('Not enough free space to move 5 cards (2 at most).');
  });

  it('double-click sends a card home, or else to a free cell; Ctrl+Z undoes', () => {
    const win = open(() => fromState({ cascades: cols(['C8', 'D1'], ['S9']) }));
    cardIn(win, 'D1').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(win.el.querySelector('.fc-foundation .fc-card').dataset.id).toBe('D1');
    cardIn(win, 'S9').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(win.el.querySelector('.fc-cell .fc-card').dataset.id).toBe('S9');
    win.focus();
    key('z', { ctrlKey: true });
    expect(win.el.querySelector('.fc-cell .fc-card')).toBeNull();
    expect(win.el.querySelector('.fc-col[data-col="1"] .fc-card').dataset.id).toBe('S9');
  });

  it('counts a new deal over a started game as a loss', () => {
    const win = open(() => fromState({ cascades: cols(['C8', 'D1'], ['S9']) }), { random: () => 0.5 });
    key('F2');
    expect(stats().played ?? 0).toBe(0);
    cardIn(win, 'S9').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    key('F2');
    expect(stats()).toMatchObject({ played: 1, won: 0, streak: 0 });
  });

  it('selects a game by number and rejects anything else', () => {
    const dealer = vi.fn((n) => fromState({ number: n, cascades: cols(['S9']) }));
    const win = open(dealer, { random: () => 0 });
    expect(dealer).toHaveBeenLastCalledWith(1);
    key('F3');
    let dlg = ctx.wm.windows.find((w) => w.title === 'Game Number');
    dlg.el.querySelector('input').value = '11982';
    dlg.el.querySelector('[data-result="OK"]').click();
    expect(dealer).toHaveBeenLastCalledWith(11982);
    expect(win.title).toBe('FreeCell Game #11982');
    key('F3');
    dlg = ctx.wm.windows.find((w) => w.title === 'Game Number');
    dlg.el.querySelector('input').value = '12ab';
    dlg.el.querySelector('[data-result="OK"]').click();
    expect(ctx.dialogs.message).toHaveBeenCalledWith(expect.objectContaining({ kind: 'error' }));
    expect(dealer).toHaveBeenCalledTimes(2);
  });

  it('records a win and offers another game', async () => {
    const win = open(() => fromState({ cascades: cols(['C13']), foundations: [full('S'), full('H'), full('D'), full('C', 12)] }));
    cardIn(win, 'C13').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await flush();
    expect(played).toContain('win');
    expect(ctx.dialogs.message.mock.calls[0][0].text).toContain('you won');
    expect(stats()).toMatchObject({ played: 1, won: 1, streak: 1 });
  });

  it('offers undo when no legal moves are left', async () => {
    ctx.dialogs.message = vi.fn(() => Promise.resolve('Undo'));
    const jammed = [['H2', 'S5'], ['D2', 'C5'], ['H3', 'S7'], ['D3', 'C7'], ['H4', 'S9'], ['D4', 'C9'], ['H5', 'S11'], ['D5', 'C11', 'S12']];
    const win = open(() => fromState({ cascades: jammed, cells: ['S3', 'C3', 'S13', null] }));
    cardIn(win, 'S12').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await flush();
    expect(ctx.dialogs.message.mock.calls[0][0].text).toContain('no more legal moves');
    expect(win.el.querySelector('.fc-cell .fc-card[data-id="S12"]')).toBeNull();
    expect(win.el.querySelector('.fc-col[data-col="7"] .fc-card[data-id="S12"]')).not.toBeNull();
  });

  it('removes its keyboard listener when closed', () => {
    const spy = vi.spyOn(document, 'removeEventListener');
    const win = open(() => fromState({ cascades: cols(['S9']) }));
    win.close();
    expect(spy.mock.calls.some(([type]) => type === 'keydown')).toBe(true);
    spy.mockRestore();
  });
});
