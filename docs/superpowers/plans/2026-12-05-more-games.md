# More Games Implementation Plan (FreeCell, Spider Solitaire, Reversi, Hearts)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add four classic games to the XP desktop's Start → All Programs → Games: FreeCell, Spider Solitaire, Reversi (against the computer) and Hearts (against three computer players). Each gets original art, a pure and tested engine, and the window, menu, sound and storage conventions that Minesweeper, Solitaire and Pinball already follow.

**Architecture:** Phase A moves Solitaire's deck helpers, card art and pointer-drag code into `src/xp/games/shared/`. It also adds `src/xp/games/catalog.js`, a metadata-only list of games. After that, adding a game means one catalog entry and one loader, instead of edits in six files. Each game then ships as its own phase:

- a pure `engine.js`, plus an `ai.js` for Reversi and Hearts, unit tested with seeded randomness
- a DOM window module and a CSS file
- an icon
- a lazy-loaded chunk

Each phase can ship on its own.

**Tech Stack:** Plain JavaScript (ES modules), Vite, Vitest + jsdom, XP.css. No new dependencies.

**Spec:** There is no separate spec; the design decisions are in [Design](#design) below. This plan extends §7 (Games) of `docs/superpowers/specs/2026-09-07-xp-computer-portfolio-design.md` and keeps its §13 licensing rules.

---

## Design

### Roster and order

| Phase | Game | App id / exe | Why it comes here | Size |
|---|---|---|---|---|
| B | FreeCell | `freecell` / `freecell.exe` | The smallest step from Solitaire. It proves the shared card kit and the catalog. | S |
| C | Spider Solitaire | `spider` / `spider.exe` | Same card kit; adds two-deck card ids, hints and difficulty levels | M |
| D | Reversi | `reversi` / `reversi.exe` | The first computer opponent: alpha-beta search and a new board UI | M |
| E | Hearts | `hearts` / `hearts.exe` | The most moving parts: passing, tricks, three AI players and turn pacing | L |

Why these four: they are the genres a desktop of that era came with, their rules are traditional and public domain, and three of the four reuse the card kit. Reversi and Hearts also show game AI, which the current three games don't.

**Out of scope:** network play; Checkers, Backgammon and Spades (candidates for a later round, and Spades could reuse Hearts' trick engine); new analytics events. `app_open` already reports every launch through the registry.

### Rules

**FreeCell**
- The table has 8 cascades dealt face up (7, 7, 7, 7, 6, 6, 6, 6), 4 free cells and 4 foundations.
- Game numbers run from 1 to 1,000,000 and are seeded through the existing `mulberry32`. This is deliberately not Microsoft's deal algorithm, so "Game #N" is our own deal. A few seeds may be unsolvable, and the no-moves dialog covers that case.
- Cards move one at a time, plus supermoves of up to `(emptyFreeCells + 1) × 2^emptyColumns` cards. An empty target column doesn't count toward `emptyColumns`. The player picks the run by grabbing a card, so there is no "move column or single card?" prompt.
- After every move, safe cards play to the foundations automatically. This is on by default and can be turned off in Options. A card is safe if it is an ace or a two, or if both opposite-colour foundations already hold rank − 1.
- Double-click sends a card to a foundation if that's legal, and otherwise to a free cell.
- Undo has no limit (Ctrl+Z). Game menu: Restart (same number), Select Game (F3), Statistics (played, won, current and best streak). Dealing a new game while one is in progress counts as a loss.
- When no legal moves are left, a dialog offers Undo, Restart and New game.

**Spider Solitaire**
- Difficulty: 1 suit (8 sets of spades), 2 suits (4 sets each of spades and hearts) or 4 suits (2 sets of each suit).
- There are 104 cards. The tableau gets 54: four columns of 6 and six columns of 5, with only the top card face up. The other 50 form the stock, which is dealt in 5 rows of 10.
- Build down by rank in any suit. Only a descending run of one suit moves as a unit. Any card or run can go onto an empty column.
- A deal puts one face-up card on every column. It's refused while any column is empty, with a dialog in our own words.
- A complete King-to-Ace run of one suit goes to a foundation automatically. Eight runs win the game.
- Scoring starts at 500, takes 1 point per move or deal, and adds 100 per completed run. Undo reverts a move and its score. Completing a run clears the undo history, so a +100 can't be undone and repeated.
- Hint (H) cycles through `hints()`: first moves that extend a one-suit run, then moves that turn up a face-down card, then the rest. With no hints left, a dialog suggests dealing.
- The win reuses Solitaire's `playWinAnimation` with the 8 foundations, and still respects reduced motion.
- Statistics are kept per difficulty: played, won and high score.

**Reversi**
- 8×8 board with the standard four-disc start. Black moves first, and the player is Black by default.
- Options: play as White, computer level, show legal moves.
- A player with no legal move passes, and the status bar says so. The game ends when neither side can move.
- Levels:
  - Beginner: depth 1, with a random legal move 25 % of the time
  - Intermediate: depth 3
  - Expert: depth 5, plus an exact solve when 10 or fewer squares are empty
- Every level has a budget of 200,000 nodes per move and uses iterative deepening, returning the best move from the deepest completed search.
- The evaluation combines a positional weight table, mobility and corners. Terminal positions score the disc difference.
- Undo takes back the player's last move and the computer's reply.
- The game is always called "Reversi", never "Othello", which is a trademark.

**Hearts**
- The player sits South and plays against West, North and East. They have compass names, not invented personas. Play goes clockwise: South → West → North → East.
- The pass rotates each hand: left, right, across, then hold.
- The holder of 2♣ leads the first trick. Players must follow suit if they can. No hearts or Q♠ on the first trick unless a hand holds nothing else. Hearts can't be led until broken, unless a hand holds only hearts.
- Scoring is 1 point per heart and 13 for Q♠. Shooting the moon adds 26 to each of the other three players. The game ends when anyone reaches 100; the lowest score wins and ties share the win.
- Pacing: computer players play 450 ms apart and a finished trick stays on the table for 700 ms. The `schedule` function is injectable so tests run instantly. Reduced motion keeps the pauses but drops the slide animation.
- A score sheet dialog appears after every hand. Statistics: games played and won.

### Shell integration (catalog-driven)

- **Start menu:** the pinned left column stays as it is (Minesweeper, Solitaire, Pinball). All Programs → Games lists all seven games alphabetically: FreeCell, Hearts, Minesweeper, Pinball, Reversi, Solitaire, Spider Solitaire.
- **Run box:** accepts the four new ids.
- **File system:** the new executables go in `C:\WINDOWS\system32`. Task Manager already names open windows `<appId>.exe`, so those names match the file system without extra work.
- **Card backs:** one shared preference, `xpcomputer.cards.back`. Solitaire reads it and falls back to its old `xpcomputer.sol.options.back`. Spider and Hearts use it too and offer Game → Deck... through a shared dialog. FreeCell deals every card face up, so it has no Deck item.
- **Window sizes:** these are starting values. Tune each one until no gap or scrollbar shows, as Minesweeper's `FRAME_W` comment describes. The desktop is 1024 × 738 above the taskbar.

  | Game | Default | Minimum | Resizable |
  |---|---|---|---|
  | FreeCell | 680 × 520 | 660 × 480 | yes |
  | Spider Solitaire | 820 × 600 | 800 × 520 | yes; face-up fan step shrinks from 18 to 8 px to fit the height |
  | Reversi | 540 × 460 | 540 × 460 | no |
  | Hearts | 720 × 580 | 680 × 540 | yes |

---

## Global Constraints

- Engines and AI modules are pure: no DOM, no timers and no direct `Math.random`. Randomness comes in as a `random` function so tests can seed it.
- All art and wording are original: no Microsoft card art, deal algorithm, sounds, dialog text or table layouts. Menu names stay generic. This follows §13 and the "no faithful replicas" non-goal of the main spec.
- Each game is its own chunk, loaded through `GAME_LOADERS`. `src/xp/games/shared/` may become a shared chunk. `createDesktop.js` and `filesystem.js` may import nothing under `src/xp/games/` except `catalog.js`, which holds metadata only and imports nothing.
- One instance per game: launching a game that is already open focuses its window (`wm.find(id)[0]?.focus()`).
- Keyboard handlers live on `document`, are gated on `win.isFocused` and are removed in `onClose`, exactly as in `src/xp/games/solitaire/Solitaire.js:250`.
- Input uses pointer events only. A drop finds its target with `elementFromPoint` (see `Solitaire.js:175`). No action may be right-click-only, because flat mode reaches tablets.
- Timers, animation frames and scheduled computer turns are cancelled on close. Tests pin this for Reversi and Hearts.
- `prefers-reduced-motion` is honoured: an animation is replaced by its end state plus a dialog where needed.
- Storage keys follow `xpcomputer.<appId>.<thing>`, and their JSON is parsed defensively: bad or missing data falls back to the defaults.
- The 368 existing tests keep passing. Run `npm test` after every task and `npm run build` at the end of each phase.
- Never commit or push unless Stephen says so. Commit steps are checkpoints: ask first, then commit in the repo's `type: summary` style with the attribution lines the session specifies.

## Review Focus

- **Solitaire is unchanged after the extraction.** Its drag, double-click, touch drop and `pointercancel` behaviour must survive Phase A. `Solitaire.test.js` must pass **unmodified** (Tasks A1–A3).
- **The Start menu is unchanged.** The current three games keep their All Programs order and pinned entries after the catalog refactor (Task A5).
- **Spider's two-deck ids never collide.** Two `S13` cards must not clash in `data-id` lookups (Tasks C1 and C2).
- **FreeCell's supermove limit** halves when the target is an empty column (Task B1).
- **Hearts' AI never plays an illegal card.** A property test checks this over 500 seeded hands (Task E2).
- **Reversi's Expert level stays responsive.** The node budget is enforced and tested (Task D2), and the timing is checked in a browser (Task F2).
- **Closing a window mid-turn leaves no work behind.** No scheduled computer turn may touch a closed Reversi or Hearts window (Tasks D3 and E3).
- **The longer Games flyout fits.** Seven items must fit on the 738 px desktop, and the diagonal-hover fix from `2026-09-16-all-programs-flyout-hover-fix.md` must still hold. Checked in a browser (Task F2).

---

## File Structure

| File | Responsibility |
|---|---|
| `src/xp/games/shared/deck.js` (+ test) | `SUITS`, `isRed`, `card`, `createDeck({ decks, suits })`, `shuffle`, `mulberry32`, moved from `solitaire/engine.js` |
| `src/xp/games/shared/cards.js` (+ test) | Card faces and backs, moved from `solitaire/cards.js` |
| `src/xp/games/shared/cardDrag.js` (+ test) | Pointer drag/drop/double-click controller, extracted from `Solitaire.js` |
| `src/xp/games/shared/stats.js` (+ test) | `loadJson`, plus a played/won/streak/high-score store |
| `src/xp/games/shared/deckPreference.js` (+ test) | Shared card-back preference and the Deck... dialog |
| `src/xp/games/catalog.js` (+ test) | Metadata for every game: id, name, icon, exe, folder, pinned |
| `src/xp/games/index.js` | Merges catalog metadata with lazy loaders |
| `src/xp/games/freecell/` | `engine.js` (+ test), `FreeCell.js` (+ test), `freecell.css` |
| `src/xp/games/spider/` | `engine.js` (+ test), `Spider.js` (+ test), `spider.css` |
| `src/xp/games/reversi/` | `engine.js` (+ test), `ai.js` (+ test), `Reversi.js` (+ test), `reversi.css` |
| `src/xp/games/hearts/` | `engine.js` (+ test), `ai.js` (+ test), `Hearts.js` (+ test), `hearts.css` |
| `src/xp/createDesktop.js` | Run ids, All Programs → Games and pinned items all come from the catalog |
| `src/data/filesystem.js` | Game executables and the readme's game list come from the catalog |
| `src/xp/icons/index.js` | Four new SVG icons: `freecell`, `spider`, `hearts`, `reversi` |
| `src/xp/sounds.js` | New cues: `disc` (Reversi) and `trick` (Hearts) |
| `README.md`, `docs/qa-checklist.md`, `src/xp/apps/misc.js` | Controls, Run list, QA items, Help text |

---

## Phase A: Shared card kit and games catalog

Every task in this phase is a refactor: user-visible behaviour does not change.

### Task A1: Shared deck module

**Files:**
- Create: `src/xp/games/shared/deck.js`, `src/xp/games/shared/deck.test.js`
- Modify: `src/xp/games/solitaire/engine.js` (import and re-export, so existing imports and tests stay as they are)

**Interfaces:**
- Produces: `SUITS`, `isRed(suit)`, `mulberry32(seed)` and `shuffle(cards, random)`, all unchanged.
- Produces `card(id, faceUp = true) → { id, suit, rank, faceUp }`. It now also accepts a copy suffix: `'S13'` and `'S13:2'` both parse to suit `S` and rank 13, and `id` keeps the suffix.
- Produces `createDeck({ decks = 1, suits = SUITS } = {})`. It returns `decks × 13 × suits.length` face-down cards. Ids get the suffix `:<copy>` only when a suit appears more than once. With no arguments it returns exactly today's 52 ids in today's order.

- [ ] **Step 1: Write the failing tests.**
  - `createDeck()` ids equal today's ids from `solitaire/engine.js`, in the same order.
  - `createDeck({ decks: 8, suits: ['S'] })` returns 104 cards with 104 unique ids, all of them spades.
  - `createDeck({ decks: 2 })` returns 104 cards, each rank and suit pair appears exactly twice, and the ids are unique.
  - `card('H12:3')` returns `{ id: 'H12:3', suit: 'H', rank: 12 }`.
  - `card('H1')` gives rank 1, not 12 or NaN.
- [ ] **Step 2: Run** `npx vitest run src/xp/games/shared`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement.** Parse ids with `/^([SHDC])(\d{1,2})(?::(\d+))?$/`. Move the helpers out of `solitaire/engine.js` and re-export them from there.
- [ ] **Step 4: Run** `npm test`. Expected: all pass, `solitaire/engine.test.js` unmodified.
- [ ] **Step 5: Checkpoint commit** (ask first): `refactor: move deck helpers to games/shared`.

### Task A2: Shared card art

**Files:**
- Move: `src/xp/games/solitaire/cards.js` → `src/xp/games/shared/cards.js`, and its test likewise
- Modify: `Solitaire.js`, `winAnimation.js` and any other importer

**Interfaces:**
- Produces: `CARD_W`, `CARD_H`, `SUIT_GLYPH`, `rankLabel`, `cardFaceSvg(card)`, `BACKS` and `cardBackSvg(index)`, all unchanged.
- Produces `cardEl(card, { back, className }) → HTMLElement`. It is the `cardEl` from `Solitaire.js` minus the `top` argument and with the class prefix as a parameter, so `.sol-card`, `.fc-card` and so on keep their own CSS.

- [ ] **Step 1:** Move the file and its test with `git mv`. Add a `cardEl` test: a face-up card renders an `<svg>` face and gets `data-id`; a face-down card renders the chosen back.
- [ ] **Step 2:** Point the imports at the new path. Solitaire keeps its own `cardEl` wrapper, which sets `top`.
- [ ] **Step 3: Run** `npm test`. Expected: all pass.
- [ ] **Step 4: Checkpoint commit** (ask first): `refactor: share card art across card games`.

### Task A3: Extract the pointer drag controller

**Files:**
- Create: `src/xp/games/shared/cardDrag.js`, `src/xp/games/shared/cardDrag.test.js`
- Modify: `src/xp/games/solitaire/Solitaire.js` (lines ~160–248 are replaced by a call to `attachCardDrag`)

**Interfaces:**
- Produces: `attachCardDrag(tableEl, opts) → { detach(), cancel() }`.
- `opts.pick(cardEl) → { source, cardEls } | null`: return null to refuse a drag.
- `opts.drop(source, zoneEl) → boolean`: `zoneEl` is the `[data-drop]` element found under the pointer by `elementFromPoint`, or null. Return true if the move happened.
- `opts.doubleClick(source)`: called after two clicks on the same card within 500 ms with less than 5 px of movement, or on a native `dblclick`.
- `opts.rerender()`: called when a drop fails or is cancelled.
- `opts.clientToTable(x, y)` and `opts.fanStep`: positioning inside the drag layer.
- `opts.dragClass`: the class of the drag layer, which has `pointer-events: none` (for example `sol-drag`).
- `opts.enabled() → boolean`: gates `pointerdown`.

- [ ] **Step 1: Write the failing tests** in `cardDrag.test.js` with a fake table and stubbed `elementFromPoint`:
  - A drop on a zone calls `drop` with that zone.
  - A drop on nothing calls `rerender`.
  - `pointercancel` calls `rerender` and not `drop`.
  - Two quick clicks call `doubleClick`. Two clicks 600 ms apart don't.
  - A 6 px move between down and up isn't a click.
  - `detach()` removes the document listeners.
- [ ] **Step 2: Run** `npx vitest run src/xp/games/shared/cardDrag.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** by moving the code out of `Solitaire.js`. Keep its comments about implicit touch capture and suppressed `dblclick`; they explain bugs that were already fixed.
- [ ] **Step 4:** Make Solitaire use it. Solitaire's `pick` keeps the top-card guard for waste and foundation sources.
- [ ] **Step 5: Run** `npm test`. Expected: all pass, and **`Solitaire.test.js` is unmodified**.
- [ ] **Step 6: Checkpoint commit** (ask first): `refactor: extract card drag controller from Solitaire`.

### Task A4: Shared statistics and card-back preference

**Files:**
- Create: `src/xp/games/shared/stats.js`, `src/xp/games/shared/deckPreference.js`, and a test for each
- Modify: `src/xp/games/solitaire/Solitaire.js` (`deckDialog` moves out and reads and writes the shared preference)

**Interfaces:**
- `loadJson(storage, key, fallback)`: returns `fallback` on missing data, bad JSON, arrays where an object was expected, or a thrown error.
- `createStats(storage, key)`:
  - `get() → { played, won, streak, bestStreak, high }`
  - `recordWin({ score })`
  - `recordLoss()`
  - `reset()`
- `getCardBack(storage)`: reads `xpcomputer.cards.back`, falls back to `xpcomputer.sol.options`'s `back`, then to 0.
- `setCardBack(storage, index)`: writes `xpcomputer.cards.back`.
- `openDeckDialog({ wm, owner, icon, storage, onChange })`: the current Solitaire dialog, made generic.

- [ ] **Step 1: Write the failing tests.**
  - Wins and losses update the streak. A loss resets `streak` but keeps `bestStreak`.
  - `high` keeps the maximum score.
  - Corrupt JSON gives the defaults.
  - `getCardBack` migrates an old Solitaire `back: 3`.
  - The deck dialog's OK writes the shared key and calls `onChange`.
- [ ] **Step 2: Implement.** Solitaire's Game → Deck... now uses `openDeckDialog`.
- [ ] **Step 3: Run** `npm test`. Expected: all pass. If a Solitaire test asserted the old key, change only the key, not the behaviour, and say why in the commit.
- [ ] **Step 4: Checkpoint commit** (ask first): `refactor: share game stats and card-back preference`.

### Task A5: Games catalog drives the shell

**Files:**
- Create: `src/xp/games/catalog.js`, `src/xp/games/catalog.test.js`
- Modify: `src/xp/games/index.js` (and its test), `src/xp/createDesktop.js` (`RUNNABLE` at line 25, `left` and `allPrograms` around line 138), `src/data/filesystem.js` (lines 100, 134–138), `src/data/filesystem.test.js`

**Interfaces:**
- `catalog.js` exports `GAMES`, an array in pinned order. Each entry has the shape `{ id, name, icon, exe, dir, pinned }`, where `dir` is the path segments under `C:`. Today's entries:
  - `{ id: 'winmine', name: 'Minesweeper', icon: 'mine', exe: 'winmine.exe', dir: ['WINDOWS', 'system32'], pinned: true }`
  - `{ id: 'sol', name: 'Solitaire', icon: 'cards', exe: 'sol.exe', dir: ['WINDOWS', 'system32'], pinned: true }`
  - `{ id: 'pinball', name: 'Pinball', icon: 'pinball', exe: 'pinball.exe', dir: ['Program Files', 'Windows NT', 'Pinball'], pinned: true }`
- `catalog.js` also exports `gamesByName()`, a copy sorted by `name`. It imports nothing.
- `index.js` keeps a `LOADERS` map of `{ load, open, options? }` keyed by id. `GAME_LOADERS` is the catalog merged with `LOADERS`, and `registerGames` is unchanged.
- `createDesktop.js` builds `RUNNABLE` from the shell ids plus `GAMES.map(g => g.id)`. It builds the pinned left-column items from `GAMES.filter(g => g.pinned)` and the All Programs → Games children from `gamesByName()`.
- `filesystem.js` places each game's `exe(g.exe, g.id, g.icon)` in the folder named by `g.dir`, next to `notepad.exe` and `iexplore.exe`. The readme's line becomes `Start > All Programs > Games -> ${gamesByName().map(g => g.name).join(', ')}`.

- [ ] **Step 1: Write the failing tests.**
  - `catalog.test.js`: ids are unique; each entry has a non-empty name, icon, `exe` ending in `.exe`, and `dir`. `gamesByName()` is sorted and doesn't mutate `GAMES`.
  - `index.test.js`: `Object.keys(GAME_LOADERS)` equals the catalog ids, and every catalog id has a loader.
  - `filesystem.test.js`: `C:\WINDOWS\system32\sol.exe` and `C:\Program Files\Windows NT\Pinball\pinball.exe` still resolve to their apps.
  - `createDesktop.test.js`: the All Programs Games flyout lists Minesweeper, Pinball, Solitaire. The Start menu's left column still has Notepad, Minesweeper, Solitaire, Pinball. Running `winmine.exe` launches Minesweeper.
- [ ] **Step 2: Implement.** User-visible behaviour is identical. The readme line now reads "Minesweeper, Pinball, Solitaire" (alphabetical), which is acceptable.
- [ ] **Step 3: Run** `npm test`. Then run `npm run build` and confirm the three game chunks are still separate and the main chunk didn't grow by more than about 1 kB.
- [ ] **Step 4: Checkpoint commit** (ask first): `refactor: drive game menus, Run and file system from a catalog`.

---

## How to ship a game (used by B3, C3, D4 and E4)

Each game's last task runs this checklist, with the game's own values.

1. **Catalog entry** in `catalog.js` with `pinned: false` and `dir: ['WINDOWS', 'system32']`, plus a `LOADERS` entry in `index.js`.
2. **Icon:** a 32×32 SVG in `src/xp/icons/index.js`, original art in the style of the existing icons.
3. **Sounds:** any new cue goes in `CUES` in `src/xp/sounds.js`. Reuse `cardFlip`, `cardPlace`, `win` and `error` where they fit.
4. **Tests:** `index.test.js` expects the new id. `createDesktop.test.js` checks that the Run box launches the id, `<id>.exe` resolves in `system32`, and the Games flyout shows the name in alphabetical position.
5. **Docs:**
   - README: add the game to Features and to the Start → Run list, and add a Controls bullet.
   - `docs/qa-checklist.md`: add one line under Games.
   - `src/xp/apps/misc.js`: the Help text needs no change, because it already points at Start → All Programs → Games.
6. **Verify:** `npm test`, then `npm run build` (one new chunk for the game), then `npm run dev` and play one full game at `?mode=flat`.
7. **Checkpoint commit** (ask first): `feat: add <Game>`.

---

## Phase B: FreeCell

### Task B1: FreeCell engine

**Files:**
- Create: `src/xp/games/freecell/engine.js`, `src/xp/games/freecell/engine.test.js`

**Interfaces:**
- Produces: `createGame({ number })` and `fromState({ cascades, cells, foundations })`. Piles accept ids, as Solitaire's `fromState` does.
- The game object:
  - piles: `cascades[8]`, `cells[4]` (each `card | null`) and `foundations[4]`
  - status: `number`, `moves` and `state`, which is `'playing'`, `'won'` or `'stuck'`
  - moves: `maxMovable(toEmptyColumn)`, `moveStack(source, target) → record | null`, `autoToFoundation(source)`, `toFreeCell(source)`
  - automation: `safeAutoMoves() → record[]`, which applies moves until none is safe
  - other: `undo() → boolean`, `hasLegalMoves()`, `locate(id)` and `peek(loc)`
- Locations: `{ type: 'cascade', col, index }`, `{ type: 'cell', index }` and `{ type: 'foundation', index }`.

- [ ] **Step 1: Write the failing tests.**
  - **Deal:** `createGame({ number: 1 })` gives column lengths `[7,7,7,7,6,6,6,6]`, 52 unique face-up cards, and the same layout for the same number.
  - **Stacking:** cascades build down in alternating colours; anything goes on an empty cascade; foundations build up by suit from the ace.
  - **Supermove:** with 2 empty cells and 1 empty column, `maxMovable(false)` is 6 and `maxMovable(true)` is 3. A 7-card run is refused.
  - **Free cells:** moving to an occupied cell fails; moving from a cell to a cascade works.
  - **Safe auto-play:** aces always move. `H3` waits until both `S2` and `C2` are on foundations.
  - **Undo:** reverses a move together with the auto-plays it triggered, as one step.
  - **Stuck:** `hasLegalMoves()` is false for a jammed position built with `fromState`, and `state` becomes `'stuck'`.
  - **Win:** the state becomes `'won'` when all 52 cards are on foundations.
- [ ] **Step 2: Run** `npx vitest run src/xp/games/freecell`. Expected: FAIL.
- [ ] **Step 3: Implement.** Shuffle with `shuffle(createDeck(), mulberry32(number))` and deal round-robin. Undo is a stack of snapshots; cloning 52 cards per move is cheap.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Checkpoint commit** (ask first): `feat: FreeCell engine`.

### Task B2: FreeCell window

**Files:**
- Create: `src/xp/games/freecell/FreeCell.js`, `src/xp/games/freecell/FreeCell.test.js`, `src/xp/games/freecell/freecell.css`

**Interfaces:**
- Produces: `openFreeCell(ctx, { dealer = null, reducedMotion = false } = {}) → win`. `dealer` is a test hook, as in Solitaire.
- Layout: the 4 free cells sit top left and the 4 foundations top right, with the 8 cascades below.
- Title: `FreeCell Game #<n>`. Status bar: `Cards left: <n>`.
- Menus:
  - Game: New Game (F2), Select Game... (F3), Restart Game, Undo (Ctrl+Z), Statistics..., Options... (auto-play on or off), Exit
  - Help: About FreeCell
- Storage keys: `xpcomputer.freecell.stats` and `xpcomputer.freecell.options`.

- [ ] **Step 1: Write the failing tests**, using Solitaire's test harness (fake `ctx` and stubbed `elementFromPoint`):
  - The window renders 52 `.fc-card` elements, and the title includes the game number.
  - Dragging a card onto a valid cascade moves it and plays `cardPlace`. An invalid drop puts the card back.
  - Double-clicking a playable ace sends it to a foundation. Double-clicking a card with no foundation move sends it to a free cell.
  - F2 while a game is in progress records a loss in `xpcomputer.freecell.stats`.
  - Select Game with 11982 deals game 11982. A non-numeric entry shows an error dialog.
  - Winning records a win and asks "Play again?".
  - A second launch focuses the open window.
  - Closing the window removes the `keydown` listener.
- [ ] **Step 2: Implement.** Use `attachCardDrag` and the shared `cardEl`. Free cells and foundations are `[data-drop]` zones.
- [ ] **Step 3: Run** `npm test`. Expected: PASS.
- [ ] **Step 4: Checkpoint commit** (ask first): `feat: FreeCell window`.

### Task B3: Ship FreeCell

Run [How to ship a game](#how-to-ship-a-game-used-by-b3-c3-d4-and-e4) with these values:
- Catalog: `{ id: 'freecell', name: 'FreeCell', icon: 'freecell', exe: 'freecell.exe' }`.
- Icon: a fanned card next to an empty cell outline.
- Controls line: "**FreeCell:** drag cards or runs (the run size depends on free cells and empty columns); double-click sends a card home or to a free cell. F2 new game, F3 select a game number, Ctrl+Z undo."
- QA line: "FreeCell: supermove limit, free cells, safe auto-play, undo, select game #, no-moves dialog, statistics".

---

## Phase C: Spider Solitaire

### Task C1: Spider engine

**Files:**
- Create: `src/xp/games/spider/engine.js`, `src/xp/games/spider/engine.test.js`

**Interfaces:**
- Produces: `createGame({ suits: 1 | 2 | 4, random })` and `fromState({ suits, tableau, stock, completed, score, moves })`.
- The game object:
  - piles: `tableau[10]`, `stock` (whole deals, last row first) and `completed`, the number of finished runs (0–8)
  - status: `score`, `moves` and `state`, which is `'playing'` or `'won'`
  - moves: `movableFrom(col) → index`, the start of the top one-suit run; `moveStack(source, target) → record | null`
  - stock: `canDeal() → { ok, reason }` and `deal() → record | null`
  - help: `hints() → [{ source, target, kind }]`
  - other: `undo() → boolean`
- Records include `{ completedRun: suit | null, flipped }`.

- [ ] **Step 1: Write the failing tests.**
  - **Deal:** for each difficulty, 104 cards with unique ids and the right suit mix. Column lengths are `[6,6,6,6,5,5,5,5,5,5]` with only top cards face up, and the stock holds 50 cards.
  - **Moves:** a run of mixed suits can't move as a unit, but its one-suit tail can. Any rank-adjacent card accepts the run, whatever its suit. Anything can go onto an empty column.
  - **Dealing from the stock:** refused while a column is empty (`reason: 'empty-column'`) and when the stock is empty. A deal adds exactly one face-up card to each column and costs 1 point.
  - **Completing a run:** a full K→A one-suit run leaves for the foundation, adds 100, flips the card it uncovers and clears the undo history.
  - **Undo:** restores the board and the score from before the move.
  - **Hints:** a move that extends a one-suit run ranks above a move onto a different suit. An empty `hints()` result is possible.
  - **Win:** 8 completed runs set `state` to `'won'`.
- [ ] **Step 2: Implement** with `createDeck({ decks, suits })` from Task A1, where 1 suit is `{ decks: 8, suits: ['S'] }`, 2 suits is `{ decks: 4, suits: ['S', 'H'] }`, and 4 suits is `{ decks: 2 }`.
- [ ] **Step 3: Run** `npm test`. Expected: PASS.
- [ ] **Step 4: Checkpoint commit** (ask first): `feat: Spider Solitaire engine`.

### Task C2: Spider window

**Files:**
- Create: `src/xp/games/spider/Spider.js`, `src/xp/games/spider/Spider.test.js`, `src/xp/games/spider/spider.css`

**Interfaces:**
- Produces: `openSpider(ctx, { dealer = null, reducedMotion = false, random = Math.random } = {}) → win`.
- Layout: 10 columns. The stock sits bottom right as stacked backs, one per remaining deal. Completed runs sit bottom left, showing their kings.
- The face-up fan step is `clamp(floor((tableHeight − CARD_H − margin) / (faceUpInTallestColumn − 1)), 8, 18)` px. Face-down cards use a 5 px step.
- Status bar: `Score: <n>` and `Moves: <n>`.
- Menus:
  - Game: New Game (F2), Restart, Undo (Ctrl+Z), Deal (D), Show a Move (H), Difficulty... (1, 2 or 4 suits), Deck..., Statistics..., Exit
  - Help: About Spider Solitaire
- Storage keys: `xpcomputer.spider.options` (difficulty) and `xpcomputer.spider.stats.<suits>`.

- [ ] **Step 1: Write the failing tests:**
  - **Rendering:** 54 card elements, and every `data-id` is unique even though two cards are `S13`.
  - **Dealing:** clicking the stock deals and plays `cardFlip`. Clicking it with an empty column shows the explanatory dialog.
  - **Hints:** H highlights the first hint's source and target with the class `sp-hint`, and pressing H again moves to the next hint.
  - **Fan step:** in a tall column, the step stays at least 8 px. Stub `clientHeight` for this.
  - **Difficulty:** a change persists in storage and deals a new game.
  - **Win:** with `reducedMotion`, winning shows the dialog with no animation.
- [ ] **Step 2: Implement** with `attachCardDrag`. `pick` refuses cards above the movable one-suit run.
- [ ] **Step 3: Run** `npm test`. Expected: PASS.
- [ ] **Step 4: Checkpoint commit** (ask first): `feat: Spider Solitaire window`.

### Task C3: Ship Spider Solitaire

Run [How to ship a game](#how-to-ship-a-game-used-by-b3-c3-d4-and-e4) with these values:
- Catalog: `{ id: 'spider', name: 'Spider Solitaire', icon: 'spider', exe: 'spider.exe' }`.
- Icon: a simple eight-legged spider over a card corner, drawn in our own style.
- Controls line: "**Spider Solitaire:** drag one-suit runs; click the stock or press D to deal a row; H shows a move. F2 new game, Ctrl+Z undo. Choose 1, 2 or 4 suits under Game → Difficulty."
- QA line: "Spider: three difficulties, deal refused with an empty column, run completion +100, hints cycle, undo, win animation".

---

## Phase D: Reversi

### Task D1: Reversi engine

**Files:**
- Create: `src/xp/games/reversi/engine.js`, `src/xp/games/reversi/engine.test.js`

**Interfaces:**
- The board is an `Int8Array(64)`: 0 is empty, 1 is Black and −1 is White. The index is `row * 8 + col`.
- Board functions: `initialBoard()`, `legalMoves(board, player) → number[]`, `flipsFor(board, player, index) → number[]` and `applyMove(board, player, index) → { board, flips }`. `applyMove` returns a new board.
- `createGame({ human = 1 })` returns a game object:
  - fields: `board`, `turn`, `lastMove`, `state`, `winner` and `history`; `state` is `'playing'` or `'over'`
  - `play(index) → { flips, passed } | null`. `passed` is true when the next player has no move and the turn passes back.
  - `score() → { black, white }`
  - `undoPair() → boolean`, which takes back the human's move and the computer's reply

- [ ] **Step 1: Write the failing tests.**
  - **Opening:** Black has exactly 4 legal moves, and every one flips a single disc.
  - **Flipping:** flips run in all 8 directions; a line ending at the board edge or at an empty square flips nothing; a move that flips nothing is illegal.
  - **Passing:** a hand-built position where White has no move passes the turn back to Black.
  - **Game over:** a full board, or both players without a move, ends the game with the right winner. A draw gives `winner = 0`.
  - **Undo:** `undoPair` restores the board from two plies back.
- [ ] **Step 2: Implement** the move generator by walking each of the 8 directions from each empty square. No bitboards are needed at this size.
- [ ] **Step 3: Run** `npm test`. Expected: PASS.
- [ ] **Step 4: Checkpoint commit** (ask first): `feat: Reversi engine`.

### Task D2: Reversi AI

**Files:**
- Create: `src/xp/games/reversi/ai.js`, `src/xp/games/reversi/ai.test.js`

**Interfaces:**
- Produces: `LEVELS = { beginner: { depth: 1, randomness: 0.25 }, intermediate: { depth: 3 }, expert: { depth: 5, exactAt: 10 } }`.
- Produces: `chooseMove(board, player, { level, random, nodeBudget = 200000 }) → { index, nodes, depth }`.
- Produces: `evaluate(board, player)`, exported for tests.
- The search is negamax with alpha-beta and iterative deepening. Moves are ordered corners first and X-squares last. When the budget runs out mid-depth, the search returns the best move from the last completed depth.

- [ ] **Step 1: Write the failing tests.**
  - **Legality:** at every level, the move is always legal. Check this over 200 random midgame positions generated by seeded random play.
  - **Corners:** given a position where a corner is available and harmless, Intermediate and Expert both take it.
  - **Determinism:** with the same seed, the same position gives the same move at every level.
  - **Endgame:** Expert finds the move that wins a known position with 6 empty squares. Build the position by hand and pin the expected index.
  - **Budget:** `nodes` never exceeds `nodeBudget`, even with `nodeBudget: 500`.
  - **No moves:** a player with no legal move gets `index: -1`.
- [ ] **Step 2: Implement** with `WEIGHTS[64]`, a symmetric table: corners 100, X-squares −50, C-squares −20, edges 10, inner squares 1. The score is `weights + 5 × mobility difference + 25 × corner difference`. Terminal positions score `±(10000 + disc difference)`.
- [ ] **Step 3: Run** `npm test`. Expected: PASS. Note the Expert opening node count in the commit message for the browser timing check in Task F2.
- [ ] **Step 4: Checkpoint commit** (ask first): `feat: Reversi computer player`.

### Task D3: Reversi window

**Files:**
- Create: `src/xp/games/reversi/Reversi.js`, `src/xp/games/reversi/Reversi.test.js`, `src/xp/games/reversi/reversi.css`

**Interfaces:**
- Produces: `openReversi(ctx, { schedule = (fn, ms) => setTimeout(fn, ms), cancel = clearTimeout, random = Math.random } = {}) → win`.
- Layout: an 8×8 board of `<button>` cells. A side panel shows both disc counts, whose turn it is and the level.
- Discs are our own CSS art: a radial-gradient disc with a short flip animation, which is skipped under reduced motion.
- Legal-move dots are shown when the option is on. The last move is marked.
- Keyboard: arrow keys move focus between cells, and Enter or Space plays.
- The computer replies after 350 ms through `schedule`, while the board is locked and the status shows "Thinking…".
- Menus:
  - Game: New Game (F2), Undo (Ctrl+Z), Options... (play as Black or White, level, show legal moves), Statistics..., Exit
  - Help: About Reversi
- Storage keys: `xpcomputer.reversi.options` and `xpcomputer.reversi.stats`.

- [ ] **Step 1: Write the failing tests**, using an immediate `schedule`:
  - **Playing:** clicking a legal cell places a disc, flips the line and plays `disc`. The computer then replies. Clicking an illegal cell does nothing.
  - **Keyboard:** the arrow keys plus Enter play a move.
  - **Passing:** the status announces a pass.
  - **Game over:** a dialog shows the result and stats are recorded.
  - **Undo:** reverts the move pair.
  - **Play as White:** the computer opens the game.
  - **Closing mid-turn:** close the window while a computer turn is scheduled, with a manual `schedule` that captures callbacks. Running the captured callback afterwards neither throws nor plays a sound.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Run** `npm test`. Expected: PASS.
- [ ] **Step 4: Checkpoint commit** (ask first): `feat: Reversi window`.

### Task D4: Ship Reversi

Run [How to ship a game](#how-to-ship-a-game-used-by-b3-c3-d4-and-e4) with these values:
- Catalog: `{ id: 'reversi', name: 'Reversi', icon: 'reversi', exe: 'reversi.exe' }`.
- Icon: two black and two white discs on a green square.
- Sound: `disc`, a short low click, for example `[[220, 0, 0.05, 'triangle', 0.25]]`.
- Controls line: "**Reversi:** click a square (or use the arrow keys and Enter) to place a disc. Pick the computer's level and your colour under Game → Options. F2 new game, Ctrl+Z takes back your last move."
- QA line: "Reversi: three levels, passes, legal-move dots, undo pair, keyboard play, Expert responds in under a second".

---

## Phase E: Hearts

### Task E1: Hearts engine

**Files:**
- Create: `src/xp/games/hearts/engine.js`, `src/xp/games/hearts/engine.test.js`

**Interfaces:**
- Seats are numbered 0 = South (the player), 1 = West, 2 = North and 3 = East. Play goes in seat order.
- Produces: `passDirection(handNumber)`, which cycles through `'left'`, `'right'`, `'across'` and `'hold'`, and `passTarget(seat, direction)`.
- `createMatch({ random })` returns a match object:
  - fields: `hands[4]`, `scores[4]`, `handNumber`, `phase`, `trick`, `leader`, `turn`, `taken[4]`, `heartsBroken`, `firstTrick` and `winners`
  - `phase` is `'passing'`, `'playing'`, `'handOver'` or `'gameOver'`, and `trick` is a list of `{ seat, card }`
  - `pass(selections)` takes all four seats' passes at once and returns a boolean
  - `legalPlays(seat) → card[]` and `play(seat, cardId) → { trickDone, winner } | null`
  - `handPoints() → number[4]` and `endHand() → { points, moon }`
- Seeded hands come in through `fromState(...)` for tests.

- [ ] **Step 1: Write the failing tests.**
  - **Deal and passing:** 13 cards per hand, and the four passes go left, right, across, hold. Passes swap exactly three cards to the right seat. A hold hand skips the passing phase.
  - **Leading:** the holder of 2♣ leads the first trick, and `legalPlays` on that lead is only 2♣.
  - **Following suit:** a player must follow suit when they can. On the first trick, a void player can't play hearts or Q♠ unless their hand is nothing but those.
  - **Breaking hearts:** hearts can't be led until broken, unless the hand is only hearts. Hearts break when one is discarded.
  - **Winning a trick:** the highest card of the led suit wins, and the winner leads next.
  - **Scoring:** one point per heart and 13 for Q♠. Shooting the moon gives the other three 26 each.
  - **Ending:** the match ends at 100 or more, the lowest score wins, and a tie for lowest produces two winners.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Run** `npm test`. Expected: PASS.
- [ ] **Step 4: Checkpoint commit** (ask first): `feat: Hearts engine`.

### Task E2: Hearts AI

**Files:**
- Create: `src/xp/games/hearts/ai.js`, `src/xp/games/hearts/ai.test.js`

**Interfaces:**
- Produces: `choosePass(hand, direction) → cardId[3]`.
- Produces: `choosePlay(view, seat) → cardId`. `view` holds only what that seat can see: its own hand, the current trick, the cards played so far, `heartsBroken` and the running points per seat.

**Heuristics:**
- **Passing:**
  - Pass Q♠ unless the hand holds 4 or more other spades.
  - Pass A♠ and K♠ when not holding Q♠.
  - Then pass high hearts.
  - Then empty a club or diamond suit of two cards or fewer.
- **Leading:**
  - Lead the lowest card of the suit least likely to collect points.
  - Avoid leading spades while holding A♠ or K♠ and Q♠ is still out.
- **Following suit:**
  - Play the highest card that still loses the trick when the trick has points or Q♠ could land on it.
  - Play the highest card when last to play on a trick with no points.
- **When void:** discard Q♠, then the highest heart, then the highest card.
- **Blocking a moon:** if one opponent has taken every point so far and fewer than 4 tricks remain, try to win a trick with a heart in it.

- [ ] **Step 1: Write the failing tests.**
  - **Legal plays (property test):** across 500 seeded full hands with four AI seats, every play is in `legalPlays` and every hand finishes.
  - **Passing:** the AI passes Q♠ from `[Q♠, 3♠, 2♣, …]`.
  - **Discarding:** a void seat discards Q♠ when it can.
  - **Ducking:** following a heart lead with 2♥ and K♥ available while A♥ is winning plays K♥ (the highest card that still loses).
  - **Hidden information:** `choosePlay` never reads another seat's hand. Pass a `view` built with only that seat's cards and freeze it with `Object.freeze`.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Run** `npm test`. Expected: PASS.
- [ ] **Step 4: Checkpoint commit** (ask first): `feat: Hearts computer players`.

### Task E3: Hearts window

**Files:**
- Create: `src/xp/games/hearts/Hearts.js`, `src/xp/games/hearts/Hearts.test.js`, `src/xp/games/hearts/hearts.css`

**Interfaces:**
- Produces: `openHearts(ctx, { schedule, cancel, random, reducedMotion } = {}) → win`.
- **Table:**
  - The player's hand is fanned along the bottom and sorted by suit then rank.
  - Opponents' card backs sit West, North and East, with name and score labels.
  - The trick is shown in the centre.
- **Passing:** clicking cards selects three, and a button labelled "Pass Left", "Pass Right", "Pass Across" or "Start" confirms. Received cards are highlighted for a moment.
- **Playing:** only legal cards respond. An illegal click shows a short status-bar hint, such as "You must follow suit", in our own wording.
- **Keyboard:** Left and Right move the selection through the hand, and Enter plays or toggles a pass selection.
- **Score sheet:** a dialog after each hand lists every hand's points and the totals.
- **Menus:**
  - Game: New Game (F2), Score..., Deck..., Statistics..., Exit
  - Help: About Hearts
- Storage key: `xpcomputer.hearts.stats`.

- [ ] **Step 1: Write the failing tests**, using an immediate `schedule` and a seeded `random`:
  - **Passing:** the player selects 3 cards, Pass Left moves them to West, and play then starts with whoever holds 2♣.
  - **Illegal plays:** clicking an illegal card leaves the hand and trick unchanged and shows the hint.
  - **A full hand:** auto-playing the player's seat with the AI finishes the hand and shows the score sheet with the right totals.
  - **Ending:** a match ending at 100 records stats and offers a new game.
  - **Closing mid-turn:** close the window while a computer turn is pending, with a manual `schedule`. Running the captured callback afterwards neither throws nor plays a sound.
  - **Reduced motion:** the centre trick renders with no transition class.
- [ ] **Step 2: Implement.** Use the shared `cardEl` for faces and `getCardBack` for the opponents' backs.
- [ ] **Step 3: Run** `npm test`. Expected: PASS.
- [ ] **Step 4: Checkpoint commit** (ask first): `feat: Hearts window`.

### Task E4: Ship Hearts

Run [How to ship a game](#how-to-ship-a-game-used-by-b3-c3-d4-and-e4) with these values:
- Catalog: `{ id: 'hearts', name: 'Hearts', icon: 'hearts', exe: 'hearts.exe' }`.
- Icon: a red heart on a card with a small spade in the corner.
- Sound: `trick`, a soft two-note sweep played when a trick is collected.
- Controls line: "**Hearts:** pick three cards to pass, then click a card (or use ← → and Enter) to play. Avoid hearts and the queen of spades, or take them all. F2 new game."
- QA line: "Hearts: pass rotation and hold hand, first-trick rules, hearts breaking, moon scoring, score sheet, game end at 100, keyboard play".

---

## Phase F: Release pass

### Task F1: Docs and spec

**Files:**
- Modify: `README.md`, `docs/superpowers/specs/2026-09-07-xp-computer-portfolio-design.md`, `src/data/filesystem.js` (`todoText`)

- [ ] **Step 1: README.** Change the intro's "Minesweeper, Solitaire and Pinball" to "seven games". Update the Features bullet. Check the Run list has every new id, and that the `xp/games/` line in the tree lists the new folders and `shared/`.
- [ ] **Step 2: Spec.** Add §7.4 to §7.7, one short paragraph per game pointing at this plan's [Rules](#rules). Update the §14 phase list.
- [ ] **Step 3 (optional):** add `[ ] Beat the computer at Reversi on Expert` to `todo.txt`.
- [ ] **Step 4: Run** `npm test` and `npm run build`.
- [ ] **Step 5: Checkpoint commit** (ask first): `docs: document the new games`.

### Task F2: Browser QA

This check needs a real browser; jsdom doesn't load CSS.

- [ ] **Step 1:** Run `npm run dev` and open `?mode=flat` in Chromium (Playwright is preinstalled in cloud sessions).
- [ ] **Step 2: Start menu.** The All Programs → Games flyout shows 7 items without clipping. Moving diagonally from Games to Spider Solitaire doesn't close the menu.
- [ ] **Step 3: Each new game.** Open it, play to a win or a loss, and check the window has no scrollbars at its default size. Minimize and restore it, close it during a computer turn, and launch it twice to see the single-instance focus.
- [ ] **Step 4: Reversi timing.** Time Expert's first reply and a midgame reply. If either takes more than 250 ms of main-thread time, lower `nodeBudget` before considering a Web Worker.
- [ ] **Step 5: Room mode.** Play one game of each on the CRT, to confirm pointer mapping through the scaled layer.
- [ ] **Step 6:** Run every new line in `docs/qa-checklist.md` and tick it. Take a screenshot of Spider and of Hearts at `deviceScaleFactor: 2` if the README is to show them.
- [ ] **Step 7: Checkpoint commit** (ask first): `chore: QA pass for new games`.

---

## Decisions to confirm before starting

1. **Roster.** FreeCell, Spider Solitaire, Reversi and Hearts, in that order. Swapping in Checkers or Spades later only needs a catalog entry and a new phase.
2. **Start menu.** New games appear only under All Programs → Games, and the pinned left column stays at three games.
3. **Card backs.** One shared preference across Solitaire, Spider and Hearts (Task A4). The alternative is to keep Solitaire's preference separate and skip the migration.
4. **Opponent names.** Compass names (West, North, East) rather than invented characters.
