// Chess piece artwork, drawn for this project on a 40×40 grid. Plain shapes with an outline, so one
// drawing serves both colours: White is ivory with a dark outline, Black is charcoal with light
// detail lines.
import { PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING } from './engine.js';

const BASE = '<rect x="8" y="31" width="24" height="4.5" rx="1.6"/>';

/** Each piece: `body` takes the fill and outline, `detail` adds inner lines in the contrast colour. */
const SHAPES = {
  [PAWN]: {
    body: '<path d="M13.5 31c0-5 2.4-8.6 4.6-10.6h3.8c2.2 2 4.6 5.6 4.6 10.6z"/><rect x="15" y="16.6" width="10" height="3.4" rx="1.7"/><circle cx="20" cy="11.2" r="4.7"/>',
    detail: '',
  },
  [ROOK]: {
    body: '<path d="M11 13l2.6 3.6h12.8L29 13z"/><rect x="13.6" y="16.6" width="12.8" height="10.9"/><path d="M13.6 27.5h12.8L29 31H11z"/><path d="M11 5.5h4.2v3.2h2.7V5.5h4.2v3.2h2.7V5.5H29V13H11z"/>',
    detail: '<path d="M13 13h14M14.5 27.5h11"/>',
  },
  [KNIGHT]: {
    body: '<path d="M12.2 31c-.4-4.6 1.6-7.6 5.6-10.2l-4.4 1.6c-1.9.6-3.4.1-4.3-1.2-.7-1.1-.6-2.2.3-3.2l5.6-6.4.9-5.6 2.8 3.4c7.6.3 11.6 6.9 11.1 21.6z"/>',
    detail: '<circle cx="16.6" cy="12.8" r="1.1" stroke="none" class="fill-detail"/><path d="M21.4 10.4c4.4 2.2 6.2 8 6.1 17.6M11.4 18.8l1 .3"/>',
  },
  [BISHOP]: {
    body: '<path d="M16 25.8h8l2.6 5.2H13.4z"/><rect x="14.4" y="22.9" width="11.2" height="2.9" rx="1.4"/><path d="M20 8.6c-4.4 3.4-6.6 7.4-6.6 10.5 0 2 .9 3.2 1.5 3.8h10.2c.6-.6 1.5-1.8 1.5-3.8 0-3.1-2.2-7.1-6.6-10.5z"/><circle cx="20" cy="6.4" r="2.3"/>',
    detail: '<path d="M22.6 12.4l-4.4 4.8M17.6 19.6h4.8"/>',
  },
  [QUEEN]: {
    body: '<path d="M12.6 28.4h14.8l1.6 2.6H11z"/><rect x="12.4" y="25.8" width="15.2" height="2.6" rx="1"/><path d="M9.6 13.2L13 25.8h14l3.4-12.6-4.2 7.2-.7-9.8-3 8.4L20 9.6l-2.5 8.6-3-8.4-.7 9.8z"/><circle cx="9.6" cy="12.6" r="2"/><circle cx="14.5" cy="10" r="2"/><circle cx="20" cy="8.6" r="2"/><circle cx="25.5" cy="10" r="2"/><circle cx="30.4" cy="12.6" r="2"/>',
    detail: '<path d="M13.8 23.2h12.4"/>',
  },
  [KING]: {
    body: '<path d="M13 29h14l1.6 2H11.4z"/><rect x="12.8" y="26.4" width="14.4" height="2.6" rx="1"/><path d="M13.4 26.4c-3-3-4.6-6.2-3.6-8.8 1.2-3.1 5.2-3.6 8.2-1.6.9.6 1.6 1.4 2 2.2.4-.8 1.1-1.6 2-2.2 3-2 7-1.5 8.2 1.6 1 2.6-.6 5.8-3.6 8.8z"/><path d="M20 10.6c-1.7 0-2.6 1.5-2.6 3 0 1.2.6 2.3 1.1 3h3c.5-.7 1.1-1.8 1.1-3 0-1.5-.9-3-2.6-3z"/><path d="M18.9 2.4h2.2V5h2.6v2.2h-2.6v3.4h-2.2V7.2h-2.6V5h2.6z"/>',
    detail: '<path d="M20 18.6v6"/>',
  },
};

const STYLE = {
  white: { fill: '#fbf9f2', stroke: '#1e1e1e', detail: '#1e1e1e' },
  black: { fill: '#2b2b2b', stroke: '#080808', detail: '#e9e6dc' },
};

const cache = new Map();

/** Inline SVG for a signed piece (White positive), or '' for an empty square. */
export function pieceSvg(piece) {
  if (!piece) return '';
  if (cache.has(piece)) return cache.get(piece);
  const shape = SHAPES[Math.abs(piece)];
  const s = piece > 0 ? STYLE.white : STYLE.black;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="100%" height="100%" aria-hidden="true" focusable="false">`
    + `<g fill="${s.fill}" stroke="${s.stroke}" stroke-width="1.5" stroke-linejoin="round">${BASE}${shape.body}</g>`
    + (shape.detail ? `<g fill="none" stroke="${s.detail}" stroke-width="1.2" stroke-linecap="round">${shape.detail.replace('class="fill-detail"', `fill="${s.detail}"`)}</g>` : '')
    + '</svg>';
  cache.set(piece, svg);
  return svg;
}

export { PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING };
