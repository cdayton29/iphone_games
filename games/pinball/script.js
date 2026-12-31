/* ===========================================================
   PINBALL — the page: layout, touch, menus and high scores.
   engine.js runs the original game, screen.js draws it.
   =========================================================== */

import { Engine, STEP } from './engine.js';
import { Screen } from './screen.js';

const $ = (s) => document.querySelector(s), body = document.body;
const read = (k, d) => { try { return JSON.parse(localStorage.getItem('pinball.' + k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { v === null ? localStorage.removeItem('pinball.' + k) : localStorage.setItem('pinball.' + k, JSON.stringify(v)); } catch { /* private mode */ } };
const commas = (n) => Number(n).toLocaleString('en-US');
const RANKS = ['Cadet', 'Ensign', 'Lieutenant', 'Captain', 'Lt Commander', 'Commander', 'Commodore', 'Admiral', 'Fleet Admiral'];

const opts = Object.assign({ sound: 1, music: 1, smooth: 1, players: 1 }, read('options', {}));
let scores = read('scores', []).filter((s) => s && s.score > 0).slice(0, 5), stats = Object.assign({ games: 0, rank: 0 }, read('stats', {}));
let engine, screen, at = 'loading', last = 0, owed = 0, tick = 0, game = null, waiting = false, still = 0, lock = null;

/* ---------- where things go ---------- */

// pieces of the original 600 x 416 picture: x, y, width, height
const CUT = { all: [2, 0, 587, 416], table: [2, 0, 362, 416], logo: [394, 21, 188, 124], ball: [394, 146, 188, 40], score: [394, 190, 188, 36], info: [394, 232, 188, 58], mission: [394, 296, 188, 102], metal: [389, 60, 1, 1] };

const put = (el, x, y, w, h) => Object.assign($(el).style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h ? h + 'px' : '' });

function layout() {
  if (!screen) return;
  const s = getComputedStyle($('#safe')), [T, R, B, L] = ['Top', 'Right', 'Bottom', 'Left'].map((k) => parseFloat(s['padding' + k]) || 0);
  const W = innerWidth, H = innerHeight, w = W - L - R, h = H - T - B, title = at !== 'play', out = [];
  const piece = (name, x, y, width, more) => { const c = CUT[name]; out.push({ from: c, x, y, w: width, h: width * c[3] / c[2], ...more }); return width * c[3] / c[2]; };
  const metal = (x, y, a, b) => out.push({ from: CUT.metal, x, y, w: a, h: b });
  if (w > h * 1.05) {
    // wide: the original screen, whole, with room for thumbs either side
    const k = Math.min(h / 416, (w - 2 * 68) / 587), iw = 587 * k, x = L + (w - iw) / 2, y = T + (h - 416 * k) / 2, side = Math.min(120, (w - iw) / 2 - 8), key = Math.min(112, h * .32);
    piece('all', x, y, iw, { shakes: true });
    put('#pad-l', L + 4, H - B - key - 6, side, key); put('#pad-r', W - R - side - 4, H - B - key - 6, side, key); put('#plunger', W - R - side - 4, H - B - 146, side, 140);
    const col = side < 100; $('#nudge').style.flexDirection = col ? 'column' : 'row'; put('#nudge', L + 4 + (side - (col ? 44 : Math.min(side, 140))) / 2, H - B - key - (col ? 160 : 60), col ? 44 : Math.min(side, 140), col ? 144 : 44);
    put('#b-pause', W - R - 52, T + 8, 44, 44);
    put('#title', x + (394 - 2) * k, y + 232 * k, 188 * k, 166 * k); $('#title').classList.toggle('tight', 188 * k < 230);
    $('#tip').style.top = T + h * .42 + 'px';
  } else {
    // tall: score up beside the menu button, messages under it, then the table as big as it goes
    const k = Math.min(1.7, w / 390), g = 4 * k, bar = Math.max(52, 56 * Math.min(k, 1.25)), col = (w - 3 * g > 640 ? 320 : (w - 3 * g) / 2), panel = title ? 0 : col * 102 / 188 + 2 * g, floor = title ? 168 : 90;
    const head = title ? Math.min(250, w - 140, (h - bar - floor) * .34) * 124 / 188 + 16 : bar + panel, tw = Math.min(w, (h - head - floor) * 362 / 416), th = tw * 416 / 362, spare = h - head - th, foot = Math.min(spare, title ? 190 : 176 * Math.min(k, 1.2)), top = T + head + (spare - foot) / 2;
    piece('table', L + (w - tw) / 2, top, tw, { shakes: true });
    if (title) { const lw = (head - 16) * 188 / 124, x = L + (w - lw) / 2; metal(x - 4, T + 8, lw + 8, head - 8); piece('logo', x, T + 12, lw); }
    else {
      const sw = Math.min(col * 1.25, w - 104 - 56, (bar - 8) * 188 / 36), sh = sw * 36 / 188, x0 = L + (w - 2 * col - 3 * g) / 2, y0 = T + bar;
      metal(L + 102, T + (bar - sh) / 2 - 2, sw + 4, sh + 4); piece('score', L + 104, T + (bar - sh) / 2, sw);
      metal(x0, y0, 2 * col + 3 * g, panel - g / 2); const a = piece('ball', x0 + g, y0 + g, col); piece('info', x0 + g, y0 + g + a + col * 4 / 188, col); piece('mission', x0 + 2 * g + col, y0 + g, col);
    }
    const y = top + th + 6, fh = H - B - y - 6, pad = Math.min(170, (w - 3 * 44 - 40) / 2);
    put('#pad-l', L + 6, y, pad, fh); put('#pad-r', W - R - pad - 6, y, pad, fh); put('#plunger', W - R - pad - 6, y, pad, fh);
    $('#nudge').style.flexDirection = 'row'; put('#nudge', L + w / 2 - 72, y + Math.max(0, (fh - 44) / 2), 144, 44);
    put('#b-pause', W - R - 50, T + (bar - 44) / 2, 44, 44);
    put('#title', L + Math.max(12, (w - 420) / 2), y, Math.min(420, w - 24), H - B - y); $('#title').classList.remove('tight');
    $('#tip').style.top = top + th * .5 + 'px';
  }
  screen.pieces = out; screen.size(W, H, Math.min(devicePixelRatio || 1, 3)); draw();
}

function draw() { screen.draw(HEAPU8, engine.picture, engine.shift); }

/* ---------- running ---------- */

function go(where) { at = where; body.dataset.at = where; layout(); }
const live = () => (at === 'play' || at === 'title') && !document.hidden && !document.querySelector('dialog[open]');

function frame(now) {
  requestAnimationFrame(frame);
  if (!live()) { last = 0; return; }
  if (!last) { last = now; owed = STEP; }
  let dt = Math.min(70, now - last); last = now;
  const whole = Math.round(dt / STEP); if (whole > 0 && Math.abs(dt - whole * STEP) < 1.6) dt = whole * STEP;   // a steady screen gets a steady number of ticks
  owed += dt; pullOn(dt);
  while (owed >= STEP - .01) { owed -= STEP; engine.step(); if (at === 'play') watch(); if (!live()) break; }
  draw();
}

/** Follow the game: is a ball waiting, was there a promotion, is it over? */
function watch() {
  const state = engine.ending ? 0 : engine.waiting, w = state > 0; if (pulling?.fire) { if (state === 2) pulling.rest++; else { pulling.rest = 0; if (!pulling.sat) pulling.sat = engine.seat(); } if (pulling.rest > 6 || ++pulling.fire > 300) endPull(true); } still = w === waiting ? 0 : still + 1; if (still > 3) { still = 0; waiting = w; body.dataset.ball = w ? 'waiting' : ''; if (!w) { endPull(false); tip(); } else if (!stats.games && !read('taught', 0)) tip('Pull the plunger down, then let go'); }
  if (++tick % 12 || game.done) return;
  const info = engine.info, mission = engine.mission, both = [info, mission].filter(Boolean).join('. ').replace(/\s+/g, ' ');
  if (both !== game.said) { game.said = both; $('#say').textContent = both; const m = /Promotion to (.+)/.exec(both); if (m) for (let i = RANKS.length - 1; i > 0; i--) if (m[1].startsWith(RANKS[i])) { game.rank = Math.max(game.rank, i); break; } if (/TILT/.test(info)) navigator.vibrate?.(120); }
  if (tick % 240 === 0 && game.players === 1) write('live', engine.score);          // in case the phone closes us
  if (engine.ending && !game.ending) { game.ending = true; game.final = engine.scores; engine.setHighScores([2e9, 2e9, 2e9, 2e9, 2e9]); engine.release(); }
  else if (game.ending && !engine.ending) finish();
}

const ranked = (s) => s > 0 && (scores.length < 5 || s > scores[4].score);
function record(name, score) { const row = { name: name || 'Player 1', score }; scores.push(row); scores.sort((a, b) => b.score - a.score); scores.length = Math.min(5, scores.length); write('scores', scores); engine?.setHighScores(scores.map((s) => s.score)); return row; }
/** A game that never reached its end still counts. */
function bank() { const s = game ? (game.players === 1 && !game.done ? engine.score : 0) : read('live', 0); if (ranked(s)) record(read('name', ''), s); write('live', null); }

function start() {
  bank(); closeAll(); game = { players: +opts.players, rank: 0, said: '', ending: false, done: false }; engine.setHighScores(scores.map((s) => s.score));
  engine.toggle('sounds', +opts.sound); engine.toggle('music', +opts.music); engine.wake(true); engine.newGame(game.players); waiting = false; body.dataset.ball = ''; go('play'); awake();
}

function finish() {
  game.done = true; write('live', null); engine.setHighScores(scores.map((s) => s.score));
  stats.games++; stats.rank = Math.max(stats.rank, game.rank); write('stats', stats);
  const best = Math.max(...game.final), box = $('#over-body'); box.textContent = '';
  const el = (t, x, c) => { const e = document.createElement(t); e.textContent = x; if (c) e.className = c; return e; };
  if (game.players === 1) box.append(el('div', commas(best), 'big'), el('small', game.rank ? `You made ${RANKS[game.rank]}` : scores[0] && best < scores[0].score ? `Best: ${commas(scores[0].score)}` : 'Rank: Cadet'));
  else { const ol = document.createElement('ol'); game.final.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]).forEach(([s, i]) => { const li = document.createElement('li'); li.append(el('span', `Player ${i + 1}`), el('i', commas(s))); ol.append(li); }); box.append(ol); }
  game.todo = game.final.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]); setTimeout(() => { if (at === 'play' && game.done) { askName(); open('over'); } }, 500);
}
function askName() {
  let next; while ((next = game.todo[0]) && !ranked(next[0])) game.todo.shift();
  $('#over-name').hidden = !next; if (!next) return;
  $('#over-name label').textContent = game.players === 1 ? 'New high score. Your name:' : `Player ${next[1] + 1} made the high scores. Name:`;
  $('#name').value = game.players === 1 ? read('name', '') || 'Player 1' : `Player ${next[1] + 1}`;
}
function saveName() { const next = game?.todo?.shift(); if (!next || !ranked(next[0])) return; const name = $('#name').value.trim(); if (game.players === 1 && name) write('name', name); game.row = record(name || `Player ${next[1] + 1}`, next[0]); }

