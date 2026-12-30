# Arcade

An offline-first PWA arcade for an iPhone home screen. Swipe along a 3D row of cabinets, one for each game, and tap one to play. Pure HTML, CSS and vanilla JS — no build step, no dependencies, no network needed once it's installed.

## Files

```
index.html          hub shell + iOS standalone meta tags
styles.css          hub styling (day / night)
hub.js              reads games.json, walks you along the hall, runs the stage
hall.js             draws the hall, in WebGL
models.js           builds the cabinet, the toppers and the room
light.js            how light falls on them, traced ahead of time from models.js
saves.js            reads each game's own save, for "Game in progress" and best scores
art/                three pictures of each game, for its cabinet's screen
games.json          the registry — the only file you edit to add a game
manifest.json       PWA manifest
sw.js               service worker; caches the hub AND every game in games.json
icons/              app icons (180 / 192 / 512 / maskable / favicon)
games/
  solitaire/  index.html  script.js  engine.js  worker.js  styles.css  sw.js  icons/
  sudoku/     index.html  script.js  engine.js  styles.css  sw.js  icons/
  8ball/      index.html  script.js  engine.js  graphics.js  worker.js  styles.css  sw.js  icons/
  Tetris/     index.html  game.js  engine.js  graphics.js  style.css  sw.js          (Cascade)
  chess/      index.html  script.js  engine.js  openings.js  puzzles.js  graphics.js  worker.js  styles.css  sw.js  icons/
  crumple/    index.html  script.js  engine.js  tricks.js  rooms.js  light.js  light/  graphics.js  styles.css  sw.js  icons/
```

## Deploying

**Keep the folders intact.** This is the one thing that goes wrong. Uploading files one at a time flattens `games/solitaire/index.html` into a bare `index.html`, and since several games share filenames, they overwrite each other. Always move the whole tree at once:

- **git:** `git add -A && git commit -m "deploy" && git push`
- **GitHub website:** Add file → Upload files, then drag the `games` and `icons` **folders** in as folders. The uploader preserves structure when you drag a directory; it can't when you pick files individually.
- **Netlify:** drag the unzipped `mini-arcade` folder onto the deploy area.

On GitHub Pages: Settings → Pages → Deploy from a branch → `main` / `(root)`. Your site lands at `https://<user>.github.io/<repo>/`.

**Locally**, service workers need HTTP, so `file://` won't do:

```bash
python3 -m http.server 8000
```

**On the iPhone:** open the URL in Safari → Share → Add to Home Screen. Launch from the icon and the address bar is gone. Leave it on the shelf for a few seconds the first time so the service worker can finish caching, then it plays with no signal at all.

## Adding a game

**1. Make the folder.** Anything self-contained works:

```
games/minesweeper/
  index.html      ← the entry point
  script.js       ← cached automatically by folder convention
  icon.png        ← 256×256 works well, and is optional
```

A single self-contained `index.html` with the CSS and JS inline is also fine — `script.js` is a convention the service worker looks for, not a requirement.

**2. Add one entry to `games.json`:**

```json
{
  "id": "minesweeper",
  "title": "Minesweeper",
  "subtitle": "Ten mines, no guessing",
  "icon": "games/minesweeper/icon.png",
  "path": "games/minesweeper/",
  "accent": "#7C9CFF",
  "glyph": "◆"
}
```

Only `id`, `title` and `path` are required. The rest:

| key | what it does |
| --- | --- |
| `icon` | image for the strip and the list. If the file is missing, `glyph` stands in |
| `screen` | what plays on the cabinet's screen: one 3:4 picture, or several side by side in one file, which it cycles through (`art/` has examples, 384 × 512 each). Defaults to `icon` |
| `cabinet` | how the machine looks, see below. Defaults to navy with trim in `accent` and a star on top |
| `glyph` | a character shown when there is no icon, tinted with `accent`. Defaults to the first letter of `title` |
| `subtitle` | one line under the title |
| `accent` | the main colour of its cabinet |
| `entry` | if your entry file isn't `index.html` |
| `assets` | extra files to cache: `["games/minesweeper/sprites.png"]` |

The registry can also be a bare `[ … ]` array instead of `{ "games": [ … ] }`; both are accepted.

A `cabinet` can set any of these; leave out what you don't need:

```json
"cabinet": {
  "topper": "star",
  "body": "#1B2138", "trim": "#7C9CFF", "second": "#F2E8D0",
  "sign": ["#2A3154", "#12162A"], "ink": "#FFF3D8", "edge": "#7C9CFF",
  "font": "Futura, sans-serif", "weight": 800, "style": "italic"
}
```

`body`, `trim` and `second` paint the machine. `sign` is the lit sign's top and bottom colour, with the title in `ink`, outlined in `edge`. `topper` is what stands on it: `cards`, `grid`, `blocks`, `eight`, `king`, `tetro`, `bin`, `bumper` or `star`. New toppers go in `TOPPERS` in `models.js`.

If the game saves a score, a line in `saves.js` will show it in the hall. That's optional.

**3. Bump the cache** in `sw.js`:

```js
const CACHE_NAME = 'arcade-v5';   // was arcade-v4
```

This is the step that makes iOS fetch the new files. Skip it and the phone will happily serve the old bundle forever. On the next launch the hub shows a "New version downloaded" pill; tapping Reload swaps it in — never mid-game.

`hub.js` and `hall.js` never have to change. The hub reads `games.json` at launch and the service worker re-reads it at install, so those three steps are the whole process.

### What a game gets for free

