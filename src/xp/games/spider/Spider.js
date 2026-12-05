import './spider.css';
import { createGame, fromState, DIFFICULTY } from './engine.js';
import { cardEl as sharedCardEl, CARD_W, CARD_H } from '../shared/cards.js';
import { card } from '../shared/deck.js';
import { attachCardDrag } from '../shared/cardDrag.js';
import { playWinAnimation } from '../shared/winAnimation.js';
import { createStats, statsText, loadJson } from '../shared/stats.js';
import { getCardBack, openDeckDialog } from '../shared/deckPreference.js';
import { attachMenubar } from '../../Menu.js';

const OPTIONS_KEY = 'xpcomputer.spider.options';
const statsKey = (suits) => `xpcomputer.spider.stats.${suits}`;
const MARGIN = 10;
const TOP_Y = 10;
const FACE_DOWN_STEP = 5;
const MAX_FAN = 18;
const MIN_FAN = 8;
const PILE_STEP = 10;
const SUIT_NAMES = { 1: 'One suit (easy)', 2: 'Two suits (medium)', 4: 'Four suits (hard)' };

export function openSpider(ctx, { dealer = null, reducedMotion = false, random = Math.random } = {}) {
  const { wm, dialogs, menus, sounds, storage } = ctx;
  const existing = wm.find('spider')[0];
  if (existing) { existing.focus(); return existing; }

  const options = { suits: 1, ...loadJson(storage, OPTIONS_KEY, {}) };
  if (!DIFFICULTY[options.suits]) options.suits = 1;
  let back = getCardBack(storage);
  let game = null;
  let initial = null;
  let animation = null;
  let winToken = 0;
  let hintIndex = -1;
  let hintTimer = null;
  let dragFan = MAX_FAN;

  const body = document.createElement('div');
  body.className = 'sp';
  body.innerHTML = '<div class="sp-menubar"></div><div class="sp-table" tabindex="0"></div><div class="status-bar sp-status"><p class="status-bar-field sp-score"></p><p class="status-bar-field sp-moves"></p><p class="status-bar-field sp-level"></p></div>';
  const table = body.querySelector('.sp-table');
  const scoreEl = body.querySelector('.sp-score');
  const movesEl = body.querySelector('.sp-moves');
  const levelEl = body.querySelector('.sp-level');
  const win = wm.open({
    appId: 'spider', title: 'Spider Solitaire', icon: 'spider', width: 820, height: 600, minWidth: 800, minHeight: 520, content: body,
    onClose: () => { winToken++; animation?.stop(); clearTimeout(hintTimer); observer?.disconnect(); drag.detach(); document.removeEventListener('keydown', onDocumentKeyDown); },
  });

  const stats = () => createStats(storage, statsKey(game?.suits ?? options.suits));
  const saveOptions = () => storage.set(OPTIONS_KEY, JSON.stringify(options));
  const clientToTable = (x, y) => {
    const r = table.getBoundingClientRect();
    const s = (r.width / table.offsetWidth) || 1;
    return { x: (x - r.left) / s, y: (y - r.top) / s };
  };
  const tableWidth = () => table.clientWidth || 796;
  const tableHeight = () => table.clientHeight || 500;
  const colStep = () => Math.max(CARD_W + 4, Math.floor((tableWidth() - MARGIN * 2 - CARD_W) / 9));
  const bottomY = () => tableHeight() - CARD_H - 8;
  /** Each column keeps its own face-up spacing, squeezed only as far as it needs to stay above the piles. */
  function fanFor(col) {
    const column = game.tableau[col];
    const downs = column.filter((c) => !c.faceUp).length;
    const ups = column.length - downs;
    if (ups < 2) return MAX_FAN;
    const room = bottomY() - 6 - TOP_Y - CARD_H - downs * FACE_DOWN_STEP;
    return Math.max(MIN_FAN, Math.min(MAX_FAN, Math.floor(room / (ups - 1))));
  }

  function cardEl(c, top, left = 0) {
    const el = sharedCardEl(c, { back, className: 'sp-card' });
    el.style.top = `${top}px`;
    if (left) el.style.left = `${left}px`;
    return el;
  }
  function render() {
    table.innerHTML = '';
    const step = colStep();
    game.tableau.forEach((column, col) => {
      const z = document.createElement('div');
      z.className = 'sp-col';
      z.dataset.drop = 'tableau';
      z.dataset.col = String(col);
      z.style.left = `${MARGIN + col * step}px`;
      z.style.top = `${TOP_Y}px`;
      const fan = fanFor(col);
      let y = 0;
      for (const c of column) { z.append(cardEl(c, y)); y += c.faceUp ? fan : FACE_DOWN_STEP; }
      table.append(z);
    });
    const done = document.createElement('div');
    done.className = 'sp-done';
    done.style.left = `${MARGIN}px`;
    done.style.top = `${bottomY()}px`;
    game.completed.forEach((suit, i) => {
      const slot = document.createElement('div');
      slot.className = 'sp-done-slot';
      slot.style.left = `${i * PILE_STEP}px`;
      slot.append(cardEl(card(`${suit}13`), 0));
      done.append(slot);
    });
    table.append(done);
    const deals = game.stock.length / 10;
    const stock = document.createElement('button');
    stock.type = 'button';
    stock.className = 'sp-stock';
    stock.setAttribute('aria-label', `Deal a new row (${deals} left)`);
    stock.style.left = `${tableWidth() - MARGIN - CARD_W - Math.max(0, deals - 1) * PILE_STEP}px`;
    stock.style.top = `${bottomY()}px`;
    stock.style.width = `${CARD_W + Math.max(0, deals - 1) * PILE_STEP}px`;
    for (let i = 0; i < deals; i++) stock.append(cardEl({ id: `stock-${i}`, faceUp: false }, 0, i * PILE_STEP));
    stock.hidden = deals === 0;
    table.append(stock);
    renderStatus();
  }
  function renderStatus() {
    scoreEl.textContent = `Score: ${game.score}`;
    movesEl.textContent = `Moves: ${game.moves}`;
    levelEl.textContent = SUIT_NAMES[game.suits];
  }

  const inProgress = () => Boolean(game) && game.moves > 0 && game.state !== 'won';
  function abandon() { if (inProgress()) stats().recordLoss({ score: game.score }); }
  function start(next) {
    winToken++;
    animation?.stop();
    animation = null;
    drag.cancel();
    clearHint();
    game = next;
    initial = JSON.parse(JSON.stringify({ suits: game.suits, tableau: game.tableau, stock: game.stock, completed: game.completed, score: game.score, moves: game.moves }));
    render();
  }
  function newGame() { abandon(); start(dealer ? dealer(options.suits) : createGame({ suits: options.suits, random })); }
  function restart() { abandon(); start(fromState(JSON.parse(JSON.stringify(initial)))); }

  function finish(record) {
    clearHint();
    render();
    if (record.completedRun || record.completedRuns?.length) sounds.play('win');
    if (game.state === 'won') onWin();
    return record;
  }
  function moveCards(source, target) {
    if (!game || game.state !== 'playing') return null;
    const record = game.moveStack(source, target);
    if (!record) return null;
    sounds.play('cardPlace');
    return finish(record);
  }
  function dealRow() {
    if (!game || game.state !== 'playing') return;
    const check = game.canDeal();
    if (check.reason === 'empty-column') {
      dialogs.message({ title: 'Spider Solitaire', kind: 'info', owner: win, text: 'Every column needs at least one card before you can deal a new row.' });
      return;
    }
    const record = game.deal();
    if (!record) return;
    sounds.play('cardFlip');
    finish(record);
  }
  function undo() {
    if (!game?.undo()) return;
    clearHint();
    render();
  }

  // ---- hints ----
  function clearHint() {
    clearTimeout(hintTimer);
    hintTimer = null;
    table.querySelectorAll('.sp-hint').forEach((el) => el.classList.remove('sp-hint'));
  }
  function showHint() {
    if (!game || game.state !== 'playing') return;
    const hints = game.hints();
    clearHint();
    if (!hints.length) {
      hintIndex = -1;
      const text = game.canDeal().ok ? 'There are no useful moves left. Deal a new row from the stock.' : 'There are no useful moves left.';
      dialogs.message({ title: 'Spider Solitaire', kind: 'info', owner: win, text });
      return;
    }
    hintIndex = (hintIndex + 1) % hints.length;
    const { source, target } = hints[hintIndex];
    game.peek(source).forEach((c) => table.querySelector(`.sp-card[data-id="${c.id}"]`)?.classList.add('sp-hint'));
    const targetCol = game.tableau[target.col];
    const targetEl = targetCol.length
      ? table.querySelector(`.sp-card[data-id="${targetCol[targetCol.length - 1].id}"]`)
      : table.querySelector(`.sp-col[data-col="${target.col}"]`);
    targetEl?.classList.add('sp-hint');
    sounds.play('menu');
    hintTimer = setTimeout(clearHint, 1600);
  }

  async function onWin() {
    const token = ++winToken;
    stats().recordWin({ score: game.score });
    if (!reducedMotion) {
      const piles = game.completed.map((suit) => Array.from({ length: 13 }, (_, i) => card(`${suit}${i + 1}`)));
      animation = playWinAnimation(table, piles, { random, zoneSelector: '.sp-done-slot', className: 'sp-win' });
      await animation.finished;
      animation = null;
      if (token !== winToken) return;
    }
    const again = await dialogs.message({ title: 'Spider Solitaire', kind: 'question', owner: win, buttons: ['Yes', 'No'], text: `You won!\nScore: ${game.score}   Moves: ${game.moves}\n\nPlay again?` });
    if (token !== winToken) return;
    if (again === 'Yes') newGame();
  }

  // ---- pointer input ----
  const drag = attachCardDrag(table, {
    cardSelector: '.sp-card',
    dragClass: 'sp-drag',
    fanStep: () => dragFan,
    clientToTable,
    enabled: () => Boolean(game) && game.state === 'playing',
    pick(el) {
      if (el.closest('.sp-stock, .sp-done')) return null;
      const source = game.locate(el.dataset.id);
      if (source?.type !== 'tableau') return null;
      const cards = game.peek(source);
      if (!cards.length) return null;
      clearHint();
      dragFan = fanFor(source.col);
      return { source, cardEls: cards.map((c) => table.querySelector(`.sp-card[data-id="${c.id}"]`)) };
    },
    drop(source, zoneEl) {
      if (zoneEl?.dataset.drop !== 'tableau') return false;
      return Boolean(moveCards(source, { type: 'tableau', col: Number(zoneEl.dataset.col) }));
    },
    // Double-click sends a run to the best-looking legal spot: the first hint that moves it.
    doubleClick(source) {
      const best = game.hints().find((h) => h.source.col === source.col && h.source.index === source.index);
      if (best) moveCards(source, best.target);
    },
    rerender: () => render(),
  });
  table.addEventListener('click', (e) => { if (e.target.closest('.sp-stock')) dealRow(); });

  function onDocumentKeyDown(e) {
    if (!win.isFocused) return;
    if (e.key === 'F2') { e.preventDefault(); newGame(); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    else if (!e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'h') { e.preventDefault(); showHint(); }
    else if (!e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'd') { e.preventDefault(); dealRow(); }
  }
  document.addEventListener('keydown', onDocumentKeyDown);
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (game) render(); }) : null;
  observer?.observe(table);

  // ---- dialogs ----
  function difficultyDialog() {
    const content = document.createElement('div');
    content.className = 'xp-msgbox sp-difficulty';
    content.innerHTML = `<fieldset><legend>Difficulty</legend>${Object.keys(DIFFICULTY).map((n) =>
      `<div class="field-row"><input type="radio" id="sp-suits${n}" name="sp-suits" value="${n}"${Number(n) === options.suits ? ' checked' : ''}><label for="sp-suits${n}">${SUIT_NAMES[n]}</label></div>`).join('')}</fieldset>` +
      '<div class="xp-msgbox-buttons"><button type="button" class="default" data-result="OK">OK</button><button type="button" data-result="Cancel">Cancel</button></div>';
    const dlg = wm.open({ appId: 'dialog', title: 'Difficulty', icon: 'spider', dialog: true, width: 280, height: 200, x: win.bounds.x + 60, y: win.bounds.y + 60, content });
    content.querySelector('[data-result="OK"]').addEventListener('click', () => {
      const suits = Number(content.querySelector('[name="sp-suits"]:checked').value);
      dlg.close();
      if (suits === options.suits && game.suits === suits) return;
      abandon();
      options.suits = suits;
      saveOptions();
      start(dealer ? dealer(suits) : createGame({ suits, random }));
    });
    content.querySelector('[data-result="Cancel"]').addEventListener('click', () => dlg.close());
  }
  async function statisticsDialog() {
    const s = stats();
    const answer = await dialogs.message({ title: `Statistics: ${SUIT_NAMES[game.suits]}`, owner: win, text: statsText(s.get(), { high: true }), buttons: ['Reset', 'OK'], defaultButton: 1 });
    if (answer === 'Reset') s.reset();
  }

  attachMenubar(body.querySelector('.sp-menubar'), menus, {
    Game: () => [
      { label: 'New Game', shortcut: 'F2', action: newGame },
      { label: 'Restart This Game', action: restart },
      { separator: true },
      { label: 'Undo', shortcut: 'Ctrl+Z', disabled: !game?.history.length, action: undo },
      { label: 'Deal Next Row', shortcut: 'D', disabled: !game?.stock.length, action: dealRow },
      { label: 'Show a Move', shortcut: 'H', action: showHint },
      { separator: true },
      { label: 'Difficulty...', action: difficultyDialog },
      { label: 'Deck...', action: () => openDeckDialog({ wm, owner: win, storage, icon: 'spider', onChange: (i) => { back = i; render(); } }) },
      { label: 'Statistics...', action: statisticsDialog },
      { separator: true },
      { label: 'Exit', action: () => win.close() },
    ],
    Help: [{ label: 'About Spider Solitaire', action: () => dialogs.message({ title: 'About Spider Solitaire', owner: win, text: 'Spider Solitaire in plain JavaScript, with one, two or four suits.\n\nBuild down in any suit, but only runs of one suit move together. A full King-to-Ace run of one suit leaves the table for 100 points. Click the stock or press D to deal a row, H shows a move, F2 starts a new game and Ctrl+Z undoes.' }) }],
  });

  start(dealer ? dealer(options.suits) : createGame({ suits: options.suits, random }));
  return win;
}