async function awake() { try { lock ??= await navigator.wakeLock?.request('screen'); lock?.addEventListener('release', () => { lock = null; }); } catch { lock = null; } }

/* ---------- menus ---------- */

const open = (id) => { const d = $('#' + id); if (d.open) return; if (id === 'scores') paintScores(); if (id === 'options') paintOptions(); engine.release(); endPull(false); engine.wake(false); d.showModal(); d.scrollTop = 0; };
function closed() { if (!document.querySelector('dialog[open]') && at === 'play' && !document.hidden) engine.wake(true); }
function closeAll() { document.querySelectorAll('dialog[open]').forEach((d) => d.close()); }
function pause() { if (at === 'play' && !game.done && !document.querySelector('dialog[open]')) open('paused'); }

function paintScores() {
  const ol = $('#table'); ol.textContent = '';
  for (let i = 0; i < 5; i++) { const s = scores[i], li = document.createElement('li'); for (const [t, x] of [['b', i + 1], ['span', s ? s.name : 'Nobody yet'], ['i', s ? commas(s.score) : '']]) { const e = document.createElement(t); e.textContent = x; li.append(e); } if (s && s === game?.row) li.className = 'new'; ol.append(li); }
  $('#stats').textContent = stats.games ? `${stats.games} game${stats.games === 1 ? '' : 's'} played. Highest rank: ${RANKS[stats.rank]}.` : ''; $('#b-clear').hidden = !scores.length; $('#b-clear').textContent = 'Clear high scores';
}
function paintOptions() { document.querySelectorAll('[data-opt]').forEach((r) => r.querySelectorAll('button').forEach((b) => { b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(+b.dataset.v === +opts[r.dataset.opt])); })); $('#opt-note').hidden = !(at === 'play' && !game.done && +opts.players !== game.players); }

function wire() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.open) open(b.dataset.open);
    else if (b.dataset.close !== undefined) b.closest('dialog').close();
    else if (b.parentElement.dataset.opt) { const k = b.parentElement.dataset.opt; opts[k] = +b.dataset.v; write('options', opts); paintOptions(); if (k === 'smooth') { screen.smooth = !!opts.smooth; draw(); } if (k === 'sound') engine.toggle('sounds', opts.sound); if (k === 'music') engine.toggle('music', opts.music); }
  });
  document.querySelectorAll('dialog').forEach((d) => { d.addEventListener('close', closed); d.addEventListener('click', (e) => { if (e.target === d && d.id !== 'over') { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } }); });
  $('#over').addEventListener('cancel', (e) => e.preventDefault());
  $('#b-start').onclick = start; $('#b-new').onclick = start; $('#b-resume').onclick = () => $('#paused').close(); $('#b-pause').onclick = pause;
  $('#over-name').addEventListener('submit', (e) => { e.preventDefault(); $('#name').blur(); saveName(); askName(); if ($('#over-name').hidden) open('scores'); });
  $('#b-again').onclick = () => { saveName(); start(); };
  $('#b-title').onclick = () => { saveName(); closeAll(); game = null; go('title'); engine.wake(false); };
  $('#b-clear').onclick = (e) => { if (e.target.textContent !== 'Clear them all?') { e.target.textContent = 'Clear them all?'; return; } scores = []; write('scores', null); engine.setHighScores([]); paintScores(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); engine.wake(false); if (game && !game.done && game.players === 1) write('live', engine.score); } else if (at === 'play') awake(); });
  window.addEventListener('pagehide', () => { if (game && !game.done && game.players === 1) write('live', engine.score); });
  new ResizeObserver(layout).observe(document.documentElement);
}

