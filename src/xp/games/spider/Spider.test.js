import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createWindowManager } from '../../WindowManager.js';
import { createMenus } from '../../Menu.js';
import { fromState } from './engine.js';
import { openSpider } from './Spider.js';
import { card, mulberry32 } from '../shared/deck.js';

const empty10 = () => Array.from({ length: 10 }, () => []);
const down = (id) => card(id, false);
const filler = (n) => Array.from({ length: n }, (_, i) => down(`C${(i % 13) + 1}:${i + 1}`));
const run = (suit, from, to) => { const out = []; for (let r = from; r >= to; r--) out.push(`${suit}${r}`); return out; };
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

describe('Spider Solitaire window', () => {
  let ctx, played, mem;
  beforeEach(() => {
    document.body.innerHTML = '<div id="screen"><div id="layer"></div></div>';
    document.elementFromPoint = () => null;
    played = [];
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
  const open = (dealer, extra = {}) => openSpider(ctx, { dealer, reducedMotion: true, ...extra });
  const pointer = (el, type, init = {}) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, ...init }));
  const key = (k, extra = {}) => document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...extra }));
  const colCards = (win, col) => [...win.el.querySelectorAll(`.sp-col[data-col="${col}"] .sp-card`)].map((el) => el.dataset.id);
  const menuItem = (win, label) => {
    win.el.querySelector('.xp-menubar-item').click();
    return [...document.querySelectorAll('.xp-menu-item')].find((b) => b.textContent.includes(label));
  };

  it('deals 54 cards with unique ids even though every card appears eight times', () => {
    const win = open(null, { random: mulberry32(4) });
    const ids = [...win.el.querySelectorAll('.sp-col .sp-card')].map((el) => el.dataset.id);
    expect(ids).toHaveLength(54);
    expect(new Set(ids).size).toBe(54);
    expect(win.el.querySelectorAll('.sp-col .sp-card.face-up')).toHaveLength(10);
    expect(win.el.querySelectorAll('.sp-stock .sp-card')).toHaveLength(5);
    expect(win.el.querySelector('.sp-score').textContent).toBe('Score: 500');
    expect(openSpider(ctx)).toBe(win);
  });

  it('deals a row from the stock, but not while a column is empty', () => {
    const t = empty10().map((_, c) => [`S${c + 1}`]);
    const win = open(() => fromState({ tableau: t, stock: filler(20) }));
    win.el.querySelector('.sp-stock').click();
    expect(colCards(win, 0)).toHaveLength(2);
    expect(played).toContain('cardFlip');
    expect(win.el.querySelectorAll('.sp-stock .sp-card')).toHaveLength(1);
    expect(win.el.querySelector('.sp-score').textContent).toBe('Score: 499');
    win.close();
    const gap = empty10().map((_, c) => (c === 4 ? [] : [`S${c + 1}`]));
    const win2 = open(() => fromState({ tableau: gap, stock: filler(10) }));
    win2.el.querySelector('.sp-stock').click();
    expect(ctx.dialogs.message.mock.calls.at(-1)[0].text).toContain('Every column needs at least one card');
    expect(colCards(win2, 0)).toHaveLength(1);
  });

  it('drags a one-suit run and refuses a mixed one', () => {
    const t = empty10();
    t[0] = ['C9', 'S8', 'S7'];
    t[1] = ['H9'];
    t[2] = ['D10'];
    const win = open(() => fromState({ tableau: t }));
    pointer(win.el.querySelector('.sp-card[data-id="C9"]'), 'pointerdown', { clientX: 5, clientY: 5 });
    expect(win.el.querySelector('.sp-drag')).toBeNull();
    pointer(win.el.querySelector('.sp-card[data-id="S8"]'), 'pointerdown', { clientX: 5, clientY: 5 });
    const col1 = win.el.querySelector('.sp-col[data-col="1"]');
    document.elementFromPoint = () => col1;
    pointer(col1, 'pointerup', { clientX: 300, clientY: 200 });
    expect(colCards(win, 1)).toEqual(['H9', 'S8', 'S7']);
    expect(colCards(win, 0)).toEqual(['C9']);
    expect(played).toContain('cardPlace');
  });

  it('cycles through hints with H', () => {
    const t = empty10();
    t[0] = [down('D3'), 'S6'];
    t[1] = ['H7'];
    t[2] = ['S7'];
    for (let c = 3; c < 10; c++) t[c] = ['D1'];
    const win = open(() => fromState({ tableau: t }));
    win.focus();
    key('h');
    expect([...win.el.querySelectorAll('.sp-hint')].map((el) => el.dataset.id)).toEqual(['S6', 'S7']);
    key('h');
    expect([...win.el.querySelectorAll('.sp-hint')].map((el) => el.dataset.id)).toEqual(['S6', 'H7']);
    expect(played).toContain('menu');
  });

  it('squeezes a tall column but never below 8 px per card', () => {
    const t = empty10();
    t[0] = Array.from({ length: 40 }, (_, i) => `S${(i % 13) + 1}:${i + 1}`);
    const win = open(() => fromState({ tableau: t }));
    const tops = [...win.el.querySelectorAll('.sp-col[data-col="0"] .sp-card')].map((el) => parseFloat(el.style.top));
    expect(tops[1] - tops[0]).toBe(8);
    const short = [...win.el.querySelectorAll('.sp-col[data-col="1"] .sp-card')];
    expect(short).toHaveLength(0);
  });

  it('saves a new difficulty and deals with it', () => {
    const dealer = vi.fn((suits) => fromState({ suits, tableau: empty10().map((_, c) => [`S${c + 1}`]) }));
    const win = open(dealer);
    menuItem(win, 'Difficulty').click();
    const dlg = ctx.wm.windows.find((w) => w.title === 'Difficulty');
    dlg.el.querySelector('#sp-suits4').checked = true;
    dlg.el.querySelector('[data-result="OK"]').click();
    expect(JSON.parse(mem.get('xpcomputer.spider.options')).suits).toBe(4);
    expect(dealer).toHaveBeenLastCalledWith(4);
    expect(win.el.querySelector('.sp-level').textContent).toBe('Four suits (hard)');
  });

  it('wins on the eighth run and records the score', async () => {
    const t = empty10();
    t[0] = run('S', 13, 2);
    t[1] = ['S1'];
    const win = open(() => fromState({ tableau: t, completed: Array(7).fill('S'), score: 900 }));
    const col0 = win.el.querySelector('.sp-col[data-col="0"]');
    pointer(win.el.querySelector('.sp-card[data-id="S1"]'), 'pointerdown', { clientX: 5, clientY: 5 });
    document.elementFromPoint = () => col0;
    pointer(col0, 'pointerup', { clientX: 300, clientY: 200 });
    await flush();
    expect(win.el.querySelectorAll('.sp-done-slot')).toHaveLength(8);
    expect(ctx.dialogs.message.mock.calls[0][0].text).toContain('You won');
    expect(JSON.parse(mem.get('xpcomputer.spider.stats.1'))).toMatchObject({ played: 1, won: 1, high: 999 });
  });

  it('undoes with Ctrl+Z and removes its key handler on close', () => {
    const t = empty10();
    t[0] = ['S5'];
    t[1] = ['H6'];
    const win = open(() => fromState({ tableau: t }));
    win.el.querySelector('.sp-card[data-id="S5"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(colCards(win, 1)).toEqual(['H6', 'S5']);
    win.focus();
    key('z', { ctrlKey: true });
    expect(colCards(win, 0)).toEqual(['S5']);
    const spy = vi.spyOn(document, 'removeEventListener');
    win.close();
    expect(spy.mock.calls.some(([type]) => type === 'keydown')).toBe(true);
    spy.mockRestore();
  });
});
