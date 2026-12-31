/* ===========================================================
   ARCADE — hub launcher
   Reads games.json, walks you along the hall, runs a game in the
   stage. Adding a game never means editing this file.
   =========================================================== */

const $ = (sel) => document.querySelector(sel);

/* Paths in games.json are relative to THIS folder, not to whatever URL the
   browser is showing. Without this, a hub served at /arcade (no trailing
   slash) would look for games at /games/... and 404. */
const HERE = new URL('./', import.meta.url);
const abs = (path) => new URL(path, HERE).href;

const els = {
  hub: $('#hub'), canvas: $('#hall'), who: $('.who'), title: $('#title'), sub: $('#sub'), score: $('#score'),
  play: $('#play'), strip: $('#strip'), list: $('#list'), cards: $('#cards'), opts: $('#opts'),
  stage: $('#stage'), home: $('#home-btn'), cacheTag: $('#cache-tag'), pill: $('#update-pill'), pillBtn: $('#update-btn'),
};

let games = [];
let active = null;                                 // id of the game being played
let frame = null;                                  // its iframe, rebuilt on every launch
let hall = null;                                   // the 3D room, or null where it can't run
let status = () => ({ waiting: false, best: '' });

/* ----------------------------------------------------------
   1. Options
   ---------------------------------------------------------- */

const store = {
  get(k, or) { try { return localStorage.getItem('arcade.' + k) || or; } catch { return or; } },
  set(k, v) { try { localStorage.setItem('arcade.' + k, v); } catch { /* private browsing */ } },
};
const opts = { theme: store.get('theme', 'auto'), start: store.get('start', 'hall'), sound: store.get('sound', 'on') };
const sunny = matchMedia('(prefers-color-scheme: light)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const resolvedTheme = () => (opts.theme === 'dark' || opts.theme === 'light' ? opts.theme : sunny.matches ? 'light' : 'dark');

function applyTheme() {
  const theme = resolvedTheme();
  document.documentElement.dataset.theme = theme;
  frame?.contentWindow?.postMessage({ type: 'theme', theme }, '*');   // keep a running game in sync
  wake();
}
sunny.addEventListener('change', applyTheme);

function showOpts() {
  document.querySelectorAll('.pick').forEach((p) => [...p.children].forEach((b) => { const on = opts[p.dataset.key] === b.dataset.v; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }));
}
document.querySelectorAll('.pick').forEach((p) => {
  const pick = (b) => { opts[p.dataset.key] = b.dataset.v; store.set(p.dataset.key, b.dataset.v); showOpts(); applyTheme(); sound.tick(); };
  p.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) pick(b); });
  p.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const l = [...p.children], b = l[(l.indexOf(document.activeElement) + d + l.length) % l.length]; pick(b); b.focus(); });
});
$('#opts-btn').addEventListener('click', () => { showOpts(); showCacheVersion(); els.opts.showModal(); sound.tick(); });
els.opts.addEventListener('click', (e) => { if (e.target === els.opts || e.target.closest('[data-close]')) els.opts.close(); });

/* ----------------------------------------------------------
   2. Sound, made on the spot
   ---------------------------------------------------------- */

const sound = {
  ctx: null, out: null, last: 0,
  open() {
    if (opts.sound !== 'on' || active) return null;
    if (!this.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; try { this.ctx = new C(); this.out = this.ctx.createGain(); this.out.gain.value = 0.5; this.out.connect(this.ctx.destination); } catch { return null; } }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    return this.ctx;
  },
  note(f, at, len, vol, type = 'sine', to = f) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len + 0.02);
  },
  tick() { if (!this.open() || performance.now() - this.last < 45) return; this.last = performance.now(); this.note(1500, 0, 0.035, 0.10, 'triangle', 900); this.note(210, 0, 0.05, 0.10, 'sine', 140); },
  coin() {                                         // a coin rattles down, the machine wakes
    if (!this.open()) return;
    [[2790, 0], [4120, 0.006], [3310, 0.075], [4870, 0.08], [2510, 0.16]].forEach(([f, t], i) => this.note(f, t, 0.16 - i * 0.012, 0.07 - i * 0.008, 'sine')); this.note(150, 0.2, 0.09, 0.28, 'sine', 70);
    [392, 523.25, 659.25, 987.77].forEach((f, i) => { this.note(f, 0.26 + i * 0.062, i === 3 ? 0.42 : 0.10, 0.055, 'square'); this.note(f * 2, 0.26 + i * 0.062, i === 3 ? 0.3 : 0.08, 0.03, 'triangle'); });
  },
  back() { if (!this.open()) return; this.note(520, 0, 0.12, 0.09, 'triangle', 300); },
  rest() { const c = this.ctx; setTimeout(() => { if (c && active) c.suspend().catch(() => {}); }, 1200); },
};

