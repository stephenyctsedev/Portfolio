# Stephen Tse — Interactive Résumé

A portfolio you walk into. A three.js cyberpunk bedroom holds an old CRT PC running a
hand-built Windows XP look-alike: Internet Explorer opens the résumé, My Pictures holds the
projects, and the Start menu has eight games, from Minesweeper to Chess.

**Live:** https://stephenyctsedev.github.io/Portfolio/

![The 3D bedroom, camera pulled back before clicking the PC](docs/screenshots/room-overview.png)

| Internet Explorer showing the résumé | Solitaire |
|---|---|
| ![Focused on the CRT, Internet Explorer open showing the résumé homepage](docs/screenshots/desktop-ie.png) | ![Solitaire in play](docs/screenshots/game.png) |

## Features

- **3D room.** Orbit the bedroom, then click the PC to sit down at it. The desktop on the
  monitor is live DOM, not a texture.
- **XP desktop.** Windows drag, resize, minimize and maximize. There's a taskbar, a Start menu
  with All Programs, a Run box, right-click menus, Task Manager, Display Properties and the
  four power options.
- **Résumé.** The Internet Explorer homepage and the downloadable PDF in an Adobe Reader
  window both come from the same Resume repo commit.
- **Projects.** My Pictures has one folder per project, with an Explorer task pane, a picture
  viewer, a slideshow and video.
- **Games.** Minesweeper, Solitaire, FreeCell, Spider Solitaire, Reversi, Hearts, Chess and
  Pinball, each with sounds and statistics or best scores saved in the browser. The card games
  share one card back, and Reversi, Hearts and Chess have computer opponents that run in the page.
- **Works everywhere.** Phones get a readable résumé page, and browsers without WebGL2 get the
  desktop full screen.

## Quick start

Requires Node.js and npm.

```bash
npm install
```

```bash
npm run dev
```

The dev server runs at http://localhost:5173/Portfolio/. Add `-- --open` to open a browser.

```bash
npm test
```

```bash
npm run build
```

## Display modes

The site picks a mode from the browser. Override it with a query string:

| URL | What you get |
|---|---|
| *(none)* | The 3D room on desktop browsers with WebGL2 |
| `?mode=room` | Force the 3D room |
| `?mode=flat` | Only the XP desktop, scaled to fit the window |
| `?mode=phone` | The résumé as a responsive page (the default under 700 px wide) |
| `?mode=flat&open=resume` | Skip the room and the boot, and open the résumé in Internet Explorer. Good for recruiters. |

Touch devices and windows under 900 px wide get `flat` automatically. If the room fails to
start, the site falls back to `flat`.

## Controls

**Desktop**
- Click selects an icon; double-click or Enter opens it. Alt+F4 closes the focused window and
  Escape closes dialogs and menus. Arrow keys move through menu items.
- Right-click the desktop for Arrange Icons, Refresh and Properties (wallpaper picker).
  Right-click the taskbar for Task Manager.
- Start → Run accepts `iexplore`, `winmine`, `sol`, `freecell`, `spider`, `reversi`, `hearts`, `chess`, `pinball`, `notepad`, `explorer`,
  `sysprops`, `help`, `controlpanel`, `taskmgr`, `display`.
- The tray speaker toggles sound (remembered).

**3D room**
- Drag to orbit and use the wheel to zoom. Click the PC to sit down. Escape or "Back to room"
  stands you up again.
- "Low FX" (bottom right) turns off bloom and caps the resolution for slower machines.
- "Skip the room — View résumé →" (top left) goes to `?mode=flat&open=resume`.

**Games**
- **Minesweeper:** left-click reveals; right-click flags, then marks `?`; middle-click or
  Shift+click chords; F2 starts a new game.
- **Solitaire:** drag runs of cards; double-click sends a card to its foundation; click the
  stock to draw. F2 deals, Ctrl+Z undoes one move.
