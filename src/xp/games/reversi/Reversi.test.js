import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createWindowManager } from '../../WindowManager.js';
import { createMenus } from '../../Menu.js';
import { fromBoard, parseBoard, initialBoard, BLACK, WHITE } from './engine.js';
import { openReversi } from './Reversi.js';

const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

describe('Reversi window', () => {
  let ctx, played, mem, queue;
  // A scheduler that behaves like setTimeout (callbacks never run inside schedule()), drained on demand.
  const schedule = (fn) => { queue.push(fn); return queue.length; };
  const cancel = (id) => { queue[id - 1] = null; };
  const runAll = () => { let i; while ((i = queue.findIndex(Boolean)) >= 0) { const fn = queue[i]; queue[i] = null; fn(); } };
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
  const open = (extra = {}) => openReversi(ctx, { schedule, cancel, random: () => 0.99, reducedMotion: true, ...extra });
  const cell = (win, i) => win.el.querySelector(`.rv-cell[data-i="${i}"]`);
  const discs = (win, color) => win.el.querySelectorAll(`.rv-board .rv-disc.${color}`).length;
  const message = (win) => win.el.querySelector('.rv-message').textContent;
  const keyOn = (el, key, extra = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...extra }));

  it('plays a legal click, then the computer replies after a pause', () => {
    const win = open();
    expect(discs(win, 'black')).toBe(2);
    expect(win.el.querySelectorAll('.rv-dot')).toHaveLength(4);
    cell(win, 0).click();
    expect(discs(win, 'black')).toBe(2);
    cell(win, 19).click();
    expect(discs(win, 'black')).toBe(4);
    expect(played).toEqual(['disc']);
    expect(message(win)).toBe('Thinking…');
    cell(win, 18).click(); // ignored while the computer is thinking
    expect(discs(win, 'black') + discs(win, 'white')).toBe(5);
    runAll();
    expect(discs(win, 'black') + discs(win, 'white')).toBe(6);
    expect(played).toEqual(['disc', 'disc']);
    expect(message(win)).toBe('Your turn.');
    expect(openReversi(ctx)).toBe(win);
  });

  it('moves focus with the arrow keys and plays with Enter', () => {
    const win = open();
    keyOn(cell(win, 19), 'ArrowLeft');
    keyOn(cell(win, 18), 'ArrowDown');
    expect(cell(win, 26).tabIndex).toBe(0);
    expect(cell(win, 19).tabIndex).toBe(-1);
    keyOn(cell(win, 26), 'Enter');
    expect(win.el.querySelector('.rv-cell[data-i="26"] .rv-disc.black')).not.toBeNull();
    expect(cell(win, 26).getAttribute('aria-label')).toBe('C4, black');
  });

  it('announces a pass and keeps the turn', () => {
    const win = open({ setup: () => fromBoard(parseBoard(['.WB.....', '........', '........', '........', '........', 'BW......', '........', '........']), BLACK) });
    cell(win, 0).click();
    expect(message(win)).toBe('White has no legal move and passes. Your turn again.');
    expect(queue.filter(Boolean)).toHaveLength(0);
  });

  it('ends the game, records the result and offers another', async () => {
    const win = open({ setup: () => fromBoard(parseBoard(['.WB.....', '........', '........', '........', '........', '........', '........', '........']), BLACK) });
    cell(win, 0).click();
    await flush();
    expect(ctx.dialogs.message.mock.calls[0][0].text).toContain('You win, 3 to 0!');
    expect(played).toContain('win');
    expect(JSON.parse(mem.get('xpcomputer.reversi.stats'))).toMatchObject({ played: 1, won: 1 });
  });

  it('takes back your move and the reply with Ctrl+Z', () => {
    const win = open();
    cell(win, 19).click();
    runAll();
    win.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    expect(discs(win, 'black')).toBe(2);
    expect(discs(win, 'white')).toBe(2);
    expect(message(win)).toBe('Move taken back. Your turn.');
  });

  it('lets the computer open when you play White', () => {
    mem.set('xpcomputer.reversi.options', JSON.stringify({ color: WHITE, level: 'beginner' }));
    const win = open();
    expect(discs(win, 'black') + discs(win, 'white')).toBe(4);
    runAll();
    expect(discs(win, 'black')).toBe(4);
    expect(discs(win, 'white')).toBe(1);
    expect(win.el.querySelector('.rv-level').textContent).toBe('Beginner, you play White');
  });

  it('does nothing if a computer turn fires after the window closed', () => {
    const captured = [];
    const win = open({ schedule: (fn) => { captured.push(fn); return captured.length; }, cancel: () => {} });
    cell(win, 19).click();
    expect(captured).toHaveLength(1);
    const spy = vi.spyOn(document, 'removeEventListener');
    win.close();
    expect(spy.mock.calls.some(([type]) => type === 'keydown')).toBe(true);
    spy.mockRestore();
    const before = played.length;
    expect(() => captured[0]()).not.toThrow();
    expect(played).toHaveLength(before);
  });

  it('counts a new game over one in progress as a loss', () => {
    const win = open({ setup: () => fromBoard(initialBoard(), BLACK) });
    win.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
    expect(mem.get('xpcomputer.reversi.stats')).toBeUndefined();
    cell(win, 19).click();
    runAll();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
    expect(JSON.parse(mem.get('xpcomputer.reversi.stats'))).toMatchObject({ played: 1, won: 0 });
  });
});