/* ---------- touch and keys ---------- */

let pulling = null;      // the finger or key on the plunger
function startPull(id, y) { if (pulling || !waiting) return; pulling = { id, y, power: 0, drag: false }; engine.key(2, true); $('#plunger').classList.add('on'); }
function pullOn(dt) { if (!pulling) return; if (!pulling.drag) pulling.power = Math.min(1, pulling.power + dt / 1300); engine.pull(pulling.power); $('#rod').style.setProperty('--pull', pulling.power.toFixed(3)); }
function endPull(fire) { if (!pulling) return; if (fire) { if (!pulling.fire && engine.waiting === 1) { Object.assign(pulling, { id: null, drag: true, fire: 1, rest: 0, sat: engine.seat() }); return; } engine.pull(pulling.power); write('taught', 1); navigator.vibrate?.(12); } pulling = null; engine.letGo(); $('#plunger').classList.remove('on'); $('#rod').style.setProperty('--pull', 0); }
function tip(t) { $('#tip').textContent = t || ''; $('#tip').hidden = !t; }

function wireInput() {
  const down = new Map(), count = {};      // finger → key; a flipper stays up while any finger holds it
  // the table tilts if a nudge is held a quarter second, too easy on glass: every touch is one short push
  const nudge = (k) => { if (engine.held.has(k)) return; engine.key(k, true); navigator.vibrate?.(15); setTimeout(() => engine.key(k, false), 110); };
  const press = (k, on) => { if (k > 2) return void (on && nudge(k)); count[k] = (count[k] || 0) + (on ? 1 : -1); if (count[k] < 0) count[k] = 0; engine.key(k, count[k] > 0); document.querySelectorAll(`#play [data-key="${k}"]`).forEach((e) => e.classList.toggle('on', count[k] > 0)); };
  document.querySelectorAll('#play [data-key]').forEach((el) => {
    el.addEventListener('pointerdown', (e) => { if (!live()) return; e.preventDefault(); if (down.has(e.pointerId)) return; down.set(e.pointerId, +el.dataset.key); press(+el.dataset.key, true); if (engine.audio?.state !== 'running') engine.wake(true); });
  });
  const up = (e) => { if (pulling?.id === e.pointerId) endPull(e.type === 'pointerup' || pulling.power > .1); const k = down.get(e.pointerId); if (k === undefined) return; down.delete(e.pointerId); press(k, false); };
  for (const n of ['pointerup', 'pointercancel']) window.addEventListener(n, up);
  const p = $('#plunger'); p.addEventListener('pointerdown', (e) => { if (!live()) return; e.preventDefault(); p.setPointerCapture?.(e.pointerId); startPull(e.pointerId, e.clientY); });
  p.addEventListener('pointermove', (e) => { if (pulling?.id !== e.pointerId) return; const d = e.clientY - pulling.y; if (pulling.drag || Math.abs(d) > 7) { pulling.drag = true; pulling.power = Math.max(0, Math.min(1, d / 80)); } });
  for (const n of ['touchstart', 'touchmove', 'contextmenu', 'dblclick', 'gesturestart']) document.addEventListener(n, (e) => { if (e.target.closest?.('#play') || n === 'gesturestart') e.preventDefault(); }, { passive: false });
  $('#b-pause').addEventListener('touchend', (e) => { e.preventDefault(); pause(); });

  const KEYS = { KeyZ: 0, ArrowLeft: 0, ShiftLeft: 0, Slash: 1, ArrowRight: 1, ShiftRight: 1, KeyX: 3, Period: 4, ArrowUp: 5 }, held = new Set();
  // registered before the engine loads, so nothing reaches its own key handling unless we send it
  const onKey = (e) => {
    if (e.engine) return; e.stopImmediatePropagation(); if (e.type === 'keypress') return; const on = e.type === 'keydown';
    if (!on && held.has(e.code)) { held.delete(e.code); if (e.code === 'Space' || e.code === 'ArrowDown') { if (pulling?.id === 'key') endPull(true); } else press(KEYS[e.code], false); return; }
    if (at !== 'play' || !live() || e.metaKey || e.ctrlKey) return;
    if (on && !e.repeat && ['KeyP', 'Escape', 'F3'].includes(e.code)) { e.preventDefault(); return pause(); } if (on && e.code === 'F2') { e.preventDefault(); return start(); }
    if (e.code === 'Space' || e.code === 'ArrowDown') { e.preventDefault(); if (on && !e.repeat) { held.add(e.code); startPull('key', 0); } } else if (KEYS[e.code] !== undefined) { e.preventDefault(); if (on && !e.repeat) { held.add(e.code); press(KEYS[e.code], true); } }
  };
  for (const n of ['keydown', 'keyup', 'keypress']) window.addEventListener(n, onKey, true);
}

