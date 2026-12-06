# Manual QA checklist

Run before every release, in Chrome and Firefox at minimum (Edge and Safari when available).

## Boot and résumé

- [ ] Boot plays and can be skipped by clicking; startup chime after the first click
- [ ] Boot logo shows the rippling four-colour flag beside "Windows XP"; Start button flag matches; in room mode the CRT glows from the BIOS text onward
- [ ] Balloon tip appears once per boot and opens Internet Explorer
- [ ] Homepage shows every résumé section and no phone number
- [ ] The homepage banner shows no grey blocks: the visitor counter digits are character-sized
- [ ] PDF opens in the Adobe Reader window; Save a Copy downloads it; fallback shows when PDFs cannot embed
- [ ] `resume.json` (homepage) and `resume-main.pdf` agree on jobs/skills — re-run `npm run sync-resume` if Resume's CI has published a newer PDF

## Desktop shell

- [ ] Every desktop icon, Start menu item, All Programs entry and Run command does something sensible
- [ ] All Programs opens beside its button; moving straight or diagonally into it, or from Games diagonally to Minesweeper, never closes a menu; resting on another item closes it after about half a second
- [ ] Right-click desktop → Properties opens Display Properties; the wallpaper picker previews and persists across reload
- [ ] Right-click taskbar → Task Manager lists open windows, End Task closes them, Processes tab shows fake system processes
- [ ] Windows drag, resize, minimize, maximize, close; task buttons stay in sync
- [ ] Explorer: drives, folders, Back/Forward/Up, Views, task pane links, right-click Properties
- [ ] Notepad edit → close asks to save
- [ ] Turn Off, Restart, Stand By, Log Off all recover to a working desktop
- [ ] Mute persists across reload

## Modes

- [ ] `?mode=flat` letterboxes at any window size
- [ ] Phone width (or `?mode=phone`) shows the responsive résumé page, and its bottom bar opens the desktop
- [ ] `?mode=flat&open=resume` lands on Internet Explorer with the homepage open
- [ ] The room's "Skip the room — View résumé" link works and hides while the monitor is focused

## 3D room

- [ ] Room loads with neon bloom and no console errors; orbit limits hold
- [ ] Click PC → screen fills the viewport, desktop crisp and interactive only after arrival
- [ ] Escape leaves the screen unless a menu or dialog is open
- [ ] Turn Off darkens the CRT glow and returns the camera; clicking the PC boots again
- [ ] Resize while focused re-fits the screen; Low FX toggles and persists; hidden tab pauses rendering

## My Pictures

- [ ] My Pictures lists every project folder; each opens in Thumbnails view with images painted
- [ ] The task pane shows the project name, tagline, description and tech tags; clicking a photo shows its dimensions
- [ ] Double-clicking a photo opens the viewer; Previous, Next, arrow keys and the fit toggle all work; the buttons disable at each end
- [ ] "View as a slide show" advances on its own and stops at the last photo; clicking Next cancels it
- [ ] The MEGABOX video plays in the viewer and starts muted when the tray speaker is muted
- [ ] The desktop My Pictures icon, the Start menu entry and the homepage Projects link all reach the folder

## Games

- [ ] Minesweeper: three levels resize the window; win and loss paths; best-time prompt; sounds and mute
- [ ] Solitaire: draw one/three, valid and invalid drops, scoring and timer, undo, deck change, win cascade and dialog
- [ ] FreeCell: run-size limit message, free cells, safe auto-play, unlimited undo, Select Game number, no-moves dialog, statistics
- [ ] Spider Solitaire: three difficulties, deal refused with an empty column, run completion +100, hints cycle, undo, squeezed tall columns, win animation
- [ ] Reversi: three levels, passes announced, legal-move dots, undo takes back both moves, keyboard play, playing White, Expert answers in well under a second
- [ ] Chess: click, drag and keyboard moves; castling both ways; en passant; promotion picker (and backing out of it); check highlight; checkmate, stalemate and repetition dialogs; undo takes back both moves; playing Black turns the board; each level answers within about two seconds, also in room mode
- [ ] Hearts: pass left/right/across/hold rotation, 2♣ leads, illegal cards explained, hearts broken, trick pause, score sheet, moon shot, game end at 100 with ties, keyboard play
- [ ] Pinball: launch, flippers, bumpers, targets/bank, letters/extra ball, tilt, three-ball game over with high score, pause on minimize
- [ ] Pinball: a ball released anywhere on the playfield drains within 12 s (`table.trap.test.js`)
- [ ] Pinball: the clear gap between the flipper tips at rest is 1.5 to 2.5 ball diameters
- [ ] Pinball: both outlanes are at least 4 ball radii wide between the wall and the slingshot body
- [ ] Pinball: a wedged ball is shaken loose within 2.5 s and given up after three attempts

## Coverage so far

Automated passes (September 2026) walked this whole list in one Chromium-based engine only.
**Firefox, Safari, Edge and a real phone have not been tested.** Two things still need a human:

- Keyboard input in the Picture Viewer (arrow keys, Escape) with a real keyboard.
- Frame rate in room mode: DevTools → Performance, record about 10 s while orbiting.

The unit tests run in jsdom, which never loads the stylesheets. A rule like
`.xp-window { display: flex }` beats the browser's `[hidden] { display: none }`, so an element can be
`hidden` in a test and still visible on screen. Any class that code toggles with `.hidden` needs a
matching `[hidden] { display: none; }` rule, and the check has to be done in a real browser.
