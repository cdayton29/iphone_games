/* ===========================================================
   PINBALL — talking to the engine.

   SpaceCadetPinball.js is the original game's code, compiled
   once and left alone. It exposes three functions, so the rest
   is read from (and in a few places written to) its memory.
   The addresses belong to that exact file: if you ever rebuild
   it, they have to be found again. `check()` fails loudly if
   they don't fit.

   Two things here are worth knowing:

   Time. The engine sleeps in a busy loop until each tick is
   due, which burns battery and holds up touches. While it runs
   we hand it a clock that jumps ahead, so it never waits, and
   we call it 120 times a second ourselves: the rate the 1995
   game ran at.

   High scores. The engine only saves them when it quits, which
   a web page never does, and asks for a name with a keyboard an
   iPhone doesn't have. So script.js keeps the scores. We copy
   them in for its "is this a high score?" fanfare, and hide
   them while the game ends so its own dialog stays away.
   =========================================================== */

const AT = { sounds: 5708672, music: 5708676, players: 5708684, scores: 5708800, shiftX: 5710660, shiftY: 5710664, picture: 5710696, info: 2480708, mission: 2482136, plunger: 2482184 };
export const STEP = 1000 / 120;
const real = performance.now.bind(performance);

const int = (a) => HEAP32[a >> 2], float = (a) => HEAPF32[a >> 2];
const text = (a) => { let s = ''; while (a && HEAPU8[a] && s.length < 200) s += String.fromCharCode(HEAPU8[a++]); return s; };

export class Engine {
  /** Loads and starts the game. Sound stays silent until wake(). */
  static load({ sound, music, progress }) {
    return new Promise((done, fail) => {
      const dir = '/libsdl/SpaceCadetPinball', ini = { Sounds: sound, Music: music, Players: 1, 'Updates Per Second': 120, 'Frames Per Second': 60, 'Compact Layout': 0, 'UI Scale': '1.000000' };
      window.Module = {
        canvas: document.getElementById('canvas'), noInitialRun: true, print() {}, printErr: (t) => console.info('[pinball]', t),
        preRun: [() => { FS.mkdir('/libsdl'); FS.mkdir(dir); FS.writeFile(dir + '/imgui_pb.ini', '[Pinball][Settings]\n' + Object.entries(ini).map(([k, v]) => `${k}=${v}\n`).join('') + '\n'); }],
        onAbort: (e) => fail(new Error(String(e?.message || e))),
        onRuntimeInitialized: () => setTimeout(() => { try { const e = new Engine(); e.start(); done(e); } catch (x) { fail(x); } }, 30),
      };
      // the engine must not see the page's focus, size or keys: it would pause, resize or swallow them
      for (const n of ['blur', 'focus', 'resize', 'beforeunload']) window.addEventListener(n, (e) => { if (e.target === window) e.stopImmediatePropagation(); }, true);
      const tag = document.createElement('script'); tag.src = 'SpaceCadetPinball.js'; tag.onerror = () => fail(new Error('The table didn’t download. Check your connection and try again.')); document.body.append(tag);
      let p = 0; const tick = setInterval(() => { p = Math.min(94, p + (96 - p) * .06); progress(p); }, 120), stop = () => clearInterval(tick); done = ((f) => (v) => { stop(); progress(100); f(v); })(done); fail = ((f) => (v) => { stop(); f(v); })(fail);
    });
  }

  start() {
    try { Module.callMain([]); } catch (e) { if (e !== 'unwind' && e?.name !== 'ExitStatus') throw e; }
    document.title = 'Pinball';      // the engine renames the page
    this.loop = Browser.mainLoop.func; Browser.mainLoop.pause(); this.clock = real(); this.held = new Set();
    this.audio = Module.SDL2?.audioContext; this.loud = false; this.audio?.addEventListener('statechange', () => { if (!this.loud && this.audio.state === 'running') this.audio.suspend(); }); this.audio?.suspend();
    this.step(); this.check();
  }

  check() { const t = this.table; if (!(t > 0) || int(t + 244) !== 365 || int(t + 324) !== 3 || int(AT.picture) <= 0 || int(this.plunger + 80) !== 100) throw new Error('The engine file has changed: the addresses in engine.js need updating.'); }

  /** One 1/120 s tick. */
  step() {
    performance.now = () => (this.clock += .25);
    try { this.loop(); } finally { performance.now = real; }
  }

  /** Sound on or off, all of it. iPhones only allow "on" from inside a touch. */
  wake(on) { this.loud = on; const a = this.audio; if (!a) return; if (on) { if (a.state !== 'running') a.resume().catch(() => {}); } else if (a.state === 'running') a.suspend(); }