- **FreeCell:** drag cards or runs between columns; how many cards a run can hold depends on
  your free cells and empty columns. Double-click sends a card home or to a free cell, and safe
  cards go home on their own (Game → Auto Play). F2 deals a new game, F3 picks a game number,
  Ctrl+Z undoes.
- **Spider Solitaire:** drag runs of one suit; a full King-to-Ace run of one suit leaves the
  table for 100 points. Click the stock or press D to deal a row, H shows a move, F2 starts a new
  game and Ctrl+Z undoes. Game → Difficulty picks one, two or four suits.
- **Reversi:** click a square, or use the arrow keys and Enter, to place a disc. Game → Options
  sets your colour, the computer's level and the legal-move dots. F2 starts a new game and
  Ctrl+Z takes back your last move.
- **Hearts:** click three cards and Pass, then click a card (or use ← → and Enter) to play it.
  Cards you can't play are dimmed, and the status bar says why. F2 starts a new game; Game →
  Score Sheet shows every hand so far.
- **Chess:** click a piece and then a square, or drag it; the arrow keys and Enter work too, and
  Escape drops the selection. A pawn reaching the last rank asks what to become. Game → Options
  sets your colour, the computer's level and the legal-move dots. F2 starts a new game and Ctrl+Z
  takes back your last move.
- **Pinball:** Z and / flip; hold Space to launch; X and . nudge (three quick nudges tilt).
  F2 starts a new game, F3 pauses.
- **Picture viewer:** ← and → move between photos, Escape closes, and the toolbar switches
  between best fit and actual size.

## Updating content

### Résumé

The résumé lives in the sibling `Resume` repo. Never edit `src/data/resume.json` by hand.

1. Change the Resume repo and wait for its CI to publish `resume-<branch>.pdf` to its
   `preview` branch.
2. Sync:

   ```bash
   npm run sync-resume
   ```

   ```bash
   npm run sync-resume -- --branch bmo-job --display-name "Stephen Tse"
   ```

3. Commit `src/data/resume.json` and `public/resume/resume-main.pdf` together.

Options: `--repo <path>` points at the Resume checkout. It defaults to `../Resume`, which is
wrong from a git worktree. `--include-phone` puts the phone number on the homepage. The
downloadable PDF always has it, because it is the real document sent to employers.

When a job's company line is `<company> \textbullet\ \href{url}{label}`, the homepage shows that
link next to the company.

### Projects

`src/data/portfolio.json` and `public/portfolio/` are the source of truth. Edit the JSON
directly to change a title, description or folder name.

- `"job"` links a project to a job. Give it the start of that job's company line in
  `resume.json`. Explorer then shows "Built at work", and the job lists the project on the
  homepage. The link survives a résumé sync.
- `"sourceUrl"` adds a "View source on GitHub" shortcut to the folder.

`npm run sync-portfolio [-- --repo ../GBC_Portfolio]` is the original importer from the old
`GBC_Portfolio` site. It re-optimizes every photo and **overwrites hand edits**. It never runs
ffmpeg; when a video is missing it prints the command to run.

### Hosted demo

