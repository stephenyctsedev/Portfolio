import './cards.css';
import { BACKS } from './cards.js';
import { loadJson } from './stats.js';

export const CARD_BACK_KEY = 'xpcomputer.cards.back';
const LEGACY_SOL_KEY = 'xpcomputer.sol.options';

const validIndex = (n) => Number.isInteger(n) && n >= 0 && n < BACKS.length;

/** The card back every card game uses. Falls back to the choice Solitaire saved before this key existed. */
export function getCardBack(storage) {
  const raw = storage.get(CARD_BACK_KEY);
  const own = raw == null ? NaN : Number(raw);
  if (validIndex(own)) return own;
  const legacy = Number(loadJson(storage, LEGACY_SOL_KEY, {}).back);
  return validIndex(legacy) ? legacy : 0;
}

export function setCardBack(storage, index) {
  storage.set(CARD_BACK_KEY, String(index));
}

/** Game → Deck... : a grid of the six backs. OK saves the shared preference and calls `onChange(index)`. */
export function openDeckDialog({ wm, owner, storage, onChange = () => {}, icon = 'cards' }) {
  const content = document.createElement('div');
  content.className = 'xp-msgbox cards-deck';
  let choice = getCardBack(storage);
  content.innerHTML = `<div class="cards-deck-grid">${BACKS.map((b, i) => `<button type="button" class="cards-deck-choice${i === choice ? ' selected' : ''}" data-index="${i}" title="${b.name}">${b.svg}</button>`).join('')}</div>` +
    '<div class="xp-msgbox-buttons"><button type="button" class="default" data-result="OK">OK</button><button type="button" data-result="Cancel">Cancel</button></div>';
  content.querySelector('.cards-deck-grid').addEventListener('click', (e) => {
    const b = e.target.closest('.cards-deck-choice');
    if (!b) return;
    choice = Number(b.dataset.index);
    content.querySelectorAll('.cards-deck-choice').forEach((x) => x.classList.toggle('selected', x === b));
  });
  const at = owner ? { x: owner.bounds.x + 60, y: owner.bounds.y + 40 } : {};
  const dlg = wm.open({ appId: 'dialog', title: 'Select Card Back', icon, dialog: true, width: 300, height: 320, ...at, content });
  content.querySelector('[data-result="OK"]').addEventListener('click', () => { setCardBack(storage, choice); dlg.close(); onChange(choice); });
  content.querySelector('[data-result="Cancel"]').addEventListener('click', () => dlg.close());
  return dlg;
}
