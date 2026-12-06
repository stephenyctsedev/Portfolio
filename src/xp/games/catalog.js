// Every game on the desktop, as metadata only. No imports, so the shell (Start menu, Run box,
// file system) can read it without pulling any game code into the main bundle. The game code
// itself is lazy-loaded through LOADERS in ./index.js.
//
// Order here is the order of the pinned Start menu items. `dir` is the folder under C: that
// holds the game's .exe in My Computer.
const SYSTEM32 = ['WINDOWS', 'system32'];

export const GAMES = [
  { id: 'winmine', name: 'Minesweeper', icon: 'mine', exe: 'winmine.exe', dir: SYSTEM32, pinned: true },
  { id: 'sol', name: 'Solitaire', icon: 'cards', exe: 'sol.exe', dir: SYSTEM32, pinned: true },
  { id: 'pinball', name: 'Pinball', icon: 'pinball', exe: 'pinball.exe', dir: ['Program Files', 'Windows NT', 'Pinball'], pinned: true },
  { id: 'freecell', name: 'FreeCell', icon: 'freecell', exe: 'freecell.exe', dir: SYSTEM32, pinned: false },
  { id: 'spider', name: 'Spider Solitaire', icon: 'spider', exe: 'spider.exe', dir: SYSTEM32, pinned: false },
  { id: 'reversi', name: 'Reversi', icon: 'reversi', exe: 'reversi.exe', dir: SYSTEM32, pinned: false },
  { id: 'hearts', name: 'Hearts', icon: 'hearts', exe: 'hearts.exe', dir: SYSTEM32, pinned: false },
  { id: 'chess', name: 'Chess', icon: 'chess', exe: 'chess.exe', dir: SYSTEM32, pinned: false },
];

/** A sorted copy, for All Programs → Games and the readme. */
export const gamesByName = () => [...GAMES].sort((a, b) => a.name.localeCompare(b.name));