  key(k, down) { if (down === this.held.has(k)) return; down ? this.held.add(k) : this.held.delete(k); Module._web_key(k, down ? 1 : 0); }
  release() { for (const k of [...this.held]) this.key(k, false); }
  newGame(players) { this.release(); HEAP32[AT.players >> 2] = players;
    const press = () => { Module._web_key(10, 1); Module._web_key(10, 0); this.step(); this.step(); };
    if (int(this.table + 92)) press();      // during a light show the first key only ends the show
    press();
  }
  /** The engine's own F5 and F6. */
  toggle(what, on) { if (!!int(AT[what]) === !!on) return; const code = what === 'sounds' ? 116 : 117; for (const n of ['keydown', 'keyup']) { const e = new Event(n, { bubbles: true, cancelable: true }); Object.assign(e, { key: 'F' + (code - 111), code: 'F' + (code - 111), keyCode: code, which: code, charCode: 0, repeat: false, location: 0, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, engine: true }); window.dispatchEvent(e); } }

  get plunger() { return int(AT.plunger + 4); }
  get table() { return int(this.plunger + 32); }
  get picture() { return int(AT.picture); }
  get shift() { return [int(AT.shiftX), int(AT.shiftY)]; }
  get info() { return this.message(AT.info); }
  get mission() { return this.message(AT.mission); }
  message(tag) { const m = int(int(tag + 4) + 72); return m ? text(int(m + 4)) : ''; }

  get ending() { return int(this.table + 96) !== 0; }
  get tilted() { return int(this.table + 364) !== 0; }
  get ball() { return 4 - int(this.table + 320); }
  get player() { return int(this.table + 220); }
  get score() { const t = this.table; return int(t + 84) + int(t + 88) * 1e9; }
  get scores() { const t = this.table, n = int(t + 216), me = this.player; return Array.from({ length: n }, (_, i) => i === me ? this.score : int(t + 104 + i * 28 + 4) + int(t + 104 + i * 28 + 8) * 1e9); }

  /** Is a ball at the plunger? 0 no, 1 dropping in or still bouncing, 2 at rest. */
  get waiting() {
    const t = this.table, list = int(t + 256), n = int(list + 12), balls = int(list), px = float(t + 280), py = float(t + 284);
    for (let i = 0; i < n; i++) { const b = int(balls + i * 4); if (HEAPU8[b + 5] && Math.abs(float(b + 44) - px) < .5 && float(b + 48) > py - .5 && Math.abs(float(b + 68)) < 14) return Math.abs(float(b + 68)) < .1 && float(b + 48) > py + 1.588 ? 2 : 1; }
    return 0;
  }

  /** Pull the plunger to exactly `power`, 0 to 1. Its own timer keeps redrawing the spring from this number. */
  pull(power) { const p = this.plunger; HEAP32[(p + 84) >> 2] = 0; HEAPF32[(p + 56) >> 2] = Math.max(1, Math.min(99.5, power * 100)); }
  /** A ball still bouncing would miss the kick. If it's nearly down, set it down. */
  seat() { const t = this.table, py = float(t + 284), list = int(t + 256), n = int(list + 12), balls = int(list); for (let i = 0; i < n; i++) { const b = int(balls + i * 4), y = float(b + 48); if (HEAPU8[b + 5] && Math.abs(float(b + 44) - float(t + 280)) < .5 && y > py + 1 && y < py + 3) { HEAPF32[(b + 48) >> 2] = py + 1.5895; HEAPF32[(b + 68) >> 2] = .03; HEAPF32[(b + 56) >> 2] = 0; HEAPF32[(b + 60) >> 2] = 1; HEAPF32[(b + 80 + 4) >> 2] = 1e9; HEAPF32[(b + 80 + 8) >> 2] = 1; return true; } } return false; }
  letGo() { this.key(2, false); HEAP32[(this.plunger + 84) >> 2] = 1; }

  setHighScores(list) { for (let i = 0; i < 5; i++) { const a = AT.scores + i * 36, s = list[i]; HEAPU8.fill(0, a, a + 32); HEAP32[(a + 32) >> 2] = s === undefined ? -999 : Math.min(s, 1e9); } }

  /** The dot-matrix lettering from the message boxes: { letter: { w, dots: [x, y, …] } } */
  font() {
    const f = int(int(AT.info + 4) + 68), out = { height: int(f + 4), gap: int(f) };
    for (let c = 32; c < 127; c++) { const b = int(f + 8 + c * 4); if (!b) continue; const px = int(b), w = int(b + 8), h = int(b + 12), stride = int(b + 16), dots = []; if (!px) continue; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = px + (y * stride + x) * 4, r = HEAPU8[a + 2], g = HEAPU8[a + 1], l = HEAPU8[a]; if (l + r + g > 90) dots.push(x, y, `rgb(${r},${g},${l})`); } out[String.fromCharCode(c)] = { w, dots }; }
    return out;
  }
}
