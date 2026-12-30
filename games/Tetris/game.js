/* ===========================================================
   CASCADE — touch, timing, sound and screens.
   engine.js has the rules; graphics.js draws.
   =========================================================== */

(function () {
  'use strict';

  const E = window.Engine, { Scene, FALLS } = window.Graphics;
  const { COLS, ROWS, HID, SHAPE, MODES } = E;
  const SEEN = ROWS - HID;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const embedded = window.parent !== window;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ----------------------------------------------------------
     1. Storage
     ---------------------------------------------------------- */

  const KEYS = { game: 'cascade.save', opts: 'cascade.options', best: 'cascade.bests', old: 'cascade.best.v1' };
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
  const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* full or blocked: play on */ } };
  const forget = (key) => { try { localStorage.removeItem(key); } catch { /* fine */ } };

  const opts = Object.assign({ pad: true, ghost: true, speed: 'normal', music: true, sound: true, level: 1, taught: false }, read(KEYS.opts));
  const keep = () => write(KEYS.opts, opts);
  const bests = Object.assign({ marathon: 0, sprint: 0, ultra: 0, chain: 0 }, read(KEYS.best));
  bests.marathon = Math.max(bests.marathon, Number(read(KEYS.old)) || 0);   // the first version's best score

  let st = null;           // the game, see engine.js
  let phase = 'home';      // home, count, play, pause, over
  const save = () => { if (st && !st.over) write(KEYS.game, { ...st, ev: [] }); };

  const num = (n) => Math.floor(n).toLocaleString('en-US');
  const clock = (ms, fine) => { const s = ms / 1000, m = Math.floor(s / 60); return m + ':' + (fine ? (s % 60).toFixed(2).padStart(5, '0') : String(Math.floor(s % 60)).padStart(2, '0')); };

  /* ----------------------------------------------------------
     2. Layout. The page lays out boxes; the canvas draws into them.
     ---------------------------------------------------------- */

  const scene = new Scene($('scene'));
  const well = { x: 0, y: 0, w: 0, h: 0, cell: 0 };
  let holdBox = null, nextBoxes = [], panels = [], quality = 3;

  function layout() {
    const W = window.innerWidth, H = window.innerHeight;
    if (!W || !H) return;
    scene.resize(W, H, Math.min(quality, window.devicePixelRatio || 1));
    const wide = matchMedia('(orientation: landscape) and (max-height: 560px)').matches;
    const stage = $('stage'), s = stage.getBoundingClientRect();
    const cell = Math.floor(Math.min(wide ? 99 : (s.width - 10) / COLS, (s.height - 10) / SEEN, 42) * 2) / 2;
    const b = $('board').style;
    b.width = cell * COLS + 'px'; b.height = cell * SEEN + 'px';
    root.style.setProperty('--bw', cell * COLS + 'px'); root.style.setProperty('--bh', cell * SEEN + 'px');
    const r = $('board').getBoundingClientRect(), a = $('app').getBoundingClientRect();
    Object.assign(well, { x: Math.round(r.left), y: Math.round(r.top), w: r.width, h: r.height, cell });
    root.style.setProperty('--bx', r.left - a.left + 'px'); root.style.setProperty('--by', r.top - a.top + 'px');
    const box = (el, top) => { const q = el.getBoundingClientRect(); return { x: q.left, y: q.top + top, w: q.width, h: q.height - top }; };
    panels = [box($('hold'), 0), box($('next'), 0)];
    holdBox = box($('hold'), 20);
    nextBoxes = [...$('next').querySelectorAll('i')].map((el) => box(el, 0)).filter((b) => b.h > 8);
  }

  /* ----------------------------------------------------------
     3. Drawing
     ---------------------------------------------------------- */

  const view = { px: 0, py: 0, piece: null, nudge: 0, vel: 0, shake: 0, danger: 0, shown: 0, flashes: [], falls: [], broke: new Set(), dark: 0, time: 0 };

  /** Add the four corner bits, so a square of glass has no hole in the middle. */
  function corners(m, at, x, y) {
    if ((m & 3) === 3 && at(x, y - 1) & 2 && at(x + 1, y) & 1) m |= 16;
    if ((m & 6) === 6 && at(x, y + 1) & 2 && at(x + 1, y) & 4) m |= 32;
    if ((m & 12) === 12 && at(x, y + 1) & 8 && at(x - 1, y) & 4) m |= 64;
    if ((m & 9) === 9 && at(x, y - 1) & 8 && at(x - 1, y) & 1) m |= 128;
    return m;
  }
  const FORM = SHAPE.map((rots) => rots && rots.map((cells) => { const at = (x, y) => { const c = cells.find((q) => q[0] === x && q[1] === y); return c ? c[2] : 0; }; return cells.map(([x, y, m]) => [x, y, corners(m, at, x, y)]); }));

  function mini(t, box, alpha, big) {
    if (!t || !box) return;
    const cells = FORM[t][0], xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), cw = Math.max(...xs) - x0 + 1, ch = Math.max(...ys) - y0 + 1;
    const s = Math.min((box.w - 10) / 4, box.h / 2.5, 22) * (big || 1);
    const ox = box.x + (box.w - cw * s) / 2, oy = box.y + (box.h - ch * s) / 2;
    for (const [x, y, m] of cells) scene.cell(ox + (x - x0) * s, oy + (y - y0) * s, s, t, m, alpha);
  }

  function paint(dt, now) {
    const { cell: s, x: X, y: Y0 } = well;
    let top = ROWS;
    for (let y = 0; y < ROWS && top === ROWS; y++) if (st.board[y].some(Boolean)) top = y;
    const risk = phase !== 'over' && top < HID + 4 ? clamp((HID + 5 - top) / 5, 0, 1) * (0.72 + 0.28 * Math.sin(now / 220)) : 0;
    view.danger += (risk - view.danger) * Math.min(1, dt * 5);
    // The board gives a little when something lands on it.
    view.vel += (-view.nudge * 420 - view.vel * 26) * dt; view.nudge += view.vel * dt;
    view.shake = Math.max(0, view.shake - dt * 3);
    const Y = Y0 + view.nudge + (calm.matches ? 0 : Math.sin(now / 17) * view.shake * 4);
    scene.begin({ level: st.level, dt, dim: 0.82, danger: view.danger, well: { ...well, y: Y }, time: view.time });

    const p = st.piece;
    if (p) {
      if (p !== view.piece) { view.piece = p; view.px = p.x; view.py = p.y; }
      const k = 1 - Math.exp(-dt * 38);
      view.px += (p.x - view.px) * k; view.py = p.y - view.py > 3 ? p.y : view.py + (p.y - view.py) * k;
    }

    // Light thrown on the back wall, under everything else.
    for (let y = HID; y < ROWS; y++) for (let x = 0; x < COLS; x++) { const c = st.board[y][x]; if (c) scene.glow(X + (x + 0.5) * s, Y + (y - HID + 0.5) * s, s * 1.5, c & 7, 0.10); }
    if (p) for (const [cx, cy] of FORM[p.t][p.r]) scene.glow(X + (view.px + cx + 0.5) * s, Y + (view.py + cy - HID + 0.5) * s, s * 2.1, p.t, 0.17);

    for (let i = view.falls.length - 1; i >= 0; i--) { const f = view.falls[i]; f.t += dt * 1000; if (f.t >= f.ms) view.falls.splice(i, 1); }
    for (let i = view.flashes.length - 1; i >= 0; i--) { const f = view.flashes[i]; f.t += dt; if (f.t > f.life) view.flashes.splice(i, 1); }
    const lift = new Map(), lit = new Map();
    for (const f of view.falls) { const u = f.t / f.ms, left = 1 - u * u; for (const [x, y, d] of f.cells) lift.set(y * COLS + x, d * left); }
    for (const f of view.flashes) if (f.cells) { const v = 1 - f.t / f.life; for (const [x, y] of f.cells) lit.set(y * COLS + x, v * v * 0.75); }

    const at = (x, y) => (st.board[y] && st.board[y][x] || 0) >> 3;
    const c = st.clear, q = c ? c.t / c.ms : 0;
    if (phase === 'over') view.dark += dt * 26;
    for (let y = 0; y < ROWS; y++) {
      const going = c && c.rows.includes(y);
      for (let x = 0; x < COLS; x++) {
        const v = st.board[y][x];
        if (!v) continue;
        const k = v & 7, sy = Y + (y - HID - (lift.get(y * COLS + x) || 0)) * s;
        if (sy < Y - s * 1.2) continue;
        let flash = lit.get(y * COLS + x) || 0, alpha = 1;
        if (going) {   // light runs out from the middle, and the glass breaks behind it
          const u = clamp(q * 1.75 - Math.abs(x - 4.5) / 4.5 * 0.7, 0, 1);
          flash = Math.min(1, u * 2.2);
          if (u > 0.55) {
            alpha = 0;
            const id = y * COLS + x;
            if (!view.broke.has(id)) { view.broke.add(id); scene.burst(X + x * s, sy, s, k, calm.matches ? 1 : c.rows.length > 3 ? 7 : 5, c.rows.length > 3 ? 1.25 : 1); }
          }
        }
        if (phase === 'over' && st.over === 'top') flash = -clamp(view.dark - (y - HID), 0, 1);
        if (alpha) scene.cell(X + x * s, sy, s, k, corners(v >> 3, at, x, y), sy < Y - 1 ? 0.55 : 1, flash);
      }
    }
    if (!c) view.broke.clear();

    if (p) {
      const g = E.ghost(st);
      if (opts.ghost && g > p.y) for (const [cx, cy, m] of FORM[p.t][p.r]) if (g + cy >= HID) scene.cell(X + (p.x + cx) * s, Y + (g + cy - HID) * s, s, p.t, m, 0.75, 0, true);
      const pulse = p.lock > 60 ? 0.16 * (p.lock / E.LOCK) : 0;
      for (const [cx, cy, m] of FORM[p.t][p.r]) { const y = Y + (view.py + cy - HID) * s; scene.cell(X + (view.px + cx) * s, y, s, p.t, m, y < Y - s * 0.5 ? 0.6 : 1, pulse); }
    }
    for (const f of view.flashes) if (f.trail) { const v = 1 - f.t / f.life; for (const [x, a, b] of f.trail) scene.trail(X + x * s, Y + Math.max(0, a - HID) * s, Y + (b - HID) * s, s, f.k, v * 0.5); }

    panels.forEach((b) => scene.panel(b));
    mini(st.hold, holdBox, st.held ? 0.35 : 1);
    nextBoxes.forEach((b, i) => mini(st.queue[i], b, 1 - i * 0.08, i ? 0.86 : 1));
    scene.fly(dt);
    scene.end();
  }

  /* ---------- the first screen: the name in glass, and pieces drifting down the falls ---------- */

  const LETTERS = { C: '111 100 100 100 111', A: '111 101 111 101 101', S: '111 100 111 001 111', D: '1110 1011 1001 1011 1110', E: '111 100 110 100 111' };
  const SPAN = 28;                         // the whole name, in cells
  const NAME = [...'CASCADE'].map((ch, i) => {
    const rows = LETTERS[ch].split(' '), on = (x, y) => !!rows[y] && rows[y][x] === '1', cells = [];
    const mask = (x, y) => (on(x, y) ? on(x, y - 1) | on(x + 1, y) << 1 | on(x, y + 1) << 2 | on(x - 1, y) << 3 : 0);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 4; x++) if (on(x, y)) cells.push([x, y, corners(mask(x, y), mask, x, y)]);
    return { k: [1, 6, 4, 2, 7, 5, 3][i], at: i * 4 + (i > 5 ? 1 : 0), cells };
  });
  const DRIFT = Array.from({ length: 11 }, (_, i) => ({ t: 1 + (i * 3) % 7, r: i % 4, x: (i * 0.37 + 0.05) % 1, at: (i * 0.618) % 1, far: i % 3 }));
  let homeAt = 0;

  function paintHome(dt, now) {
    const W = scene.w, H = scene.h, wide = W > H && H < 561, age = (now - homeAt) / 1000;
    scene.begin({ level: 1 + Math.floor(view.time / 14) % FALLS, dt, dim: 1, danger: 0, well: null, time: view.time });
    const area = wide ? W * 0.48 : W, u0 = Math.min((area - 28) / SPAN, 24), x0 = (area - u0 * SPAN) / 2;
    const y0 = wide ? H * 0.42 : Math.max(76, H * 0.17);
    for (const d of DRIFT) {
      const s = [15, 24, 38][d.far] * Math.min(1.5, Math.max(1, Math.min(W, H) / 390)), span = H + s * 8;
      const y = ((d.at * span + view.time * [16, 27, 44][d.far]) % span) - s * 4, x = d.x * (W + s) - s * 2;
      const near = x < area ? clamp(1.35 - Math.abs(y + s * 1.5 - y0 - u0 * 2.5) / (u0 * 2.5 + s * 3), 0, 1) : 0;      // pieces thin out behind the name
      for (const [cx, cy, m] of FORM[d.t][d.r]) scene.cell(x + cx * s, y + cy * s, s, d.t, m, [0.2, 0.3, 0.42][d.far] * (1 - near * 0.85));
    }
    const s = u0;
    NAME.forEach((l, i) => {
      const u = calm.matches ? 1 : clamp((age - i * 0.07) / 0.55, 0, 1), fall = (1 - u) ** 2 * (y0 + s * 6);
      for (const [cx, cy] of l.cells) scene.glow(x0 + (l.at + cx + 0.5) * s, y0 - fall + (cy + 0.5) * s, s * 2.4, l.k, 0.10 * u);
      const sweep = clamp(1 - Math.abs(age - 1 - i * 0.07) / 0.16, 0, 1) * 0.6;
      for (const [cx, cy, m] of l.cells) scene.cell(x0 + (l.at + cx) * s, y0 - fall + cy * s, s, l.k, m, 1, sweep);
    });
    scene.fly(dt);
    scene.end();
  }

  /* ----------------------------------------------------------
     4. The clock
     ---------------------------------------------------------- */

  const RATE = { calm: [210, 62], normal: [150, 36], fast: [105, 16] };   // wait before repeating, then each step
  const held = { dir: 0, t: 0, soft: false };
  let last = 0, owed = 0, slow = 0, frames = 0, countAt = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 0, 0.1);
    last = now;
    if (document.hidden) return;
    // On a phone that can't keep up, draw fewer pixels rather than fewer frames.
    if (phase === 'play' && dt < 0.1) { slow += dt; if (++frames === 90) { if (slow / 90 > 0.022 && quality > 1.5) { quality = quality > 2 ? 2 : 1.5; layout(); } slow = frames = 0; } }

    if (phase === 'home') { view.time += calm.matches ? 0 : dt; paintHome(dt, now); return; }
    if (phase === 'pause') return;           // nothing moves, so nothing is drawn
    if (!calm.matches) view.time += dt * (1 + st.level * 0.05);

    if (phase === 'count') {
      const n = 3 - Math.floor((now - countAt) / 600);
      if (n < 1) { $('count').hidden = true; phase = 'play'; owed = 0; } else if ($('count').textContent !== String(n)) { $('count').textContent = n; sound.tick(); }
    }
    if (phase === 'play') {
      owed += dt * 1000;
      while (owed >= E.STEP && phase === 'play') {
        owed -= E.STEP;
        if (held.dir) {
          const [wait, each] = RATE[opts.speed] || RATE.normal;
          held.t += E.STEP;
          while (held.t >= wait) { held.t -= each; if (!E.move(st, held.dir)) { held.t = Math.min(held.t, wait); break; } }
        }
        E.step(st, held.soft);
        news();
      }
      music.play();
      hud();
    }
    if (phase !== 'home') paint(dt, now);
  }

  /** Turn what the engine did into light and sound. */
  function news() {
    for (const e of st.ev.splice(0)) {
      if (e.k === 'move') sound.move();
      else if (e.k === 'turn') sound.turn();
      else if (e.k === 'hold') sound.hold();
      else if (e.k === 'spawn') swipe.fresh = true;
      else if (e.k === 'drop') {
        const cols = new Map();
        for (const [x, y] of SHAPE[e.t][e.r]) { const top = cols.get(e.x + x); if (top === undefined || y < top) cols.set(e.x + x, y); }
        if (e.d > 1) view.flashes.push({ t: 0, life: 0.26, k: e.t, trail: [...cols].map(([x, y]) => [x, e.y - e.d + y, e.y + y]) });
        view.vel += calm.matches ? 0 : Math.min(150, 50 + e.d * 7);
        sound.drop();
      } else if (e.k === 'lock') {
        view.flashes.push({ t: 0, life: 0.24, cells: e.cells });
        sound.lock();
        save();
      } else if (e.k === 'award') {
        const big = [];
        if (e.chain > 1) big.push(`Chain ×${e.chain}`);
        else if (e.n > 1 || e.s) big.push(e.name);
        const more = [];
        if (e.again) more.push('Back to back');
        if (e.combo > 0 && e.chain < 2) more.push(`Combo ×${e.combo + 1}`);
        if (e.empty) more.push('Clean board');
        more.push('+' + num(e.pts));
        call(big[0] || '', more.join('\n'));
        if (e.n >= 4 || e.empty) { scene.pulse = 1; view.shake = 1; }
        if (e.n) sound.clear(e.n, e.chain + Math.max(0, e.combo)); else sound.turn();
      } else if (e.k === 'fall') { view.falls.push({ cells: e.cells, ms: e.ms, t: 0 }); if (st.mode === 'chain') setTimeout(() => { if (phase === 'play') sound.lock(); }, e.ms); } else if (e.k === 'level') { scene.pulse = 1; sound.level(); setTimeout(() => { if (phase === 'play') call(`Level ${e.level}`, ''); }, 650); } else if (e.k === 'over') finish();
    }
  }

  let shownMode = '';
  const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  function hud() {
    const { mode } = st;
    view.shown += (st.score - view.shown) * 0.22;
    if (st.score - view.shown < 1) view.shown = st.score;
    const best = bests[mode];
    put($('main'), mode === 'sprint' ? clock(st.time, true) : num(view.shown + 0.5));
    put($('sub'), best ? `Best ${mode === 'sprint' ? clock(best, true) : num(Math.max(best, st.score))}` : MODES[mode].name);
    if (shownMode !== mode) {
      shownMode = mode;
      $('facts').textContent = '';
      for (const name of mode === 'sprint' ? ['To go'] : mode === 'ultra' ? ['Time', 'Lines'] : ['Level', 'Lines']) { const d = document.createElement('div'), t = document.createElement('dt'); t.textContent = name; d.append(t, document.createElement('dd')); $('facts').append(d); }
    }
    const f = $('facts').querySelectorAll('dd');
    if (mode === 'sprint') put(f[0], String(Math.max(0, MODES.sprint.lines - st.lines)));
    else { put(f[0], mode === 'ultra' ? clock(Math.ceil((MODES.ultra.time - st.time) / 1000) * 1000) : String(st.level)); put(f[1], String(st.lines)); }
  }

  function call(big, small) {
    const el = $('call');
    el.firstElementChild.textContent = big; el.lastElementChild.textContent = small;
    el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
  }

  /* ----------------------------------------------------------
     5. Coming and going
     ---------------------------------------------------------- */

  function enter() {
    $('home').hidden = true;
    root.dataset.playing = '';
    Object.assign(view, { piece: null, nudge: 0, vel: 0, shake: 0, danger: 0, shown: st.score, dark: 0 });
    view.flashes.length = view.falls.length = 0;
    view.broke.clear();
    shownMode = '';
    $('call').classList.remove('go');
    letGo();
    hud();        // the text decides how big the boxes are, so it goes in first
    layout();
    $('tip').hidden = opts.taught;
    count();
  }
  function begin(mode) {
    st = E.newGame(mode, mode === 'marathon' ? opts.level : 1);
    st.ev.length = 0;
    enter();
    save();
  }
  function count() { phase = 'count'; countAt = performance.now(); $('count').textContent = ''; $('count').hidden = false; }

  function pause() {
    if (phase !== 'play' && phase !== 'count') return;
    phase = 'pause';
    letGo();
    save();
    $('count').hidden = true;
    sheet('pause');
  }
  function sheet(kind) {
    $('in-game').hidden = kind !== 'pause';
    $('t-pause').textContent = kind === 'pause' ? 'Paused' : 'Options';
    $('d-pause').showModal();
  }
  $('d-pause').addEventListener('close', () => { if (phase === 'pause') count(); });

  function home() {
    phase = 'home';
    st = null;
    letGo();
    delete root.dataset.playing;
    homeAt = performance.now();
    const g = E.revive(read(KEYS.game));
    $('h-resume').hidden = !g;
    if (g) $('h-resume').lastElementChild.textContent = `${MODES[g.mode].name}, ${g.mode === 'sprint' ? clock(g.time) : num(g.score)}`;
    const text = { marathon: 'Faster every ten lines', sprint: '40 lines, fast', ultra: 'Score all you can', chain: 'Colours fuse, loose blocks fall and chain' };
    document.querySelectorAll('[data-mode]').forEach((b) => {
      const m = b.dataset.mode, v = bests[m];
      b.lastElementChild.textContent = v ? `Best ${m === 'sprint' ? clock(v, true) : num(v)}` : text[m];
    });
    levelText();
    $('home').hidden = false;
    $('home').scrollTop = 0;
  }

  function finish() {
    phase = 'over';
    letGo();
    forget(KEYS.game);
    const game = st, { mode } = st, done = st.over === 'done', timed = mode === 'sprint';
    const before = bests[mode], value = timed ? st.time : st.score;
    const record = timed ? done && (!before || value < before) : value > before;
    if (record) { bests[mode] = value; write(KEYS.best, bests); }
    view.dark = 0;
    if (done) { sound.win(); scene.pulse = 1; } else sound.over();
    hud();
    $('t-over').textContent = done ? (timed ? 'Forty lines' : 'Time') : 'Stacked out';
    $('o-score').textContent = timed && done ? clock(value, true) : num(st.score);
    $('o-note').textContent = record ? (before ? `New best. The old one was ${timed ? clock(before, true) : num(before)}.` : 'Your first best to beat.') : timed && !done ? `${MODES.sprint.lines - st.lines} lines short.` : `Your best is ${timed ? clock(before, true) : num(before)}.`;
    const list = [['Lines', st.lines], timed ? ['Pieces a second', (st.pieces / Math.max(1, st.time / 1000)).toFixed(1)] : ['Level', st.level], ['Four at once', st.quads], mode === 'chain' ? ['Longest chain', st.bestChain] : ['T-spins', st.spins], ['Best combo', st.bestCombo + 1 > 1 ? '×' + (st.bestCombo + 1) : '–'], ['Time', clock(st.time)]];
    $('o-list').textContent = '';
    for (const [k, v] of list) { const d = document.createElement('div'), a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; d.append(a, b); $('o-list').append(d); }
    setTimeout(() => { if (phase === 'over' && st === game) $('d-over').showModal(); }, done ? 700 : 1250);
  }
  let again = false;
  $('o-again').addEventListener('click', () => { again = true; $('d-over').close(); });
  $('d-over').addEventListener('close', () => { if (phase !== 'over') return; const { mode } = st; if (again) { again = false; begin(mode); } else home(); });

  document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) { d.close(); return; }
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();   // a tap on the backdrop lands on the dialog itself
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close();
  }));

  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => begin(b.dataset.mode)));
  $('h-resume').addEventListener('click', () => { const g = E.revive(read(KEYS.game)); if (g) { st = g; enter(); } else { forget(KEYS.game); home(); } });
  $('h-how').addEventListener('click', () => $('d-how').showModal());
  $('h-opts').addEventListener('click', () => sheet('options'));
  $('b-pause').addEventListener('click', pause);
  $('p-again').addEventListener('click', () => { const { mode } = st; phase = 'home'; $('d-pause').close(); begin(mode); });
  $('p-home').addEventListener('click', () => { phase = 'home'; $('d-pause').close(); home(); });

  function levelText() {
    $('level').querySelector('output').textContent = `Level ${opts.level}`;
    $('lv-less').disabled = opts.level <= 1; $('lv-more').disabled = opts.level >= 15;
  }
  const setLevel = (d) => { opts.level = clamp(opts.level + d, 1, 15); keep(); levelText(); sound.tick(); };
  $('lv-less').addEventListener('click', () => setLevel(-1));
  $('lv-more').addEventListener('click', () => setLevel(1));

  const apply = () => { root.toggleAttribute('data-nopad', !opts.pad); music.set(); };
  document.querySelectorAll('[data-opt]').forEach((el) => {
    el.checked = opts[el.dataset.opt];
    el.addEventListener('change', () => { opts[el.dataset.opt] = el.checked; keep(); apply(); if (st) { layout(); paint(0, performance.now()); } });
  });
  const speeds = [...$('o-speed').children], showSpeed = () => speeds.forEach((b) => b.setAttribute('aria-checked', b.dataset.v === opts.speed));
  speeds.forEach((b) => b.addEventListener('click', () => { opts.speed = b.dataset.v; keep(); showSpeed(); sound.tick(); }));
  showSpeed();

  /* ----------------------------------------------------------
     6. Hands
     ---------------------------------------------------------- */

  function act(name) {
    if (name === 'left' || name === 'right') { held.dir = name === 'left' ? -1 : 1; held.t = 0; if (phase === 'play') E.move(st, held.dir); } else if (name === 'soft') { held.soft = true; if (phase === 'play') E.down(st); } else if (phase !== 'play') return;
    else if (name === 'cw') E.rotate(st, 1);
    else if (name === 'ccw') E.rotate(st, -1);
    else if (name === 'drop') E.drop(st);
    else if (name === 'hold') E.hold(st);
    if (phase === 'play') news();
  }
  function release(name) {
    if ((name === 'left' && held.dir < 0) || (name === 'right' && held.dir > 0)) held.dir = 0;
    if (name === 'soft') held.soft = false;
  }
  function letGo() { held.dir = 0; held.soft = false; fingers.clear(); swipe.id = null; document.querySelectorAll('#pad .on').forEach((b) => b.classList.remove('on')); }

  // Buttons. A thumb may slide from one to the next.
  const fingers = new Map();
  const press = (id, b) => { fingers.set(id, b); b.classList.add('on'); act(b.dataset.act); };
  const lift = (id) => { const b = fingers.get(id); if (b) { b.classList.remove('on'); release(b.dataset.act); fingers.delete(id); } };
  const pad = $('pad');
  pad.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    e.preventDefault();
    if (b.hasPointerCapture && b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId);
    press(e.pointerId, b);
  });
  addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    const el = document.elementFromPoint(e.clientX, e.clientY), b = el && el.closest('#pad button');
    if (!b || b === was) return;
    if (!['left', 'right', 'soft'].includes(b.dataset.act)) return;   // sliding never turns or drops by accident
    lift(e.pointerId); press(e.pointerId, b);
  });
  addEventListener('pointerup', (e) => lift(e.pointerId));
  addEventListener('pointercancel', (e) => lift(e.pointerId));
  pad.addEventListener('click', (e) => { if (e.detail === 0) { const b = e.target.closest('button'); if (b) { act(b.dataset.act); release(b.dataset.act); } } });   // screen readers

  // Swipes, anywhere on the board or beside it.
  const swipe = { id: null, x: 0, y: 0, x0: 0, y0: 0, t0: 0, way: '', fresh: false, track: [] };
  const stage = $('stage');
  stage.addEventListener('pointerdown', (e) => {
    if (swipe.id !== null || (phase !== 'play' && phase !== 'count')) return;
    e.preventDefault();
    stage.setPointerCapture(e.pointerId);
    Object.assign(swipe, { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, way: '', fresh: false, track: [[e.timeStamp, e.clientX, e.clientY]] });
  });
  const pace = (now) => {   // recent speed, in px per ms
    const t = swipe.track, b = t[t.length - 1];
    if (now - b[0] > 80) return [0, 0];                       // it stopped before lifting
    const a = t.find((p) => b[0] - p[0] < 90) || t[0], d = Math.max(8, b[0] - a[0]);
    return [(b[1] - a[1]) / d, (b[2] - a[2]) / d];
  };
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== swipe.id) return;
    swipe.track.push([e.timeStamp, e.clientX, e.clientY]);
    if (swipe.track.length > 12) swipe.track.shift();
    const dx = e.clientX - swipe.x0, dy = e.clientY - swipe.y0;
    if (!swipe.way && Math.hypot(dx, dy) > 9) { swipe.way = Math.abs(dx) > Math.abs(dy) * 0.9 ? 'x' : 'y'; if (swipe.way === 'x') swipe.x = swipe.x0 + Math.sign(dx) * 4; swipe.y = e.clientY; }
    if (phase !== 'play') { swipe.x = e.clientX; return; }
    const unit = Math.max(16, well.cell * 0.92);
    if (swipe.way === 'x') {
      while (Math.abs(e.clientX - swipe.x) >= unit) { const s = Math.sign(e.clientX - swipe.x); swipe.x += s * unit; E.move(st, s); }
      // Turning the drag downwards starts lowering without lifting the finger.
      if (e.clientY - swipe.y > unit * 1.8 && Math.abs(pace(e.timeStamp)[1]) > Math.abs(pace(e.timeStamp)[0]) * 2) { swipe.way = 'y'; swipe.y = e.clientY; }
    } else if (swipe.way === 'y') {
      if (swipe.fresh) return;                       // the piece it was lowering has landed; leave the next one alone
      if (pace(e.timeStamp)[1] > 0.75) return;                  // quick enough to be a flick: wait for the finger to lift
      while (e.clientY - swipe.y >= unit * 0.8) { swipe.y += unit * 0.8; E.down(st); }
      if (e.clientY < swipe.y) swipe.y = e.clientY;
      if (Math.abs(e.clientX - swipe.x) > unit * 1.6 && Math.abs(pace(e.timeStamp)[0]) > Math.abs(pace(e.timeStamp)[1]) * 2) { swipe.way = 'x'; swipe.x = e.clientX; swipe.y = e.clientY; }
    }
    news();
  });
  function endSwipe(e) {
    if (e.pointerId !== swipe.id) return;
    swipe.id = null;
    if (e.type === 'pointercancel' || phase !== 'play') return;
    const [vx, vy] = pace(e.timeStamp), dy = e.clientY - swipe.y0;
    if (!swipe.way) { if (e.timeStamp - swipe.t0 < 350) E.rotate(st, 1); } else if (!swipe.fresh && vy > 0.55 && vy > Math.abs(vx) * 1.3 && dy > 24) E.drop(st);
    else if (!swipe.fresh && vy < -0.45 && -vy > Math.abs(vx) * 1.3 && dy < -24) E.hold(st);
    if (!opts.taught && st.pieces > 1) { opts.taught = true; keep(); $('tip').hidden = true; }
    news();
  }
  stage.addEventListener('pointerup', endSwipe);
  stage.addEventListener('pointercancel', endSwipe);
  $('hold').addEventListener('pointerdown', (e) => { e.preventDefault(); act('hold'); });
  $('hold').addEventListener('click', (e) => { if (e.detail === 0) act('hold'); });

  const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'soft', KeyS: 'soft', Space: 'drop', ArrowUp: 'cw', KeyX: 'cw', KeyW: 'cw', KeyZ: 'ccw', ControlLeft: 'ccw', KeyC: 'hold', ShiftLeft: 'hold', KeyP: 'pause', Escape: 'pause' };
  addEventListener('keydown', (e) => {
    const a = KEYMAP[e.code];
    if (!a || phase === 'home' || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    if (e.repeat) return;
    wake();
    if (a === 'pause') pause(); else act(a);
  });
  addEventListener('keyup', (e) => { const a = KEYMAP[e.code]; if (a) release(a); });

  /* ----------------------------------------------------------
     7. Sound, made on the spot so there are no files to cache
     ---------------------------------------------------------- */

  let audio = null, out = null, hiss = null;
  function wake() {
    if (!opts.sound && !opts.music) return;
    if (!audio) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      // Mix with whatever the player is listening to, and obey the mute switch.
      try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* older iOS */ }
      audio = new Ctx();
      out = audio.createDynamicsCompressor(); out.connect(audio.destination);
      hiss = audio.createBuffer(1, audio.sampleRate / 2, audio.sampleRate);
      const d = hiss.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      music.set();
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
  }
  const ready = () => audio && audio.state === 'running';
  function tone(f, len, vol, { to = f, type = 'sine', at = 0, bus = out, soft = 0.004 } = {}) {
    const t = Math.max(audio.currentTime, at || audio.currentTime), o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + soft); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(bus); o.start(t); o.stop(t + len + 0.02);
  }
  function noise(f, q, len, vol, at = 0, bus = out) {
    const t = Math.max(audio.currentTime, at || audio.currentTime), s = audio.createBufferSource(), b = audio.createBiquadFilter(), g = audio.createGain();
    s.buffer = hiss; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(b).connect(g).connect(bus); s.start(t, Math.random() * 0.2, len + 0.05);
  }
  const note = (n) => 220 * 2 ** (n / 12);
  const PENTA = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27, 29];
  const glass = (n, vol, at) => { tone(note(n), 0.7, vol, { at }); tone(note(n) * 2.76, 0.28, vol * 0.4, { at }); tone(note(n) * 5.4, 0.12, vol * 0.2, { at }); };
  const fx = (f) => (...a) => { if (ready() && opts.sound) f(...a); };
  const sound = {
    tick: fx(() => tone(900, 0.05, 0.06)),
    move: fx(() => tone(520, 0.03, 0.035, { type: 'triangle' })),
    turn: fx(() => { tone(700, 0.05, 0.05, { to: 860, type: 'triangle' }); }),
    hold: fx(() => { tone(note(7), 0.09, 0.07); tone(note(12), 0.12, 0.07, { at: audio.currentTime + 0.05 }); }),
    lock: fx(() => { tone(190, 0.09, 0.14, { to: 110 }); noise(2600, 2, 0.04, 0.09); }),
    drop: fx(() => { tone(120, 0.16, 0.32, { to: 52 }); noise(900, 0.8, 0.09, 0.2); }),
    clear: fx((n, up) => { const b = Math.min(5, up); for (let i = 0; i <= n; i++) glass(12 + PENTA[Math.min(PENTA.length - 1, b + i)], 0.12, audio.currentTime + i * 0.055); noise(6500, 0.7, 0.35, 0.16, audio.currentTime + 0.08); noise(3600, 1.2, 0.2, 0.1, audio.currentTime + 0.16); if (n > 3) tone(110, 0.7, 0.3, { to: 55 }); }),
    level: fx(() => [0, 7, 12, 19].forEach((n, i) => glass(12 + n, 0.09, audio.currentTime + 0.35 + i * 0.08))),
    win: fx(() => [0, 3, 7, 12, 15, 19, 24].forEach((n, i) => glass(12 + n, 0.1, audio.currentTime + i * 0.09))),
    over: fx(() => [12, 10, 7, 3, 0].forEach((n, i) => glass(n, 0.12, audio.currentTime + i * 0.17))),
  };

  // Slow chords over a plucked figure that never repeats quite the same way; it quickens with the level.
  const CHORDS = [[-12, [0, 3, 7, 10, 14]], [-16, [-4, 0, 3, 7, 12]], [-9, [-2, 3, 7, 10, 15]], [-14, [-2, 2, 5, 10, 14]]];
  const music = {
    bus: null, next: 0, beat: 0,
    set() {
      if (!audio) return;
      if (!this.bus) { this.bus = audio.createGain(); this.tone = audio.createBiquadFilter(); this.tone.type = 'lowpass'; this.bus.connect(this.tone).connect(out); this.bus.gain.value = 0; }
      this.bus.gain.setTargetAtTime(opts.music ? 0.5 : 0, audio.currentTime, 0.2);
    },
    play() {
      if (!ready() || !opts.music || !this.bus) return;
      const step = 60 / Math.min(150, 84 + st.level * 3.2) / 4;
      if (this.next < audio.currentTime) this.next = audio.currentTime + 0.05;
      this.tone.frequency.setTargetAtTime(1500 + st.level * 150 - view.danger * 900, audio.currentTime, 0.4);
      while (this.next < audio.currentTime + 0.18) {
        const t = this.next, b = this.beat, [bass, chord] = CHORDS[Math.floor(b / 32) % 4], i = b % 16;
        const bus = this.bus;
        if (b % 32 === 0) for (const n of chord.slice(0, 4)) tone(note(n), step * 30, 0.035, { at: t, bus, type: 'triangle', soft: step * 6 });
        if (i === 0 || i === 6 || i === 10) tone(note(bass), step * 5, 0.2, { at: t, bus, soft: 0.02 });
        if ([0, 2, 3, 5, 6, 8, 10, 11, 13, 14].includes(i) && Math.random() < 0.82) tone(note(chord[(b * 3 + (Math.random() < 0.25 ? 1 : 0)) % 5] + 12), step * 3.2, 0.075, { at: t, bus, type: 'triangle' });
        if (st.level > 4 && i % 4 === 2) noise(8000, 1, 0.035, 0.06, t, bus);
        if (st.level > 7 && i % 8 === 0) tone(105, 0.12, 0.25, { at: t, bus, to: 45 });
        this.next += step; this.beat++;
      }
    },
  };
  document.addEventListener('pointerup', wake);     // iOS only lets sound start from a finished tap
  document.addEventListener('touchend', wake);

  /* ----------------------------------------------------------
     8. Living on a phone
     ---------------------------------------------------------- */

  ['gesturestart', 'contextmenu', 'dblclick'].forEach((type) => document.addEventListener(type, (e) => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', (e) => { if (!e.target.closest('dialog, #home')) e.preventDefault(); }, { passive: false });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); if (audio && audio.state === 'running') audio.suspend(); } else wake(); });
  addEventListener('pagehide', () => { if (phase === 'play' || phase === 'count') save(); });
  new ResizeObserver(() => { layout(); if (phase === 'pause') paint(0, performance.now()); }).observe(document.body);

  // On its own home-screen icon the game caches itself. Inside the arcade, the
  // arcade's worker already does.
  if (!embedded && 'serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

  apply();
  layout();
  home();
  requestAnimationFrame(frame);
  window.__booted = true;
})();