/* ----------------------------------------------------------
   3. The registry
   ---------------------------------------------------------- */

const HEX = /^#[0-9a-f]{6}$/i;

/** Accepts either `[ … ]` or `{ "games": [ … ] }`. Only id and path are required. */
function normalize(data) {
  const list = Array.isArray(data) ? data : Array.isArray(data?.games) ? data.games : [];
  return list.filter((g) => g && g.id && g.path).map((g) => {
    const accent = HEX.test(g.accent || '') ? g.accent : '#FFB020', c = g.cabinet || {};
    return {
      id: String(g.id), title: String(g.title || g.id), subtitle: g.subtitle || '', accent, glyph: g.glyph || '',
      icon: g.icon ? abs(g.icon) : '', screen: g.screen ? abs(g.screen) : g.icon ? abs(g.icon) : '', posed: !!g.screen,
      path: g.path.endsWith('/') ? g.path : g.path + '/', entry: g.entry || 'index.html',
      cabinet: { topper: 'star', body: '#1B2138', trim: accent, second: '#F2E8D0', sign: ['#2A3154', '#12162A'], ink: '#FFF3D8', edge: accent, font: 'Futura, "Avenir Next", "Trebuchet MS", sans-serif', ...c },
    };
  });
}

async function loadGames() {
  try {
    // Network first so a freshly deployed game shows up straight away;
    // the service worker answers from cache when there is no signal.
    const res = await fetch(abs('games.json'), { cache: 'no-cache' });
    if (!res.ok) throw new Error(`games.json returned ${res.status}`);
    games = normalize(await res.json());
  } catch (err) {
    console.warn('[arcade] manifest unavailable:', err);
    games = [];
  }
}

/* ----------------------------------------------------------
   4. The words over the hall, the strip and the list
   ---------------------------------------------------------- */

function icon(game) {
  const box = document.createElement('span'); box.className = 'icon';
  const glyph = document.createElement('span'); glyph.textContent = game.glyph || game.title.slice(0, 1).toUpperCase(); glyph.style.color = game.accent; box.append(glyph);
  if (game.icon) { const img = document.createElement('img'); img.alt = ''; img.src = game.icon; img.addEventListener('load', () => glyph.remove()); img.addEventListener('error', () => img.remove()); box.append(img); }
  return box;
}

const words = (game) => { const s = status(game.id); return { ...s, line: s.waiting ? 'Game in progress' + (s.best ? ', ' + s.best[0].toLowerCase() + s.best.slice(1) : '') : s.best }; };

function paint() {
  els.strip.textContent = ''; els.cards.textContent = '';
  if (!games.length) {
    const p = document.createElement('p'); p.className = 'empty'; p.textContent = 'No games to show. Check that games.json is next to this page and lists at least one game.'; els.cards.append(p); return;
  }
  games.forEach((game, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.id = game.id; b.setAttribute('aria-label', game.title); b.append(icon(game));
    b.addEventListener('click', () => (Math.round(walk.pos) === i && walk.at === i ? launch(game.id, true) : go(i))); els.strip.append(b);
    const c = document.createElement('button'); c.type = 'button'; c.className = 'card'; c.dataset.game = game.id; const pic = document.createElement('span'); pic.className = 'pic'; if (game.posed) { const im = new Image(); im.onload = () => { pic.style.backgroundSize = `${im.naturalWidth / im.naturalHeight / 0.75 * 100}% auto`; pic.style.backgroundImage = `url("${game.screen}")`; }; im.src = game.screen; }
    pic.append(icon(game)); const name = document.createElement('strong'); name.textContent = game.title; const line = document.createElement('span'); line.className = 'line'; c.append(pic, name, line); c.addEventListener('click', () => { walk.pos = walk.to = i; choose(i); launch(game.id, true); }); els.cards.append(c);
  });
}

