import './freecell.css';
import { createGame, MAX_GAME } from './engine.js';
import { cardEl as sharedCardEl, CARD_W, CARD_H } from '../shared/cards.js';
import { attachCardDrag } from '../shared/cardDrag.js';
import { playWinAnimation } from '../shared/winAnimation.js';
import { createStats, statsText, loadJson } from '../shared/stats.js';
import { attachMenubar } from '../../Menu.js';

const OPTIONS_KEY = 'xpcomputer.freecell.options';
const STATS_KEY = 'xpcomputer.freecell.stats';
const MARGIN = 12;
const TOP_Y = 10;
const GAP = 4;
const CASCADE_Y = TOP_Y + CARD_H + 18;
const MAX_FAN = 20;
const MIN_FAN = 8;

export function openFreeCell(ctx, { dealer = null, reducedMotion = false, random = Math.random } = {}) {
  const { wm, dialogs, menus, sounds, storage } = ctx;
  const existing = wm.find('freecell')[0];
  if (existing) { existing.focus(); return existing; }

  const options = { autoPlay: true, ...loadJson(storage, OPTIONS_KEY, {}) };
  options.autoPlay = options.autoPlay !== false;
  const stats = createStats(storage, STATS_KEY);
  let game = null;
  let animation = null;
  let winToken = 0;
  let hintTimer = null;

  const body = document.createElement('div');
  body.className = 'fc';
  body.innerHTML = '<div class="fc-menubar"></div><div class="fc-table" tabindex="0"></div><div class="status-bar fc-status"><p class="status-bar-field fc-left"></p><p class="status-bar-field fc-hint"></p></div>';
  const table = body.querySelector('.fc-table');
  const leftEl = body.querySelector('.fc-left');
  const hintEl = body.querySelector('.fc-hint');
  const win = wm.open({
    appId: 'freecell', title: 'FreeCell', icon: 'freecell', width: 680, height: 520, minWidth: 660, minHeight: 480, content: body,
    onClose: () => { winToken++; animation?.stop(); clearTimeout(hintTimer); observer?.disconnect(); drag.detach(); document.removeEventListener('keydown', onDocumentKeyDown); },
  });

  const saveOptions = () => storage.set(OPTIONS_KEY, JSON.stringify(options));
  const randomNumber = () => 1 + Math.floor(random() * MAX_GAME);
  const clientToTable = (x, y) => {
    const r = table.getBoundingClientRect();
    const s = (r.width / table.offsetWidth) || 1;
    return { x: (x - r.left) / s, y: (y - r.top) / s };
  };
  const tableWidth = () => table.clientWidth || 656;
  const colStep = () => Math.max(CARD_W + GAP, Math.floor((tableWidth() - MARGIN * 2 - CARD_W) / 7));
  /** Shrink the fan when a column would run off the bottom of the table. */
  function fanStep() {
    const tallest = Math.max(...game.cascades.map((c) => c.length));
    if (tallest < 2) return MAX_FAN;
    const room = (table.clientHeight || 400) - CASCADE_Y - CARD_H - 8;
    return Math.max(MIN_FAN, Math.min(MAX_FAN, Math.floor(room / (tallest - 1))));
  }

  function cardEl(c, top) {
    const el = sharedCardEl(c, { className: 'fc-card' });
    el.style.top = `${top}px`;
    return el;
  }
  function zone(cls, x, y, data) {
    const el = document.createElement('div');
    el.className = `fc-zone ${cls}`;
    Object.assign(el.dataset, data);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    table.append(el);
    return el;
  }
  function render() {
    table.innerHTML = '';
    const width = tableWidth();
    game.cells.forEach((c, index) => {
      const z = zone('fc-cell', MARGIN + index * (CARD_W + GAP), TOP_Y, { drop: 'cell', index });
      if (c) z.append(cardEl(c, 0));
    });
    game.foundations.forEach((pile, index) => {
      const z = zone('fc-foundation', width - MARGIN - (4 - index) * (CARD_W + GAP) + GAP, TOP_Y, { drop: 'foundation', index });
      if (pile.length) z.append(cardEl(pile[pile.length - 1], 0));
    });
    const center = document.createElement('div');
    center.className = 'fc-center';
    center.textContent = `#${game.number}`;
    table.append(center);
    const step = colStep();
    const fan = fanStep();
    game.cascades.forEach((column, col) => {
      const z = zone('fc-col', MARGIN + col * step, CASCADE_Y, { drop: 'cascade', col });
      column.forEach((c, i) => z.append(cardEl(c, i * fan)));
    });
    leftEl.textContent = `Cards left: ${game.cardsLeft()}`;
  }
  function hint(text) {
    clearTimeout(hintTimer);
    hintEl.textContent = text;
    if (text) hintTimer = setTimeout(() => { hintEl.textContent = ''; }, 4000);
  }

  const inProgress = () => Boolean(game) && game.moves > 0 && game.state !== 'won';
  /** Leaving a game you have started counts as a loss, as it does in most solitaire scorekeeping. */
  function abandon() { if (inProgress()) stats.recordLoss(); }
  function deal(number) {
    winToken++;
    animation?.stop();
    animation = null;
    drag.cancel();
    game = dealer ? dealer(number) : createGame({ number });
    if (options.autoPlay) game.safeAutoMoves();
    win.setTitle(`FreeCell Game #${game.number}`);
    hint('');
    render();
  }
  function newGame(number = randomNumber()) { abandon(); deal(number); }
  function restart() { abandon(); deal(game.number); }

  /** Run an engine move; on success play the safe cards home, sound, render and handle the end. */
  function perform(action) {
    if (!game || game.state !== 'playing') return null;
    const record = action();
    if (!record) return null;
    sounds.play('cardPlace');
    if (options.autoPlay && game.safeAutoMoves().length) sounds.play('cardFlip');
    hint('');
    render();
    if (game.state === 'won') onWin();
    else if (game.state === 'stuck') onStuck();
    return record;
  }
  function toggleAutoPlay() {
    options.autoPlay = !options.autoPlay;
    saveOptions();
    if (!options.autoPlay || game.state !== 'playing' || !game.safeAutoMoves().length) return;
    sounds.play('cardFlip');
    render();
    if (game.state === 'won') onWin();
    else if (game.state === 'stuck') onStuck();
  }
  function undo() {
    if (!game?.undo()) return;
    winToken++;
    render();
  }

  async function onWin() {
    const token = ++winToken;
    stats.recordWin();
    sounds.play('win');
    if (!reducedMotion) {
      animation = playWinAnimation(table, game.foundations, { random, zoneSelector: '.fc-foundation', className: 'fc-win' });
      await animation.finished;
      animation = null;
      if (token !== winToken) return;
    }
    const again = await dialogs.message({ title: 'FreeCell', kind: 'question', owner: win, buttons: ['Yes', 'No'], text: `Congratulations, you won game #${game.number}!\n\nPlay another game?` });
    if (token !== winToken) return;
    if (again === 'Yes') deal(randomNumber());
  }
  async function onStuck() {
    const token = ++winToken;
    sounds.play('error');
    const answer = await dialogs.message({
      title: 'FreeCell', kind: 'question', owner: win, buttons: ['Undo', 'Restart', 'New Game', 'Cancel'],
      text: 'There are no more legal moves.\n\nUndo your last move, restart this game, or deal a new one?',
    });
    if (token !== winToken) return;
    if (answer === 'Undo') undo();
    else if (answer === 'Restart') restart();
    else if (answer === 'New Game') newGame();
  }

  // ---- pointer input ----
  function targetOf(zoneEl) {
    if (zoneEl?.dataset.drop === 'cascade') return { type: 'cascade', col: Number(zoneEl.dataset.col) };
    if (zoneEl?.dataset.drop === 'cell') return { type: 'cell', index: Number(zoneEl.dataset.index) };
    if (zoneEl?.dataset.drop === 'foundation') return { type: 'foundation', index: Number(zoneEl.dataset.index) };
    return null;
  }
  const drag = attachCardDrag(table, {
    cardSelector: '.fc-card',
    dragClass: 'fc-drag',
    fanStep: () => fanStep(),
    clientToTable,
    enabled: () => Boolean(game) && game.state === 'playing',
    pick(el) {
      const source = game.locate(el.dataset.id);
      if (!source || source.type === 'foundation') return null;
      const cards = game.peek(source);
      if (!cards.length) return null;
      return { source, cardEls: cards.map((c) => table.querySelector(`.fc-card[data-id="${c.id}"]`)) };
    },
    drop(source, zoneEl) {
      const target = targetOf(zoneEl);
      if (!target) return false;
      const record = perform(() => game.moveStack(source, target));
      if (!record) {
        const tooMany = game.tooManyCards(source, target);
        if (tooMany) hint(`Not enough free space to move ${tooMany.count} cards (${tooMany.max} at most).`);
      }
      return Boolean(record);
    },
    doubleClick: (source) => perform(() => game.autoToFoundation(source) ?? game.toFreeCell(source)),
    rerender: () => render(),
  });

  // Bound to `document` and gated on window focus, like Solitaire: the table only has DOM focus
  // after a click inside it.
  function onDocumentKeyDown(e) {
    if (!win.isFocused) return;
    if (e.key === 'F2') { e.preventDefault(); newGame(); }
    if (e.key === 'F3') { e.preventDefault(); selectGameDialog(); }
    if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  }
  document.addEventListener('keydown', onDocumentKeyDown);
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (game) render(); }) : null;
  observer?.observe(table);

  // ---- dialogs ----
  function selectGameDialog() {
    const content = document.createElement('div');
    content.className = 'xp-msgbox fc-select';
    content.innerHTML = `<div class="xp-msgbox-text">Choose a game number from 1 to ${MAX_GAME.toLocaleString('en-US')}.</div>` +
      '<div class="field-row"><label for="fc-number">Game number:</label><input id="fc-number" type="text" inputmode="numeric" maxlength="7"></div>' +
      '<div class="xp-msgbox-buttons"><button type="button" class="default" data-result="OK">OK</button><button type="button" data-result="Cancel">Cancel</button></div>';
    const input = content.querySelector('input');
    input.value = String(randomNumber());
    const dlg = wm.open({ appId: 'dialog', title: 'Game Number', icon: 'freecell', dialog: true, width: 300, height: 150, x: win.bounds.x + 60, y: win.bounds.y + 60, content });
    const submit = () => {
      const text = input.value.trim();
      const n = Number(text);
      dlg.close();
      if (!/^\d+$/.test(text) || n < 1 || n > MAX_GAME) {
        dialogs.message({ title: 'FreeCell', kind: 'error', owner: win, text: `Enter a whole number from 1 to ${MAX_GAME.toLocaleString('en-US')}.` });
        return;
      }
      newGame(n);
    };
    content.querySelector('[data-result="OK"]').addEventListener('click', submit);
    content.querySelector('[data-result="Cancel"]').addEventListener('click', () => dlg.close());
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') dlg.close(); });
    setTimeout(() => input.select(), 0);
    return dlg;
  }
  async function statisticsDialog() {
    const answer = await dialogs.message({ title: 'FreeCell Statistics', owner: win, text: statsText(stats.get()), buttons: ['Reset', 'OK'], defaultButton: 1 });
    if (answer === 'Reset') stats.reset();
  }

  attachMenubar(body.querySelector('.fc-menubar'), menus, {
    Game: () => [
      { label: 'New Game', shortcut: 'F2', action: () => newGame() },
      { label: 'Select Game...', shortcut: 'F3', action: selectGameDialog },
      { label: 'Restart Game', action: restart },
      { separator: true },
      { label: 'Undo', shortcut: 'Ctrl+Z', disabled: !game?.history.length, action: undo },
      { label: 'Statistics...', action: statisticsDialog },
      { label: 'Auto Play', checked: options.autoPlay, action: toggleAutoPlay },
      { separator: true },
      { label: 'Exit', action: () => win.close() },
    ],
    Help: [{ label: 'About FreeCell', action: () => dialogs.message({ title: 'About FreeCell', owner: win, text: 'FreeCell in plain JavaScript. Every numbered deal comes from our own seeded shuffle.\n\nDrag cards or runs between columns: how many cards a run can hold depends on your free cells and empty columns. Double-click sends a card home or to a free cell. F2 new game, F3 choose a game number, Ctrl+Z undo.' }) }],
  });

  deal(randomNumber());
  return win;
}