/** Headings in the table's own dot-matrix lettering. */
function dots() {
  const f = engine.font(); if (!f.A) return;
  document.querySelectorAll('[data-dots]').forEach((h) => {
    const t = h.textContent, letters = [...t].map((c) => f[c]).filter(Boolean), w = letters.reduce((a, l) => a + l.w + f.gap, 0), z = 2, k = Math.min(3, Math.ceil(devicePixelRatio || 1)) * z, c = document.createElement('canvas'); c.width = w * k; c.height = f.height * k; const css = Math.min(1.5, 250 / w); c.style.width = w * css + 'px'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', t);
    const g = c.getContext('2d'); let x = 0; for (const l of letters) { for (let i = 0; i < l.dots.length; i += 3) { g.fillStyle = l.dots[i + 2]; g.fillRect((x + l.dots[i]) * k, l.dots[i + 1] * k, k, k); } x += l.w + f.gap; }
    h.textContent = ''; h.append(c);
  });
}

/* ---------- begin ---------- */

wireInput();
(async () => {
  try {
    engine = await Engine.load({ sound: +opts.sound, music: +opts.music, progress: (p) => { $('#bar i').style.width = p + '%'; } });
    screen = new Screen($('#view')); screen.smooth = !!opts.smooth;
    dots(); wire(); bank(); engine.setHighScores(scores.map((s) => s.score)); go('title'); requestAnimationFrame(frame);
    window.__pinball = { engine, get game() { return game; }, get at() { return at; }, finish: () => finish() };
  } catch (e) { console.error(e); $('#status').textContent = e.message || 'Pinball couldn’t start.'; $('#bar').hidden = true; }
  window.__booted = true;
})();