function refresh() {
  [...els.cards.children].forEach((c, i) => { if (games[i]) c.lastChild.textContent = words(games[i]).line || games[i].subtitle; });
  if (games[walk.at]) say(games[walk.at]);
}

function say(game) {
  const w = words(game); els.title.textContent = game.title; els.sub.textContent = game.subtitle; els.score.textContent = w.line;
  els.play.textContent = w.waiting ? 'Continue' : 'Play'; els.play.setAttribute('aria-label', `${els.play.textContent} ${game.title}`);
}

let turning = 0;
/** The game in front of the player has changed. */
function choose(i, quick) {
  if (walk.at === i) return;
  walk.at = i; store.set('last', games[i].id);
  [...els.strip.children].forEach((b, k) => b.setAttribute('aria-current', k === i));
  const b = els.strip.children[i], s = els.strip; s.scrollTo({ left: b.offsetLeft + b.offsetWidth / 2 - s.clientWidth / 2, behavior: quick || calm.matches ? 'auto' : 'smooth' });
  clearTimeout(turning); if (quick || calm.matches) { delete els.who.dataset.turn; say(games[i]); return; }
  els.who.dataset.turn = ''; turning = setTimeout(() => { say(games[walk.at]); delete els.who.dataset.turn; }, 110);
}

function openList(on) {
  els.list.hidden = !on; $('#list-close').hidden = !hall; [$('#bar'), $('#now')].forEach((e) => { e.inert = on; });
  if (on) refresh(); else wake();
}
$('#list-btn').addEventListener('click', () => { sound.tick(); openList(true); $('#list-close').focus({ preventScroll: true }); });
$('#list-close').addEventListener('click', () => { sound.tick(); openList(false); $('#list-btn').focus({ preventScroll: true }); });

/* ----------------------------------------------------------
   5. Walking along the hall
   ---------------------------------------------------------- */

// pos: where you are, in cabinets. to: where you're heading. zoom: 1 is nose to the glass.
const walk = { pos: 0, v: 0, to: 0, at: -1, zoom: 0, zoomTo: 0, day: 0, dim: 0, lean: 0 };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
let running = false, before = 0, slow = 0, frames = 0, dpr = 1, drag = null, idleSkip = false;

function layout() {
  if (!hall || active) return;
  const W = innerWidth, H = innerHeight; if (!W || !H) return;
  const now = $('#now').getBoundingClientRect(), bar = $('#bar').getBoundingClientRect(), side = now.top <= 1;
  const rect = side ? { x: 0, y: 14, w: now.left + 24, h: H - 22 } : { x: 0, y: bar.top + 6, w: W, h: now.top + 34 - bar.top - 6 };
  hall.layout(W, H, dpr, rect); wake();
}

function go(i, quiet) { walk.to = clamp(i, 0, games.length - 1); if (calm.matches) { walk.pos = walk.to; walk.v = 0; choose(walk.to, true); } if (!quiet && !hall) choose(walk.to); wake(); }

function wake() { if (running || !hall || active && walk.zoom === walk.zoomTo) return; running = true; before = 0; requestAnimationFrame(tick); }

function tick(now) {
  const busy = !active || walk.zoom !== walk.zoomTo;
  if (!hall || !busy || document.hidden || !els.list.hidden) { running = false; return; }
  const moving = drag || Math.abs(walk.to - walk.pos) > 0.002 || walk.zoom !== walk.zoomTo || walk.dim < 1;
  // Standing still, 30 pictures a second is plenty, and kinder to the battery.
  if (!moving && !calm.matches) { idleSkip = !idleSkip; if (idleSkip && now - before < 24) { requestAnimationFrame(tick); return; } }
  const dt = before ? Math.min(0.05, (now - before) / 1000) : 1 / 60; if (moving && before && now - before < 200) judge(now - before); before = now;
  if (!drag) { const k = 120, c = 21; for (let i = 0; i < 4; i++) { const h = dt / 4; walk.v += ((walk.to - walk.pos) * k - walk.v * c) * h; walk.pos += walk.v * h; } if (Math.abs(walk.to - walk.pos) < 0.0008 && Math.abs(walk.v) < 0.01) { walk.pos = walk.to; walk.v = 0; } }
  walk.lean += (clamp(walk.v * 0.05, -0.35, 0.35) - walk.lean) * Math.min(1, dt * 8);
  const near = clamp(Math.round(walk.pos), 0, games.length - 1); if (near !== walk.at) { choose(near); sound.tick(); }
  const step = dt / (walk.zoomTo ? 0.62 : 0.50); walk.zoom = calm.matches ? walk.zoomTo : walk.zoomTo > walk.zoom ? Math.min(1, walk.zoom + step) : Math.max(0, walk.zoom - step);
  const e = walk.zoom, ease = e * e * (3 - 2 * e), day = resolvedTheme() === 'light' ? 1 : 0; walk.day += (day - walk.day) * (calm.matches ? 1 : Math.min(1, dt * 5)); if (Math.abs(day - walk.day) < 0.004) walk.day = day; walk.dim = calm.matches ? 1 : Math.min(1, walk.dim + dt * 2.2);
  hall.draw({ pos: walk.pos, zoom: ease * ease * 0.35 + ease * 0.65, t: now / 1000, day: walk.day, dim: walk.dim * walk.dim, still: calm.matches, lean: walk.lean + (calm.matches ? 0 : Math.sin(now / 3100) * 0.05) });
  if (calm.matches && !drag && walk.zoom === walk.zoomTo && walk.day === day && walk.pos === walk.to) { running = false; return; }
  requestAnimationFrame(tick);
}

