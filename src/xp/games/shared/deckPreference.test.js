import { describe, it, expect, beforeEach } from 'vitest';
import { createWindowManager } from '../../WindowManager.js';
import { getCardBack, setCardBack, openDeckDialog, CARD_BACK_KEY } from './deckPreference.js';

const memStorage = () => { const mem = new Map(); return { mem, get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v) }; };

describe('card back preference', () => {
  let storage;
  beforeEach(() => { storage = memStorage(); document.body.innerHTML = '<div id="layer"></div>'; });

  it('defaults to the first back and reads the shared key', () => {
    expect(getCardBack(storage)).toBe(0);
    setCardBack(storage, 4);
    expect(storage.mem.get(CARD_BACK_KEY)).toBe('4');
    expect(getCardBack(storage)).toBe(4);
  });
  it('migrates the back Solitaire saved before the shared key existed', () => {
    storage.set('xpcomputer.sol.options', JSON.stringify({ draw: 3, back: 3 }));
    expect(getCardBack(storage)).toBe(3);
    setCardBack(storage, 1);
    expect(getCardBack(storage)).toBe(1);
  });
  it('ignores out-of-range or junk values', () => {
    storage.set(CARD_BACK_KEY, '99');
    storage.set('xpcomputer.sol.options', '{"back":"x"}');
    expect(getCardBack(storage)).toBe(0);
  });
  it('saves the chosen back from the dialog and reports it', () => {
    const wm = createWindowManager(document.querySelector('#layer'));
    const changes = [];
    const dlg = openDeckDialog({ wm, storage, onChange: (i) => changes.push(i) });
    dlg.el.querySelector('.cards-deck-choice[data-index="2"]').click();
    dlg.el.querySelector('[data-result="OK"]').click();
    expect(changes).toEqual([2]);
    expect(getCardBack(storage)).toBe(2);
    expect(wm.windows).toHaveLength(0);
  });
  it('changes nothing on Cancel', () => {
    const wm = createWindowManager(document.querySelector('#layer'));
    const dlg = openDeckDialog({ wm, storage, onChange: () => { throw new Error('should not change'); } });
    dlg.el.querySelector('.cards-deck-choice[data-index="5"]').click();
    dlg.el.querySelector('[data-result="Cancel"]').click();
    expect(getCardBack(storage)).toBe(0);
  });
});
