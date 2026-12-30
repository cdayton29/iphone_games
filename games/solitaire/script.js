/* ===========================================================
   SOLITAIRE — table, touch and everything around the rules.
   engine.js knows Klondike; this file never decides what is legal.

   A saved game is its starting position plus the list of moves,
   so undo is unlimited and is simply a replay, one move short.
   =========================================================== */

(function () {
  'use strict';

  const E = window.Engine;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const embedded = window.parent !== window;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const RANK_WORDS = ['Ace', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Jack', 'Queen', 'King'];
  const SUIT_WORDS = ['hearts', 'diamonds', 'clubs', 'spades'];
  const nameOf = (c) => `${RANK_WORDS[E.rank(c)]} of ${SUIT_WORDS[E.suit(c)]}`;

  /* ----------------------------------------------------------
     1. Storage
     ---------------------------------------------------------- */

  const KEYS = { game: 'solitaire.game', opts: 'solitaire.options', stats: 'solitaire.stats' };

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full or blocked: play on */ }
  }

  const opts = Object.assign(
    { draw: 1, table: 'baize', winnable: true, auto: false, four: false, flip: false, readout: true, sound: true },
    read(KEYS.opts)
  );

  const blank = () => ({ played: 0, won: 0, streak: 0, best: 0, time: 0, moves: 0, score: 0 });
  const newStats = () => ({ 1: blank(), 3: blank(), daily: { last: '', streak: 0, best: 0, won: 0 } });
  let stats = Object.assign(newStats(), read(KEYS.stats));

  /* ----------------------------------------------------------
     2. The game in play
     ---------------------------------------------------------- */

  let game = null;   // { deck, draw, start?, base, moves, time, won, daily, counted, replay }
  let S = null;      // live engine state
  let score = 0;
  let busy = false;  // an automatic run of moves is playing out
  let dealNo = 0;    // guards async work against a game that has since gone

  /** Rebuild the live state from the save. */
  function replay() {
    S = game.start ? E.clone(game.start) : E.deal(game.deck, game.draw);
    score = game.base.score;
    for (const m of game.moves) {
      if (!E.legal(S, m)) throw new Error('bad save');
      score = Math.max(0, score + E.apply(S, m).score);
    }
  }

  const save = () => write(KEYS.game, game);
  const moveCount = () => game.base.moves + game.moves.length;

  function load() {
    const saved = read(KEYS.game) || importOld();
    if (!saved) return false;
    try {
      game = saved;
      replay();
      return true;
    } catch {
      game = null;
      return false;
    }
  }

  /** Carry a half-played game over from the previous version of Solitaire. */
  function importOld() {
    try {
      const old = read('klondike-pwa-v1').state;
      if (old.won) return null;
      const id = (c) => c.s * 13 + c.r - 1;
      const start = {
        talon: [...old.waste.map(id), ...old.stock.map(id).reverse()],
        pos: old.waste.length,
        f: old.f.map((p) => p.length),
        t: old.t.map((col) => col.map(id)),
        down: old.t.map((col) => col.filter((c) => !c.up).length),
        draw: old.draw, passes: 0,
      };
      const cards = [...start.talon, ...start.t.flat()];
      if (new Set(cards).size + start.f.reduce((a, b) => a + b) !== 52) return null;
      return {
        deck: old.order.map(id).reverse(), draw: old.draw, start,
        base: { moves: old.moves, score: 0 }, moves: [], time: old.time,
        won: false, daily: '', counted: false, replay: false,
      };
    } catch { return null; }
  }

  /* ----------------------------------------------------------
     3. Solver, in the background
     ---------------------------------------------------------- */

  const HINT_LIMIT = 40000;
  let worker = null;
  let jobNo = 0;
  const jobs = new Map();

  const runHere = (msg) => (msg.type === 'deal' ? E.winnable(msg.seed, msg.draw) : E.solve(msg.state, msg.limit));

  try {
    worker = new Worker('worker.js');
    worker.onmessage = (e) => {
      const job = jobs.get(e.data.id);
      jobs.delete(e.data.id);
      if (job) job.done(e.data.answer);
    };
    worker.onerror = () => {
      worker = null;
      for (const job of jobs.values()) job.done(runHere(job.msg));
      jobs.clear();
    };
  } catch { worker = null; }

  function ask(msg) {
    if (!worker) return Promise.resolve(runHere(msg));
    return new Promise((done) => {
      const id = ++jobNo;
      jobs.set(id, { msg, done });
      worker.postMessage({ id, ...msg });
    });
  }

  const freshSeed = () => Array.from(crypto.getRandomValues(new Uint32Array(3))).join('-');

  // The next deal is worked out ahead of time, so tapping Deal is instant.
  let stash = null;
  function prepare() {
    if (!opts.winnable || (stash && stash.draw === opts.draw)) return;
    stash = { draw: opts.draw, answer: ask({ type: 'deal', seed: freshSeed(), draw: opts.draw }) };
  }

  /** Position → next move, along a line known to win. */
  let plan = new Map();
  function learn(from, path) {
    const s = E.clone(from);
    for (const m of path) {
      plan.set(E.keyOf(s), m);
      E.apply(s, m);
    }
  }

  /* ----------------------------------------------------------
     4. Cards on the table
     ---------------------------------------------------------- */

  const board = $('board');
  const cards = [];   // by card number: { el, body, x, y, up, z, anim, held }
  const piles = {};   // 's' 'w' 'f0'… 't0'… → element
  const at = {};      // pile → { x, y }
  let where = [];     // by card number: { a, i, n } as the engine names piles
  let G = null;       // measurements

  const use = (id, cls) => `<svg class="${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;

  function build() {
    const pile = (key, cls, html) => {
      const el = document.createElement('div');
      el.className = 'pile ' + cls;
      el.dataset.pile = key;
      el.innerHTML = html || '';
      board.append(el);
      piles[key] = el;
    };
    pile('s', 'stock', '<svg viewBox="0 0 24 24"><path d="M19.500 12a7.500 7.500 0 1 1-2.300-5.400M17.500 2.500v4.500H13"/></svg>');
    piles.s.setAttribute('role', 'button');
    piles.s.tabIndex = 0;
    piles.s.setAttribute('aria-label', 'Stock');
    pile('w', 'waste');
    for (let i = 0; i < 4; i++) pile('f' + i, 'foundation', use('s' + i, ''));
    for (let i = 0; i < 7; i++) pile('t' + i, 'column');

    for (let c = 0; c < 52; c++) {
      const r = E.rank(c);
      const k = E.suit(c);
      const el = document.createElement('div');
      el.className = 'card';
      el.dataset.c = c;
      const art = r > 9 ? `<div class="court">${use('r' + r, '')}</div>` : use('s' + k, 'art');
      el.innerHTML =
        `<div class="body"><div class="face k${k}"><b${r === 9 ? ' class="ten"' : ''}>${RANKS[r]}</b>` +
        `${use('s' + k, 'mini')}${art}</div><div class="back"></div></div>`;
      board.append(el);
      cards.push({ el, body: el.firstChild, x: 0, y: 0, up: false, z: 0, anim: null, held: null, turn: 0 });
    }

    const count = document.createElement('div');
    count.id = 'count';
    count.innerHTML = '<span></span>';
    board.append(count);
  }

  /** Fit the table to the screen: rows on top when tall, piles at the sides when wide. */
  function measure() {
    const W = board.clientWidth;
    const H = board.clientHeight;
    const ratio = 1.42;
    const wide = W > H * 1.3;
    const gap = Math.max(4, Math.min(12, W * 0.011));
    const pad = Math.max(6, gap);
    let cw;
    let ch;

    if (!wide) {
      cw = Math.min((W - pad * 2 - gap * 6) / 7, (H * 0.24) / ratio, 118);
      ch = cw * ratio;
      const left = (W - cw * 7 - gap * 6) / 2;
      const col = (i) => left + i * (cw + gap);
      const top = 2;
      at.s = { x: col(opts.flip ? 6 : 0), y: top };
      at.w = { x: col(opts.flip ? 5 : 1), y: top };
      for (let i = 0; i < 4; i++) at['f' + i] = { x: col(opts.flip ? i : 3 + i), y: top };
      for (let i = 0; i < 7; i++) at['t' + i] = { x: col(i), y: top + ch + Math.max(12, ch * 0.18) };
    } else {
      // Clear the hub's Menu button when the table runs up under it.
      const clear = embedded && board.getBoundingClientRect().top < 40 ? 54 : 6;
      const up = opts.flip ? clear : 6;
      ch = Math.min((H - up - 6 - gap * 3) / 4, ((W - pad * 2 - gap * 8 - 24 - (clear > 6 ? 24 : 0)) / 9) * ratio, 168);
      cw = ch / ratio;
      // The first column starts to the right of the Menu button too.
      const side = clear > 6 ? Math.max(cw + 12, 100 - pad) : cw + 12;
      const spread = Math.min(gap * 2, (W - pad * 2 - side - cw * 8 - 12) / 8);
      const total = side + cw * 8 + 12 + spread * 8;
      const left = (W - total) / 2;
      const right = left + total - cw;
      const sx = opts.flip ? right : left;
      const sy = opts.flip ? 6 : clear;
      at.s = { x: sx, y: sy };
      at.w = { x: sx, y: sy + ch + gap };
      for (let i = 0; i < 4; i++) at['f' + i] = { x: opts.flip ? left : right, y: up + i * (ch + gap) };
      for (let i = 0; i < 7; i++) at['t' + i] = { x: left + side + spread + i * (cw + spread), y: 6 };
    }

    G = { W, H, wide, cw, ch, colH: H - at.t0.y - 6 };
    root.style.setProperty('--cw', cw + 'px');
    root.style.setProperty('--ch', ch + 'px');
    for (const key in piles) piles[key].style.transform = `translate(${at[key].x}px, ${at[key].y}px)`;
    $('count').style.transform = `translate(${at.s.x}px, ${at.s.y}px)`;
  }

  /** Where the card is drawn right now, even part-way through an animation. */
  function seenAt(k) {
    if (k.held) return k.held;
    if (k.anim) {
      const m = new DOMMatrix(getComputedStyle(k.el).transform);
      return { x: m.m41, y: m.m42 };
    }
    return { x: k.x, y: k.y };
  }

  function place(c, x, y, z, up, how) {
    const k = cards[c];
    const el = k.el;
    k.z = z;

    if (k.x !== x || k.y !== y || k.held) {
      const from = seenAt(k);
      if (k.anim) k.anim.cancel();
      k.anim = null;
      k.held = null;
      k.x = x;
      k.y = y;
      el.style.transform = `translate(${x}px, ${y}px)`;
      const far = Math.hypot(from.x - x, from.y - y);
      if (how.animate && far > 1) {
        el.style.zIndex = 200 + z;
        const anim = el.animate(
          [{ transform: `translate(${from.x}px, ${from.y}px)` }, { transform: `translate(${x}px, ${y}px)` }],
          { duration: how.duration || Math.min(340, 170 + far * 0.3), delay: how.delay || 0, easing: 'cubic-bezier(.22, .8, .3, 1)', fill: 'backwards' }
        );
        k.anim = anim;
        anim.onfinish = () => {
          if (k.anim !== anim) return;
          k.anim = null;
          el.style.zIndex = k.z;
          el.classList.remove('held');
        };
      } else {
        el.classList.remove('held');
        el.style.zIndex = z;
      }
    } else if (!k.anim) el.style.zIndex = z;

    if (k.up !== up) {
      k.up = up;
      turnOver(k, how);
      if (up) {
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', nameOf(c));
        el.tabIndex = 0;
        el.removeAttribute('aria-hidden');
      } else {
        el.removeAttribute('role');
        el.removeAttribute('aria-label');
        el.removeAttribute('tabindex');
        el.setAttribute('aria-hidden', 'true');
      }
    }
  }

  function turnOver(k, how) {
    const turn = ++k.turn;
    const show = () => { if (k.turn === turn) k.el.classList.toggle('up', k.up); };
    if (!how.animate) { show(); return; }
    // Same clock as the slide in place(), so the two never drift apart.
    const half = 95;
    const away = k.body.animate(
      [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }],
      { duration: half, delay: how.flipDelay || 0, easing: 'ease-in' }
    );
    away.onfinish = () => {
      show();
      if (k.turn === turn) k.body.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: half, easing: 'ease-out' });
    };
  }

  /** Put every card where the state says it belongs. */
  function layout(animate, delays) {
    const move = animate && !calm.matches;
    const put = (c, x, y, z, up, a, i, n, buried) => {
      const d = delays && delays[c];
      place(c, x, y, z, up, { animate: move, delay: d ? d.move : 0, flipDelay: d ? d.flip : 0, duration: d && d.duration });
      cards[c].el.classList.toggle('under', !!buried);
      where[c] = { a, i, n };
    };
    where = [];

    // Stock: the next card to be drawn is on top.
    const left = S.talon.length - S.pos;
    for (let k = S.pos; k < S.talon.length; k++) {
      const depth = S.talon.length - 1 - k;
      const sink = Math.min(3, (left - 1 - depth) * 0.15);
      put(S.talon[k], at.s.x, at.s.y + sink, depth + 1, false, 's', 0, 0, depth < left - 1 && depth > 0);
    }

    // Waste: the last three fan out, away from the stock.
    const fan = G.wide ? G.ch * 0.34 : G.cw * 0.36;
    const shown = Math.min(3, S.pos);
    for (let k = 0; k < S.pos; k++) {
      const step = Math.max(0, k - (S.pos - shown));
      const back = shown - 1 - step;
      const x = G.wide ? at.w.x : opts.flip ? at.w.x - back * fan : at.w.x + step * fan;
      const y = G.wide ? at.w.y + step * fan : at.w.y;
      put(S.talon[k], x, y, k + 1, true, 'w', 0, S.pos - k, k < S.pos - shown);
    }

    for (let i = 0; i < 4; i++) {
      for (let r = 0; r < S.f[i]; r++) {
        put(i * 13 + r, at['f' + i].x, at['f' + i].y, r + 1, true, 'f', i, S.f[i] - r, r < S.f[i] - 1);
      }
    }

    // Columns close up only as much as they must to stay on the table.
    for (let i = 0; i < 7; i++) {
      const col = S.t[i];
      const down = S.down[i];
      let dy = G.ch * 0.16;
      let uy = G.ch * 0.42;
      const ups = Math.max(0, col.length - down - 1);
      const over = down * dy + ups * uy - (G.colH - G.ch);
      if (over > 0) {
        const tight = down * dy * 0.5;
        dy -= down ? Math.min(over, tight) / down : 0;
        if (over > tight) uy = Math.max(6, uy - (over - tight) / ups);
      }
      let y = at['t' + i].y;
      col.forEach((c, k) => {
        put(c, at['t' + i].x, y, k + 1, k >= down, 't', i, col.length - k);
        y += k < down ? dy : uy;
      });
    }

    const count = $('count');
    count.hidden = !left;
    count.firstChild.textContent = left;
    piles.s.classList.toggle('spent', !S.talon.length);
    piles.s.setAttribute('aria-label', left ? `Stock, ${left} cards. Draw` : S.pos ? 'Turn the waste over' : 'Stock, empty');
    readout();
  }

  const clock = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  function readout() {
    $('r-score').textContent = score;
    $('r-moves').textContent = moveCount();
    $('r-time').textContent = clock(game.time);
    $('tag').textContent = game.daily ? 'Daily' : embedded ? '' : 'Solitaire';
    $('b-undo').disabled = busy || game.won || !game.moves.length;
    $('b-hint').disabled = busy || game.won;
    $('b-finish').hidden = busy || game.won || !E.finish(S);
  }

  /* ----------------------------------------------------------
     5. Sound — synthesised, so there are no files to cache
     ---------------------------------------------------------- */

  let audio = null;
  let hiss = null;

  function wakeAudio() {
    if (!opts.sound) return;
    if (!audio) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      // Mix with whatever the player is listening to, and obey the mute switch.
      try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* older iOS */ }
      audio = new Ctx();
      hiss = audio.createBuffer(1, audio.sampleRate * 0.12, audio.sampleRate);
      const d = hiss.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
  }

  function brush(freq, len, vol) {
    if (!audio || !opts.sound || audio.state !== 'running') return;
    const t = audio.currentTime;
    const src = audio.createBufferSource();
    const band = audio.createBiquadFilter();
    const amp = audio.createGain();
    src.buffer = hiss;
    band.type = 'bandpass';
    band.frequency.value = freq * (0.92 + Math.random() * 0.16);
    band.Q.value = 0.8;
    amp.gain.setValueAtTime(vol, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + len);
    src.connect(band).connect(amp).connect(audio.destination);
    src.start(t, 0, len);
  }

  function note(freq, delay, vol) {
    if (!audio || !opts.sound || audio.state !== 'running') return;
    const t = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    osc.connect(amp).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.4);
  }

  const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
  const sound = {
    draw: () => brush(3200, 0.06, 0.22),
    drop: () => brush(1300, 0.07, 0.4),
    no: () => brush(320, 0.09, 0.5),
    // Each suit climbs a scale, so a foundation sounds nearer done as it fills.
    up: (r) => { brush(1300, 0.06, 0.25); note(330 * 2 ** (SCALE[r] / 12), 0, 0.09); },
    win: () => [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => note(330 * 2 ** (n / 12), i * 0.09, 0.12)),
  };

  /* ----------------------------------------------------------
     6. Playing moves
     ---------------------------------------------------------- */

  function perform(m, auto) {
    if (!game.counted && !game.replay) {
      game.counted = true;
      stats[game.draw].played++;
      write(KEYS.stats, stats);
    }

    const r = E.apply(S, m);
    game.moves.push(auto ? { ...m, auto: 1 } : m);
    score = Math.max(0, score + r.score);

    const delays = {};
    if (r.drawn) {
      for (let k = 0; k < r.drawn; k++) delays[S.talon[S.pos - r.drawn + k]] = { move: k * 55, flip: k * 55 };
    } else if (r.flipped >= 0) {
      delays[r.flipped] = { move: 0, flip: 110 };
    }
    clearMarks();
    layout(true, delays);

    if (m.k === 'd') sound.draw();
    else if (m.b === 'f') sound.up(S.f[m.j] - 1);
    else sound.drop();
    if (r.flipped >= 0) setTimeout(sound.draw, 130);

    if (E.isWon(S)) win();
    save();
  }

  /** A move the player made: play it, then whatever follows from it. */
  async function play(m) {
    if (busy || game.won || !E.legal(S, m)) return;
    perform(m, false);
    if (opts.auto) await sendUpSafe();
    if (!game.won && !E.hasObviousMove(S)) checkLost();
  }

  function safeMove() {
    const safe = (c) => {
      const other = E.red(c) ? [2, 3] : [0, 1];
      return S.f[E.suit(c)] === E.rank(c) && S.f[other[0]] >= E.rank(c) && S.f[other[1]] >= E.rank(c);
    };
    for (let i = 0; i < 7; i++) {
      const c = S.t[i][S.t[i].length - 1];
      if (c !== undefined && safe(c)) return { k: 'm', a: 't', i, n: 1, b: 'f', j: E.suit(c) };
    }
    // In draw three, taking a waste card shifts which cards come up next.
    if (S.draw === 1 && S.pos && safe(S.talon[S.pos - 1])) {
      return { k: 'm', a: 'w', i: 0, n: 1, b: 'f', j: E.suit(S.talon[S.pos - 1]) };
    }
    return null;
  }

  /** Play a run of moves by itself, one after another. */
  async function run(next, gap) {
    const mine = dealNo;
    busy = true;
    readout();
    for (let m = next(); m && !game.won; m = next()) {
      await sleep(calm.matches ? 30 : gap);
      if (mine !== dealNo) return;
      perform(m, true);
    }
    busy = false;
    readout();
  }

  const sendUpSafe = () => (safeMove() ? run(safeMove, 130) : null);

  function finishGame() {
    const path = E.finish(S);
    if (!path || busy) return;
    run(() => path.shift(), 65);
  }

  function undo() {
    if (busy || game.won || !game.moves.length) return;
    // Cards sent up automatically go back along with the move that freed them.
    while (game.moves.length && game.moves.pop().auto);
    replay();
    clearMarks();
    hideToast();
    layout(true);
    sound.drop();
    save();
  }

  /* ----------------------------------------------------------
     7. Hints
     ---------------------------------------------------------- */

  let marks = [];
  let markTimer = 0;

  function clearMarks() {
    clearTimeout(markTimer);
    marks.forEach((el) => el.classList.remove('hint', 'target'));
    marks = [];
  }
  function mark(el, cls) {
    el.classList.add(cls);
    marks.push(el);
  }

  const topOf = (b, j) => {
    if (b === 'f') return S.f[j] ? cards[j * 13 + S.f[j] - 1].el : piles['f' + j];
    const col = S.t[j];
    return col.length ? cards[col[col.length - 1]].el : piles['t' + j];
  };

  /** A sensible move when no winning line is known. */
  function guess() {
    let split = null;
    for (let i = 0; i < 7; i++) {
      const n = S.t[i].length - S.down[i];
      const whole = n && E.bestTarget(S, 't', i, n);
      if (whole) return whole;
      const one = n && E.bestTarget(S, 't', i, 1);
      if (one && one.b === 'f') split = one;
    }
    return split || (S.pos && E.bestTarget(S, 'w', 0, 1)) || (S.talon.length ? { k: 'd' } : null);
  }

  async function hint() {
    if (busy || game.won) return;
    const key = E.keyOf(S);
    let m = plan.get(key);
    let sure = true;

    if (!m) {
      const mine = dealNo;
      $('b-hint').classList.add('wait');
      const r = await ask({ type: 'solve', state: S, limit: HINT_LIMIT });
      $('b-hint').classList.remove('wait');
      if (mine !== dealNo || E.keyOf(S) !== key) return;
      if (r.result === 'lost') { sayLost(); return; }
      if (r.result === 'won') { learn(S, r.path); m = plan.get(key); }
      else { m = guess(); sure = false; }
    }
    if (!m) { sayLost(); return; }

    clearMarks();
    let text;
    if (m.k === 'd') {
      const next = S.talon.length > S.pos ? cards[S.talon[S.pos]].el : piles.s;
      mark(next, 'hint');
      text = S.talon.length > S.pos ? 'Draw from the stock' : 'Turn the waste over';
    } else {
      const picked = E.pick(S, m.a, m.i, m.n);
      picked.forEach((c) => mark(cards[c].el, 'hint'));
      mark(topOf(m.b, m.j), 'hint');
      const on = m.b === 'f' ? 'up to its foundation'
        : S.t[m.j].length ? `onto the ${nameOf(S.t[m.j][S.t[m.j].length - 1])}` : 'to the empty column';
      text = `${nameOf(picked[0])} ${on}`;
    }
    toast(sure ? text : `Worth a try: ${text}`, 2600);
    markTimer = setTimeout(clearMarks, 2600);
  }

  const sayLost = () => toast('This game can’t be won from here. Undo a few moves, or deal again.', 6000);

  /** Out of obvious moves: say so only once the solver has proved it. */
  async function checkLost() {
    const key = E.keyOf(S);
    const mine = dealNo;
    const r = await ask({ type: 'solve', state: S, limit: HINT_LIMIT });
    if (mine === dealNo && E.keyOf(S) === key && r.result === 'lost') sayLost();
  }

  let toastTimer = 0;
  function toast(text, ms) {
    clearTimeout(toastTimer);
    $('toast').textContent = text;
    $('toast').classList.add('show');
    toastTimer = setTimeout(hideToast, ms);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    $('toast').classList.remove('show');
  }

  /* ----------------------------------------------------------
     8. Touch: tap to send, drag to place
     ---------------------------------------------------------- */

  let touch = null;   // { id, x, y, src, picked, from, dragging, target }

  function sourceAt(target) {
    const cardEl = target.closest('.card');
    if (cardEl) return where[+cardEl.dataset.c];
    const pileEl = target.closest('.pile');
    return pileEl && pileEl.dataset.pile === 's' ? { a: 's' } : null;
  }

  function tap(src) {
    if (!src || busy || game.won) return;
    if (src.a === 's') { if (S.talon.length) play({ k: 'd' }); return; }
    // Buried waste and foundation cards act as the card on top of them.
    const n = src.a === 't' ? src.n : 1;
    const picked = E.pick(S, src.a, src.i, n);
    if (!picked) return;
    const m = E.bestTarget(S, src.a, src.i, n);
    if (m) { play(m); return; }
    sound.no();
    if (calm.matches) return;
    picked.forEach((c) => cards[c].body.animate(
      [0, -5, 5, -3, 3, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 260 }
    ));
  }

  board.addEventListener('pointerdown', (e) => {
    if (touch || busy || game.won || e.button > 0) return;
    const src = sourceAt(e.target);
    if (!src) return;
    e.preventDefault();
    clearMarks();
    const n = src.a === 't' ? src.n : 1;
    touch = { id: e.pointerId, x: e.clientX, y: e.clientY, src, n, picked: src.a === 's' ? null : E.pick(S, src.a, src.i, n) };
    board.setPointerCapture(e.pointerId);
  });

  board.addEventListener('pointermove', (e) => {
    if (!touch || e.pointerId !== touch.id || !touch.picked) return;
    const dx = e.clientX - touch.x;
    const dy = e.clientY - touch.y;
    if (!touch.dragging) {
      if (Math.hypot(dx, dy) < 7) return;
      touch.dragging = true;
      hideToast();
      touch.from = touch.picked.map((c) => seenAt(cards[c]));
      touch.picked.forEach((c, i) => {
        const k = cards[c];
        if (k.anim) { k.anim.cancel(); k.anim = null; }
        k.el.classList.add('held');
        k.el.style.zIndex = 400 + i;
      });
    }
    touch.picked.forEach((c, i) => {
      const k = cards[c];
      k.held = { x: touch.from[i].x + dx, y: touch.from[i].y + dy };
      k.el.style.transform = `translate(${k.held.x}px, ${k.held.y}px)`;
    });
    const target = dropTarget();
    if (target !== touch.target && !(target && touch.target && target.b === touch.target.b && target.j === touch.target.j)) {
      clearMarks();
      if (target) mark(topOf(target.b, target.j), 'target');
    }
    touch.target = target;
  });

  /** The legal pile the held cards overlap most. */
  function dropTarget() {
    const held = cards[touch.picked[0]].held;
    let best = null;
    let most = 0;
    const consider = (b, j, x, y, h) => {
      const m = { k: 'm', a: touch.src.a, i: touch.src.i, n: touch.n, b, j };
      const w = Math.min(held.x, x) + G.cw - Math.max(held.x, x);
      const v = Math.min(held.y + G.ch, y + h) - Math.max(held.y, y);
      if (w <= 0 || v <= 0 || w * v <= most || !E.legal(S, m)) return;
      most = w * v;
      best = m;
    };
    // Any foundation will do; the card goes to its own suit.
    if (touch.picked.length === 1) {
      for (let i = 0; i < 4; i++) consider('f', E.suit(touch.picked[0]), at['f' + i].x, at['f' + i].y, G.ch);
    }
    for (let j = 0; j < 7; j++) {
      const col = S.t[j];
      const end = col.length ? cards[col[col.length - 1]].y : at['t' + j].y;
      consider('t', j, at['t' + j].x, at['t' + j].y, end - at['t' + j].y + G.ch * 1.5);
    }
    return best;
  }

  function release(e, cancelled) {
    if (!touch || e.pointerId !== touch.id) return;
    const t = touch;
    touch = null;
    clearMarks();
    if (!t.dragging) { if (!cancelled) tap(t.src); return; }
    if (!cancelled && t.target) play(t.target);
    else { layout(true); sound.drop(); }
  }
  board.addEventListener('pointerup', (e) => release(e, false));
  board.addEventListener('pointercancel', (e) => release(e, true));

  /* Drop a touch in progress, e.g. when the screen turns mid-drag. */
  function letGo() {
    if (!touch) return;
    touch = null;
    clearMarks();
  }

  // iOS only lets sound start from a finished tap.
  document.addEventListener('pointerup', wakeAudio);

  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]')) return;
    const k = e.key.toLowerCase();
    if ((k === 'enter' || k === ' ') && board.contains(e.target)) { e.preventDefault(); tap(sourceAt(e.target)); }
    else if (k === 'z' || k === 'u') undo();
    else if (k === 'h') hint();
    else if (k === 'd') tap({ a: 's' });
  });

  /* ----------------------------------------------------------
     9. Dealing
     ---------------------------------------------------------- */

  function begin(next, path) {
    if (game && game.counted && !game.won && !game.replay && next.deck !== game.deck) {
      stats[game.draw].streak = 0;
      write(KEYS.stats, stats);
    }
    dealNo++;
    busy = false;
    letGo();
    stopParty();
    hideToast();
    clearMarks();
    plan = new Map();
    game = Object.assign(
      { start: null, base: { moves: 0, score: 0 }, moves: [], time: 0, won: false, daily: '', counted: false, replay: false },
      next
    );
    replay();
    if (path) learn(S, path);
    save();
    dealOut();
    prepare();
  }

  /** Gather the pack at the stock, then deal it a row at a time. */
  function dealOut() {
    for (let c = 0; c < 52; c++) place(c, at.s.x, at.s.y, 60, false, { animate: false });
    const delays = {};
    let n = 0;
    for (let row = 0; row < 7; row++) {
      for (let i = row; i < 7; i++) {
        delays[S.t[i][row]] = { move: n * 24, flip: n * 24 + 190, duration: 300 };
        if (n % 3 === 0 && !calm.matches) setTimeout(sound.draw, n * 24);
        n++;
      }
    }
    layout(true, delays);
  }

  async function dealNew() {
    const draw = opts.draw;
    if (!opts.winnable) { begin({ deck: E.shuffled(freshSeed()), draw }); return; }
    prepare();
    const job = stash;
    stash = null;
    const mine = dealNo;
    const { deck, path } = await job.answer;
    if (mine === dealNo) begin({ deck, draw }, path);
  }

  const dayOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = () => dayOf(new Date());
  const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return dayOf(d); };
  const dailyStreak = () => ([today(), yesterday()].includes(stats.daily.last) ? stats.daily.streak : 0);

  async function dealDaily() {
    const daily = today();
    const draw = opts.draw;
    const mine = dealNo;
    const { deck, path } = await ask({ type: 'deal', seed: 'daily-' + daily, draw });
    if (mine === dealNo) begin({ deck, draw, daily, replay: stats.daily.last === daily }, path);
  }

  function restart() {
    begin({
      deck: game.deck, draw: game.draw, daily: game.daily,
      counted: game.counted, replay: game.replay || game.won,
    });
  }

  /* ----------------------------------------------------------
     10. Winning
     ---------------------------------------------------------- */

  function win() {
    game.won = true;
    busy = false;
    const bonus = game.time >= 30 ? Math.round(700000 / game.time) : 0;
    score += bonus;
    const news = [];

    if (!game.replay) {
      const s = stats[game.draw];
      const first = !s.won;
      s.won++;
      s.streak++;
      s.best = Math.max(s.best, s.streak);
      if (first || game.time < s.time) { s.time = game.time; if (!first) news.push('fastest win'); }
      if (first || moveCount() < s.moves) { s.moves = moveCount(); if (!first) news.push('fewest moves'); }
      if (first || score > s.score) { s.score = score; if (!first) news.push('best score'); }
      if (game.daily) {
        const d = stats.daily;
        d.streak = d.last === yesterdayOf(game.daily) ? d.streak + 1 : 1;
        d.last = game.daily;
        d.best = Math.max(d.best, d.streak);
        d.won++;
      }
      write(KEYS.stats, stats);
    }

    figures('win-figures', [['Time', clock(game.time)], ['Moves', moveCount()], ['Score', score], ['Win streak', stats[game.draw].streak]]);
    $('win-note').textContent = news.length ? `A new personal best: ${news.join(', ')}.`
      : game.daily && !game.replay ? `Daily deal solved. ${plural(stats.daily.streak, 'day')} in a row.` : '';
    $('win-note').hidden = !$('win-note').textContent;
    readout();
    party();
  }

  const yesterdayOf = (day) => { const d = new Date(day + 'T12:00'); d.setDate(d.getDate() - 1); return dayOf(d); };
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  /* The classic: cards leap off the foundations and leave trails. */
  let partying = false;

  async function party() {
    const mine = dealNo;
    await sleep(420);
    if (mine !== dealNo) return;
    sound.win();
    if (calm.matches) { open('d-win'); return; }

    const fx = $('fx');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = window.innerWidth;
    const H = window.innerHeight;
    const { cw, ch } = G;
    fx.width = W * dpr;
    fx.height = H * dpr;
    fx.hidden = false;
    const ctx = fx.getContext('2d');
    ctx.scale(dpr, dpr);

    const css = getComputedStyle(root);
    const ink = [0, 1, 2, 3].map((k) => css.getPropertyValue('--s' + k).trim());
    const shape = [0, 1, 2, 3].map((k) => new Path2D(document.querySelector(`#s${k} path`).getAttribute('d')));
    const box = board.getBoundingClientRect();

    // Paint each card once; the animation only stamps copies.
    const stamp = (c) => {
      const cv = document.createElement('canvas');
      cv.width = Math.ceil(cw * dpr);
      cv.height = Math.ceil(ch * dpr);
      const g = cv.getContext('2d');
      g.scale(dpr, dpr);
      const r = cw * 0.13;
      g.beginPath();
      g.moveTo(r, 0.5);
      g.arcTo(cw - 0.5, 0.5, cw - 0.5, ch - 0.5, r);
      g.arcTo(cw - 0.5, ch - 0.5, 0.5, ch - 0.5, r);
      g.arcTo(0.5, ch - 0.5, 0.5, 0.5, r);
      g.arcTo(0.5, 0.5, cw - 0.5, 0.5, r);
      g.closePath();
      g.fillStyle = '#FCFCFA';
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,.4)';
      g.lineWidth = 0.8;
      g.stroke();
      g.fillStyle = ink[E.suit(c)];
      g.font = `700 ${cw * 0.43}px "Avenir Next", Futura, "Trebuchet MS", system-ui, sans-serif`;
      g.textBaseline = 'top';
      g.fillText(RANKS[E.rank(c)], cw * 0.08, ch * 0.05);
      const suitAt = (x, y, size) => {
        g.save();
        g.translate(x, y);
        g.scale(size / 32, size / 32);
        g.fill(shape[E.suit(c)]);
        g.restore();
      };
      suitAt(cw * 0.62, ch * 0.06, cw * 0.29);
      suitAt(cw * 0.2, ch * 0.92 - cw * 0.6, cw * 0.6);
      return cv;
    };

    const queue = [];
    for (let r = 12; r >= 0; r--) for (let k = 0; k < 4; k++) queue.push(k * 13 + r);
    let flying = [];
    let last = performance.now();
    let since = 1e3;
    partying = true;

    const step = (now) => {
      if (!partying) return;
      // Fixed small steps keep the arcs the same at 60 and 120 Hz.
      let dt = Math.min(48, now - last);
      last = now;
      since += dt;
      if (queue.length && since > 95) {
        since = 0;
        const c = queue.shift();
        const spot = at['f' + E.suit(c)];
        cards[c].el.style.opacity = 0;
        flying.push({
          img: stamp(c), x: spot.x + box.left, y: spot.y + box.top,
          vx: (0.1 + Math.random() * 0.24) * (Math.random() < (spot.x > W / 2 ? 0.75 : 0.25) ? -1 : 1),
          vy: -Math.random() * 0.35,
        });
      }
      for (; dt > 0; dt -= 8) {
        for (const p of flying) {
          p.vy += 0.0019 * 8;
          p.x += p.vx * 8;
          p.y += p.vy * 8;
          if (p.y > H - ch && p.vy > 0) { p.y = H - ch; p.vy *= -0.78; }
          ctx.drawImage(p.img, p.x, p.y, cw, ch);
        }
      }
      flying = flying.filter((p) => p.x > -cw && p.x < W);
      if (queue.length || flying.length) requestAnimationFrame(step);
      else endParty();
    };
    requestAnimationFrame(step);
  }

  function endParty() {
    if (!partying) return;
    partying = false;
    open('d-win');
  }

  function stopParty() {
    partying = false;
    $('fx').hidden = true;
    cards.forEach((k) => { k.el.style.opacity = ''; });
  }

  $('fx').addEventListener('click', endParty);

  /* ----------------------------------------------------------
     11. Sheets
     ---------------------------------------------------------- */

  function open(id) { if (!$(id).open) $(id).showModal(); }

  document.querySelectorAll('dialog').forEach((d) => {
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) { d.close(); return; }
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();   // a tap on the backdrop lands on the dialog itself
      if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close();
    });
  });
  $('d-win').addEventListener('close', stopParty);

  function figures(id, list) {
    $(id).textContent = '';
    for (const [name, value] of list) {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = name;
      dd.textContent = value;
      row.append(dt, dd);
      $(id).append(row);
    }
  }

  const pickRadio = (name, value) => {
    document.querySelectorAll(`input[name="${name}"]`).forEach((el) => { el.checked = el.value === String(value); });
  };
  const onRadio = (name, fn) => {
    document.querySelectorAll(`input[name="${name}"]`).forEach((el) => el.addEventListener('change', () => fn(el.value)));
  };

  // New game
  $('b-new').addEventListener('click', () => {
    pickRadio('draw', opts.draw);
    const streak = dailyStreak();
    $('n-daily-note').textContent = stats.daily.last === today() ? `Solved · ${plural(streak, 'day')} in a row`
      : streak ? `${plural(streak, 'day')} in a row so far` : 'One a day, the same for everyone';
    $('n-warn').hidden = !(game.counted && !game.won && !game.replay);
    open('d-new');
  });
  onRadio('draw', (v) => { opts.draw = +v; write(KEYS.opts, opts); prepare(); });
  const fromSheet = (fn) => () => { $('d-new').close(); fn(); };
  $('n-deal').addEventListener('click', fromSheet(dealNew));
  $('n-daily').addEventListener('click', fromSheet(dealDaily));
  $('n-again').addEventListener('click', fromSheet(restart));
  $('w-next').addEventListener('click', () => { $('d-win').close(); dealNew(); });

  // Stats
  function showStats(draw) {
    const s = stats[draw];
    pickRadio('sdraw', draw);
    figures('figures', [
      ['Won', s.won], ['Played', s.played],
      ['Win rate', s.played ? Math.round((s.won / s.played) * 100) + '%' : '–'], ['Best score', s.won ? s.score : '–'],
      ['Streak', s.streak], ['Best streak', s.best],
      ['Fastest', s.won ? clock(s.time) : '–'], ['Fewest moves', s.won ? s.moves : '–'],
    ]);
    figures('daily-figures', [['Solved', stats.daily.won], ['Streak', dailyStreak()]]);
  }
  const resetBtn = $('s-reset');
  const calmReset = () => { resetBtn.textContent = 'Reset stats'; delete resetBtn.dataset.sure; };
  $('b-stats').addEventListener('click', () => { calmReset(); showStats(game.draw); open('d-stats'); });
  onRadio('sdraw', (v) => showStats(+v));
  resetBtn.addEventListener('click', () => {
    if (!resetBtn.dataset.sure) {
      resetBtn.dataset.sure = '1';
      resetBtn.textContent = 'Tap again to erase every stat';
      return;
    }
    stats = newStats();
    write(KEYS.stats, stats);
    // The game on the table still counts, so won can never exceed played.
    if (game.counted && !game.won && !game.replay) { stats[game.draw].played = 1; write(KEYS.stats, stats); }
    calmReset();
    showStats(game.draw);
  });

  // Options
  function applyOpts() {
    root.dataset.table = opts.table;
    root.toggleAttribute('data-four', opts.four);
    root.toggleAttribute('data-plain', !opts.readout);
    const felt = getComputedStyle(root).getPropertyValue('--felt').trim();
    document.querySelector('meta[name="theme-color"]').content = felt;
  }
  $('b-opts').addEventListener('click', () => {
    pickRadio('table', opts.table);
    document.querySelectorAll('[data-opt]').forEach((el) => { el.checked = opts[el.dataset.opt]; });
    open('d-opts');
  });
  onRadio('table', (v) => { opts.table = v; write(KEYS.opts, opts); applyOpts(); });
  document.querySelectorAll('[data-opt]').forEach((el) => el.addEventListener('change', () => {
    opts[el.dataset.opt] = el.checked;
    write(KEYS.opts, opts);
    applyOpts();
    if (el.dataset.opt === 'flip') { measure(); layout(true); }
    if (el.dataset.opt === 'winnable') prepare();
  }));

  $('b-hint').addEventListener('click', hint);
  $('b-undo').addEventListener('click', undo);
  $('b-finish').addEventListener('click', finishGame);

  /* ----------------------------------------------------------
     12. Living inside the arcade, or on its own
     ---------------------------------------------------------- */

  const light = matchMedia('(prefers-color-scheme: light)');
  let told = new URLSearchParams(location.search).get('theme');
  const applyTheme = () => { root.dataset.theme = told || (light.matches ? 'light' : 'dark'); };
  light.addEventListener('change', applyTheme);
  addEventListener('message', (e) => {
    if (e.source === window.parent && e.data && e.data.type === 'theme') {
      told = e.data.theme === 'light' ? 'light' : 'dark';
      applyTheme();
    }
  });

  ['gesturestart', 'contextmenu', 'dblclick'].forEach((type) => {
    document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  });
  document.addEventListener('touchmove', (e) => {
    if (!e.target.closest('dialog')) e.preventDefault();
  }, { passive: false });

  // The clock runs from the first move, and only while the table is in view.
  setInterval(() => {
    if (!game || game.won || !game.moves.length || document.hidden || document.querySelector('dialog[open]')) return;
    game.time++;
    $('r-time').textContent = clock(game.time);
    if (game.time % 5 === 0) save();
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden && game) save(); });
  addEventListener('pagehide', () => { if (game) save(); });

  new ResizeObserver(() => {
    if (!game || (G && G.W === board.clientWidth && G.H === board.clientHeight)) return;
    letGo();
    measure();
    layout(false);
  }).observe(board);

  // On its own home-screen icon the game caches itself. Inside the arcade, the
  // arcade's worker already does.
  if (!embedded && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  /* ----------------------------------------------------------
     13. Start
     ---------------------------------------------------------- */

  applyTheme();
  applyOpts();
  build();
  measure();
  if (load()) {
    layout(false);
    prepare();
  } else {
    dealNew();
  }
  window.__booted = true;
})();
