import { CARD_W } from './cards.js';

/**
 * Pointer drag-and-drop for a card table, shared by the solitaire-style games. The game decides
 * what can be picked up (`pick`), what a drop means (`drop`) and what a double-click does
 * (`doubleClick`); this module only moves card elements into a drag layer and reports where
 * they landed.
 *
 * - pick(cardEl) -> { source, cardEls } | null. `cardEls` are the elements that travel together.
 * - drop(source, zoneEl | null) -> boolean. `zoneEl` is the `[data-drop]` element under the pointer.
 * - doubleClick(source): two clicks on one card within 500 ms, or a native dblclick.
 * - rerender(): called when a drop fails or the browser cancels the gesture.
 */
export function attachCardDrag(table, {
  cardSelector,
  dragClass,
  pick,
  drop,
  doubleClick = () => {},
  rerender,
  clientToTable,
  fanStep = 18,
  enabled = () => true,
  now = () => Date.now(),
}) {
  let drag = null;
  let lastClickId = null;
  let lastClickTime = 0;
  const step = () => (typeof fanStep === 'function' ? fanStep() : fanStep);

  function stopListening() {
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onCancel);
  }
  function positionDrag(e) {
    const p = clientToTable(e.clientX, e.clientY);
    drag.layer.style.left = `${p.x - drag.offsetX}px`;
    drag.layer.style.top = `${p.y - drag.offsetY}px`;
  }
  function onMove(e) { if (drag) positionDrag(e); }
  function onUp(e) {
    if (!drag) return;
    stopListening();
    const { source, startX, startY, cardId } = drag;
    drag = null;
    // Touch/pen pointers get implicit capture: e.target stays locked to the original
    // pointerdown target (the card, now inside the drag layer) for every subsequent event, never
    // the element actually under the finger. elementFromPoint reflects the real drop target
    // for touch and agrees with e.target for mouse (which has no capture). The drag layer has
    // pointer-events: none, so this correctly sees through it to the zone underneath.
    const zone = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drop]') ?? null;
    const succeeded = Boolean(drop(source, zone));
    if (!succeeded) rerender();
    // Real pointerdown/pointerup double-clicks never reach `dblclick` here: preventDefault()
    // on pointerdown (below) suppresses the browser's synthesized click/dblclick for this
    // interaction chain. Detect the same gesture from raw pointer events instead.
    if (succeeded) { lastClickId = null; return; }
    const moved = Math.hypot(e.clientX - startX, e.clientY - startY) > 5;
    if (moved) {
      lastClickId = null;
    } else if (lastClickId === cardId && now() - lastClickTime < 500) {
      lastClickId = null;
      doubleClick(source);
    } else {
      lastClickId = cardId;
      lastClickTime = now();
    }
  }
  function onCancel() {
    // The browser took the gesture away (e.g. for a native scroll) — there is no reliable
    // drop intent here, so just abort back to the last-known-good game state.
    if (!drag) return;
    stopListening();
    drag = null;
    lastClickId = null;
    rerender();
  }
  function onDown(e) {
    table.focus({ preventScroll: true });
    if (e.button !== 0 || drag || !enabled()) return;
    const el = e.target.closest(cardSelector);
    if (!el) return;
    const picked = pick(el);
    if (!picked) return;
    e.preventDefault();
    const rect = el.getBoundingClientRect();
    const s = (rect.width / CARD_W) || 1;
    const layer = document.createElement('div');
    layer.className = dragClass;
    const fan = step();
    picked.cardEls.forEach((cardNode, i) => {
      cardNode.style.top = `${i * fan}px`;
      cardNode.style.left = '0';
      layer.append(cardNode);
    });
    table.append(layer);
    drag = { source: picked.source, layer, offsetX: (e.clientX - rect.left) / s, offsetY: (e.clientY - rect.top) / s, startX: e.clientX, startY: e.clientY, cardId: el.dataset.id };
    positionDrag(e);
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
  }
  function onDblClick(e) {
    const el = e.target.closest(cardSelector);
    if (!el || !enabled()) return;
    // Same guard as pointerdown: only a card the game would let you pick up is a target. For a
    // fanned waste pile that is the true top card, not a covered one under the pointer.
    const picked = pick(el);
    if (picked) doubleClick(picked.source);
  }
  table.addEventListener('pointerdown', onDown);
  table.addEventListener('dblclick', onDblClick);

  return {
    get dragging() { return drag !== null; },
    /** Abort a drag in progress without re-rendering (used when the window closes). */
    cancel() { if (drag) { stopListening(); drag = null; } lastClickId = null; },
    detach() {
      this.cancel();
      table.removeEventListener('pointerdown', onDown);
      table.removeEventListener('dblclick', onDblClick);
    },
  };
}
