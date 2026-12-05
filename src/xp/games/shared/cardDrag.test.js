import { describe, it, expect, beforeEach, vi } from 'vitest';
import { attachCardDrag } from './cardDrag.js';

describe('attachCardDrag', () => {
  let table, zone, calls, clock, ctl;
  const pointer = (el, type, init = {}) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, ...init }));
  beforeEach(() => {
    document.body.innerHTML = '<div class="t" tabindex="0"><div class="z" data-drop="pile"></div><div class="c" data-id="A"></div><div class="c" data-id="B"></div></div>';
    table = document.querySelector('.t');
    zone = document.querySelector('.z');
    document.elementFromPoint = () => null;
    calls = [];
    clock = 1000;
    ctl = attachCardDrag(table, {
      cardSelector: '.c',
      dragClass: 'drag',
      pick: (el) => (el.dataset.id === 'B' ? null : { source: { id: el.dataset.id }, cardEls: [el] }),
      drop: (source, z) => { calls.push(['drop', source.id, z]); return z === zone; },
      doubleClick: (source) => calls.push(['double', source.id]),
      rerender: () => calls.push(['rerender']),
      clientToTable: (x, y) => ({ x, y }),
      now: () => clock,
    });
  });
  const card = (id) => table.querySelector(`.c[data-id="${id}"]`);

  it('moves the picked cards into a drag layer and drops them on the zone under the pointer', () => {
    pointer(card('A'), 'pointerdown', { clientX: 10, clientY: 10 });
    expect(table.querySelector('.drag .c[data-id="A"]')).not.toBeNull();
    document.dispatchEvent(new MouseEvent('pointermove', { clientX: 50, clientY: 60 }));
    document.elementFromPoint = () => zone;
    pointer(zone, 'pointerup', { clientX: 50, clientY: 60 });
    expect(calls).toEqual([['drop', 'A', zone]]);
    expect(ctl.dragging).toBe(false);
  });
  it('re-renders when the drop lands on nothing', () => {
    pointer(card('A'), 'pointerdown', { clientX: 10, clientY: 10 });
    pointer(document.body, 'pointerup', { clientX: 300, clientY: 300 });
    expect(calls).toEqual([['drop', 'A', null], ['rerender']]);
  });
  it('re-renders without dropping when the browser cancels the gesture', () => {
    pointer(card('A'), 'pointerdown', { clientX: 10, clientY: 10 });
    document.dispatchEvent(new MouseEvent('pointercancel'));
    expect(calls).toEqual([['rerender']]);
  });
  it('turns two quick clicks into a double-click, but not two slow ones or a small drag', () => {
    const click = (x = 10) => { pointer(card('A'), 'pointerdown', { clientX: 10, clientY: 10 }); pointer(document.body, 'pointerup', { clientX: x, clientY: 10 }); };
    click();
    clock += 600;
    click();
    expect(calls.filter((c) => c[0] === 'double')).toHaveLength(0);
    clock += 100;
    click(16);
    clock += 100;
    click();
    expect(calls.filter((c) => c[0] === 'double')).toHaveLength(0);
    clock += 100;
    click();
    expect(calls.filter((c) => c[0] === 'double')).toEqual([['double', 'A']]);
  });
  it('ignores cards the game refuses and honours native dblclick through the same guard', () => {
    pointer(card('B'), 'pointerdown', { clientX: 10, clientY: 10 });
    expect(table.querySelector('.drag')).toBeNull();
    card('B').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    card('A').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(calls).toEqual([['double', 'A']]);
  });
  it('stops listening after detach', () => {
    const spy = vi.spyOn(document, 'removeEventListener');
    pointer(card('A'), 'pointerdown', { clientX: 10, clientY: 10 });
    ctl.detach();
    expect(spy.mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(['pointermove', 'pointerup', 'pointercancel']));
    pointer(card('A'), 'pointerdown', { clientX: 10, clientY: 10 });
    expect(ctl.dragging).toBe(false);
    spy.mockRestore();
  });
});