/** If this phone can't keep up while moving, draw a little less sharply. (Low Power Mode's steady 30 a second is fine.) */
function judge(ms) { frames++; if (ms > 38) slow++; if (frames < 50) return; if (slow > 25 && dpr > 1.2) { dpr = Math.max(1.2, dpr * 0.8); setTimeout(layout); } frames = slow = 0; }

const T = () => performance.now();
els.canvas.addEventListener('pointerdown', (e) => {
  if (!hall || active || walk.zoomTo || drag || e.button) return; try { els.canvas.setPointerCapture(e.pointerId); } catch { /* gone already */ }
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, from: walk.pos, far: 0, trail: [[T(), e.clientX]], caught: Math.abs(walk.v) > 0.6 }; walk.v = 0; wake();
});
els.canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x; drag.far = Math.max(drag.far, Math.hypot(dx, e.clientY - drag.y)); if (drag.far < 7) return;
  let p = drag.from - dx / (hall.scale * 1.06) * 0.9; const end = games.length - 1; if (p < 0) p = p * 0.35; if (p > end) p = end + (p - end) * 0.35; walk.pos = p; drag.trail.push([T(), e.clientX]); while (drag.trail.length > 2 && drag.trail[0][0] < T() - 90) drag.trail.shift();
});
const drop = (e) => {
  if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null;
  if (e.type === 'pointercancel') { go(Math.round(walk.pos), true); return; }
  if (d.far < 7) { if (d.caught) { go(Math.round(walk.pos), true); return; } const i = hall.pick(e.clientX, e.clientY, walk.pos); if (i === Math.round(walk.pos) && e.clientY > hall.rect.y + hall.rect.h * 0.05) launch(games[i].id, true); else if (games[i]) go(i); else go(Math.round(walk.pos), true); return; }
  const a = d.trail[0], v = (e.clientX - a[1]) / Math.max(16, T() - a[0]) * 1000 / (hall.scale * 1.06); walk.v = -v * 0.9; const start = Math.round(d.from); let to = Math.round(walk.pos - v * 0.22); if (to === start && Math.abs(v) > 0.4) to = start - Math.sign(v); go(to, true);
};
els.canvas.addEventListener('pointerup', drop); els.canvas.addEventListener('pointercancel', drop);
els.canvas.addEventListener('wheel', (e) => { e.preventDefault(); const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (Math.abs(d) < 8 || T() - (els.wheel || 0) < 220) return; els.wheel = T(); go(walk.to + Math.sign(d)); }, { passive: false });
els.play.addEventListener('click', () => { if (games[walk.at]) launch(games[walk.at].id, true); });
document.addEventListener('keydown', (e) => {
  if (active || els.opts.open || !hall) return;
  if (!els.list.hidden) { if (e.key === 'Escape') $('#list-close').click(); return; }
  if (e.key === 'ArrowLeft') go(walk.to - 1); else if (e.key === 'ArrowRight') go(walk.to + 1); else if (e.key === 'Enter' && document.activeElement === document.body) els.play.click(); else return; e.preventDefault();
});
addEventListener('resize', layout); addEventListener('orientationchange', () => setTimeout(layout, 250));
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refresh(); wake(); } });
calm.addEventListener('change', wake);

