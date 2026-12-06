import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createWindowManager } from '../../WindowManager.js';
import { createMenus } from '../../Menu.js';
import { createGame, parseSquare, BLACK, WHITE } from './engine.js';
import { openChess } from './Chess.js';

const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

describe('Chess window', () => {
  let ctx, played, mem, queue;
  // A scheduler that behaves like setTimeout (callbacks never run inside schedule()), drained on demand.
  const schedule = (fn) => { queue.push(fn); return queue.length; };
  const cancel = (id) => { queue[id - 1] = null; };
  const runAll = () => { let i; while ((i = queue.findIndex(Boolean)) >= 0) { const fn = queue[i]; queue[i] = null; fn(); } };
  beforeEach(() => {
    document.body.innerHTML = '<div id="screen"><div id="layer"></div></div>';
    document.elementFromPoint = () => null;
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
  const open = (extra = {}) => openChess(ctx, { schedule, cancel, random: () => 0.5, reducedMotion: true, ...extra });
  const fromFen = (fen) => ({ setup: (human) => createGame({ human, fen }) });
  const cell = (win, name) => win.el.querySelector(`.ch-sq[data-sq="${parseSquare(name)}"]`);
  const pieces = (win) => win.el.querySelectorAll('.ch-piece svg').length;
  const message = (win) => win.el.querySelector('.ch-message').textContent;
  const moves = (win) => [...win.el.querySelectorAll('.ch-moves td')].map((td) => td.textContent);
  const keyOn = (el, key, extra = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...extra }));
  const pointer = (el, type, init = {}) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, ...init }));

  it('selects a piece, shows where it can go, moves it, then the computer replies after a pause', () => {
    const win = open();
    expect(pieces(win)).toBe(32);
    expect(message(win)).toBe('Your move. White moves first.');
    cell(win, 'e7').click(); // not yours
    expect(win.el.querySelector('.ch-sq.selected')).toBeNull();
    cell(win, 'e2').click();
    expect(cell(win, 'e2').classList.contains('selected')).toBe(true);
    expect([...win.el.querySelectorAll('.ch-sq.target')].map((c) => Number(c.dataset.sq)).sort()).toEqual([parseSquare('e4'), parseSquare('e3')].sort());
    expect(cell(win, 'e4').getAttribute('aria-label')).toBe('E4, empty, legal move');
    cell(win, 'e4').click();
    expect(cell(win, 'e4').getAttribute('aria-label')).toBe('E4, white pawn');
    expect(played).toEqual(['piece']);
    expect(message(win)).toBe('Thinking…');
    expect(moves(win)).toEqual(['e4', '']);
    cell(win, 'd2').click(); // ignored while the computer is thinking
    expect(win.el.querySelector('.ch-sq.selected')).toBeNull();
    runAll();
    expect(played).toEqual(['piece', 'piece']);
    expect(message(win)).toMatch(/^Computer played \S+\. Your move\.$/);
    expect(moves(win)).toHaveLength(2);
    expect(win.el.querySelectorAll('.ch-sq.last')).toHaveLength(2);
    expect(openChess(ctx)).toBe(win);
  });

  it('switches the selection to another piece and says when a move is illegal', () => {
    const win = open();
    cell(win, 'g1').click();
    cell(win, 'b1').click();
    expect(cell(win, 'b1').classList.contains('selected')).toBe(true);
    cell(win, 'b4').click();
    expect(message(win)).toBe('That piece can\'t move there.');
    expect(win.el.querySelector('.ch-sq.selected')).toBeNull();
    cell(win, 'a1').click();
    expect(message(win)).toBe('That rook has no legal moves.');
  });

  it('moves focus with the arrow keys and plays with Enter', () => {
    const win = open();
    expect(cell(win, 'e2').tabIndex).toBe(0);
    keyOn(cell(win, 'e2'), 'Enter');
    keyOn(cell(win, 'e2'), 'ArrowUp');
    keyOn(cell(win, 'e3'), 'ArrowUp');
    expect(cell(win, 'e4').tabIndex).toBe(0);
    expect(cell(win, 'e2').tabIndex).toBe(-1);
    keyOn(cell(win, 'e4'), 'Enter');
    expect(cell(win, 'e4').getAttribute('aria-label')).toBe('E4, white pawn');
  });

  it('moves a piece by dragging it onto a legal square', () => {
    const win = open();
    const board = win.el.querySelector('.ch-board');
    pointer(cell(win, 'g1'), 'pointerdown', { clientX: 10, clientY: 10 });
    document.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, clientY: -60 }));
    const piece = cell(win, 'g1').querySelector('.ch-piece');
    expect(piece.classList.contains('dragging')).toBe(true);
    expect(piece.style.transform).toBe('translate(30px, -70px)');
    expect(cell(win, 'f3').classList.contains('target')).toBe(true);
    document.elementFromPoint = () => cell(win, 'f3').querySelector('.ch-rank');
    document.dispatchEvent(new MouseEvent('pointerup', { clientX: 40, clientY: -60 }));
    board.click(); // the click a drag leaves behind is swallowed
    expect(cell(win, 'f3').getAttribute('aria-label')).toBe('F3, white knight');
    expect(piece.style.transform).toBe('');
    expect(moves(win)).toEqual(['Nf3', '']);
  });

  it('puts a dragged piece back when it lands on an illegal square', () => {
    const win = open();
    pointer(cell(win, 'g1'), 'pointerdown', { clientX: 10, clientY: 10 });
    document.dispatchEvent(new MouseEvent('pointermove', { clientX: 40, clientY: 10 }));
    document.elementFromPoint = () => cell(win, 'g3');
    document.dispatchEvent(new MouseEvent('pointerup', { clientX: 40, clientY: 10 }));
    expect(cell(win, 'g1').getAttribute('aria-label')).toBe('G1, white knight, selected');
    expect(moves(win)).toEqual([]);
  });

  it('asks which piece a pawn becomes, and backing out keeps the pawn', async () => {
    const win = open(fromFen('7k/1P6/8/8/8/8/6PP/6K1 w - - 0 40'));
    cell(win, 'b7').click();
    cell(win, 'b8').click();
    let picker = document.querySelector('.ch-promo');
    expect(picker).not.toBeNull();
    expect(win.el.classList.contains('xp-inert')).toBe(true);
    keyOn(picker, 'Escape');
    await flush();
    expect(document.querySelector('.ch-promo')).toBeNull();
    expect(cell(win, 'b7').getAttribute('aria-label')).toBe('B7, white pawn, selected');
    cell(win, 'b8').click();
    picker = document.querySelector('.ch-promo');
    picker.querySelector(`[data-piece="2"]`).click();
    await flush();
    expect(cell(win, 'b8').getAttribute('aria-label')).toBe('B8, white knight');
    expect(moves(win)).toEqual(['b8=N', '']);
    expect(win.el.classList.contains('xp-inert')).toBe(false);
    expect(message(win)).toBe('Thinking…');
  });

  it('numbers the moves from the position it started in', () => {
    const win = open(fromFen('4k3/8/8/8/8/8/4P3/4K3 b - - 0 30'));
    runAll(); // the computer, as Black, moves first here
    expect(win.el.querySelector('.ch-moves th').textContent).toBe('30.');
    expect(moves(win)[0]).toBe('…');
  });

  it('shows check and ends the game on checkmate', async () => {
    const win = open(fromFen('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1'));
    cell(win, 'a1').click();
    cell(win, 'a8').click();
    await flush();
    expect(cell(win, 'g8').classList.contains('check')).toBe(true);
    expect(played).toEqual(['check', 'win']);
    expect(message(win)).toBe('Checkmate! You win.');
    expect(ctx.dialogs.message.mock.calls[0][0].text).toBe('Checkmate! You win.\n\nPlay again?');
    expect(JSON.parse(mem.get('xpcomputer.chess.stats'))).toMatchObject({ played: 1, won: 1 });
  });

  it('calls a draw on stalemate and counts it as played, not won', async () => {
    const win = open(fromFen('7k/8/5K2/8/8/8/8/6Q1 w - - 0 1'));
    cell(win, 'g1').click();
    cell(win, 'g6').click();
    await flush();
    expect(message(win)).toBe('Stalemate. The game is a draw.');
    expect(JSON.parse(mem.get('xpcomputer.chess.stats'))).toMatchObject({ played: 1, won: 0 });
  });

  it('takes back your move and the reply with Ctrl+Z', () => {
    const win = open();
    cell(win, 'e2').click();
    cell(win, 'e4').click();
    runAll();
    win.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    expect(cell(win, 'e2').getAttribute('aria-label')).toBe('E2, white pawn');
    expect(moves(win)).toEqual([]);
    expect(pieces(win)).toBe(32);
    expect(message(win)).toBe('Move taken back. Your move.');
  });

  it('turns the board round and lets the computer open when you play Black', () => {
    mem.set('xpcomputer.chess.options', JSON.stringify({ color: BLACK, level: 'beginner' }));
    const win = open();
    const first = win.el.querySelector('.ch-sq');
    expect(first.dataset.sq).toBe(String(parseSquare('h1')));
    expect(first.querySelector('.ch-rank').textContent).toBe('1');
    expect(win.el.querySelector('.ch-level').textContent).toBe('Beginner, you play Black');
    expect(win.el.querySelector('.ch-side-bottom .ch-name').textContent).toBe('You (Black)');
    runAll();
    expect(moves(win)).toHaveLength(2);
    expect(message(win)).toMatch(/^Computer played/);
    expect(win.el.querySelector('.ch-side-bottom').classList.contains('turn')).toBe(true);
  });

  it('shows captured pieces and the material lead', () => {
    const win = open(fromFen('4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1'));
    cell(win, 'c3').click();
    cell(win, 'd5').click();
    expect(played).toEqual(['capture']);
    const mine = win.el.querySelector('.ch-side-bottom');
    expect(mine.querySelectorAll('.ch-mini')).toHaveLength(1);
    expect(mine.querySelector('.ch-lead').textContent).toBe('+3'); // a knight against nothing
  });

  it('does nothing if a computer turn fires after the window closed', () => {
    const captured = [];
    const win = open({ schedule: (fn) => { captured.push(fn); return captured.length; }, cancel: () => {} });
    cell(win, 'e2').click();
    cell(win, 'e4').click();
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
    const win = open();
    win.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
    expect(mem.get('xpcomputer.chess.stats')).toBeUndefined();
    cell(win, 'd2').click();
    cell(win, 'd4').click();
    runAll();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }));
    expect(JSON.parse(mem.get('xpcomputer.chess.stats'))).toMatchObject({ played: 1, won: 0 });
    expect(pieces(win)).toBe(32);
  });

  it('saves its options', () => {
    const win = open();
    win.el.querySelector('.ch-menubar .xp-menubar-item').click();
    [...document.querySelectorAll('.xp-menu-item')].find((b) => b.textContent.includes('Options')).click();
    const dlg = document.querySelector('.ch-options');
    dlg.querySelector('#ch-expert').checked = true;
    dlg.querySelector('#ch-show').checked = false;
    dlg.querySelector('[data-result="OK"]').click();
    expect(JSON.parse(mem.get('xpcomputer.chess.options'))).toEqual({ color: WHITE, level: 'expert', showMoves: false });
    cell(win, 'e2').click();
    expect(win.el.querySelectorAll('.ch-sq.target')).toHaveLength(0);
    expect(win.el.querySelector('.ch-level').textContent).toBe('Expert, you play White');
  });
});
