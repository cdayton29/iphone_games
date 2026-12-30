/* ===========================================================
   BREAK — touch, turns, sound and everything around the table.
   engine.js is the physics, the rules and the computer player;
   graphics.js paints.
   =========================================================== */

(function () {
  'use strict';

  const E = window.Engine, X = window.Graphics;
  const { W, H, R, D, POCKETS } = E;
  const { RAIL, BW, BH } = X;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const embedded = window.parent !== window;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const NAMES = { solid: 'solids', stripe: 'stripes' };
  const LEVEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

  /* ----------------------------------------------------------
     1. Storage. The save key is the one the first version used.
     ---------------------------------------------------------- */

  const KEYS = { game: 'break8.save', opts: 'break8.options', stats: 'break8.stats', old: 'break8.prefs' };
  function read(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }
  function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full or blocked: play on */ } }

  const opts = Object.assign({ level: (read(KEYS.old) || {}).diff || 'medium', guide: 'long', cloth: 'green', release: false, sound: true }, read(KEYS.opts));
  if (!LEVEL[opts.level]) opts.level = 'medium';
  const newStats = () => ({ easy: [0, 0], medium: [0, 0], hard: [0, 0], streak: 0, bestStreak: 0, run: 0, solo: 0, soloBest: 0 });
  let stats = Object.assign(newStats(), read(KEYS.stats));

  let st = null;           // the game, see engine.js section 3
  let phase = 'home';      // home, aim, think, strike, roll, over
  const aim = { angle: 0, power: 0.5, side: 0, top: 0 };
  let log = null;          // the shot being played
  let first = 0;           // who breaks next
  let settled = true;      // has the player looked at a freshly given cue ball yet?

  const plain = (balls) => balls.map((b) => ({ id: b.id, x: b.x, y: b.y, out: b.out }));
  function save(shot) {
    if (!st) return;
    if (st.winner !== null) { try { localStorage.removeItem(KEYS.game); } catch { /* fine */ } return; }
    write(KEYS.game, { ...st, balls: plain(st.balls), aim: aim.angle, shot: shot || null });
  }

  const dress = (balls) => { for (const b of balls) if (!b.m) b.m = X.pose(Math.random() * 1.2 - 0.6, Math.random() * 1.2 - 0.6, Math.random() * 6.28); return balls; };

  function load() {
    let g = read(KEYS.game);
    try {
      if (g.v === 1) {   // from the first version of Break
        const fresh = E.newGame(g.mode === 'ai' ? 'ai' : 'pvp', LEVEL[g.diff] ? g.diff : 'medium', g.turn);
        if (g.broken) Object.assign(fresh, {
          broken: true, groups: g.groups, hand: g.phase === 'hand' ? 'any' : false, called: g.called,
          balls: g.balls.map((b) => ({ id: b.i, x: b.x, y: b.y, out: !!b.o })).sort((a, b) => a.id - b.id),
        });
        g = fresh;
      }
      if (g.v !== 2 || g.balls.length !== 16 || g.winner !== null || !['ai', 'pvp', 'solo'].includes(g.mode)) return false;
      if (g.balls.some((b, i) => b.id !== i || !isFinite(b.x + b.y))) return false;
      g.balls = dress(g.balls.map((b) => Object.assign(E.ball(b.id, b.x, b.y), { out: b.out })));
      const { shot } = g;
      if (isFinite(g.aim)) aim.angle = g.aim;
      delete g.shot; delete g.aim;
      st = g;
      if (shot) {   // closed while the balls were rolling: they finish exactly as they would have
        const r = E.simulate(st.balls, shot);
        st.balls = dress(r.balls);
        const done = E.settle(st, r.log);
        if (done.win !== null) { record(); st = null; return false; }
      }
      return true;
    } catch { return false; }
  }

  /* ----------------------------------------------------------
     2. Layers and layout
     ---------------------------------------------------------- */

  const table = $('c-table'), lines = $('c-lines'), over = $('c-top'), loupe = $('loupe');
  const tc = table.getContext('2d'), lc = lines.getContext('2d'), oc = over.getContext('2d'), pc = loupe.getContext('2d');
  const balls = new X.Balls($('c-balls'));
  balls.onrestore = () => { dirty = true; };
  const view = { s: 1, dpr: 1, tall: true, x: 0, y: 0, w: 0, h: 0, m: null, mo: null };
  let dirty = true;

  function layout() {
    const stage = $('stage'), sw = stage.clientWidth, sh = stage.clientHeight;
    if (!sw || !sh) return;
    const wide = matchMedia('(orientation: landscape) and (max-height: 560px)').matches || sw > sh * 1.1;
    view.tall = !wide;
    const tw = wide ? BW : BH, th = wide ? BH : BW;
    view.dpr = Math.min(3, window.devicePixelRatio || 1);
    view.s = Math.min((sw - 12) / tw, (sh - 6) / th);
    view.w = tw * view.s; view.h = th * view.s;
    view.x = Math.round((sw - view.w) / 2); view.y = Math.round((sh - view.h) / 2);
    const k = view.s * view.dpr;
    // Upright, the head of the table is nearest the player and shots go up the screen.
    const at = (ox, oy) => (view.tall ? [0, -k, k, 0, ox + RAIL * k, oy + (W + RAIL) * k] : [k, 0, 0, k, ox + RAIL * k, oy + RAIL * k]);
    view.m = at(0, 0);
    view.mo = at((view.x + stage.offsetLeft) * view.dpr, (view.y + stage.offsetTop) * view.dpr);
    for (const c of [table, lines, balls.canvas]) {
      c.width = Math.round(view.w * view.dpr); c.height = Math.round(view.h * view.dpr);
      Object.assign(c.style, { left: view.x + 'px', top: view.y + 'px', width: view.w + 'px', height: view.h + 'px' });
    }
    const { clientWidth: aw, clientHeight: ah } = $('app');
    over.width = Math.round(aw * view.dpr); over.height = Math.round(ah * view.dpr);
    over.style.width = aw + 'px'; over.style.height = ah + 'px';
    loupe.width = loupe.height = Math.round(124 * view.dpr);
    paintBed();
    if (phase === 'home') paintHero();
  }
  function paintBed() {
    tc.setTransform(1, 0, 0, 1, 0, 0); tc.clearRect(0, 0, table.width, table.height);
    tc.setTransform(...view.m);
    X.paintTable(tc, opts.cloth, view.s * view.dpr);
    dirty = true;
  }

  const toTable = (e) => {
    const r = table.getBoundingClientRect(), x = (e.clientX - r.left) / view.s - RAIL, y = (e.clientY - r.top) / view.s - RAIL;
    return view.tall ? { x: W - y, y: x } : { x, y };
  };

  /* ---------- the picture on the first screen: a corner of the real table ---------- */

  let heroBalls = null;
  function paintHero() {
    const el = $('hero'), w = el.clientWidth, h = el.clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1);
    if (!w || !h) return;
    el.width = w * dpr; el.height = h * dpr;
    const c = el.getContext('2d'), k = Math.max(w / 250, h / 250) * dpr;
    const m = [k, 0, 0, k, el.width / 2 - (W - 78) * k, el.height * 0.43 - 74 * k];
    c.fillStyle = '#0D1012'; c.fillRect(0, 0, el.width, el.height);
    c.setTransform(...m);
    X.paintTable(c, opts.cloth, k);
    if (!heroBalls) heroBalls = new X.Balls(document.createElement('canvas'));
    const b = heroBalls.canvas;
    b.width = el.width; b.height = el.height;
    heroBalls.draw([
      { id: 8, x: W - 42, y: 38, m: X.pose(0.25, -0.2, -0.3) }, { id: 0, x: W - 116, y: 100, m: X.pose(0.5, 0.3) },
      { id: 11, x: W - 150, y: 38, m: X.pose(-0.35, 0.3, 0.5) }, { id: 2, x: W - 27, y: 116, m: X.pose(0.3, 0.4, -0.4) },
    ], m, opts.cloth);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(b, 0, 0);
    c.setTransform(...m);
    X.paintCue(c, W - 116, 100, Math.atan2(-62, 74), 24, k);
  }

  /* ----------------------------------------------------------
     3. Drawing a frame
     ---------------------------------------------------------- */

  let guide = null;        // cached aim preview
  let pull = 0;            // extra cue gap during the strike
  const falling = [];      // balls on their way down a pocket
  const mine = () => st && phase === 'aim' && !(st.mode === 'ai' && st.turn === 1);
  const shotNow = () => ({ angle: aim.angle, power: aim.power, side: aim.side, top: aim.top });
  const touchAim = () => { guide = null; dirty = true; };

  function paint(now) {
    lc.setTransform(1, 0, 0, 1, 0, 0); lc.clearRect(0, 0, lines.width, lines.height);
    oc.setTransform(1, 0, 0, 1, 0, 0); oc.clearRect(0, 0, over.width, over.height);
    lc.setTransform(...view.m); oc.setTransform(...view.mo);
    const cue = st.balls[0], px = 1 / view.s;
    const lining = (phase === 'aim' || phase === 'think') && !cue.out;

    if (E.onEight(st) && phase !== 'roll' && phase !== 'strike') {
      POCKETS.forEach((P, i) => {
        const on = st.called === i;
        if (!on && !mine()) return;
        lc.strokeStyle = on ? '#FFD766' : 'rgba(255,215,102,.55)';
        lc.lineWidth = on ? 5 : 2.5;
        lc.setLineDash(on ? [] : [7, 7]);
        lc.beginPath(); lc.arc(P.x, P.y, P.r + (on ? 1 : -2), 0, 7); lc.stroke();
      });
      lc.setLineDash([]);
    }

    if (mine() && st.hand) {
      if (st.hand === 'kitchen') { lc.fillStyle = 'rgba(255,255,255,.07)'; lc.beginPath(); [[0, 40], [40, 0], [E.HEAD.x, 0], [E.HEAD.x, H], [40, H], [0, H - 40]].forEach(([x, y]) => lc.lineTo(x, y)); lc.fill(); }
      const ok = E.canPlace(st, cue.x, cue.y);
      lc.strokeStyle = ok ? 'rgba(255,255,255,.75)' : '#FF6B57';
      lc.lineWidth = Math.max(2, 1.6 * px);
      lc.setLineDash([6, 5]);
      lc.beginPath(); lc.arc(cue.x, cue.y, R + 9, 0, 7); lc.stroke();
      lc.setLineDash([]);
    }

    if (mine() && !grab) {
      if (!guide) guide = E.preview(st.balls, shotNow(), opts.guide === 'long' ? 130 : 44, opts.guide === 'long' ? 1 : 0);
      const { path, hit } = guide;
      const line = (pts, col, w, dash) => {
        lc.strokeStyle = col; lc.lineWidth = Math.max(w, w * 0.8 * px); lc.setLineDash(dash || []); lc.lineCap = 'round'; lc.lineJoin = 'round';
        lc.beginPath(); pts.forEach(([x, y], i) => (i ? lc.lineTo(x, y) : lc.moveTo(x, y))); lc.stroke(); lc.setLineDash([]);
      };
      if (opts.guide === 'off') {
        line([[cue.x, cue.y], [cue.x + Math.cos(aim.angle) * 90, cue.y + Math.sin(aim.angle) * 90]], 'rgba(255,255,255,.5)', 1.8);
      } else {
        line(path, 'rgba(255,255,255,.72)', 1.8);
        if (hit) {
          const legal = E.targets(st).includes(hit.id);
          if (st.broken) {   // nobody can call where a full rack goes
            line(hit.trail, 'rgba(255,255,255,.4)', 1.6, [5, 5]);
            line(hit.line, legal ? '#FFD766' : '#FF6B57', 2.6);
          }
          lc.strokeStyle = 'rgba(255,255,255,.9)'; lc.lineWidth = Math.max(1.4, 1.1 * px);
          lc.beginPath(); lc.arc(hit.ghost[0], hit.ghost[1], R - 0.6, 0, 7); lc.stroke();
        }
      }
    }

    const list = st.balls.filter((b) => !b.out);
    for (let i = falling.length - 1; i >= 0; i--) {
      const f = falling[i], t = (now - f.at) / 260;
      if (t >= 1) { falling.splice(i, 1); continue; }
      const P = POCKETS[f.pocket];
      list.unshift({ id: f.id, m: f.m, x: f.x + (P.x - f.x) * Math.min(1, t * 1.6), y: f.y + (P.y - f.y) * Math.min(1, t * 1.6), fade: Math.max(0, 1 - t * 1.15), size: 1 - 0.3 * t, shadow: false });
      dirty = true;
    }
    balls.draw(list, view.m, opts.cloth);

    if ((lining || phase === 'strike') && !grab) X.paintCue(oc, cue.x, cue.y, aim.angle, R + 5 + (phase === 'strike' ? pull : 6 + aim.power * 78), view.s * view.dpr);

    // A close look at the contact, away from the finger.
    const look = peek > now && guide && guide.hit && opts.guide !== 'off' && mine();
    loupe.hidden = !look;
    if (look) {
      dirty = true;
      const [gx, gy] = guide.hit.ghost, o = st.balls[guide.hit.id];
      const cx = (gx + o.x) / 2, cy = (gy + o.y) / 2, m = view.m, zoom = Math.max(1.5, 1.35 / view.s);
      const sx = m[0] * cx + m[2] * cy + m[4], sy = m[1] * cx + m[3] * cy + m[5];
      const n = loupe.width, half = n / 2 / zoom;
      pc.fillStyle = '#0D1012'; pc.fillRect(0, 0, n, n);
      for (const c of [table, lines, balls.canvas]) pc.drawImage(c, sx - half, sy - half, half * 2, half * 2, 0, 0, n, n);
      const right = sx < table.width / 2, low = sy < table.height / 2;
      loupe.style.left = (right ? view.x + view.w - 134 : view.x + 10) + 'px';
      loupe.style.top = (low ? view.y + view.h - 134 : view.y + 10) + 'px';
    }
  }

  /* ----------------------------------------------------------
     4. Time. The physics runs in real seconds, whatever the
        screen's refresh rate.
     ---------------------------------------------------------- */

  let last = 0, owed = 0, peek = 0, ease = null;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    if (!st || phase === 'home') return;
    if (ease) {
      const t = Math.min(1, (now - ease.at) / ease.ms);
      ease.run(t * t * (3 - 2 * t));
      dirty = true;
      if (t === 1) { const { then } = ease; ease = null; if (then) then(); }
    }
    if (phase === 'roll') {
      owed += dt;
      while (owed > 0 && E.moving(st.balls)) {
        const before = log.potted.length;
        owed -= E.step(st.balls, log);
        for (const p of log.potted.slice(before)) { const b = st.balls[p.id]; falling.push({ id: p.id, pocket: p.pocket, x: b.x, y: b.y, m: b.m, at: now }); }
      }
      play(log.sounds.splice(0));
      dirty = true;
      if (!E.moving(st.balls) && !falling.length) finish();
    }
    if (dirty) { dirty = false; paint(now); }
  }
  const glide = (ms, run, then) => { ease = { at: performance.now(), ms: calm.matches ? Math.min(ms, 120) : ms, run, then }; };

  /* ----------------------------------------------------------
     5. Turns
     ---------------------------------------------------------- */

  const who = (i) => (st.mode === 'ai' ? ['You', 'Computer'][i] : `Player ${i + 1}`);

  function deal(mode) {
    const starts = mode === 'solo' ? 0 : first;
    if (mode !== 'solo') first = 1 - first;
    st = E.newGame(mode, opts.level, starts);
    dress(st.balls);
    aim.angle = 0;
    aim.power = 0.9;
    enter();
    save();
    if (mode !== 'solo') toast(`${who(starts)} break${who(starts) === 'You' ? '' : 's'}`);
  }

  function enter() {
    $('home').hidden = true;
    root.dataset.playing = '';
    falling.length = 0;
    ease = null;
    layout();
    nextTurn();
  }

  function nextTurn() {
    aim.side = aim.top = 0;
    settled = !st.hand;
    phase = 'aim';
    if (st.mode === 'ai' && st.turn === 1) {
      phase = 'think';
      hud();
      ponder();
      return;
    }
    if (opts.release) aim.power = 0;
    else if (st.broken) aim.power = Math.min(aim.power, 0.5) || 0.4;
    touchAim();
    hud();
  }

  function shoot() {
    if (phase !== 'aim' && phase !== 'think') return;
    if (aim.power < 0.03) { toast('Set the power first', 1500); return; }
    if (st.hand && !E.canPlace(st, st.balls[0].x, st.balls[0].y)) { toast('Move the cue ball to a clear spot', 1800); return; }
    if (E.onEight(st) && st.called === null) { toast('Tap the pocket the eight is going to', 2000); return; }
    const shot = shotNow();
    st.legal = E.targets(st);
    save(shot);
    phase = 'strike';
    peek = 0;
    hud();
    hideToast();
    const from = 6 + aim.power * 78;
    glide(70 + 50 * (1 - aim.power), (t) => { pull = from * (1 - t) - 3 * t; }, () => {
      E.strike(st.balls, shot);
      log = E.newLog();
      log.sounds = [];
      sound.cue(shot.power);
      owed = 0;
      st.hand = false;
      phase = 'roll';
      hud();
    });
  }

  function finish() {
    const shooter = st.turn;
    const done = E.settle(st, log);
    log = null;
    if (st.mode === 'ai' && shooter === 0 && st.run > stats.run) { stats.run = st.run; write(KEYS.stats, stats); }
    dress(st.balls);
    if (done.win !== null) {
      phase = 'over';
      record();
      save();
      hud();
      setTimeout(() => showOver(done), 500);
      return;
    }
    save();
    if (done.foul) toast(st.mode === 'solo' ? done.foul : `${done.foul}. ${who(st.turn)} ${st.mode === 'ai' && st.turn === 0 ? 'have' : 'has'} ball in hand.`, 2800);
    else if (done.group) toast(`${who(shooter)} ${who(shooter) === 'You' ? 'have' : 'has'} ${NAMES[done.group]}`);
    else if (!done.again && st.mode === 'pvp') toast(`${who(st.turn)} to shoot`, 1500);
    else if (E.onEight(st) && mineNext()) toast('Only the eight left', 1800);
    nextTurn();
  }
  const mineNext = () => !(st.mode === 'ai' && st.turn === 1);

  /* ---------- the computer ---------- */

  let worker = null, jobs = 0;
  const waiting = new Map();
  try {
    worker = new Worker('worker.js');
    worker.onmessage = (e) => { const f = waiting.get(e.data.id); waiting.delete(e.data.id); if (f) f(e.data.answer); };
    worker.onerror = () => { worker = null; for (const f of waiting.values()) f(null); waiting.clear(); };
  } catch { worker = null; }
  const ask = (state) => new Promise((done) => {
    const plainState = { ...state, balls: E.copy(state.balls) };
    if (!worker) { setTimeout(() => done(E.think(plainState)), 60); return; }
    const id = ++jobs;
    waiting.set(id, (a) => done(a || E.think(plainState)));
    worker.postMessage({ id, st: plainState });
  });

  async function ponder() {
    const game = st, began = performance.now();
    const plan = await ask(st);
    await new Promise((r) => setTimeout(r, Math.max(0, 650 - (performance.now() - began))));
    while (document.querySelector('dialog[open]')) await new Promise((r) => setTimeout(r, 200));
    if (st !== game || phase !== 'think') return;
    const cue = st.balls[0], from = { x: cue.x, y: cue.y, a: aim.angle, p: aim.power };
    st.called = plan.call;
    const line = () => {
      const turn = Math.atan2(Math.sin(plan.angle - from.a), Math.cos(plan.angle - from.a));
      glide(750, (t) => { aim.angle = from.a + turn * t; aim.power = 0.15 + (from.p - 0.15) * (1 - t); hud(true); }, () => {
        glide(420, (t) => { aim.power = 0.15 + (plan.power - 0.15) * t; hud(true); }, () => {
          Object.assign(aim, { angle: plan.angle, power: plan.power, side: plan.side, top: plan.top });
          shoot();
        });
      });
    };
    if (plan.place) glide(450, (t) => { cue.x = from.x + (plan.place[0] - from.x) * t; cue.y = from.y + (plan.place[1] - from.y) * t; }, line);
    else line();
  }

  /* ---------- the end ---------- */

  function record() {
    if (st.mode === 'ai') {
      const s = stats[st.level];
      s[1]++;
      if (st.winner === 0) { s[0]++; stats.streak++; stats.bestStreak = Math.max(stats.bestStreak, stats.streak); } else stats.streak = 0;
    } else if (st.mode === 'solo') {
      stats.solo++;
      if (!stats.soloBest || st.shots < stats.soloBest) { st.record = stats.solo > 1; stats.soloBest = st.shots; }
    }
    write(KEYS.stats, stats);
  }

  function showOver(done) {
    if (phase !== 'over') return;
    const solo = st.mode === 'solo';
    $('h-over').textContent = solo ? 'Table cleared' : who(done.win) === 'You' ? 'You win' : `${who(done.win)} wins`;
    $('over-why').textContent = solo ? (st.record ? 'Your best yet.' : '') : done.why;
    figures('over-list', solo ? [['Shots', st.shots], ['Best', stats.soloBest]]
      : st.mode === 'ai' ? [['Won', `${stats[st.level][0]} of ${stats[st.level][1]}`], ['In a row', stats.streak]] : [['Shots', st.shots]]);
    if (solo || st.mode === 'pvp' || done.win === 0) sound.win();
    open('d-over');
  }

  /* ----------------------------------------------------------
     6. The score line and controls
     ---------------------------------------------------------- */

  const faces = X.sprites(64);
  const POWER = $('power'), WHEEL = $('wheel');

  function hud(light) {
    const pct = Math.round(aim.power * 100);
    POWER.style.setProperty('--p', pct + '%');
    POWER.querySelector('output').textContent = pct;
    POWER.setAttribute('aria-valuenow', pct);
    WHEEL.style.setProperty('--o', (aim.angle / 0.0007) % 1200 + 'px');
    WHEEL.setAttribute('aria-valuenow', Math.round((aim.angle * 57.2958 % 360 + 360) % 360));
    for (const [id, reach] of [['b-spin', 34], ['spinball', 34]]) {
      const dot = $(id).firstElementChild;
      dot.style.left = 50 + aim.side * reach + '%'; dot.style.top = 50 - aim.top * reach + '%';
    }
    if (light) return;

    const solo = st.mode === 'solo';
    $('p1').hidden = solo;
    [0, 1].forEach((i) => {
      const el = $('p' + i), tray = el.lastElementChild, g = st.groups[i];
      el.classList.toggle('on', !solo && st.turn === i && phase !== 'over');
      el.firstElementChild.textContent = solo ? 'Clear the table' : who(i);
      tray.textContent = '';
      const add = (id, gone) => { const b = document.createElement('i'); if (gone) b.className = 'gone'; else b.style.backgroundImage = `url(${faces[id]})`; tray.append(b); };
      if (solo) {
        const n = document.createElement('em');
        n.textContent = `${st.balls.filter((b) => b.id && !b.out).length} left, ${st.shots} ${st.shots === 1 ? 'shot' : 'shots'}`;
        tray.append(n);
        return;
      }
      if (!g) { for (let k = 0; k < 7; k++) add(0, true); return; }
      const ids = g === 'solid' ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15];
      if (ids.every((id) => st.balls[id].out)) add(8, st.balls[8].out);
      else ids.forEach((id) => add(id, st.balls[id].out));
      tray.setAttribute('aria-label', `${E.left(st, g).length} ${NAMES[g]} left`);
    });

    const can = mine();
    $('side').classList.toggle('off', !can);
    $('b-strike').disabled = !can;
    WHEEL.classList.toggle('off', !can);
    let say = '';
    if (phase === 'think') say = st.level === 'hard' ? 'The computer is studying the table' : 'The computer is lining up';
    else if (can && E.onEight(st) && st.called === null) say = 'Tap the pocket for the eight';
    else if (can && !settled) say = st.hand === 'kitchen' ? 'Drag the cue ball along the line, or just aim' : 'Drag the cue ball where you want it';
    $('prompt').textContent = say;
    $('prompt').hidden = !say;
    WHEEL.style.visibility = say ? 'hidden' : '';
  }

  let toastTimer = 0;
  function toast(text, ms = 2200) {
    clearTimeout(toastTimer);
    $('toast').textContent = text;
    $('toast').classList.add('show');
    toastTimer = setTimeout(hideToast, ms);
  }
  function hideToast() { clearTimeout(toastTimer); $('toast').classList.remove('show'); }

  /* ----------------------------------------------------------
     7. Touch

     Tap to aim at a spot. Drag anywhere to swing the cue round,
     so the finger never has to cover the shot.
     ---------------------------------------------------------- */

  let drag = null, grab = null;

  table.addEventListener('pointerdown', (e) => {
    if (!mine() || drag) return;
    e.preventDefault();
    const p = toTable(e), cue = st.balls[0];
    table.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, a: Math.atan2(p.y - cue.y, p.x - cue.x) };
    if (st.hand && Math.hypot(p.x - cue.x, p.y - cue.y) * view.s < Math.max(28, R * 2.4 * view.s)) {
      grab = { dx: cue.x - p.x, dy: cue.y - p.y, x: cue.x, y: cue.y };
      dirty = true;
    }
  });

  table.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id || !mine()) return;
    const p = toTable(e), cue = st.balls[0];
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 7) return;
    if (grab) {
      drag.moved = true;
      cue.x = Math.max(R, Math.min(st.hand === 'kitchen' ? E.HEAD.x : W - R, p.x + grab.dx));
      cue.y = Math.max(R, Math.min(H - R, p.y + grab.dy));
      touchAim();
      return;
    }
    const a = Math.atan2(p.y - cue.y, p.x - cue.x);
    if (!drag.moved) { drag.moved = true; drag.a = a; settle(); return; }
    if (Math.hypot(p.x - cue.x, p.y - cue.y) * view.s < 24) { drag.a = a; return; }
    turnBy(Math.atan2(Math.sin(a - drag.a), Math.cos(a - drag.a)));
    drag.a = a;
  });

  function drop(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { moved } = drag, cue = st && st.balls[0];
    drag = null;
    if (!mine()) { grab = null; return; }
    if (grab) {
      if (moved && !E.canPlace(st, cue.x, cue.y)) { cue.x = grab.x; cue.y = grab.y; toast('No room there', 1200); }
      grab = null;
      if (moved) settle();
      touchAim(); save();
      return;
    }
    if (moved || e.type === 'pointercancel') { save(); return; }
    const p = toTable(e);
    if (E.onEight(st)) {
      const k = POCKETS.findIndex((P) => Math.hypot(p.x - P.x, p.y - P.y) * view.s < Math.max(30, P.r * 1.5 * view.s));
      if (k >= 0) { st.called = k; sound.tick(); touchAim(); hud(); save(); return; }
    }
    // A tap on a ball means that ball, not the edge the finger happened to land on.
    const near = st.balls.filter((b) => !b.out && b.id).map((b) => [Math.hypot(b.x - p.x, b.y - p.y), b]).sort((a, b) => a[0] - b[0])[0];
    const at = near && near[0] * view.s < Math.max(17, R * 1.5 * view.s) ? near[1] : p;
    if (Math.hypot(at.x - cue.x, at.y - cue.y) < R) return;
    aim.angle = Math.atan2(at.y - cue.y, at.x - cue.x);
    peek = performance.now() + 1500;
    settle(); touchAim(); hud(true); save();
  }
  table.addEventListener('pointerup', drop);
  table.addEventListener('pointercancel', drop);

  const settle = () => { if (!settled) { settled = true; hud(); } };
  function turnBy(d) {
    aim.angle += d;
    peek = performance.now() + 1100;
    touchAim();
    hud(true);
  }

  /** Follow one finger on a control. */
  function track(el, down, move, up) {
    let id = null;
    el.addEventListener('pointerdown', (e) => { if (id !== null) return; e.preventDefault(); id = e.pointerId; el.setPointerCapture(id); down(e); });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const end = (e) => { if (e.pointerId !== id) return; id = null; if (up) up(e); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }

  let wx = 0;
  track(WHEEL, (e) => { wx = e.clientX; }, (e) => { if (mine()) turnBy((e.clientX - wx) * 0.0007); wx = e.clientX; }, () => save());

  function setPower(e) {
    if (!mine()) return;
    const r = POWER.getBoundingClientRect();
    aim.power = Math.max(0, Math.min(1, (r.bottom - 6 - e.clientY) / (r.height - 12)));
    touchAim(); hud(true);
  }
  track(POWER, setPower, setPower, (e) => {
    if (!opts.release || !mine()) return;
    if (e.type === 'pointerup' && aim.power >= 0.03) shoot();
    if (mine()) { aim.power = 0; touchAim(); hud(true); }
  });
  $('b-strike').addEventListener('click', () => { if (mine()) shoot(); });

  function setSpin(x, y) {
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    if (l < 0.12) x = y = 0;
    aim.side = x; aim.top = y;
    const up = y > 0.2 ? 'The cue ball follows on' : y < -0.2 ? 'The cue ball pulls back' : '';
    const across = Math.abs(x) > 0.2 ? `kicks ${x > 0 ? 'right' : 'left'} off cushions` : '';
    $('spin-note').textContent = up && across ? `${up} and ${across}` : up || (across ? `The cue ball ${across}` : 'Struck in the centre');
    touchAim(); hud(true);
  }
  const spinFrom = (e) => { const r = $('spinball').getBoundingClientRect(); setSpin((e.clientX - r.left - r.width / 2) / (r.width * 0.34), -(e.clientY - r.top - r.height / 2) / (r.height * 0.34)); };
  track($('spinball'), spinFrom, spinFrom);
  $('b-spin').addEventListener('click', () => { if (mine()) { setSpin(aim.side, aim.top); open('d-spin'); } });
  $('spin-zero').addEventListener('click', () => setSpin(0, 0));

  document.addEventListener('keydown', (e) => {
    const k = e.key;
    if ($('d-spin').open) {
      const d = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, 0.2], ArrowDown: [0, -0.2] }[k];
      if (d) { e.preventDefault(); setSpin(aim.side + d[0], aim.top + d[1]); }
      return;
    }
    if (document.querySelector('dialog[open]') || !mine() || e.metaKey || e.ctrlKey) return;
    const fine = e.shiftKey ? 0.001 : 0.012;
    if (k === 'ArrowLeft') { settle(); turnBy(-fine); } else if (k === 'ArrowRight') { settle(); turnBy(fine); } else if (k === 'ArrowUp' || k === 'ArrowDown') { aim.power = Math.max(0, Math.min(1, aim.power + (k === 'ArrowUp' ? 0.03 : -0.03))); touchAim(); hud(true); } else if ((k === ' ' || k === 'Enter') && !e.target.closest('button')) shoot();
    else return;
    e.preventDefault();
  });

  /* ----------------------------------------------------------
     8. Sound, synthesised so there are no files to cache
     ---------------------------------------------------------- */

  let audio = null, hiss = null;
  function wakeAudio() {
    if (!opts.sound) return;
    if (!audio) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      // Mix with whatever the player is listening to, and obey the mute switch.
      try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* older iOS */ }
      audio = new Ctx();
      hiss = audio.createBuffer(1, audio.sampleRate * 0.5, audio.sampleRate);
      const d = hiss.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
  }
  const ready = () => audio && opts.sound && audio.state === 'running';
  function out(vol, len, delay, pan) {
    const t = audio.currentTime + delay, g = audio.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, vol), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    if (pan && audio.createStereoPanner) { const p = audio.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(audio.destination); } else g.connect(audio.destination);
    return { t, g };
  }
  function tone(freq, to, len, vol, delay = 0, pan = 0, type = 'sine') {
    if (!ready()) return;
    const { t, g } = out(vol, len, delay, pan), o = audio.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
    o.connect(g); o.start(t); o.stop(t + len + 0.02);
  }
  function noise(freq, q, len, vol, delay = 0, pan = 0) {
    if (!ready()) return;
    const { t, g } = out(vol, len, delay, pan), s = audio.createBufferSource(), f = audio.createBiquadFilter();
    s.buffer = hiss; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    s.connect(f).connect(g); s.start(t, Math.random() * 0.2, len + 0.05);
  }
  const sound = {
    tick: () => tone(1200, 1100, 0.03, 0.05),
    cue: (p) => { noise(1500, 1.2, 0.05, 0.25 + p * 0.5); tone(420, 260, 0.05, 0.12 + p * 0.2); },
    ball: (v, pan) => { const k = Math.min(1, Math.pow(v / 1500, 0.75)); tone(2700 + 500 * Math.random(), 2300, 0.035, 0.32 * k, 0, pan, 'triangle'); noise(4200, 1.5, 0.018, 0.5 * k, 0, pan); },
    rail: (v, pan) => { const k = Math.min(1, v / 1300); tone(130, 70, 0.1, 0.4 * k, 0, pan); noise(380, 0.8, 0.07, 0.35 * k, 0, pan); },
    pocket: (v, pan) => { [0, 0.09, 0.2].forEach((d, i) => { tone(170 - i * 28, 80, 0.12, 0.34 / (i + 1), d, pan); noise(700 - i * 150, 1, 0.07, 0.3 / (i + 1), d, pan); }); },
    win: () => [0, 4, 7, 12, 16].forEach((n, i) => tone(330 * 2 ** (n / 12), 330 * 2 ** (n / 12), 0.5, 0.1, i * 0.1, 0, 'triangle')),
  };
  function play(list) {
    if (!ready()) return;
    list.filter((s) => s[1] > 12).sort((a, b) => b[1] - a[1]).slice(0, 5).forEach(([name, v, x]) => sound[name](v, view.tall ? 0 : (x / W - 0.5) * 1.2));
  }
  // iOS only lets sound start from a finished tap.
  document.addEventListener('pointerup', wakeAudio);
  document.addEventListener('touchend', wakeAudio);

  /* ----------------------------------------------------------
     9. Sheets and the first screen
     ---------------------------------------------------------- */

  function open(id) { if (!document.querySelector('dialog[open]')) $(id).showModal(); }
  document.querySelectorAll('dialog').forEach((d) => {
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) { d.close(); return; }
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();   // a tap on the backdrop lands on the dialog itself
      if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close();
    });
  });
  $('d-over').addEventListener('close', () => { if (phase === 'over') home(); });

  function figures(id, list) {
    $(id).textContent = '';
    for (const [name, value] of list) {
      const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = name; dd.textContent = value;
      row.append(dt, dd); $(id).append(row);
    }
  }

  function choice(id, key, then) {
    const all = [...$(id).querySelectorAll('[data-v]')];
    const show = () => all.forEach((b) => b.setAttribute('aria-checked', b.dataset.v === opts[key]));
    all.forEach((b) => b.addEventListener('click', () => { opts[key] = b.dataset.v; write(KEYS.opts, opts); show(); sound.tick(); if (then) then(); }));
    show();
  }
  document.querySelectorAll('#o-cloth [data-v]').forEach((b) => b.style.setProperty('--c', X.CLOTHS[b.dataset.v]));
  choice('h-level', 'level', () => homeText());
  choice('o-guide', 'guide', touchAim);
  choice('o-cloth', 'cloth', paintBed);
  const applyOpts = () => root.toggleAttribute('data-release', opts.release);
  document.querySelectorAll('[data-opt]').forEach((el) => {
    el.checked = opts[el.dataset.opt];
    el.addEventListener('change', () => {
      opts[el.dataset.opt] = el.checked;
      write(KEYS.opts, opts);
      applyOpts();
      if (el.dataset.opt === 'release' && st && mine()) { aim.power = opts.release ? 0 : 0.5; touchAim(); hud(true); }
    });
  });

  $('b-menu').addEventListener('click', () => { if (st && phase !== 'over') open('d-menu'); });
  $('m-again').addEventListener('click', () => { const { mode } = st; $('d-menu').close(); phase = 'aim'; opts.level = st.level; deal(mode); });
  $('m-home').addEventListener('click', () => { $('d-menu').close(); home(); });
  $('over-again').addEventListener('click', () => { const { mode } = st; phase = 'aim'; $('d-over').close(); deal(mode); });
  $('over-home').addEventListener('click', () => $('d-over').close());

  function homeText() {
    const [won, played] = stats[opts.level];
    $('h-ai').lastElementChild.textContent = played ? `Won ${won} of ${played} on ${LEVEL[opts.level]}` : { easy: 'Misses plenty, good for finding your stroke', medium: 'Pots what it sees and thinks one ball ahead', hard: 'Rarely misses, plays position and safety' }[opts.level];
    $('h-solo').lastElementChild.textContent = stats.soloBest ? `All fifteen in the fewest shots. Best: ${stats.soloBest}` : 'All fifteen balls in the fewest shots';
  }
  function home() {
    // Leaving mid-roll keeps the save made as the shot was struck.
    if (st && st.winner === null && phase !== 'roll' && phase !== 'strike') save();
    phase = 'home';
    st = null;
    ease = null;
    hideToast();
    delete root.dataset.playing;
    const g = read(KEYS.game);
    $('h-resume').hidden = !g;
    if (g) $('h-resume').lastElementChild.textContent = g.mode === 'ai' ? `Computer, ${LEVEL[g.level || g.diff] || ''}` : g.mode === 'solo' ? 'Clear the table' : 'Two players';
    homeText();
    $('home').hidden = false;
    paintHero();
  }
  $('h-resume').addEventListener('click', () => {
    if (load()) enter();
    else { try { localStorage.removeItem(KEYS.game); } catch { /* fine */ } home(); toast('That game has finished'); }
  });
  $('h-ai').addEventListener('click', () => deal('ai'));
  $('h-pvp').addEventListener('click', () => deal('pvp'));
  $('h-solo').addEventListener('click', () => deal('solo'));

  const reset = $('s-reset');
  const calmReset = () => { reset.textContent = 'Reset stats'; delete reset.dataset.sure; };
  const showStats = () => figures('s-list', [
    ...Object.keys(LEVEL).map((l) => [LEVEL[l], `${stats[l][0]} of ${stats[l][1]}`]), ['Wins in a row', stats.streak], ['Best streak', stats.bestStreak],
    ['Longest run', stats.run], ['Tables cleared', stats.solo], ['Fewest shots', stats.soloBest || '–'],
  ]);
  $('h-stats').addEventListener('click', () => { calmReset(); showStats(); open('d-stats'); });
  reset.addEventListener('click', () => {
    if (!reset.dataset.sure) { reset.dataset.sure = '1'; reset.textContent = 'Tap again to erase every stat'; return; }
    stats = newStats(); write(KEYS.stats, stats); calmReset(); showStats(); homeText();
  });

  /* ----------------------------------------------------------
     10. Living on a phone
     ---------------------------------------------------------- */

  ['gesturestart', 'contextmenu', 'dblclick'].forEach((type) => document.addEventListener(type, (e) => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', (e) => { if (!e.target.closest('dialog, #home') || e.target.closest('#spinball')) e.preventDefault(); }, { passive: false });
  const keep = () => { if (st && (phase === 'aim' || phase === 'think')) save(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) keep(); else dirty = true; });
  addEventListener('pagehide', keep);
  new ResizeObserver(() => layout()).observe($('stage'));

  // On its own home-screen icon the game caches itself. Inside the arcade, the
  // arcade's worker already does.
  if (!embedded && 'serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

  applyOpts();
  home();
  layout();
  requestAnimationFrame(frame);
  window.__booted = true;
})();