`public/demos/internal-app/` is a static build of the warehouse & group-buy apps from
[`internal-app-demo`](https://github.com/stephenyctsedev/internal-app-demo), served at
`/Portfolio/demos/internal-app/`. It runs on sample data in the visitor's browser. To refresh
it, run `npm run build:demo` in that repo and copy its `docs/` folder over this one, leaving out
`.nojekyll`.

## Deployment

Pushing to `main` runs the tests, builds and deploys to GitHub Pages through
`.github/workflows/deploy.yml`. In the repository settings, Pages → Source must be "GitHub
Actions".

## Analytics

Google Analytics 4 loads in production builds only, so `npm run dev` and the tests never send
anything. Note that `npm run preview` is a production build and does report. The Measurement
ID is in `src/analytics.js`. No personal data or free text is sent, so there is no cookie
banner.

| Event | Parameters | When |
|---|---|---|
| `site_mode` | `mode`: `room`, `flat` or `phone` | Once per page load |
| `app_open` | `app_id`, `path?`, `slug?` | An app launches or Explorer opens a folder. `error`, `run` and `external` are helpers, not real apps. |
| `external_link` | `host` (`mailto` for email links) | An outbound link is opened |
| `skip_room` | — | The room's skip link is clicked |
| `open_desktop` | — | The phone page's "Open the Windows XP desktop" link is clicked |

To break reports down by parameter, register each one in GA4 under Admin → Custom definitions
→ Create custom dimension, with scope Event: `app_id`, `path`, `slug`, `host` and `mode`.
Registration isn't retroactive. To check that events arrive, use Reports → Realtime.

## How it works

- **One DOM, two presentations.** `src/room/Computer.js` wraps the real desktop element in a
  three.js `CSS3DObject` on the monitor. When the camera arrives, `src/room/index.js` moves
  that element into a flat, scaled layer so clicks hit-test normally. It moves it back when you
  stand up. The desktop never reloads.
- **Pure game logic.** Rules live in modules with no DOM access and no timers: each game's
  `engine.js`, Solitaire's `scoring.js`, the Reversi, Hearts and Chess players in `ai.js`,
  Pinball's `physics.js` and `table.js`. Randomness and computer-turn timing are passed in, which
  keeps their unit tests fast and deterministic.
- **One games catalog.** `src/xp/games/catalog.js` lists every game once. The Start menu, Run
  box, `C:\WINDOWS\system32` and the lazy loaders are all built from it.
- **No framework.** The only runtime dependencies are `three` and `xp.css`. Pinball draws to a
  `<canvas>`; everything else builds DOM nodes directly.
- **Lazy 3D.** three.js is in a separate chunk that loads only when room mode mounts. Flat and
  phone visitors never download it, and each game is its own chunk.

```
src/
  main.js, modes.js     mode detection and startup
  phone.js              responsive résumé page for phones
  room/                 three.js bedroom, camera rig, CSS3D monitor
  xp/                   window manager, taskbar, Start menu, boot, sounds
  xp/apps/              Internet Explorer, Explorer, Notepad, Adobe Reader, Task Manager, …
  xp/games/             catalog.js; shared/ (deck, card art, drag, stats); minesweeper/,
                        solitaire/, freecell/, spider/, reversi/, hearts/, chess/, pinball/
  data/                 resume.json, portfolio.json, virtual file system
scripts/                sync-resume, sync-portfolio
docs/                   QA checklist, Lighthouse reports, design specs and plans
```

## Quality

- **Tests:** Vitest with jsdom (`npm test`). jsdom doesn't load CSS, so visual bugs need a real
  browser. See the note at the end of the QA checklist.
- **Manual QA:** [`docs/qa-checklist.md`](docs/qa-checklist.md). Run it before each release.
  Firefox, Safari, Edge and real phones haven't been tested yet.
- **Lighthouse** (desktop preset, September 2026). The full reports are in
  [`docs/lighthouse/`](docs/lighthouse/).

  | Mode | Performance | Accessibility | Best Practices |
  |---|---|---|---|
  | `?mode=flat` | 100 | 100 | 96 |
  | Room, hardware WebGL | 99 | 94 | 96 |
  | Room, software rendering | 59 | 94 | 96 |

  Room mode's accessibility score loses points for `target-size`, because the desktop icons are
  tiny in the establishing shot. Without a GPU, Total Blocking Time is what drags the room's
  performance score down; Low FX is meant for those machines. Best Practices lost points for a
  missing favicon, which has been added since. These runs have not been repeated since then.

## Licensing

The code is MIT licensed. The site uses three.js (MIT) and XP.css (MIT).

No Microsoft files are included. The four-colour boot flag is an original SVG generated from a
wave formula. Every icon, wallpaper and boot screen was drawn in this repo, and every sound is
synthesized with WebAudio. XP.css bundles a "Pixelated MS Sans Serif" webfont, an original
recreation rather than Microsoft's font file.