- **Return to menu** — the floating Menu button lives in the hub, over the iframe, so it works no matter what the game does. A game can also ask to exit: `parent.postMessage({ type: 'arcade:exit' }, '*')`.
- **Theme** — the hub passes `?theme=dark` or `?theme=light` on the URL, and posts `{ type: 'theme', theme }` when it changes.
- **Deep links** — `.../#sudoku` opens straight into that game.
- **A clean teardown** — the iframe is destroyed on exit, so timers, audio and memory go with it.

Keep the top-left ~120px of your game's UI clear; that's where the Menu button sits.

## When something doesn't load

The stage tells you which file it went looking for and why. Common causes:

- **The folder structure got flattened on upload.** By far the most likely. Check that `games/<name>/index.html` really exists at that path in the repo, not nested inside some other directory.
- **A game opens to a blank screen.** Its `index.html` loaded but `script.js` didn't — the script is missing from the folder.
- **A card shows a letter instead of an icon.** `icon.png` isn't there. Harmless; set a `glyph` if you like the look, or fix the path.
- **Case mismatch.** GitHub Pages and Netlify are case-sensitive: `Solitaire/` ≠ `solitaire/`.
- **Changes aren't showing up.** You didn't bump `CACHE_NAME`, so the service worker is still serving the old copy.

Paths in `games.json` resolve against `hub.js`'s own folder, not the page URL, so both `/arcade` and `/arcade/` work, as do project subpaths.

## The bigger games

**Solitaire** — Klondike, draw one or three. Every deal is solved before it's dealt, so it can always be won. Tap a card to send it to its best spot, or drag it. Undo is unlimited, Hint follows a line that actually wins (and says so when none is left), and Finish plays out a solved table. There's a daily deal, stats for each mode, four tables, four-colour suits and a left/right stock.

It also installs by itself: open `.../games/solitaire/` in Safari → Share → Add to Home Screen. On its own it uses its own `sw.js`, which refreshes in the background and needs no version bump; inside the arcade, the arcade's worker caches it.

| file | what it does |
| --- | --- |
| `engine.js` | the rules and the solver, with no DOM |
| `worker.js` | runs the solver in the background |
| `script.js` | the table, touch, sound, stats and sheets |

**Sudoku** — puzzles are made on the device and graded by the hardest technique they need, not by clue count, so a level means what it says and nothing ever needs a guess. Hint gives a nudge first, then shows the reasoning on the board, then offers to make the move. Notes can be filled in for you and tidy themselves; drag across cells to note several at once, or lock a number and tap it in. Progress, undo and stats are saved, and there's a daily puzzle. `engine.js` holds the generator and the teacher; `script.js` is the board. Like Solitaire, it installs by itself, from `.../games/sudoku/`.

**Break** (`games/8ball/`) — eight-ball pool against the computer at three levels, against a friend, or alone, clearing the table in the fewest shots. Tap a ball to aim at it, drag to swing the cue, use the ruler for fine aim, set the power, then press Strike. Follow, draw and side spin all work. The eight has to be called. A rack is saved after every shot, even one still rolling. It installs by itself from `.../games/8ball/`.

| file | what it does |
| --- | --- |
| `engine.js` | physics, rules and the computer player, with no DOM |
| `graphics.js` | paints the table and cue, and lights the balls with WebGL |
| `worker.js` | lets the computer think in the background |
| `script.js` | touch, turns, sound, stats and sheets |

**Cascade** (`games/Tetris/`) — falling blocks in glass, in front of a waterfall that changes as the level rises. Four ways to play: Marathon, Sprint (40 lines against the clock), Two minutes, and Avalanche, where loose blocks fall after a clear and can set off more. Drag to move, tap to turn, flick down to drop, flick up to hold, or use the buttons. Hold, four pieces ahead, a landing outline, T-spins, combos and back-to-back bonuses are all in. A game is saved when you leave it. It installs by itself from `.../games/Tetris/`.

| file | what it does |
| --- | --- |
| `engine.js` | the rules, scoring and timing, with no DOM |
| `graphics.js` | the waterfall, glass and splinters, in WebGL |
| `game.js` | touch, sound, saving and sheets |

**Chess** (`games/chess/`) — a 3D set on a table, or the same men seen flat from above, in walnut, marble, club or brass. Play the computer at eight levels, a friend across the phone, or 144 mate puzzles. Tap or drag to move. There are hints, take-backs, clocks and opening names, and after a game you can go over it: every move is judged, with a graph of how it swung and what would have been better. A game is saved after every move. It installs by itself from `.../games/chess/`.

| file | what it does |
| --- | --- |
| `engine.js` | the rules and the computer player, with no DOM |
| `openings.js` | opening names and the moves it knows by heart |
| `puzzles.js` | the mate puzzles |
| `graphics.js` | turns the pieces, builds the board and lights them, in WebGL |
| `worker.js` | lets the computer think in the background |
| `script.js` | touch, turns, clocks, the coach, sound and sheets |

**Crumple** (`games/crumple/`) — paper toss. Flick a paper ball into the bin while a fan blows it sideways: the arrow and number say which way and how hard, so aim into it. Four places (an office, a classroom, a rooftop at night and the last train), each with somebody in it who has opinions. Play for a streak, for 60 seconds, or work through 24 trick shots off walls, onto shelves and into bins that move. Coffee cups, banana skins and paper planes unlock as you go, and each flies differently. The game learns how hard you usually flick. It installs by itself from `.../games/crumple/`.

| file | what it does |
| --- | --- |
| `engine.js` | flight, wind, the rim, the floor and the furniture, with no DOM |
| `tricks.js` | the trick shots |
| `rooms.js` | builds the rooms, the people and the things you throw |
| `light/`, `light.js` | the light in each room, traced ahead of time from `rooms.js`. Moving the furniture means tracing it again |
| `graphics.js` | draws it all, in WebGL |
| `script.js` | the flick, the fan, scores, sound and sheets |
