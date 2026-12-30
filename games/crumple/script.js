/* ===========================================================
   CRUMPLE — the flick, the fan, the scores, the noise and the
   people watching. Flight is in engine.js, pictures in graphics.js.
   =========================================================== */

(function () {
  'use strict';

  const E = Engine, R = Rooms, ROOM = R.ROOMS, THING = R.THINGS, $ = (id) => document.getElementById(id);
  const embedded = window.parent !== window;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = E.clamp, lerp = (a, b, t) => a + (b - a) * t, pick = (l) => l[Math.random() * l.length | 0];

  /* ----------------------------------------------------------
     1. What's remembered
     ---------------------------------------------------------- */

  const KEYS = { opts: 'crumple.options', stats: 'crumple.stats' };
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private browsing */ } };
  const opts = Object.assign({ room: 'office', thing: 'paper', sound: true, room_: true, talk: true, flick: 1300 }, read(KEYS.opts));
  if (opts.room === undefined || !ROOM[opts.room]) opts.room = 'office';
  const newStats = () => ({ thrown: 0, binned: 0, swish: 0, hits: 0, best: {}, rush: {}, stars: {} });
  let stats = Object.assign(newStats(), read(KEYS.stats));
  if (!THING[opts.thing] || stats.binned < THING[opts.thing].need) opts.thing = 'paper';
  const keepOpts = () => write(KEYS.opts, opts), keepStats = () => write(KEYS.stats, stats);

  /* ----------------------------------------------------------
     2. What people say
     ---------------------------------------------------------- */

  const LINES = {
    office: { miss: ['I’m on a call.', 'The cleaner’s going to love you.', 'That was a tree once.', 'Is this what we pay you for?', 'Close. In a different office.', 'Some of us have reports to file.'], hit: ['Ow! I’m telling HR.', 'That was my forehead.', 'Right in the glasses!', 'I felt that one.'], good: ['Not bad.', 'Put that on your CV.', 'Do that with the budget.', 'I didn’t see anything. Do it again.'], thing: ['Mind the plant!', 'That’s coming out of your pay.'] },
    classroom: { miss: ['See me after class.', 'I have eyes, you know.', 'Pick that up.', 'Read the board.', 'And that’s why we do homework.', 'Your aim needs revision.'], hit: ['Detention!', 'Who threw that?', 'Excuse me?!', 'That’s going on your report.'], good: ['Full marks.', 'So you were listening.', 'Gold star.', 'Now show your working.'], thing: ['Careful!', 'That’s school property.'] },
    rooftop: { miss: ['Mrow.', '…', 'Prrp?', '*yawns*', '*looks away*'], hit: ['HSSSS!', 'MROW!', '*plots revenge*'], good: ['Purrrr.', '*slow blink*', 'Mrrp!'], thing: ['*ears flatten*', '*stares*'] },
    train: { miss: ['Do you mind?', 'It’s the quiet coach.', 'Next stop: missed again.', 'I’m trying to read.', 'There’s a seat free further down.'], hit: ['Hey! I was on the crossword.', 'Watch it!', 'That’s my good hat.'], good: ['Huh. Nice one.', 'You’ve done this before.', 'They should put you in the sports pages.'], thing: ['Was that the emergency lever?', 'Mind the paintwork.'] },
  };
  let talkUntil = 0, lastLine = '';
  function speak(kind, now) {
    if (!opts.talk || mode === 'home') return;
    let s; do s = pick(LINES[opts.at][kind]); while (s === lastLine); lastLine = s;
    $('talk').textContent = s; $('talk').classList.add('on'); talkUntil = now + 1500 + s.length * 45; who.pop = 1;
  }

  /* ----------------------------------------------------------
     3. The room
     ---------------------------------------------------------- */

  const canvas = $('c'), scene = new Graphics.Scene(canvas); window.__scene = scene;
  let W = 0, H = 0, mode = 'home', world = new E.World(), clock = 0, dim = 0, dimTo = 0, ready = false;
  let hand = null, bin = world.bins[0], fans = true, loading = 0;
  const who = { yaw: 0, nod: 0, tilt: 0, brow: 0, hop: 0, lean: 0, pop: 0, cross: 0 };
  const cam = { eye: [0, 1.30, 0], yaw: 0, pitch: 0.25, fov: 1.08, sx: 0, sy: 0, roll: 0 }, look = { x: 0, y: 0, z: 0 };

  function settle() {
    const def = ROOM[opts.at], w = def.who, [x, y, z] = w.at, s = [...scene.room.solids];
    if (w.cat) s.push({ lo: [x - 0.10, y, z - 0.10], hi: [x + 0.10, y + 0.40, z + 0.12], name: 'who', bounce: 0.3 });
    else s.push({ lo: [x - 0.19, y + 0.45, z - 0.13], hi: [x + 0.19, y + 1.0, z + 0.15], name: 'who', bounce: 0.3 }, { lo: [x - 0.12, y + 1.02, z - 0.13], hi: [x + 0.12, y + 1.33, z + 0.14], name: 'who', bounce: 0.35 });
    if (fans) for (const k of [-1, 1]) { const [fx, fy, fz] = def.fan.at, t = fy + def.fan.tall; s.push({ lo: [fx * k - 0.10, t - 0.20, fz - 0.17], hi: [fx * k + 0.10, t + 0.20, fz + 0.17], name: 'fan', bounce: 0.6 }); if (def.fan.tall) s.push({ lo: [fx * k - 0.013, 0, fz - 0.013], hi: [fx * k + 0.013, t, fz + 0.013], name: 'pole', bounce: 0.4 }); }
    world.solids = s;
  }

  /** Go somewhere: fade out, build it, fade back in. */
  async function go(room, then) {
    const id = ++loading; ready = false; hand = null; grab = null;
    if (opts.at !== room || !scene.room) {
      dimTo = 0; await new Promise((ok) => setTimeout(ok, scene.room ? 170 : 0)); if (id !== loading) return;
      scene.asked = room;
      try { await scene.enter(room); } catch (e) { $('boot').hidden = false; return; }
      if (id !== loading) return;
      opts.at = room; atmosphere();
    }
    world = new E.World(); bin = world.bins[0]; Object.assign(who, { yaw: 0, nod: 0, brow: 0, cross: 0 }); $('talk').classList.remove('on');
    then(); settle(); dimTo = 1; ready = true;
  }

  function moveBin(x, y, z) { const dx = x - bin.x, dy = y - bin.y, dz = z - bin.z; if (!dx && !dy && !dz) return; bin.x = x; bin.y = y; bin.z = z; for (const b of world.balls) if (b.bin === bin) { b.p[0] += dx; b.p[1] += dy; b.p[2] += dz; } }

  /* ----------------------------------------------------------
     4. Shots: where the bin is, and how hard it's blowing
     ---------------------------------------------------------- */

  let wind = 0, windNow = 0, gusty = false, goal = null, slide = null, trick = null, tries = 0;
  let streak = 0, rush = null, waiting = 0, thrown = null;

  function nextShot(first) {
    if (mode === 'tricks') return;
    const n = mode === 'rush' ? 6 + rush.score * 0.5 : streak, most = Math.min(5.6, 1.4 + n * 0.26), old = wind;
    for (let i = 0; i < 8; i++) { wind = (0.2 + Math.random() * (most - 0.2)) * (Math.random() < 0.5 ? -1 : 1); if (Math.abs(wind - old) > 0.7) break; }
    if (first) wind = Math.abs(wind) * 0.6;
    const far = mode === 'rush' ? Math.random() * 0.9 : clamp((n - 4) * 0.06, 0, 1) * Math.random();
    goal = [0, 0, -2.95 - far]; if (first) { moveBin(...goal); goal = null; }
    slide = mode === 'streak' && n >= 20 ? [0.10 + Math.min(0.24, (n - 20) * 0.012), 1.2] : null;
    // Anything lying where the bin is about to stand gets kicked away.
    if (goal) for (const b of world.balls) if (b.bin !== bin && b.state === 'rest' && Math.hypot(b.p[0], b.p[2] - goal[2]) < 0.26) b.going = true;
  }

  const LIE = { paper: 0.052, cup: 0.062, banana: 0.053, plane: 0.032 };
  function handUp() {
    const thing = trick && trick.thing ? trick.thing : mode === 'home' ? 'paper' : trick ? 'paper' : opts.thing;
    const a = Math.random() * 6.28, turn = thing === 'plane' ? [0, 0, 0, 1] : [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
    hand = { thing, p: [0, 0.80 + LIE[thing], -0.58], q: turn, s: 0, k: 0, live: true, at: 0, dx: 0, dy: 0, tx: 0, ty: 0 };
    sound.fold(thing);
  }

  function throwNow(aim, power) {
    const from = [...hand.p], b = world.throwIt(hand.thing, aim, power, { from, q: hand.q, D: from[2] - bin.z });
    b.wind = windNow; hand = null; thrown = b; b.nudge = Math.random() * 3 + 1 | 0;
    if (mode !== 'home') { stats.thrown++; tries++; $('tell').textContent = ''; if (rush && !rush.on) rush.on = true; }
    sound.whoosh(power); who.pop = Math.max(who.pop, 0.2); return b;
  }

  function scored(b, now) {
    const clean = !b.rims && !b.touched.length, bank = b.touched.some((n) => n !== 'pole' && n !== 'desk');
    const x = clamp(bin.x * 0.6, -0.8, 0.8); sound.drop(b.thing, x);
    if (mode === 'home') return;
    if (trick && trick.via && !b.touched.includes(trick.via)) { pop('Off the wall first'); say('In, but it has to bounce off the wall first'); missed(b, now, true); return; }
    stats.binned++; if (clean) stats.swish++;
    const word = bank ? 'Off the furniture!' : clean ? 'Swish!' : b.rims > 2 ? 'Rattled in!' : '';
    if (mode === 'streak') {
      streak++; const best = stats.best[opts.at] || 0; if (streak > best) stats.best[opts.at] = streak;
      pop(streak === best + 1 && best > 2 ? 'New best!' : word || (streak % 5 === 0 ? streak + ' in a row!' : '')); say(`In. Streak ${streak}`);
      sound.score(streak); if (streak % 5 === 0) { speak('good', now); if (streak % 10 === 0) sound.cheer(); }
    } else if (mode === 'rush') {
      const n = clean ? 2 : 1; rush.score += n; rush.in++; pop(clean ? 'Swish! +2' : bank ? 'Off the furniture! +1' : '+1'); say(`${rush.score} points`); sound.score(rush.score); if (Math.random() < 0.15) speak('good', now);
    } else {
      const n = tries === 1 ? 3 : tries === 2 ? 2 : 1, i = Tricks.indexOf(trick), before = stats.stars[i] || 0; stats.stars[i] = Math.max(before, n);
      pop('★'.repeat(n)); say(`In, on try ${tries}. ${n} star${n > 1 ? 's' : ''}`); sound.cheer(); speak('good', now); trick.won = true;
      $('b-next').textContent = i + 1 < Tricks.length ? 'Next shot' : 'All the shots'; $('b-next').hidden = false;
    }
    keepStats(); hudUp(true); unlock(); if (mode !== 'tricks') { waiting = 0.30; nextShot(); }
  }

  function missed(b, now, quiet) {
    if (mode === 'home') return;
    if (!quiet) say(b.gone ? 'Over the edge' : 'Missed');
    if (mode === 'streak') { if (streak > 1) { pop(`Streak over: ${streak}`); say(`Missed. Streak over at ${streak}`); } if (streak > 4) sound.sad(); streak = 0; }
    if (!b.said && Math.random() < 0.34) { b.said = true; speak('miss', now); }
    keepStats(); hudUp(); waiting = 0.20; if (mode !== 'tricks') nextShot();
  }

  function unlock() { for (const [k, t] of Object.entries(THING)) if (t.need && stats.binned === t.need) setTimeout(() => { $('tell').textContent = `New to throw: ${t.name.toLowerCase()}. It’s on the first screen.`; sound.cheer(); setTimeout(() => { if (/^New/.test($('tell').textContent)) $('tell').textContent = ''; }, 4200); }, 700); }

  /* ----------------------------------------------------------
     5. The flick
     ---------------------------------------------------------- */

  let grab = null;
  const stage = $('stage');
  stage.addEventListener('pointerdown', (e) => {
    if (grab || !hand || !ready || mode === 'home') return;
    try { stage.setPointerCapture(e.pointerId); } catch { /* already gone */ }
    grab = { id: e.pointerId, at: [[e.clientX, e.clientY, e.timeStamp]] };
  });
  stage.addEventListener('pointermove', (e) => {
    if (!grab || grab.id !== e.pointerId) return;
    const l = e.getCoalescedEvents ? e.getCoalescedEvents() : []; for (const p of l.length ? l : [e]) grab.at.push([p.clientX, p.clientY, p.timeStamp]);
    if (hand) { const [x0, y0] = grab.at[0], k = px(hand.p) || 1; hand.tx = clamp((e.clientX - x0) / k * 0.4, -0.07, 0.07); hand.ty = clamp((y0 - e.clientY) / k * 0.35, -0.004, 0.09); }
  });
  const px = (p) => { const a = scene.toScreen(p[0] - 0.5, p[1], p[2]), b = scene.toScreen(p[0] + 0.5, p[1], p[2]); return Math.hypot(b[0] - a[0], b[1] - a[1]); };

  /** Read a flick: its fastest moment near the end gives the force, and where it was heading gives the aim. */
  function readFlick(at) {
    const end = at[at.length - 1], start = at[0]; let best = 0, vx = 0, vy = 0;
    for (let i = at.length - 1; i > 0 && end[2] - at[i][2] < 130; i--) for (let j = i - 1; j >= 0; j--) { const dt = at[i][2] - at[j][2]; if (dt < 28 && j > 0) continue; const d = Math.max(dt, 8), x = (at[i][0] - at[j][0]) / d * 1000, y = (at[i][1] - at[j][1]) / d * 1000, v = Math.hypot(x, y); if (v > best) { best = v; vx = x; vy = y; } break; }
    const dx = end[0] - start[0], dy = end[1] - start[1], l = Math.hypot(dx, dy);
    if (l < 22 || best < 160 || vy > -60) return null;
    const ux = vx / best * 0.65 + dx / l * 0.35, uy = vy / best * 0.65 + dy / l * 0.35; if (uy > -0.2) return null;
    return { v: best, slope: clamp(ux / -uy, -2.2, 2.2) };
  }
  function release(e) {
    if (!grab || grab.id !== e.pointerId) return;
    const g = grab; grab = null; if (!hand) return;
    if (e.type === 'pointerup') g.at.push([e.clientX, e.clientY, e.timeStamp]);
    const f = readFlick(g.at); if (!f) { hand.tx = hand.ty = 0; return; }
    // The ball heads for the spot your finger was pointing at, level with the bin.
    const [bx, by] = scene.toScreen(0, 0.852, -0.58), rim = bin.y + E.BIN.H, [cx, cy] = scene.toScreen(0, rim, bin.z), k = px([0, rim, bin.z]);
    if (!opts.learnt) opts.flick = clamp(f.v, 450, 2600);
    const power = f.v / opts.flick, aim = clamp((bx + f.slope * (by - cy) - cx) / k, -3, 3);
    // Learn how this person usually flicks, so an ordinary flick is always about right.
    if (power > 0.35 && power < (trick && trick.via ? 1.3 : 2)) { opts.learnt = (opts.learnt || 0) + 1; opts.flick = clamp(opts.flick + (f.v - opts.flick) * Math.max(0.05, 0.4 / opts.learnt), 450, 3200); }
    window.__last = { aim, power, v: f.v }; throwNow(aim, power);
  }
  stage.addEventListener('pointerup', release); stage.addEventListener('pointercancel', release);
  stage.addEventListener('touchend', (e) => e.preventDefault(), { passive: false });

  /* ----------------------------------------------------------
     6. What floats over the room
     ---------------------------------------------------------- */

  const say = (t) => { $('say').textContent = t; };
  function pop(t) { if (!t) return; const p = $('pop'), [x, y] = scene.toScreen(bin.x, bin.y + 0.62, bin.z); p.textContent = t; p.classList.remove('go'); const w = p.offsetWidth; p.style.left = clamp(x - w / 2, 10, Math.max(10, W - w - 10)) + 'px'; p.style.top = Math.max(118, y - 34) + 'px'; p.classList.add('go'); }
  function hudUp(bump) {
    const s = $('score'), b = s.firstElementChild, m = s.lastElementChild; b.className = mode === 'tricks' ? 'name' : '';
    if (mode === 'streak') { b.textContent = streak; m.textContent = `Best ${stats.best[opts.at] || 0}`; }
    else if (mode === 'rush') { b.textContent = rush.score; m.textContent = `${Math.ceil(rush.left)} s`; }
    else if (mode === 'tricks') { b.textContent = trick.name; m.textContent = `Shot ${Tricks.indexOf(trick) + 1}, ${tries ? `try ${tries + (trick.won ? 0 : 1)}` : 'first try'}`; }
    if (bump && mode !== 'tricks') { s.classList.remove('up'); void s.offsetWidth; s.classList.add('up'); }
  }
  let shown = '';
  function overlay(now) {
    const w = $('wind'), [x, y] = scene.toScreen(bin.x, bin.y, bin.z + 0.30), v = Math.abs(windNow), key = v < 0.05 ? '' : (windNow < 0 ? '-' : '') + v.toFixed(1);
    const beside = W > H ? scene.toScreen(bin.x + 0.36, bin.y + 0.20, bin.z) : null;                   // short screens have no room under the bin
    w.style.transform = beside ? `translate(${(beside[0] + 34).toFixed(1)}px,${beside[1].toFixed(1)}px) translate(-50%,-50%)` : `translate(${x.toFixed(1)}px,${(y + 6).toFixed(1)}px) translateX(-50%)`;
    if (key !== shown) { shown = key; w.className = key ? '' : 'calm'; w.lastElementChild.textContent = key ? v.toFixed(1) : 'No wind'; const a = w.firstElementChild; a.style.transform = `scale(${(windNow < 0 ? -1 : 1) * (0.55 + v * 0.13)}, ${0.7 + v * 0.07})`; w.setAttribute('aria-label', key ? `Wind ${v.toFixed(1)} to the ${windNow < 0 ? 'left' : 'right'}` : 'No wind'); }
    const t = $('talk'); if (t.classList.contains('on')) { if (now > talkUntil) t.classList.remove('on'); else { const d = ROOM[opts.at].who, p = scene.toScreen(d.at[0], d.at[1] + (d.cat ? 0.5 : 1.42), d.at[2]), tw = t.offsetWidth, l = clamp(p[0] - 30, 8, W - tw - 8); t.style.left = l + 'px'; t.style.top = Math.max(8, p[1] - t.offsetHeight - 8) + 'px'; t.style.setProperty('--tail', clamp(p[0] - l - 6, 12, tw - 26) + 'px'); } }
  }

  /* ----------------------------------------------------------
     7. Every frame
     ---------------------------------------------------------- */

  function frameCam(dt) {
    const wide = W > H, tv = wide ? 0.50 : clamp(0.306 * H / W, 0.50, 0.68), k = 1 - Math.exp(-dt * 5), home = mode === 'home';
    cam.fov = Math.atan(tv) * 2; const pitch = 0.66 - Math.atan(tv * 0.71);
    const b = thrown && !thrown.done ? thrown : null, tx = b ? clamp(b.p[0] * 0.035, -0.05, 0.05) : 0, ty = b ? clamp((b.p[1] - 0.8) * 0.03, 0, 0.045) : 0, tz = b ? -0.10 : 0;
    if (!calm.matches) { look.x += (tx - look.x) * k; look.y += (ty - look.y) * k; look.z += (tz - look.z) * k; }
    const drift = home && !calm.matches ? Math.sin(clock * 0.22) : 0;
    cam.eye = [look.x * 0.8 + drift * 0.16, 1.30, look.z]; cam.yaw = drift * 0.035 - look.x * 0.4; cam.pitch = pitch - look.y;
    cam.sx = home && wide ? 0.42 : 0; cam.sy = home && !wide ? -0.22 : 0;
    const train = opts.at === 'train' && !calm.matches; cam.roll = train ? Math.sin(clock * 0.9) * 0.010 + Math.sin(clock * 2.3) * 0.004 : 0; if (train) cam.eye[1] += Math.sin(clock * 11) * 0.0012;
  }

  /** The person (or cat) watches the paper, and has opinions. */
  function watch(dt) {
    const d = ROOM[opts.at].who, b = thrown, on = b && b.age < 2.2, k = 1 - Math.exp(-dt * (on ? 9 : 2.5)); let yaw = Math.sin(clock * 0.37) * 0.16, nod = d.cat ? 0 : 0.14;
    if (on) { const dx = b.p[0] - d.at[0], dy = b.p[1] - d.at[1] - (d.cat ? 0.35 : 1.15), dz = b.p[2] - d.at[2]; yaw = clamp(Math.atan2(dx, dz) - d.ry, -1.0, 1.0); nod = clamp(-Math.atan2(dy, Math.hypot(dx, dz)) * 0.8, -0.5, 0.5); }
    who.cross = Math.max(0, who.cross - dt * 0.45); who.pop = Math.max(0, who.pop - dt * 3.2);
    who.yaw += (yaw - who.yaw) * k; who.nod += (nod - who.nod) * k; who.tilt = Math.sin(clock * 30) * 0.10 * Math.max(0, who.cross - 0.6); who.hop = Math.sin(who.pop * Math.PI) * 0.022; who.brow += ((who.cross > 0.1 ? -0.9 : on ? 0.8 : 0) - who.brow) * k; who.lean = -0.10 * Math.max(0, who.cross - 0.7);
  }

  // Wisps in front of whichever fan is on.
  const wisps = Array.from({ length: 16 }, (_, i) => ({ u: Math.random(), y: 0.45 + Math.random() * 1.0, z: -2.5 - Math.random() * 1.1, s: 0.8 + Math.random() * 0.5, a: i }));
  function air(dt) {
    const v = Math.abs(windNow), out = []; if (v < 0.3 || (!fans && !gusty)) return out;
    const dir = Math.sign(windNow), glow = Math.min(0.17, 0.035 + v * 0.024) * (opts.at === 'rooftop' || opts.at === 'train' ? 0.6 : 1);
    for (const w of wisps) {
      w.u += dt * (0.35 + v * 0.22) * w.s; if (w.u > 1.25) { w.u = -0.1 * Math.random(); w.y = 0.45 + Math.random() * 1.0; w.z = -2.4 - Math.random() * 1.2; }
      const N = 7, len = 0.10 + v * 0.055, P = (i) => { const u = w.u - i / N * len; return [dir * lerp(-0.80, 1.0, u), w.y + Math.sin(u * 7 + w.a) * 0.025, w.z + Math.cos(u * 5 + w.a) * 0.03]; }, life = Math.sin(clamp(w.u, 0, 1) * Math.PI);
      for (let i = 0; i < N; i++) { const a = P(i), b = P(i + 1), ga = Math.sin(i / N * Math.PI) * glow * life, gb = Math.sin((i + 1) / N * Math.PI) * glow * life, h = 0.0065; const q = (p, e, g) => out.push(p[0], p[1] + (e - 0.5) * 2 * h, p[2], g, g, g, e); q(a, 0, ga); q(a, 1, ga); q(b, 1, gb); q(a, 0, ga); q(b, 1, gb); q(b, 0, gb); }
    }
    return out;
  }

  let last = 0, spinL = 0, spinR = 0, vL = 1, vR = 1, demo = 0, quality = 1, slow = 0, tense = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const paused = !!document.querySelector('dialog[open]');
    if ((mode === 'home' || paused) && now - last < 30) return;             // half speed is plenty for the first screen
    const real = (now - last) / 1000, dt = Math.min(0.05, real); last = now;
    if (!scene.room) return; clock += dt; dim += (dimTo - dim) * (1 - Math.exp(-dt * 14));

    if (!paused && ready) {
      const g = gusty ? 1 + 0.30 * Math.sin(clock * 1.7) + 0.16 * Math.sin(clock * 3.9 + 1) : 1; windNow += (wind * g - windNow) * (1 - Math.exp(-dt * 7)); if (Math.abs(windNow - wind * g) < 0.02) windNow = wind * g;
      if (goal) { const k = 1 - Math.exp(-dt * 11), n = [bin.x, bin.y, bin.z].map((v, i) => lerp(v, goal[i], k)); if (Math.abs(n[2] - goal[2]) + Math.abs(n[0] - goal[0]) < 0.003) { moveBin(...goal); goal = null; } else moveBin(...n); }
      else if (slide) { slide[2] = (slide[2] || 0) + dt * slide[1]; moveBin((slide[3] || 0) + Math.sin(slide[2]) * slide[0], bin.y, bin.z); } else if (mode === 'streak' && bin.x) moveBin(bin.x * Math.max(0, 1 - dt * 8), bin.y, bin.z);
      for (const e of world.step(dt)) react(e, now);
      for (const b of world.balls) if (b.age > 0.42 && !b.k) b.k = b.nudge || 1;
      tidy(dt);
      if (waiting > 0 && (waiting -= dt) <= 0 && !(rush && rush.left <= 0)) handUp();
      if (hand) { hand.at += dt; const t = Math.min(1, hand.at / 0.24); hand.s = calm.matches ? 1 : Math.max(0.01, 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2); const k = 1 - Math.exp(-dt * 26); hand.dx += (hand.tx - hand.dx) * k; hand.dy += (hand.ty - hand.dy) * k; hand.p[0] = hand.dx; hand.p[1] = 0.80 + LIE[hand.thing] + hand.dy + (1 - t) * 0.05; }
      if (rush && rush.on) { const was = Math.ceil(rush.left); rush.left -= dt; if (Math.ceil(rush.left) !== was) { hudUp(); if (rush.left < 5 && rush.left > 0) sound.tick(); } if (rush.left <= 0) { rush.left = 0; hand = null; grab = null; if (!thrown || thrown.done || (tense += dt) > 1.8) endRush(); } }
      if (mode === 'home' && !calm.matches && (demo -= dt) <= 0) { if (hand) { const D = -0.58 - bin.z; throwNow(E.lean('paper', wind, D) + (Math.random() - 0.5) * 0.30, 0.9 + Math.random() * 0.3); demo = 1.5; } else { if (world.balls.length % 3 === 0) wind = (Math.random() * 6 - 3); handUp(); demo = 1.4; } }
    }
    watch(dt); const vl = fans ? (windNow > 0.05 ? 9 + windNow * 4.5 : 0.5) : 0, vr = fans ? (windNow < -0.05 ? 9 - windNow * 4.5 : 0.5) : 0; vL += (vl - vL) * Math.min(1, dt * 3); vR += (vr - vR) * Math.min(1, dt * 3); spinL += vL * dt; spinR += vR * dt; breeze();
    frameCam(dt); const balls = hand ? [...world.balls, hand] : world.balls;
    scene.draw({ t: clock, cam, bins: world.bins, balls: balls.filter((b) => !b.gone), who, fans, spinL, spinR, sway: cam.roll * 9, air: calm.matches ? [] : air(paused ? 0 : dt), dim, gain: 1 });
    if (mode !== 'home') overlay(now);
    // If this phone can't keep up, draw a little less sharply. (Low Power Mode's steady 30 a second is fine.)
    if (real > 0.037 && real < 0.2 && mode !== 'home' && !paused) { if (++slow > 30 && quality > 0.55) { quality -= 0.15; slow = 0; layout(); } } else if (slow > 0) slow -= 0.5;
  }

  /** Keep the floor from filling up for ever, and the bin from overflowing. */
  function tidy(dt) {
    const floor = world.balls.filter((b) => b.state === 'rest' && !b.bin && !b.going), inside = world.balls.filter((b) => b.bin && b.state === 'rest' && !b.going);
    if (floor.length > 12) floor[0].going = true; if (inside.length > 8) inside[0].s = 0;
    for (const b of world.balls) if (b.going) b.fade = (b.fade === undefined ? 1 : b.fade) - dt * 2.5;
    world.balls = world.balls.filter((b) => b.s !== 0 && !(b.fade < 0) && !(b.gone && b !== thrown));
  }

  function react(e, now) {
    const b = e.ball, x = clamp(b.p[0] * 0.6, -0.8, 0.8), far = clamp(1.25 + b.p[2] * 0.12, 0.4, 1);
    if (e.type === 'rim') sound.rim(e.v, x, b.thing); else if (e.type === 'rattle') sound.rattle(e.v, x, b.thing); else if (e.type === 'side') sound.rattle(e.v * 0.8, x, b.thing);
    else if (e.type === 'floor') sound.floor(e.v * far, x, b.thing); else if (e.type === 'in') scored(b, now); else if (e.type === 'miss') missed(b, now);
    else if (e.type === 'hit') {
      if (e.name === 'fan') sound.fan(x); else sound.floor(e.v * far, x, b.thing);
      if (mode === 'home') return;
      if (e.name === 'who') { if (!b.ouch) { b.ouch = b.said = true; stats.hits++; who.cross = 1.6; speak('hit', now); sound.ouch(opts.at); } }
      else if (['screen', 'sign', 'cooler', 'shelf', 'cabinet', 'vent'].includes(e.name) && !b.said && e.v > 1.2 && Math.random() < 0.5) { b.said = true; speak('thing', now); }
    }
  }

  function layout() {
    W = innerWidth; H = innerHeight; const most = 2.1e6;                      // enough for a sharp picture without cooking the phone
    scene.resize(W, H, Math.min(devicePixelRatio || 1, 3, Math.sqrt(most / (W * H))) * quality);
  }

  /* ----------------------------------------------------------
     8. Sound, synthesised so there are no files to cache
     ---------------------------------------------------------- */

  let audio = null, hiss = null, brown = null, bed = null, fanGain = null, master = null;
  function wakeAudio() {
    if (!opts.sound && !opts.room_) return;
    if (!audio) {
      const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return;
      // Mix with whatever the player is listening to, and obey the mute switch.
      try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* older iOS */ }
      audio = new Ctx(); master = audio.createDynamicsCompressor(); master.connect(audio.destination);
      const make = (s, f) => { const b = audio.createBuffer(1, audio.sampleRate * s, audio.sampleRate), d = b.getChannelData(0); f(d); return b; };
      hiss = make(1, (d) => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; });
      brown = make(4, (d) => { let v = 0; const n = d.length, k = audio.sampleRate / 4 | 0; for (let i = 0; i < n; i++) { v = (v + (Math.random() * 2 - 1) * 0.02) / 1.02; d[i] = v * 3.4; } for (let i = 0; i < k; i++) { const t = i / k; d[i] = d[i] * t + d[n - k + i] * (1 - t); } });
      atmosphere();
    }
    if (audio.state !== 'running') audio.resume().then(atmosphere).catch(() => {});
  }
  const heard = () => audio && opts.sound && audio.state === 'running' && mode !== 'home';
  function out(vol, len, delay, pan) { const t = audio.currentTime + delay, g = audio.createGain(); g.gain.setValueAtTime(Math.max(0.0002, vol), t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); if (pan && audio.createStereoPanner) { const p = audio.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(master); } else g.connect(master); return { t, g }; }
  function tone(freq, to, len, vol, delay = 0, pan = 0, type = 'sine') { if (!heard()) return; const { t, g } = out(vol, len, delay, pan), o = audio.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len); o.connect(g); o.start(t); o.stop(t + len + 0.02); }
  function noise(freq, q, len, vol, delay = 0, pan = 0, to = 0) { if (!heard()) return; const { t, g } = out(vol, len, delay, pan), s = audio.createBufferSource(), f = audio.createBiquadFilter(); s.buffer = hiss; f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + len); f.Q.value = q; s.connect(f).connect(g); s.start(t, Math.random() * 0.5, len + 0.05); }
  const rustle = (n, vol, pan, d = 0) => { for (let i = 0; i < n; i++) noise(2200 + Math.random() * 4200, 1.2, 0.02 + Math.random() * 0.03, vol * (0.4 + Math.random() * 0.6), d + i * 0.017 + Math.random() * 0.012, pan); };
  const NOTE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  const sound = {
    tick: () => tone(1250, 1180, 0.05, 0.10, 0, 0, 'triangle'), tap: () => rustle(2, 0.10, 0),
    fold: (th) => (th === 'cup' ? tone(420, 260, 0.06, 0.10) : th === 'banana' ? noise(500, 1, 0.06, 0.12) : rustle(th === 'plane' ? 3 : 7, 0.16, 0)),
    whoosh: (p) => noise(500, 0.8, 0.26, 0.20 * clamp(p, 0.5, 1.4), 0, 0, 1700),
    rim: (v, x, th) => { const k = clamp(v * 0.12, 0.04, 0.4), metal = opts.at === 'rooftop' ? 1.25 : 1; for (const [f, a, l] of [[1180, 1, 0.24], [2790, 0.5, 0.15], [4310, 0.25, 0.09]]) tone(f * metal, f * metal * 0.995, l, k * a * 0.5, 0, x); if (th !== 'cup') rustle(2, k, x); else tone(330, 210, 0.07, k, 0, x); },
    rattle: (v, x, th) => { const k = clamp(v * 0.11, 0.03, 0.4); tone(170 + Math.random() * 40, 92, 0.11, k * 1.4, 0, x); noise(700, 1.4, 0.07, k * 1.1, 0, x); if (th !== 'cup') rustle(3, k * 0.6, x); },
    drop: (th, x) => { tone(150, 74, 0.17, 0.34, 0.02, x); noise(520, 1.1, 0.12, 0.30, 0.02, x); rustle(5, 0.12, x, 0.03); },
    floor: (v, x, th) => { const k = clamp(v * 0.075, 0.02, 0.3); if (th === 'cup') { tone(520, 300, 0.06, k * 1.2, 0, x, 'triangle'); noise(1500, 1, 0.04, k, 0, x); } else if (th === 'banana') noise(420, 1.4, 0.11, k * 2.2, 0, x); else { noise(1300, 0.8, 0.045, k * 1.3, 0, x); rustle(2, k, x); } },
    fan: (x) => { for (let i = 0; i < 7; i++) tone(900 + i * 60, 700, 0.03, 0.12 * (1 - i / 8), i * 0.028, x, 'square'); },
    ouch: (r) => (r === 'rooftop' ? noise(3800, 0.7, 0.45, 0.25) : tone(r === 'classroom' ? 420 : 250, r === 'classroom' ? 300 : 160, 0.16, 0.16, 0, -0.3, 'triangle')),
    score: (n) => { const f = 392 * 2 ** (NOTE[Math.min(n - 1, 10)] / 12); tone(f, f, 0.38, 0.13, 0.05, 0, 'triangle'); tone(f * 1.5, f * 1.5, 0.45, 0.08, 0.12, 0, 'triangle'); },
    cheer: () => [0, 4, 7, 12, 16].forEach((n, i) => { const f = 523 * 2 ** (n / 12); tone(f, f, 0.5, 0.11, 0.1 + i * 0.07, 0, 'triangle'); }), sad: () => [5, 3, 0].forEach((n, i) => { const f = 196 * 2 ** (n / 12); tone(f, f * 0.97, 0.36, 0.12, i * 0.15, 0, 'triangle'); }),
  };

  /** The noise each place makes when nobody's throwing anything. */
  let chatter = 0;
  function atmosphere() {
    if (!audio || audio.state !== 'running') return;
    if (bed) { bed.g.gain.setTargetAtTime(0, audio.currentTime, 0.2); const o = bed; setTimeout(() => o.all.forEach((s) => { try { s.stop(); } catch { /* done */ } }), 900); bed = null; fanGain = null; } clearInterval(chatter);
    if (!opts.room_ || !opts.at || mode === 'home') return;
    const g = audio.createGain(), all = []; g.gain.value = 0; g.gain.setTargetAtTime(1, audio.currentTime, 0.6); g.connect(master);
    const layer = (buf, type, freq, q, vol) => { const s = audio.createBufferSource(), f = audio.createBiquadFilter(), v = audio.createGain(); s.buffer = buf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; v.gain.value = vol; s.connect(f).connect(v).connect(g); s.start(); all.push(s); return { f, v }; };
    const wave = (hz, param, by) => { const o = audio.createOscillator(), a = audio.createGain(); o.frequency.value = hz; a.gain.value = by; o.connect(a).connect(param); o.start(); all.push(o); };
    const at = opts.at, away = (f, vol) => { if (audio && audio.state === 'running' && opts.room_ && mode !== 'home') f(vol); }, bit = (freq, to, len, vol, d, type) => { const { t, g: e } = out(vol, len, d, Math.random() - 0.5), o = audio.createOscillator(); o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len); o.connect(e); o.start(t); o.stop(t + len); }, puff = (freq, q, len, vol, d) => { const { t, g: e } = out(vol, len, d, Math.random() - 0.5), s = audio.createBufferSource(), f = audio.createBiquadFilter(); s.buffer = hiss; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; s.connect(f).connect(e); s.start(t, Math.random() * 0.5, len + 0.05); };
    if (at === 'office') { layer(brown, 'lowpass', 260, 0.5, 0.10); chatter = setInterval(() => away(() => { if (Math.random() < 0.5) { const n = 3 + Math.random() * 9 | 0; for (let i = 0; i < n; i++) puff(2400 + Math.random() * 900, 2, 0.022, 0.035, i * (0.09 + Math.random() * 0.06)); } else if (Math.random() < 0.10) for (let k = 0; k < 2; k++) for (let i = 0; i < 9; i++) bit(i % 2 ? 1480 : 1180, i % 2 ? 1480 : 1180, 0.05, 0.010, k * 0.7 + i * 0.045); }), 1700); }
    else if (at === 'classroom') { layer(brown, 'bandpass', 420, 0.7, 0.10); chatter = setInterval(() => away(() => { if (Math.random() < 0.55) { const f = 2600 + Math.random() * 1500; for (let i = 0; i < 2 + Math.random() * 4; i++) bit(f, f * (1.15 + Math.random() * 0.3), 0.07, 0.012, i * 0.13); } else if (Math.random() < 0.3) for (let i = 0; i < 4; i++) puff(3200, 3, 0.07, 0.022, i * 0.16); }), 2100); }
    else if (at === 'rooftop') { const a = layer(brown, 'bandpass', 380, 0.8, 0.34); wave(0.13, a.f.frequency, 170); wave(0.21, a.v.gain, 0.14); layer(brown, 'lowpass', 120, 0.5, 0.30); chatter = setInterval(() => away(() => { if (Math.random() < 0.16) { const f = 330 + Math.random() * 60; bit(f, f * 0.98, 0.5, 0.010, 0, 'triangle'); } }), 2600); }
    else { const a = layer(brown, 'lowpass', 170, 0.8, 0.55); wave(0.4, a.v.gain, 0.12); layer(hiss, 'bandpass', 900, 0.6, 0.006); chatter = setInterval(() => away(() => [0, 0.13, 0.62, 0.75].forEach((d, i) => { bit(92 - (i % 2) * 12, 52, 0.09, 0.13, d); puff(420, 1.2, 0.05, 0.05, d); })), 1650); }
    fanGain = layer(brown, 'bandpass', 620, 0.6, 0.02).v; bed = { g, all };
  }
  function breeze() { if (fanGain && audio) fanGain.gain.setTargetAtTime(0.02 + Math.abs(windNow) * 0.065, audio.currentTime, 0.15); }
  // iOS only lets sound start from a finished tap.
  document.addEventListener('pointerup', wakeAudio); document.addEventListener('touchend', wakeAudio);

  /* ----------------------------------------------------------
     9. Starting, stopping and the sheets
     ---------------------------------------------------------- */

  function play(m, i = 0) {
    mode = m; streak = 0; tries = 0; rush = m === 'rush' ? { left: 60, score: 0, in: 0, on: false } : null; tense = 0; slide = null; goal = null; thrown = null; waiting = 0; wind = windNow = 0;
    trick = m === 'tricks' ? Tricks[i] : null; if (trick) trick.won = false;
    $('home').hidden = true; $('app').hidden = false; $('b-next').hidden = true; $('pop').classList.remove('go'); shown = null;
    const room = trick ? trick.room : opts.room; fans = !trick || trick.fans !== false; gusty = !!ROOM[room].gust && !(trick && trick.steady);
    $('tell').textContent = trick ? trick.say : m === 'rush' ? 'Swishes count double. The clock starts with your first throw.' : stats.thrown < 4 ? 'Flick up to throw. Aim into the wind.' : gusty && !stats.best[room] ? 'It’s gusty here. Watch the arrow, then flick.' : '';
    go(room, () => { if (trick) { moveBin(...trick.bin); wind = trick.wind; if (trick.via) { world.via = trick.via; world.soft = 0.7; } if (trick.slide) slide = [...trick.slide, 0, trick.bin[0]]; } else nextShot(true); windNow = wind; handUp(); hudUp(); });
    atmosphere();
  }
  function home() {
    mode = 'home'; rush = null; trick = null; slide = null; goal = null; fans = true; gusty = false; wind = windNow = 1.6; waiting = 0; thrown = null; demo = 0.8;
    $('app').hidden = true; $('home').hidden = false; homeText(); atmosphere();
    go(opts.room, () => { moveBin(0, 0, -3.0); handUp(); });
  }
  function homeText() {
    const r = ROOM[opts.room], p = $('place').children[1], b = stats.best[opts.room] || 0, u = stats.rush[opts.room] || 0, s = Object.values(stats.stars).reduce((a, n) => a + n, 0);
    p.firstElementChild.textContent = r.name; p.lastElementChild.textContent = r.note; $('h-streak').lastElementChild.textContent = b ? `Best streak ${b}` : ''; $('h-rush').lastElementChild.textContent = u ? `Best ${u}` : 'No best yet'; $('h-tricks').lastElementChild.textContent = `${s} of ${Tricks.length * 3} stars`;
  }
  const ids = Object.keys(ROOM), turn = (d) => { opts.room = ids[(ids.indexOf(opts.room) + d + ids.length) % ids.length]; keepOpts(); sound.tap(); homeText(); demo = 1; go(opts.room, () => { moveBin(0, 0, -3.0); handUp(); }); };
  $('p-prev').addEventListener('click', () => turn(-1)); $('p-next').addEventListener('click', () => turn(1));
  $('h-streak').addEventListener('click', () => play('streak')); $('h-rush').addEventListener('click', () => play('rush'));

  function endRush() {
    const n = rush.score, best = stats.rush[opts.at] || 0, all = tries; mode = 'over'; stats.rush[opts.at] = Math.max(best, n); keepStats();
    $('t-over').textContent = n > best && best ? 'New best' : 'Time’s up'; $('over-score').textContent = n; figures('over-list', [['In the bin', `${rush.in} of ${all}`], [`Best in the ${ROOM[opts.at].name.toLowerCase()}`, Math.max(best, n)]]); (n > best ? sound.cheer : sound.sad)(); rush = null; keepOpts(); open('d-over');
  }
  let left = false;
  $('over-again').addEventListener('click', () => { left = true; $('d-over').close(); play('rush'); }); $('over-home').addEventListener('click', () => $('d-over').close());
  $('d-over').addEventListener('close', () => { if (!left) home(); left = false; });
  $('b-next').addEventListener('click', () => { const i = Tricks.indexOf(trick) + 1; if (i < Tricks.length) play('tricks', i); else { home(); showTricks(); } });

  function open(id) { if (!document.querySelector('dialog[open]')) $(id).showModal(); }
  document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) { d.close(); return; }
    if (e.target !== d) return; const r = d.getBoundingClientRect();   // a tap on the backdrop lands on the dialog itself
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close();
  }));
  function figures(id, list) { $(id).textContent = ''; for (const [name, value] of list) { const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = name; dd.textContent = value; row.append(dt, dd); $(id).append(row); } }
  const boxes = { sound: 'sound', room: 'room_', talk: 'talk' };
  document.querySelectorAll('[data-opt]').forEach((el) => { const k = boxes[el.dataset.opt]; el.checked = opts[k]; el.addEventListener('change', () => { opts[k] = el.checked; keepOpts(); if (!opts.talk) $('talk').classList.remove('on'); wakeAudio(); atmosphere(); }); });
  $('b-menu').addEventListener('click', () => { if (mode === 'over') return; $('t-menu').textContent = 'Paused'; $('m-game').hidden = false; open('d-menu'); });
  $('h-options').addEventListener('click', () => { $('t-menu').textContent = 'Options'; $('m-game').hidden = true; open('d-menu'); });
  $('m-again').addEventListener('click', () => { $('d-menu').close(); play(mode, trick ? Tricks.indexOf(trick) : 0); });
  $('m-home').addEventListener('click', () => { $('d-menu').close(); home(); });

  function showTricks() {
    const el = $('tricks'); el.textContent = '';
    for (const id of ids) { const h = document.createElement('h3'), g = document.createElement('div'); h.textContent = ROOM[id].name; Tricks.forEach((t, i) => { if (t.room !== id) return; const b = document.createElement('button'), s = document.createElement('small'), n = stats.stars[i] || 0; b.type = 'button'; b.textContent = i + 1; s.textContent = '★'.repeat(n); b.append(s); b.className = n ? 'done' : ''; b.setAttribute('aria-label', `${i + 1}, ${t.name}, ${n ? `${n} star${n > 1 ? 's' : ''}` : 'not done'}`); b.addEventListener('click', () => { $('d-tricks').close(); play('tricks', i); }); g.append(b); }); el.append(h, g); }
    open('d-tricks');
  }
  $('h-tricks').addEventListener('click', showTricks);

  const ABOUT = { paper: 'The classic', cup: 'Heavy and bouncy', banana: 'Flops, never rolls', plane: 'Slow, hates wind' };
  function showThings() {
    const el = $('things'); el.textContent = ''; const shots = scene.room ? scene.portraits(Object.keys(THING)) : {}; layout();
    for (const [k, t] of Object.entries(THING)) { const b = document.createElement('button'), i = document.createElement('i'), n = document.createElement('b'), s = document.createElement('small'), locked = stats.binned < t.need; b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', opts.thing === k); b.disabled = locked; if (shots[k]) i.style.backgroundImage = `url(${shots[k]})`; n.textContent = t.name; s.textContent = locked ? `${t.need - stats.binned} more in the bin` : ABOUT[k]; b.append(i, n, s); b.addEventListener('click', () => { opts.thing = k; keepOpts(); sound.tap(); [...el.children].forEach((x) => x.setAttribute('aria-checked', x === b)); }); el.append(b); }
    open('d-things');
  }
  $('h-things').addEventListener('click', showThings);

  const reset = $('s-reset'), calmReset = () => { reset.textContent = 'Reset stats'; delete reset.dataset.sure; };
  function showStats() {
    const list = [['Thrown', stats.thrown], ['In the bin', stats.thrown ? `${stats.binned} (${Math.round(stats.binned / stats.thrown * 100)}%)` : 0], ['Swishes', stats.swish], ['Bystanders hit', stats.hits]];
    for (const id of ids) list.push([`${ROOM[id].name}: best streak, best rush`, `${stats.best[id] || 0}, ${stats.rush[id] || 0}`]); figures('s-list', list);
  }
  $('h-stats').addEventListener('click', () => { calmReset(); showStats(); open('d-stats'); });
  reset.addEventListener('click', () => { if (!reset.dataset.sure) { reset.dataset.sure = '1'; reset.textContent = 'Tap again to erase every score and star'; return; } stats = newStats(); opts.thing = 'paper'; keepStats(); keepOpts(); calmReset(); showStats(); homeText(); });

  /* ----------------------------------------------------------
     10. Living on a phone
     ---------------------------------------------------------- */

  ['gesturestart', 'contextmenu', 'dblclick'].forEach((type) => document.addEventListener(type, (e) => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', (e) => { if (!e.target.closest('dialog, #home')) e.preventDefault(); }, { passive: false });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && mode !== 'home' && !document.querySelector('dialog[open]')) { e.preventDefault(); $('b-menu').click(); } });
  const away = () => { keepOpts(); keepStats(); if (audio && audio.state === 'running') audio.suspend().catch(() => {}); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { away(); if (rush && rush.on && mode === 'rush') $('b-menu').click(); } else if (audio) audio.resume().then(atmosphere).catch(() => {}); });
  addEventListener('pagehide', away);
  new ResizeObserver(() => layout()).observe(document.body);
  scene.onback = () => { const id = opts.at; scene.room = null; scene.asked = id; scene.enter(id).catch(() => {}); };

  // On its own home-screen icon the game caches itself. Inside the arcade, the
  // arcade's worker already does.
  if (!embedded && 'serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

  window.__crumple = { get state() { return { mode, streak, rush, tries, trick, wind, windNow, ready, hand: !!hand, bin: { ...bin }, stats, opts, balls: world.balls.length, who: { ...who } }; }, set wind(v) { wind = windNow = v; }, set gusty(v) { gusty = v; }, lean: E.lean, scene };   // for testing
  if (!scene.gl) { $('boot-why').textContent = 'This browser can’t draw 3D (WebGL 2). An iPhone needs iOS 15 or later.'; $('boot').hidden = false; window.__booted = true; return; }
  delete opts.at; layout(); home(); requestAnimationFrame(frame);
  window.__booted = true;
})();