/* ----------------------------------------------------------
   6. Stage — put a game on, or take it off
   ---------------------------------------------------------- */

let opening = 0;
function launch(id, pushState) {
  const game = games.find((g) => g.id === id), i = games.indexOf(game);
  if (!game || active === id) return;
  if (active) shut();
  const step = hall && els.list.hidden && pushState && !calm.matches;   // walk up to the glass first
  sound.coin(); active = id; sound.rest(); drag = null; clearTimeout(opening);
  walk.to = i; if (!step) { walk.pos = i; walk.v = 0; } if (walk.at !== i) choose(i, true); store.set('last', id);
  if (hall) { walk.zoomTo = 1; if (!step) walk.zoom = 1; else { els.hub.dataset.going = ''; running || (running = true, before = 0, requestAnimationFrame(tick)); } }
  els.hub.inert = true; els.home.hidden = false; document.title = `${game.title} — Arcade`;

  // A history entry means the iOS back-swipe returns to the menu too.
  if (pushState) history.pushState({ game: id }, '', `#${id}`);
  if (step) opening = setTimeout(() => seat(game, true), 430); else seat(game, false);
}

function seat(game, soft) {
  // A fresh iframe each time keeps game navigation out of the hub's history.
  const mine = frame = document.createElement('iframe'); mine.className = 'frame'; mine.title = game.title; mine.setAttribute('allow', 'autoplay; fullscreen');
  const src = new URL(game.path + game.entry, HERE); src.searchParams.set('theme', resolvedTheme()); mine.src = src.href;
  els.stage.textContent = ''; els.stage.hidden = false; const show = () => { if (frame !== mine) return; delete els.stage.dataset.wait; mine.focus({ preventScroll: true }); setTimeout(() => { if (frame === mine) { walk.zoom = 1; hall?.sleep(); } }, 320); };
  if (soft) { els.stage.dataset.wait = ''; mine.addEventListener('load', () => setTimeout(show, 60)); setTimeout(show, 1500); }
  els.stage.append(mine); if (!soft) show();
  confirmReachable(game, mine);
}

/** The iframe shows the server's 404 page on a bad path. Say something clearer. */
async function confirmReachable(game, myFrame) {
  const target = new URL(game.path + game.entry, HERE).href;
  let problem = null;
  try { const res = await fetch(target); if (!res.ok) problem = `the server answered ${res.status}`; } catch { problem = 'it is not cached and there is no connection'; }
  if (!problem || frame !== myFrame) return;

  const panel = document.createElement('div'), add = (tag, ...parts) => { const e = document.createElement(tag); parts.forEach((p, i) => { if (i % 2) { const c = document.createElement('code'); c.textContent = p; e.append(c); } else e.append(p); }); panel.append(e); return e; };
  panel.className = 'stage-error'; add('h2', `${game.title} didn’t load`); add('p', 'Looked for ', target.replace(HERE.href, ''), `, but ${problem}.`);
  add('p', 'Check the ', 'path', ' in games.json against the folder name, then bump ', 'CACHE_NAME', ' in sw.js.').className = 'fix';
  els.stage.textContent = ''; delete els.stage.dataset.wait; els.stage.append(panel);
}

/** Tear the game down: timers, audio, memory. */
function shut() { clearTimeout(opening); els.stage.hidden = true; els.stage.textContent = ''; delete els.stage.dataset.wait; frame = null; active = null; }

function close(popHistory) {
  if (!active) return;
  shut(); els.home.hidden = true; els.hub.inert = false; delete els.hub.dataset.going; document.title = 'Arcade'; refresh();
  if (hall) { walk.zoomTo = 0; if (!els.list.hidden || calm.matches) walk.zoom = 0; layout(); if (els.list.hidden) sound.back(); }
  if (popHistory && history.state?.game) history.back();
  else if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

els.home.addEventListener('click', () => { close(true); (els.list.hidden ? els.play : els.cards.children[walk.at])?.focus({ preventScroll: true }); });

addEventListener('popstate', (e) => {
  const id = e.state?.game || location.hash.slice(1);
  if (id && games.some((g) => g.id === id)) launch(id, false); else close(false);
});

// Let a game ask to come home: parent.postMessage({ type: 'arcade:exit' }, '*')
addEventListener('message', (e) => { if (e.data?.type === 'arcade:exit') close(true); });

/* ----------------------------------------------------------
   7. Keep the browser out of the way
   ---------------------------------------------------------- */

// pinch-zoom (iOS Safari gesture events)
['gesturestart', 'gesturechange', 'gestureend'].forEach((type) => document.addEventListener(type, (e) => e.preventDefault(), { passive: false }));

// double-tap zoom, without eating quick taps on buttons
let lastTap = 0;
document.addEventListener('touchend', (e) => { const now = Date.now(); if (now - lastTap < 320 && !e.target.closest?.('button')) e.preventDefault(); lastTap = now; }, { passive: false });

// rubber-band / pull-to-refresh everywhere except declared scrollers
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 || !e.target.closest?.('[data-scroll], dialog')) e.preventDefault(); }, { passive: false });

