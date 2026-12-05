import './reversi.css';
import { createGame, legalMoves, squareName, BLACK, WHITE } from './engine.js';
import { chooseMove, LEVELS } from './ai.js';
import { createStats, statsText, loadJson } from '../shared/stats.js';
import { attachMenubar } from '../../Menu.js';

const OPTIONS_KEY = 'xpcomputer.reversi.options';
const STATS_KEY = 'xpcomputer.reversi.stats';
const THINK_MS = 350;
const COLOR_NAME = { [BLACK]: 'Black', [WHITE]: 'White' };

export function openReversi(ctx, {
  setup = null,
  schedule = (fn, ms) => setTimeout(fn, ms),
  cancel = (id) => clearTimeout(id),
  random = Math.random,
  reducedMotion = false,
} = {}) {
  const { wm, dialogs, menus, sounds, storage } = ctx;
  const existing = wm.find('reversi')[0];
  if (existing) { existing.focus(); return existing; }

  const saved = loadJson(storage, OPTIONS_KEY, {});
  const options = {
    color: saved.color === WHITE ? WHITE : BLACK,
    level: LEVELS[saved.level] ? saved.level : 'intermediate',
    showMoves: saved.showMoves !== false,
  };
  const stats = createStats(storage, STATS_KEY);
  let game = null;
  let pending = null;
  let closed = false;
  let focusIndex = 19;
  let token = 0;

  const body = document.createElement('div');
  body.className = 'rv';
  body.innerHTML = `
    <div class="rv-menubar"></div>
    <div class="rv-main">
      <div class="rv-board" role="grid" aria-label="Reversi board"></div>
      <div class="rv-panel">
        <div class="rv-count rv-count-black"><span class="rv-disc black"></span><b class="rv-black">2</b></div>
        <div class="rv-count rv-count-white"><span class="rv-disc white"></span><b class="rv-white">2</b></div>
        <div class="rv-turn"></div>
        <div class="rv-level"></div>
      </div>
    </div>
    <div class="status-bar rv-status"><p class="status-bar-field rv-message"></p></div>`;
  const boardEl = body.querySelector('.rv-board');
  const q = (sel) => body.querySelector(sel);
  const cells = [];
  for (let i = 0; i < 64; i++) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'rv-cell';
    cell.dataset.i = String(i);
    cell.setAttribute('role', 'gridcell');
    boardEl.append(cell);
    cells.push(cell);
  }
  const win = wm.open({
    appId: 'reversi', title: 'Reversi', icon: 'reversi', width: 540, height: 460, minWidth: 540, minHeight: 460, resizable: false, content: body,
    onClose: () => { closed = true; stopComputer(); document.removeEventListener('keydown', onDocumentKeyDown); },
  });

  const saveOptions = () => storage.set(OPTIONS_KEY, JSON.stringify(options));
  const human = () => game.human;
  const computerTurn = () => game.state === 'playing' && game.turn !== game.human;
  const say = (text) => { q('.rv-message').textContent = text; };

  function render(flipped = []) {
    const moves = new Set(game.state === 'playing' && game.turn === human() && options.showMoves ? legalMoves(game.board, game.turn) : []);
    const flips = new Set(flipped);
    cells.forEach((cell, i) => {
      const v = game.board[i];
      cell.innerHTML = v ? `<span class="rv-disc ${v === BLACK ? 'black' : 'white'}${flips.has(i) && !reducedMotion ? ' flip' : ''}"></span>` : moves.has(i) ? '<span class="rv-dot"></span>' : '';
      cell.classList.toggle('last', i === game.lastMove);
      cell.tabIndex = i === focusIndex ? 0 : -1;
      cell.setAttribute('aria-label', `${squareName(i).toUpperCase()}, ${v === BLACK ? 'black' : v === WHITE ? 'white' : moves.has(i) ? 'empty, legal move' : 'empty'}`);
    });
    const { black, white } = game.score();
    q('.rv-black').textContent = String(black);
    q('.rv-white').textContent = String(white);
    q('.rv-turn').textContent = game.state === 'over' ? 'Game over' : game.turn === human() ? 'Your turn' : 'Computer\'s turn';
    q('.rv-level').textContent = `${LEVELS[options.level].name}, you play ${COLOR_NAME[human()]}`;
    boardEl.classList.toggle('busy', computerTurn());
  }

  function stopComputer() {
    if (pending !== null) cancel(pending);
    pending = null;
  }
  function startComputer() {
    stopComputer();
    if (!computerTurn()) return;
    say('Thinking…');
    const myToken = token;
    pending = schedule(() => {
      pending = null;
      if (closed || myToken !== token || !computerTurn()) return;
      const { index } = chooseMove(game.board, game.turn, { level: options.level, random });
      const mover = game.turn;
      const result = game.play(index);
      if (!result) return;
      sounds.play('disc');
      render(result.flips);
      afterMove(mover, result);
    }, THINK_MS);
  }

  /** What happens after either side moves: a pass, the next turn, or the end. */
  function afterMove(mover, result) {
    if (game.state === 'over') { onGameOver(); return; }
    if (result.passed) {
      const passer = -mover;
      say(passer === human() ? 'You have no legal move, so you pass.' : `${COLOR_NAME[passer]} has no legal move and passes. Your turn again.`);
    } else {
      say(game.turn === human() ? 'Your turn.' : '');
    }
    if (computerTurn()) startComputer();
  }

  function playHuman(index) {
    if (!game || game.state !== 'playing' || game.turn !== human() || pending !== null) return;
    const mover = game.turn;
    const result = game.play(index);
    if (!result) return;
    focusIndex = index;
    sounds.play('disc');
    render(result.flips);
    afterMove(mover, result);
  }

  const inProgress = () => Boolean(game) && game.state === 'playing' && game.history.some((h) => h.turn === game.human);
  function newGame() {
    if (inProgress()) stats.recordLoss();
    token++;
    stopComputer();
    game = setup ? setup(options.color) : createGame({ human: options.color });
    focusIndex = 19;
    render();
    say(game.turn === human() ? 'Your turn. Black moves first.' : '');
    if (game.state === 'over') onGameOver();
    else startComputer();
  }
  function undo() {
    if (!game) return;
    stopComputer();
    if (!game.undoPair()) { startComputer(); return; }
    token++;
    render();
    say('Move taken back. Your turn.');
  }

  async function onGameOver() {
    const myToken = ++token;
    const { black, white } = game.score();
    const mine = human() === BLACK ? black : white;
    const theirs = human() === BLACK ? white : black;
    let text;
    if (game.winner === human()) { stats.recordWin(); sounds.play('win'); text = `You win, ${mine} to ${theirs}!`; }
    else if (game.winner === 0) { stats.recordLoss(); text = `It's a draw, ${mine} to ${theirs}.`; }
    else { stats.recordLoss(); sounds.play('error'); text = `The computer wins, ${theirs} to ${mine}.`; }
    say(text);
    render();
    const again = await dialogs.message({ title: 'Reversi', kind: 'question', owner: win, buttons: ['Yes', 'No'], text: `${text}\n\nPlay again?` });
    if (myToken !== token || closed) return;
    if (again === 'Yes') newGame();
  }

  // ---- input ----
  boardEl.addEventListener('click', (e) => {
    const cell = e.target.closest('.rv-cell');
    if (cell) playHuman(Number(cell.dataset.i));
  });
  boardEl.addEventListener('keydown', (e) => {
    const cell = e.target.closest('.rv-cell');
    if (!cell) return;
    const i = Number(cell.dataset.i);
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key];
    if (step !== undefined) {
      e.preventDefault();
      const r = Math.floor(i / 8);
      const c = i % 8;
      const next = step === -1 ? (c > 0 ? i - 1 : i) : step === 1 ? (c < 7 ? i + 1 : i) : step === -8 ? (r > 0 ? i - 8 : i) : (r < 7 ? i + 8 : i);
      cells[focusIndex].tabIndex = -1;
      focusIndex = next;
      cells[next].tabIndex = 0;
      cells[next].focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      playHuman(i);
    }
  });
  function onDocumentKeyDown(e) {
    if (!win.isFocused) return;
    if (e.key === 'F2') { e.preventDefault(); newGame(); }
    if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  }
  document.addEventListener('keydown', onDocumentKeyDown);

  // ---- dialogs ----
  function optionsDialog() {
    const content = document.createElement('div');
    content.className = 'xp-msgbox rv-options';
    content.innerHTML = `
      <fieldset><legend>You play</legend>
        <div class="field-row"><input type="radio" id="rv-black" name="rv-color" value="1"><label for="rv-black">Black (moves first)</label></div>
        <div class="field-row"><input type="radio" id="rv-white" name="rv-color" value="-1"><label for="rv-white">White</label></div>
      </fieldset>
      <fieldset><legend>Computer</legend>
        ${Object.entries(LEVELS).map(([id, l]) => `<div class="field-row"><input type="radio" id="rv-${id}" name="rv-level" value="${id}"><label for="rv-${id}">${l.name}</label></div>`).join('')}
      </fieldset>
      <div class="field-row"><input type="checkbox" id="rv-show"><label for="rv-show">Show legal moves</label></div>
      <div class="xp-msgbox-buttons"><button type="button" class="default" data-result="OK">OK</button><button type="button" data-result="Cancel">Cancel</button></div>`;
    content.querySelector(`[name="rv-color"][value="${options.color}"]`).checked = true;
    content.querySelector(`[name="rv-level"][value="${options.level}"]`).checked = true;
    content.querySelector('#rv-show').checked = options.showMoves;
    const dlg = wm.open({ appId: 'dialog', title: 'Options', icon: 'reversi', dialog: true, width: 300, height: 330, x: win.bounds.x + 40, y: win.bounds.y + 40, content });
    content.querySelector('[data-result="OK"]').addEventListener('click', () => {
      const color = Number(content.querySelector('[name="rv-color"]:checked').value);
      options.level = content.querySelector('[name="rv-level"]:checked').value;
      options.showMoves = content.querySelector('#rv-show').checked;
      const colorChanged = color !== options.color;
      options.color = color;
      saveOptions();
      dlg.close();
      if (colorChanged) newGame(); else render();
    });
    content.querySelector('[data-result="Cancel"]').addEventListener('click', () => dlg.close());
  }
  async function statisticsDialog() {
    const answer = await dialogs.message({ title: 'Reversi Statistics', owner: win, text: `${statsText(stats.get())}\n\nDraws and abandoned games count as played, not won.`, buttons: ['Reset', 'OK'], defaultButton: 1 });
    if (answer === 'Reset') stats.reset();
  }

  attachMenubar(q('.rv-menubar'), menus, {
    Game: () => [
      { label: 'New Game', shortcut: 'F2', action: newGame },
      { label: 'Undo', shortcut: 'Ctrl+Z', disabled: !game?.history.some((h) => h.turn === game.human), action: undo },
      { separator: true },
      { label: 'Options...', action: optionsDialog },
      { label: 'Statistics...', action: statisticsDialog },
      { separator: true },
      { label: 'Exit', action: () => win.close() },
    ],
    Help: [{ label: 'About Reversi', action: () => dialogs.message({ title: 'About Reversi', owner: win, text: 'Reversi against a computer that searches ahead with alpha-beta pruning, weighing corners, edges and mobility. On Expert it plays the last ten squares perfectly.\n\nClick a square, or use the arrow keys and Enter, to place a disc. F2 starts a new game and Ctrl+Z takes back your last move.' }) }],
  });

  newGame();
  return win;
}
