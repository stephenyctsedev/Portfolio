import './chess.css';
import { createGame, squareName, isLightSquare, WHITE, BLACK, KNIGHT, BISHOP, ROOK, QUEEN, PIECE_NAMES } from './engine.js';
import { chooseMove, materialBalance, LEVELS, VALUES } from './ai.js';
import { pieceSvg } from './pieces.js';
import { createStats, statsText, loadJson } from '../shared/stats.js';
import { attachMenubar } from '../../Menu.js';

const OPTIONS_KEY = 'xpcomputer.chess.options';
const STATS_KEY = 'xpcomputer.chess.stats';
const THINK_MS = 300;
const TIME_LIMIT_MS = 2500; // a slow machine gets a shallower answer rather than a frozen desktop
const DRAG_THRESHOLD = 4;
const COLOR_NAME = { [WHITE]: 'White', [BLACK]: 'Black' };
const DRAW_TEXT = {
  stalemate: 'Stalemate. The game is a draw.',
  repetition: 'The same position came up three times. The game is a draw.',
  fifty: 'Fifty moves without a capture or a pawn move. The game is a draw.',
  material: 'Neither side has enough pieces left to checkmate. The game is a draw.',
};

export function openChess(ctx, {
  setup = null,
  schedule = (fn, ms) => setTimeout(fn, ms),
  cancel = (id) => clearTimeout(id),
  random = Math.random,
  now = () => Date.now(),
  reducedMotion = false,
} = {}) {
  const { wm, dialogs, menus, sounds, storage } = ctx;
  const existing = wm.find('chess')[0];
  if (existing) { existing.focus(); return existing; }

  const saved = loadJson(storage, OPTIONS_KEY, {});
  const options = {
    color: saved.color === BLACK ? BLACK : WHITE,
    level: LEVELS[saved.level] ? saved.level : 'intermediate',
    showMoves: saved.showMoves !== false,
  };
  const stats = createStats(storage, STATS_KEY);
  let game = null;
  let selected = -1;
  let focusIndex = 52; // e2 from White's side
  let pending = null;
  let promoting = null; // the open promotion picker, if any
  let closed = false;
  let token = 0;
  let drag = null;
  let suppressClick = false;

  const body = document.createElement('div');
  body.className = 'ch';
  body.innerHTML = `
    <div class="ch-menubar"></div>
    <div class="ch-main">
      <div class="ch-board" role="grid" aria-label="Chess board"></div>
      <div class="ch-panel">
        <div class="ch-side ch-side-top"><span class="ch-swatch"></span><b class="ch-name"></b><span class="ch-taken"></span></div>
        <div class="ch-moves sunken-panel" tabindex="0" aria-label="Moves"><table><tbody></tbody></table></div>
        <div class="ch-side ch-side-bottom"><span class="ch-swatch"></span><b class="ch-name"></b><span class="ch-taken"></span></div>
        <div class="ch-level"></div>
      </div>
    </div>
    <div class="status-bar ch-status"><p class="status-bar-field ch-message"></p></div>`;
  const q = (sel) => body.querySelector(sel);
  const boardEl = q('.ch-board');
  const cells = [];
  const shown = []; // the piece each cell currently draws, so render() only touches what changed
  for (let d = 0; d < 64; d++) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'ch-sq';
    cell.dataset.d = String(d);
    cell.setAttribute('role', 'gridcell');
    cell.innerHTML = '<span class="ch-piece"></span><span class="ch-rank"></span><span class="ch-file"></span>';
    boardEl.append(cell);
    cells.push(cell);
    shown.push(null);
  }
  const win = wm.open({
    appId: 'chess', title: 'Chess', icon: 'chess', width: 640, height: 500, minWidth: 640, minHeight: 500, resizable: false, content: body,
    onClose: () => {
      closed = true;
      stopComputer();
      endDrag();
      promoting?.close();
      document.removeEventListener('keydown', onDocumentKeyDown);
    },
  });

  const saveOptions = () => storage.set(OPTIONS_KEY, JSON.stringify(options));
  const human = () => game.human;
  const flipped = () => human() === BLACK;
  const squareAt = (d) => (flipped() ? 63 - d : d);
  const displayOf = (sq) => (flipped() ? 63 - sq : sq);
  const computerTurn = () => game.state === 'playing' && game.turn() !== human();
  const canMove = () => Boolean(game) && game.state === 'playing' && game.turn() === human() && pending === null && !promoting;
  const ownPiece = (sq) => Math.sign(game.pos.board[sq]) === human();
  const say = (text) => { q('.ch-message').textContent = text; };
  const pieceName = (p) => `${p > 0 ? 'white' : 'black'} ${PIECE_NAMES[Math.abs(p)]}`;

  function render() {
    const board = game.pos.board;
    const targets = new Set(selected >= 0 ? game.targets(selected) : []);
    const showTargets = options.showMoves || drag?.active;
    const checked = game.inCheck() ? game.pos.kings[game.turn() === WHITE ? 0 : 1] : -1;
    const last = game.lastMove;
    cells.forEach((cell, d) => {
      const sq = squareAt(d);
      const p = board[sq];
      cell.dataset.sq = String(sq);
      if (shown[d] !== p) {
        cell.firstChild.innerHTML = pieceSvg(p);
        shown[d] = p;
      }
      const target = targets.has(sq);
      cell.className = `ch-sq ${isLightSquare(sq) ? 'light' : 'dark'}`
        + (sq === selected ? ' selected' : '')
        + (last && (sq === last.from || sq === last.to) ? ' last' : '')
        + (sq === checked ? ' check' : '')
        + (target && showTargets ? (p ? ' target capture' : ' target') : '')
        + (p && ownPiece(sq) && canMove() ? ' movable' : '');
      cell.children[1].textContent = d % 8 === 0 ? String(8 - (sq >> 3)) : '';
      cell.children[2].textContent = d >= 56 ? 'abcdefgh'[sq & 7] : '';
      cell.tabIndex = d === focusIndex ? 0 : -1;
      cell.setAttribute('aria-label', `${squareName(sq).toUpperCase()}, ${p ? pieceName(p) : 'empty'}${sq === selected ? ', selected' : ''}${target ? ', legal move' : ''}`);
    });
    renderPanel();
    boardEl.classList.toggle('busy', computerTurn());
  }

  function renderPanel() {
    const taken = { [WHITE]: [], [BLACK]: [] };
    for (const h of game.history) if (h.undo.captured) taken[h.turn].push(h.undo.captured);
    const lead = materialBalance(game.pos.board); // in pawns, counts promotions too
    for (const [slot, color] of [['top', -human()], ['bottom', human()]]) {
      const side = q(`.ch-side-${slot}`);
      side.querySelector('.ch-swatch').className = `ch-swatch ${color === WHITE ? 'white' : 'black'}`;
      side.querySelector('.ch-name').textContent = `${color === human() ? 'You' : 'Computer'} (${COLOR_NAME[color]})`;
      side.classList.toggle('turn', game.state === 'playing' && game.turn() === color);
      const list = taken[color].slice().sort((a, b) => VALUES[Math.abs(b)] - VALUES[Math.abs(a)]);
      const ahead = Math.round(lead * color);
      side.querySelector('.ch-taken').innerHTML = list.map((p) => `<span class="ch-mini">${pieceSvg(p)}</span>`).join('') + (ahead > 0 ? `<span class="ch-lead">+${ahead}</span>` : '');
    }
    const rows = [];
    const sans = game.history.map((h) => h.san);
    if (game.startTurn === BLACK && sans.length) sans.unshift('…');
    const cell = (j) => (sans[j] === undefined ? '<td></td>' : `<td${j === sans.length - 1 ? ' class="current"' : ''}>${sans[j]}</td>`);
    for (let i = 0; i < sans.length; i += 2) rows.push(`<tr><th>${game.startFullmove + i / 2}.</th>${cell(i)}${cell(i + 1)}</tr>`);
    q('.ch-moves tbody').innerHTML = rows.join('');
    const movesEl = q('.ch-moves');
    movesEl.scrollTop = movesEl.scrollHeight;
    q('.ch-level').textContent = `${LEVELS[options.level].name}, you play ${COLOR_NAME[human()]}`;
  }

  // ---- turns ----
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
      const { move } = chooseMove(game.pos, { level: options.level, random, now, timeLimitMs: TIME_LIMIT_MS, history: game.hashes().slice(0, -1) });
      const result = game.playMove(move);
      if (!result) return;
      focusIndex = displayOf(game.lastMove.to);
      afterMove(result, false);
    }, THINK_MS);
  }

  /** What happens after either side moves: the next turn, or the end of the game. */
  function afterMove(result, byHuman) {
    sounds.play(result.check ? 'check' : result.captured ? 'capture' : 'piece');
    selected = -1;
    render();
    if (game.state === 'over') onGameOver();
    else if (byHuman) startComputer();
    else say(`Computer played ${result.san}. ${result.check ? 'You are in check.' : 'Your move.'}`);
  }

  async function tryMove(from, to) {
    let promo;
    if (game.isPromotion(from, to)) {
      const myToken = token;
      promo = await choosePromotion();
      if (closed || myToken !== token) return;
      if (!promo) { selected = from; render(); return; }
    }
    const result = game.play(from, to, promo);
    if (!result) return;
    focusIndex = displayOf(to);
    afterMove(result, true);
  }

  function activate(sq) {
    if (!canMove()) return;
    if (selected >= 0 && selected !== sq && game.targets(selected).includes(sq)) { tryMove(selected, sq); return; }
    if (ownPiece(sq) && selected !== sq) {
      selected = sq;
      render();
      if (!game.targets(sq).length) say(`That ${PIECE_NAMES[Math.abs(game.pos.board[sq])]} has no legal moves.`);
      else say(game.inCheck() ? 'You are in check.' : 'Your move.');
      return;
    }
    if (selected >= 0 && selected !== sq && !ownPiece(sq)) say('That piece can\'t move there.');
    selected = -1;
    render();
  }

  const inProgress = () => Boolean(game) && game.state === 'playing' && game.history.some((h) => h.turn === game.human);
  function newGame() {
    if (inProgress()) stats.recordLoss();
    token++;
    stopComputer();
    endDrag();
    promoting?.close();
    game = setup ? setup(options.color) : createGame({ human: options.color });
    selected = -1;
    focusIndex = displayOf(game.human === WHITE ? 52 : 12);
    shown.fill(null);
    render();
    say(game.turn() === human() ? 'Your move. White moves first.' : '');
    if (game.state === 'over') onGameOver();
    else startComputer();
  }
  function undo() {
    if (!game || promoting) return;
    stopComputer();
    if (!game.undoPair()) { startComputer(); return; }
    token++;
    selected = -1;
    render();
    say('Move taken back. Your move.');
  }

  async function onGameOver() {
    const myToken = ++token;
    let text;
    if (game.result === 'checkmate' && game.winner === human()) { stats.recordWin(); sounds.play('win'); text = 'Checkmate! You win.'; }
    else if (game.result === 'checkmate') { stats.recordLoss(); sounds.play('error'); text = 'Checkmate. The computer wins.'; }
    else { stats.recordLoss(); text = DRAW_TEXT[game.result]; }
    say(text);
    render();
    const again = await dialogs.message({ title: 'Chess', kind: 'question', owner: win, buttons: ['Yes', 'No'], text: `${text}\n\nPlay again?` });
    if (myToken !== token || closed) return;
    if (again === 'Yes') newGame();
  }

  // ---- promotion ----
  /** Ask which piece a pawn becomes. Resolves to a piece type, or null if the player backs out. */
  function choosePromotion() {
    return new Promise((resolve) => {
      const color = human();
      const content = document.createElement('div');
      content.className = 'xp-msgbox ch-promo';
      content.innerHTML = `<p>Promote the pawn to:</p><div class="ch-promo-row">${[QUEEN, ROOK, BISHOP, KNIGHT].map((t) => `<button type="button" data-piece="${t}" aria-label="${PIECE_NAMES[t]}" title="${PIECE_NAMES[t][0].toUpperCase()}${PIECE_NAMES[t].slice(1)}">${pieceSvg(t * color)}</button>`).join('')}</div>`;
      let choice = null;
      win.el.classList.add('xp-inert');
      const dlg = wm.open({
        appId: 'dialog', title: 'Promotion', icon: 'chess', dialog: true, width: 260, height: 140, x: win.bounds.x + 190, y: win.bounds.y + 170, content,
        onClose: () => { promoting = null; win.el.classList.remove('xp-inert'); resolve(choice); },
      });
      promoting = dlg;
      content.addEventListener('click', (e) => {
        const b = e.target.closest('[data-piece]');
        if (!b) return;
        choice = Number(b.dataset.piece);
        dlg.close();
      });
      content.addEventListener('keydown', (e) => { if (e.key === 'Escape') dlg.close(); });
      content.querySelector('button')?.focus();
    });
  }

  // ---- input: click, keyboard and drag ----
  const cellSquare = (el) => {
    const cell = el?.closest?.('.ch-sq');
    return cell && boardEl.contains(cell) ? Number(cell.dataset.sq) : -1;
  };
  boardEl.addEventListener('click', (e) => {
    if (suppressClick) { suppressClick = false; return; }
    const sq = cellSquare(e.target);
    if (sq < 0) return;
    focusIndex = displayOf(sq);
    activate(sq);
  });
  boardEl.addEventListener('keydown', (e) => {
    const cell = e.target.closest('.ch-sq');
    if (!cell) return;
    const d = Number(cell.dataset.d);
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (step) {
      e.preventDefault();
      const r = Math.min(7, Math.max(0, (d >> 3) + step[0]));
      const c = Math.min(7, Math.max(0, (d & 7) + step[1]));
      cells[focusIndex].tabIndex = -1;
      focusIndex = r * 8 + c;
      cells[focusIndex].tabIndex = 0;
      cells[focusIndex].focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      activate(Number(cell.dataset.sq));
    } else if (e.key === 'Escape' && selected >= 0) {
      e.preventDefault();
      selected = -1;
      render();
    }
  });

  boardEl.addEventListener('pointerdown', (e) => {
    suppressClick = false;
    if (e.button !== 0 || !canMove()) return;
    const sq = cellSquare(e.target);
    if (sq < 0 || !ownPiece(sq)) return;
    const rect = boardEl.getBoundingClientRect();
    drag = { from: sq, x: e.clientX, y: e.clientY, scale: rect.width / (boardEl.offsetWidth || rect.width) || 1, active: false, el: null };
    document.addEventListener('pointermove', onDragMove);
    document.addEventListener('pointerup', onDragEnd);
    document.addEventListener('pointercancel', onDragCancel);
  });
  function onDragMove(e) {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.active) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.active = true;
      selected = drag.from;
      render();
      drag.el = cells[displayOf(drag.from)].firstChild;
      drag.el.classList.add('dragging');
    }
    drag.el.style.transform = `translate(${dx / drag.scale}px, ${dy / drag.scale}px)`;
  }
  function onDragEnd(e) {
    if (!drag) return;
    const { active, from } = drag;
    endDrag();
    if (!active) return;
    suppressClick = true;
    const sq = cellSquare(document.elementFromPoint(e.clientX, e.clientY));
    if (sq >= 0 && sq !== from && game.targets(from).includes(sq)) { tryMove(from, sq); return; }
    render();
  }
  function onDragCancel() { endDrag(); if (game) render(); }
  function endDrag() {
    document.removeEventListener('pointermove', onDragMove);
    document.removeEventListener('pointerup', onDragEnd);
    document.removeEventListener('pointercancel', onDragCancel);
    if (drag?.el) { drag.el.classList.remove('dragging'); drag.el.style.transform = ''; }
    drag = null;
  }

  function onDocumentKeyDown(e) {
    if (!win.isFocused) return;
    if (e.key === 'F2') { e.preventDefault(); newGame(); }
    if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
  }
  document.addEventListener('keydown', onDocumentKeyDown);

  // ---- dialogs ----
  function optionsDialog() {
    const content = document.createElement('div');
    content.className = 'xp-msgbox ch-options';
    content.innerHTML = `
      <fieldset><legend>You play</legend>
        <div class="field-row"><input type="radio" id="ch-white" name="ch-color" value="1"><label for="ch-white">White (moves first)</label></div>
        <div class="field-row"><input type="radio" id="ch-black" name="ch-color" value="-1"><label for="ch-black">Black</label></div>
      </fieldset>
      <fieldset><legend>Computer</legend>
        ${Object.entries(LEVELS).map(([id, l]) => `<div class="field-row"><input type="radio" id="ch-${id}" name="ch-level" value="${id}"><label for="ch-${id}">${l.name}</label></div>`).join('')}
      </fieldset>
      <div class="field-row"><input type="checkbox" id="ch-show"><label for="ch-show">Show legal moves</label></div>
      <div class="xp-msgbox-buttons"><button type="button" class="default" data-result="OK">OK</button><button type="button" data-result="Cancel">Cancel</button></div>`;
    content.querySelector(`[name="ch-color"][value="${options.color}"]`).checked = true;
    content.querySelector(`[name="ch-level"][value="${options.level}"]`).checked = true;
    content.querySelector('#ch-show').checked = options.showMoves;
    const dlg = wm.open({ appId: 'dialog', title: 'Options', icon: 'chess', dialog: true, width: 300, height: 330, x: win.bounds.x + 40, y: win.bounds.y + 40, content });
    content.querySelector('[data-result="OK"]').addEventListener('click', () => {
      const color = Number(content.querySelector('[name="ch-color"]:checked').value);
      options.level = content.querySelector('[name="ch-level"]:checked').value;
      options.showMoves = content.querySelector('#ch-show').checked;
      const colorChanged = color !== options.color;
      options.color = color;
      saveOptions();
      dlg.close();
      if (colorChanged) newGame(); else render();
    });
    content.querySelector('[data-result="Cancel"]').addEventListener('click', () => dlg.close());
  }
  async function statisticsDialog() {
    const answer = await dialogs.message({ title: 'Chess Statistics', owner: win, text: `${statsText(stats.get())}\n\nDraws and abandoned games count as played, not won.`, buttons: ['Reset', 'OK'], defaultButton: 1 });
    if (answer === 'Reset') stats.reset();
  }

  attachMenubar(q('.ch-menubar'), menus, {
    Game: () => [
      { label: 'New Game', shortcut: 'F2', action: newGame },
      { label: 'Undo', shortcut: 'Ctrl+Z', disabled: !game?.history.some((h) => h.turn === game.human), action: undo },
      { separator: true },
      { label: 'Options...', action: optionsDialog },
      { label: 'Statistics...', action: statisticsDialog },
      { separator: true },
      { label: 'Exit', action: () => win.close() },
    ],
    Help: [{ label: 'About Chess', action: () => dialogs.message({ title: 'About Chess', owner: win, text: 'Chess against a computer that searches ahead with alpha-beta pruning and weighs material, piece placement and king safety. Every rule is here: castling, en passant, promotion, and draws by stalemate, repetition, the fifty-move rule or too little material.\n\nClick a piece and then a square, or drag it. The arrow keys and Enter work too. F2 starts a new game and Ctrl+Z takes back your last move.' }) }],
  });

  if (reducedMotion) body.classList.add('ch-reduced');
  newGame();
  return win;
}
