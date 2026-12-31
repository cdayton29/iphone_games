# Pinball

*3D Pinball Space Cadet*, the original table, set up for a phone. The game engine is the
open-source decompilation ([k4zmu2a/SpaceCadetPinball](https://github.com/k4zmu2a/SpaceCadetPinball),
web port by [alula](https://github.com/alula/SpaceCadetPinball)) compiled to WebAssembly, with
`PINBALL.DAT`, sounds and music embedded in `SpaceCadetPinball.js`.

## Controls
| Action | Touch | Keyboard |
|---|---|---|
| Flippers | touch and hold the left or right half of the screen | `Z` and `/`, or the arrow keys |
| Plunger | pull it down and let go; further is harder. Holding still works | hold `Space` |
| Nudge | the three arrows | `X`, `↑`, `.` |
| Pause | the button at the top right | `P` |

Held upright, the score panel's boxes move above the table. Sideways, you get the original screen, whole.

## Files
- `index.html`, `styles.css` – the page and its menus
- `script.js` – layout, touch, menus, high scores
- `engine.js` – runs the engine and reads its memory
- `screen.js` – draws the engine's picture at full resolution (WebGL 2)
- `SpaceCadetPinball.js` – the compiled engine with the game data embedded, unchanged
- `sw.js` – only removes the service worker older versions installed; the arcade's worker does the caching
- `build-source/emscripten-pwa.patch` – changes applied to alula/SpaceCadetPinball to build the engine

High scores and options are in `localStorage`, under `pinball.*`.

## Rebuilding the engine
```
git clone https://github.com/alula/SpaceCadetPinball && cd SpaceCadetPinball
git apply emscripten-pwa.patch
cp <your game files, minus pinball.exe> game_resources/
emcmake cmake .. -DCMAKE_BUILD_TYPE=Release && emmake make   # from a build/ dir
```
Two things to do afterwards:
- The memory addresses at the top of `engine.js` belong to the current build. A new build moves them,
  and the game will say so instead of starting until they're updated.
- Bump `BULK_NAME` in the arcade's `sw.js`, or phones will keep the old engine.