// long-press callout
document.addEventListener('contextmenu', (e) => e.preventDefault());

/* ----------------------------------------------------------
   8. Service worker
   ---------------------------------------------------------- */

async function initServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  try {
    const reg = await navigator.serviceWorker.register(abs('sw.js'));

    // A waiting worker means new assets are already downloaded.
    const offerUpdate = (worker) => {
      if (!worker || !navigator.serviceWorker.controller) return;
      els.pill.hidden = false;
      els.pillBtn.onclick = () => { worker.postMessage({ type: 'SKIP_WAITING' }); els.pillBtn.textContent = 'Reloading…'; };
    };
    if (reg.waiting) offerUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => { const sw = reg.installing; sw?.addEventListener('statechange', () => { if (sw.state === 'installed') offerUpdate(reg.waiting || sw); }); });

    // Pinball once had a worker of its own, with a second copy of everything.
    for (const r of await navigator.serviceWorker.getRegistrations()) if (r.scope.endsWith('/games/pinball/')) r.unregister();
    for (const k of await caches.keys()) if (k.startsWith('pinball-')) caches.delete(k);

    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // First install just takes control quietly; only an update reloads.
      if (!hadController) { showCacheVersion(); return; }
      if (reloading) return;
      reloading = true;
      location.reload();
    });
    reg.update().catch(() => {});
  } catch (err) { console.warn('[arcade] service worker failed:', err); }
}

function showCacheVersion() {
  const sw = navigator.serviceWorker?.controller, net = navigator.onLine ? '' : ' You’re offline now.';
  if (!sw) { els.cacheTag.textContent = 'Not saved for offline play yet. Leave this open for a moment while you have a connection.'; return; }
  const channel = new MessageChannel();
  channel.port1.onmessage = (e) => { if (e.data?.cacheName) els.cacheTag.textContent = `Every game is saved for offline play.${net} Version ${String(e.data.cacheName).replace(/^arcade-v/, '')}.`; };
  sw.postMessage({ type: 'VERSION' }, [channel.port2]);
}

/* ----------------------------------------------------------
   9. Boot
   ---------------------------------------------------------- */

(async function boot() {
  applyTheme(); showOpts();
  const extras = Promise.allSettled([import('./saves.js').then((m) => { status = m.status; }), import('./hall.js')]);
  await loadGames(); paint();

  // Deep link: /#sudoku opens straight into a game.
  const deep = location.hash.slice(1), wanted = games.findIndex((g) => g.id === (games.some((x) => x.id === deep) ? deep : store.get('last', '')));
  if (games.length) { walk.pos = walk.to = Math.max(0, wanted); choose(walk.to, true); }
  if (deep && games.some((g) => g.id === deep)) launch(deep, false);
  initServiceWorker();

  // The room is a bonus: if it can't be drawn, the list of games does the job.
  const [, room] = await extras;
  if (room.status === 'fulfilled' && games.length) {
    try { const h = new room.value.Hall(els.canvas); h.onready = wake; h.load(games); hall = window.__hall = h; dpr = Math.min(2.5, devicePixelRatio || 1); } catch (err) { console.warn('[arcade] no 3D here:', err); }
  } else if (room.reason) console.warn('[arcade] hall unavailable:', room.reason);
  refresh();
  if (!hall) { $('#r-start').hidden = true; openList(true); return; }
  if (active) { walk.zoom = walk.zoomTo = 1; hall.sleep(); } else layout();
  walk.day = resolvedTheme() === 'light' ? 1 : 0; if (opts.start === 'list') openList(true); wake();
})();

window.__walk = walk;
window.__booted = true;
