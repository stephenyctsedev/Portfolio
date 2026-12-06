import { GAMES } from './catalog.js';

/** Games are code-split: each module downloads the first time its app is launched. */
export const LOADERS = {
  winmine: { load: () => import('./minesweeper/Minesweeper.js'), open: 'openMinesweeper' },
  sol: { load: () => import('./solitaire/Solitaire.js'), open: 'openSolitaire', options: (ctx) => ({ reducedMotion: ctx.reducedMotion }) },
  pinball: { load: () => import('./pinball/Pinball.js'), open: 'openPinball' },
  freecell: { load: () => import('./freecell/FreeCell.js'), open: 'openFreeCell', options: (ctx) => ({ reducedMotion: ctx.reducedMotion }) },
  spider: { load: () => import('./spider/Spider.js'), open: 'openSpider', options: (ctx) => ({ reducedMotion: ctx.reducedMotion }) },
  reversi: { load: () => import('./reversi/Reversi.js'), open: 'openReversi', options: (ctx) => ({ reducedMotion: ctx.reducedMotion }) },
  hearts: { load: () => import('./hearts/Hearts.js'), open: 'openHearts', options: (ctx) => ({ reducedMotion: ctx.reducedMotion }) },
  chess: { load: () => import('./chess/Chess.js'), open: 'openChess', options: (ctx) => ({ reducedMotion: ctx.reducedMotion }) },
};

/** Catalog metadata (name, icon) merged with each game's loader, keyed by app id. */
export const GAME_LOADERS = Object.fromEntries(GAMES.map((g) => [g.id, { name: g.name, icon: g.icon, ...LOADERS[g.id] }]));

export function registerGames(registry, loaders = GAME_LOADERS) {
  for (const [id, def] of Object.entries(loaders)) {
    registry.register(id, {
      name: def.name,
      icon: def.icon,
      launch: async (ctx) => {
        try {
          const mod = await def.load();
          return def.options ? mod[def.open](ctx, def.options(ctx)) : mod[def.open](ctx);
        } catch (err) {
          console.error('[XPcomputer] game chunk failed to load', err);
          return ctx.dialogs.message({
            title: 'Windows', kind: 'error',
            text: `Cannot start ${def.name}. This program cannot be started.`,
          });
        }
      },
    });
  }
}
