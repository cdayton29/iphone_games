/* ===========================================================
   CHESS — touch, turns, clocks, the coach and everything around
   the board. The rules are in engine.js, the set in graphics.js.
   =========================================================== */

(function () {
  'use strict';

  const E = Engine, O = Openings, X = Graphics, $ = (id) => document.getElementById(id);
  const embedded = window.parent !== window;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;

  /* ----------------------------------------------------------
     1. What's remembered
     ---------------------------------------------------------- */

  const KEYS = { game: 'chess.game', opts: 'chess.options', stats: 'chess.stats', puzzles: 'chess.puzzles', oldGame: 'arcade_chess_save_v1', oldStats: 'arcade_chess_stats_v1' };
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private browsing */ } };
  const forget = (k) => { try { localStorage.removeItem(k); } catch { /* fine */ } };

  const LEVEL = [null, ['First steps', 'Misses a lot, and leaves pieces hanging'], ['Casual', 'Grabs what it sees, looks no further'], ['Learner', 'Thinks one move ahead, still slips'], ['Improver', 'Fewer slips, spots simple tricks'], ['Steady', 'Punishes mistakes two moves deep'], ['Strong', 'Answers fast and rarely gives anything away'], ['Very strong', 'Thinks for up to a second a move'], ['Full strength', 'Everything it has, up to three seconds a move']];

  const was = read(KEYS.opts), oldGame = was ? null : read(KEYS.oldGame), old = (oldGame && oldGame.settings) || {};
  const opts = Object.assign({ level: { easy: 1, med: 3, hard: 5 }[old.diff] || 2, side: old.side === 'b' ? 'black' : 'white', clock: '0', turn: old.rotate !== undefined ? !!old.rotate : true, set: 'walnut', view: 'deep', dots: true, sound: true }, was);
  const newStats = () => ({ ai: {}, pvp: [0, 0, 0], before: [0, 0, 0], streak: 0, best: 0 });
  let stats = Object.assign(newStats(), read(KEYS.stats) || (() => { const o = read(KEYS.oldStats); return o ? { before: [o.aiW | 0, o.aiL | 0, o.aiD | 0], pvp: [o.pW | 0, o.pB | 0, o.pD | 0] } : null; })());
  const puz = Object.assign({ kind: 1, at: { 1: 0, 2: 0, 3: 0 }, done: { 1: [], 2: [], 3: [] } }, read(KEYS.puzzles));
  if (!was) {
    // First run of this version: carry over a game begun in the old one.
    try {
      if (oldGame && oldGame.undoStack.length && !oldGame.over && !read(KEYS.game)) {
        const p = E.parse(E.START), moves = oldGame.undoStack.map(({ m }) => { const u = E.name(m.from) + E.name(m.to) + (m.promo || ''), k = E.find(p, u); if (!k) throw 0; E.make(p, k); return u; });
        write(KEYS.game, { mode: old.mode === '2p' ? 'pvp' : 'ai', level: opts.level, side: old.side === 'b' ? 1 : 0, moves, clock: 0, left: [0, 0] });
      }
    } catch { /* nothing usable */ }
    write(KEYS.stats, stats);
  }
  write(KEYS.opts, opts);

  /* ----------------------------------------------------------
     2. The men on the board
     ---------------------------------------------------------- */

  const canvas = $('c'), scene = new X.Scene(canvas);
  window.__scene = scene;                         // for looking at while testing
  let W = 0, H = 0, dirty = true, phase = 'home';
  let men = [], tweens = [];
  const px = (i) => (i & 7) - 3.5, pz = (i) => (i >> 3) - 3.5;
  const man = (v, i) => ({ t: v & 7, c: v >> 3, i, x: px(i), y: 0, z: pz(i), seed: (i * 7) % 23, fade: 1, fall: 0, warm: 0, size: 1 });

  function tween(ms, step, done, wait = 0) { const t = { at: -wait, ms: calm.matches ? Math.min(ms, 60) : ms, step, done }; tweens.push(t); dirty = true; return t; }
  const smooth = (t) => t * t * (3 - 2 * t);
  function finishTweens() { while (tweens.length) { const all = tweens; tweens = []; for (const t of all) { t.step(1); if (t.done) t.done(); } } }

  function slide(m, i, high = 0.2, ms = 0) {
    const x = m.x, y = m.y, z = m.z, X1 = px(i), Z1 = pz(i), d = Math.hypot(X1 - x, Z1 - z);
    m.i = i;
    return tween(ms || 190 + d * 38, (k) => { const s = smooth(k); m.x = lerp(x, X1, s); m.z = lerp(z, Z1, s); m.y = lerp(y, 0, k * k) + Math.sin(k * Math.PI) * high; });
  }

  /** Bring the men to match a position, moving whichever are out of place. */
  function arrange(board, quick) {
    finishTweens();
    const want = board.map((v, i) => [v, i]).filter(([v]) => v), spare = [], open = [];
    const at = new Map(men.map((m) => [m.i, m]));
    for (const [v, i] of want) { const m = at.get(i); if (m && m.t === (v & 7) && m.c === v >> 3) at.delete(i); else open.push([v, i]); }
    spare.push(...at.values());
    for (const [v, i] of open) {
      const near = spare.filter((m) => m.t === (v & 7) && m.c === v >> 3).sort((a, b) => Math.hypot(a.x - px(i), a.z - pz(i)) - Math.hypot(b.x - px(i), b.z - pz(i)))[0];
      if (near) { spare.splice(spare.indexOf(near), 1); if (quick) { near.i = i; near.x = px(i); near.z = pz(i); near.y = 0; } else slide(near, i, near.t === 2 ? 0.6 : 0.2, spare.length + open.length > 6 ? 700 : 0); }
      else { const m = man(v, i); men.push(m); if (!quick) { m.fade = 0; tween(260, (k) => { m.fade = k; }); } }
    }
    for (const m of spare) { if (quick) men = men.filter((x) => x !== m); else { m.i = -1; tween(240, (k) => { m.fade = 1 - k; }, () => { men = men.filter((x) => x !== m); }); } }
    for (const m of men) { m.warm = 0; if (m.fall) { const f = m.fall; if (quick) m.fall = 0; else tween(260, (k) => { m.fall = f * (1 - k); }); } }
    dirty = true;
  }

  /** Play one move on the table. */
  function carry(m, side) {
    finishTweens();
    const a = E.from(m), b = E.to(m), who = men.find((x) => x.i === a), gone = E.isPassing(m) ? b + (side ? -8 : 8) : b, taken = E.isCapture(m) ? men.find((x) => x.i === gone && x !== who) : null;
    if (!who) return;
    who.warm = 0;
    const held = who.y > 0.25, go = slide(who, b, held ? 0 : who.t === 2 ? 0.75 : taken ? 0.42 : 0.16, held ? 130 : 0);
    if (taken) {
      taken.i = -1;
      const dx = px(b) - px(a), dz = pz(b) - pz(a), l = Math.hypot(dx, dz) || 1, x = taken.x, z = taken.z;
      tween(300, (k) => { taken.x = x + dx / l * k * 0.35; taken.z = z + dz / l * k * 0.35; taken.fade = 1 - k * k; taken.size = 1 - k * 0.25; }, () => { men = men.filter((v) => v !== taken); }, go.ms * 0.62);
    }
    if (E.isCastle(m)) { const kingside = b > a, r = men.find((x) => x.i === (kingside ? b + 1 : b - 2)); if (r) { const t = slide(r, kingside ? b - 1 : b + 1, 0.55); t.at = -go.ms * 0.45; } }
    go.done = () => { if (E.promo(m)) who.t = E.promo(m); sound[taken ? 'take' : 'set'](px(b) / 5); if (E.isCastle(m)) setTimeout(() => sound.set(0), 90); };
  }

  /* ----------------------------------------------------------
     3. The camera
     ---------------------------------------------------------- */

  const view = { az: 0.5, el: 0.30, dist: 9.5, flat: 0, face: 0, zoom: 2.3, x: 0, y: 0, w: 1, h: 1 };
  let goal = { ...view }, side = 0, orbit = 0;            // side: whose side of the board we sit at

  function frameBoard() {
    if (phase === 'home') {
      const wide = W > H;
      goal = { el: 0.30, dist: 9.5, flat: 0, zoom: wide ? 1.7 : 1.95, x: 0, y: wide ? H * 0.12 : H * 0.255, w: wide ? W * 0.56 : W, h: wide ? H * 0.8 : H * 0.34, az: 0.55 + Math.sin(orbit * 0.12) * 0.32, face: 0 };
      return;
    }
    const r = $('stage').getBoundingClientRect(), port = H >= W, top = port ? 26 : 6, flat = opts.view === 'flat', a = side ? Math.PI : 0, box = [r.left + 5, r.top + top, r.width - 10, r.height - top - 4];
    if (embedded && !port) { const cut = Math.max(0, 104 - box[0]); if (r.width - r.height < 230) { box[0] += Math.min(cut, Math.max(0, r.width - r.height)); box[2] = r.right - 5 - box[0]; } }
    goal = { el: flat ? Math.PI / 2 - 0.0001 : clamp(0.74 + 0.33 * box[3] / box[2], 0.88, 1.08), dist: flat ? 42 : 20, flat: flat ? 1 : 0, zoom: 1, x: box[0], y: box[1], w: box[2], h: box[3], az: a, face: a };
  }
  function moveCamera(dt, now) {
    const k = now || calm.matches ? 1 : 1 - Math.exp(-dt * (phase === 'home' ? 2.4 : 6.5));
    let left = 0;
    for (const n of Object.keys(goal)) {
      let d = goal[n] - view[n];
      if (n === 'az' || n === 'face') d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > (n.length === 1 ? 0.2 : 0.0008)) left = 1; else { view[n] = goal[n]; continue; }
      view[n] += d * k;
    }
    scene.view = { az: view.az, face: view.face, el: view.el, dist: view.dist, flat: view.flat, zoom: view.zoom, rect: [view.x, view.y, view.w, view.h] };
    return left;
  }

  let quality = 1, slow = 0;
  function layout() {
    W = innerWidth; H = innerHeight;
    const most = 2.6e6;                                     // enough for a sharp picture without cooking the phone
    scene.resize(W, H, Math.min(devicePixelRatio || 1, 3, Math.sqrt(most / (W * H))) * quality);
    frameBoard(); moveCamera(0, true); drawGraph(); dirty = true;
  }

  /* ----------------------------------------------------------
     4. The game in hand
     ---------------------------------------------------------- */

  let game = null, pos = null, sans = [], boards = [], seenAt = null;   // seenAt: the move being looked back at
  let sel = -1, legal = [], tip = null, hover = -1, token = 0, review = null, prize = null;
  const ply = () => (seenAt === null ? game.moves.length : seenAt);
  const live = () => seenAt === null;
  const myTurn = () => game && phase === 'play' && live() && !game.result && !game.busy && (game.mode !== 'ai' || pos.side === game.side);

  function load(g) {
    pos = E.parse(g.fen || E.START); sans = []; boards = [E.board(pos)];
    g.moves = g.moves.filter((u) => { const m = E.find(pos, u); if (!m) return false; sans.push(E.san(pos, m)); E.make(pos, m); boards.push(E.board(pos)); return true; });
    game = g; seenAt = null; sel = -1; tip = null; hover = -1; review = null; token++;
    side = g.mode === 'pvp' ? (opts.turn ? pos.side : 0) : g.side;
  }
  function save() {
    if (!game || game.mode === 'puzzle') return;
    if (game.result) forget(KEYS.game);
    else write(KEYS.game, { mode: game.mode, level: game.level, side: game.side, moves: game.moves, clock: game.clock, left: game.left.map(Math.round), hints: game.hints || 0, counted: game.counted || false });
  }

  function sit(quick) {
    finishTweens();
    phase = 'play'; $('home').hidden = true; $('app').hidden = false;
    arrange(boards[ply()], quick);
    show(); layoutSoon();
    if (game.mode === 'ai' && !game.result) think();
  }
  // The board's place depends on which rows are showing, so frame it once they are.
  function layoutSoon() { frameBoard(); dirty = true; }

  function begin(mode) {
    const mine = mode === 'ai' ? { white: 0, black: 1, random: Math.random() * 2 | 0 }[opts.side] : 0, clock = +opts.clock;
    load({ mode, level: opts.level, side: mine, moves: [], clock, left: [clock * 6e4, clock * 6e4], hints: 0 });
    save(); sit();
  }

  function commit(m) {
    const by = pos.side;
    sans.push(E.san(pos, m)); game.moves.push(E.uci(m)); E.make(pos, m); boards.push(E.board(pos));
    sel = -1; tip = null; hover = -1; token++;
    carry(m, by);
    if (game.mode === 'puzzle') return;
    const end = E.status(pos);
    if (end) { finish(end); return; }
    if (E.checked(pos)) setTimeout(() => sound.check(), 260);
    save(); show();
    if (game.mode === 'pvp' && opts.turn) { const t = token; setTimeout(() => { if (t === token && phase === 'play' && live()) { side = pos.side; frameBoard(); dirty = true; } }, 480); }
    if (game.mode === 'ai' && pos.side !== game.side) think();
  }

  /** A beaten king falls sideways, towards an empty square if there is one. */
  function topple(king, step, done) {
    const b = boards[boards.length - 1], free = (d) => { const f = (king.i & 7) + d; return f >= 0 && f < 8 && !b[king.i + d]; }, right = side ? -1 : 1;
    king.lean = !free(right) && free(-right) ? -1 : 1;
    tween(620, step, done);
  }

  function takeBack() {
    if (!game.moves.length || (game.mode === 'ai' && game.moves.length === 1 && game.side === 1)) return;
    token++; game.busy = false;
    const pop = () => { E.unmake(pos); game.moves.pop(); sans.pop(); boards.pop(); };
    pop();
    if (game.mode === 'ai' && pos.side !== game.side && game.moves.length) pop();
    game.result = null; sel = -1; tip = null; seenAt = null; review = null;
    if (game.mode === 'pvp' && opts.turn) side = pos.side;
    arrange(boards[boards.length - 1]); sound.set(0); save(); show(); frameBoard();
    if (game.mode === 'ai' && pos.side !== game.side) think();
  }

  function finish(end) {
    game.result = end; game.busy = false; token++;
    if (!game.counted) {
      game.counted = true;
      if (game.mode === 'ai') {
        const s = stats.ai[game.level] = stats.ai[game.level] || [0, 0, 0], k = end.win < 0 ? 2 : end.win === game.side ? 0 : 1;
        s[k]++; stats.streak = k === 0 ? stats.streak + 1 : 0; stats.best = Math.max(stats.best, stats.streak);
      } else stats.pvp[end.win < 0 ? 2 : end.win]++;
      write(KEYS.stats, stats);
    }
    save(); show();
    const t = token;
    if (end.win >= 0) setTimeout(() => {
      if (t !== token) return;
      const king = men.find((m) => m.t === 6 && m.c !== end.win);
      if (king) topple(king, (k) => { king.fall = k < 0.72 ? Math.pow(k / 0.72, 2.2) : 1 - Math.sin((k - 0.72) / 0.28 * Math.PI) * 0.05; }, () => sound.fall());
    }, 520);
    setTimeout(() => { if (t === token) (end.win < 0 || (game.mode === 'ai' && end.win !== game.side) ? sound.lose : sound.win)(); }, 700);
    setTimeout(() => { if (t === token && phase === 'play' && game && game.result) showOver(); }, end.win >= 0 ? 1700 : 1000);
  }

  /* ----------------------------------------------------------
     5. The computer
     ---------------------------------------------------------- */

  let worker = null, jobs = 0;
  const waiting = new Map();
  const start = () => {
    try {
      worker = new Worker('worker.js');
      worker.onmessage = (e) => { const f = waiting.get(e.data.id); waiting.delete(e.data.id); if (f) f.done(e.data.answer); };
      worker.onerror = () => { worker = null; const all = [...waiting.values()]; waiting.clear(); all.forEach((f) => f.done(O.answer(f.job))); };
    } catch { worker = null; }
  };
  start();
  function ask(job, done) {
    if (!worker) { setTimeout(() => done(O.answer(job)), 40); return; }
    const id = ++jobs; waiting.set(id, { job, done }); worker.postMessage({ id, ...job });
  }

  function think() {
    if (game.result || pos.side === game.side) return;
    const t = ++token, began = performance.now(), left = game.clock ? game.left[pos.side] : 0;
    game.busy = true; show();
    ask({ kind: 'play', moves: game.moves.slice(), level: game.level, ms: left ? Math.max(60, left / 40) : 0 }, (a) => {
      const pause = calm.matches ? 100 : 620 + Math.random() * 300;
      setTimeout(() => {
        if (t !== token || !game) return;
        game.busy = false;
        if (seenAt !== null) look(null);
        const m = E.find(pos, a.move) || E.moves(pos)[0];
        if (m) commit(m);
      }, Math.max(0, pause - (performance.now() - began)));
    });
  }

  function hint() {
    if (!myTurn()) return;
    if (game.mode === 'puzzle') { puzzleHint(); return; }
    const t = token; game.hints = (game.hints || 0) + 1;
    note('Looking…');
    ask({ kind: 'hint', moves: game.moves.slice(), ms: 900 }, (a) => {
      if (t !== token || !myTurn()) return;
      tip = [E.square(a.move), E.square(a.move.slice(2))]; sel = -1; note(`Try ${a.san}`); sound.tick(); mark(); show(true);
    });
  }

  /* ---------- going over a finished game ---------- */

  // How likely a score is to win, 0 to 100, for White.
  const chance = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368 * clamp(cp, -2000, 2000))) - 1);
  function goOver() {
    if (review) { look(game.moves.length); return; }
    const n = game.moves.length, t = ++token;
    review = { cp: [], best: [], mark: [], n, at: 0, sum: [[], []] };
    seenAt = n; show(); frameBoard();
    const step = (i) => {
      if (t !== token || !review) return;
      if (i > n) { review.done = true; look(seenAt); return; }
      ask({ kind: 'judge', moves: game.moves.slice(0, i), ms: 150 }, (a) => {
        if (t !== token || !review) return;
        review.cp[i] = (i % 2 ? -1 : 1) * a.score; review.best[i] = [a.san, a.move]; review.at = i;
        if (i > 0) {
          const by = (i - 1) % 2, drop = (chance(review.cp[i - 1]) - chance(review.cp[i])) * (by ? -1 : 1), same = review.best[i - 1][1] === game.moves[i - 1], known = !!O.LINES.find((l) => l.key && l.key.startsWith(game.moves.slice(0, i).join(' ')));
          const lost = same || known ? 0 : Math.max(0, drop);
          review.mark[i] = lost >= 28 ? '??' : lost >= 16 ? '?' : lost >= 9 ? '?!' : '';
          review.sum[by].push(clamp(103.17 * Math.exp(-0.0435 * lost) - 3.17, 0, 100));
          const b = $('strip').querySelector(`[data-ply="${i}"]`); if (b && review.mark[i]) b.dataset.m = review.mark[i];
        }
        drawGraph(); sayNow(); step(i + 1);
      });
    };
    O.learn(); step(0);
  }
  const accuracy = (c) => { const s = review && review.sum[c]; return s && s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : null; };

  function drawGraph() {
    const c = $('graph'); if (c.hidden || !review) return;
    const w = c.clientWidth, h = c.clientHeight, d = Math.min(devicePixelRatio || 1, 3), g = c.getContext('2d'); if (!w) return;
    c.width = w * d; c.height = h * d; g.scale(d, d); g.fillStyle = '#101817'; g.fillRect(0, 0, w, h);
    const n = Math.max(1, review.n), at = (i) => i / n * w, y = (cp) => h - chance(cp) / 100 * h;
    g.beginPath(); g.moveTo(0, h); review.cp.forEach((cp, i) => g.lineTo(at(i), y(cp))); g.lineTo(at(review.cp.length - 1), h); g.fillStyle = '#EAD9B8'; g.fill();
    g.fillStyle = 'rgba(114,211,184,.55)'; g.fillRect(0, h / 2 - 0.5, w, 1);
    review.mark.forEach((m, i) => { if (m && m !== '?!') { g.fillStyle = m === '??' ? '#E8503C' : '#E9A93A'; g.beginPath(); g.arc(at(i), clamp(y(review.cp[i]), 5, h - 5), 4, 0, 7); g.fill(); } });
    g.fillStyle = '#2C9C80'; g.fillRect(clamp(at(ply()) - 1.25, 0, w - 2.5), 0, 2.5, h);
  }
  $('graph').addEventListener('pointerdown', (e) => { e.target.setPointerCapture(e.pointerId); scrub(e); });
  $('graph').addEventListener('pointermove', (e) => { if (e.buttons || e.pressure) scrub(e); });
  function scrub(e) { const r = $('graph').getBoundingClientRect(), i = Math.round(clamp((e.clientX - r.left) / r.width, 0, 1) * review.n); if (i !== ply()) look(i); }

  /** Look back at an earlier position; null returns to the game. */
  function look(i) {
    if (i !== null && !review && !game.result && i >= game.moves.length) i = null;
    if (i === null && game.result) i = game.moves.length;
    const quick = Math.abs((i === null ? game.moves.length : i) - ply()) > 2; seenAt = i; sel = -1; tip = null;
    arrange(boards[ply()], quick); show(); drawGraph();
  }

  /* ----------------------------------------------------------
     6. Puzzles
     ---------------------------------------------------------- */

  function puzzle(kind = puz.kind, at = puz.at[kind]) {
    const list = Puzzles[kind], n = ((at % list.length) + list.length) % list.length, parts = list[n].split(' '), key = parts.pop();
    puz.kind = +kind; puz.at[kind] = n; write(KEYS.puzzles, puz);
    const fen = parts.join(' ') + ' 0 1', turn = parts[1] === 'b' ? 1 : 0;
    load({ mode: 'puzzle', side: turn, fen, key, need: +kind, moves: [], clock: 0, left: [0, 0], helps: 0 });
    prize = null; sit();
  }
  function tryMove(m) {
    const left = game.need - (game.moves.length >> 1), g = game;
    // The answer is worked out, not looked up, so any move that really forces mate is right.
    const good = E.forces(pos, m, left);
    commit(m); game.busy = true; show();
    const t = token, later = (ms, f) => setTimeout(() => { if (t === token && game === g) f(); }, ms);
    if (!good) {
      later(420, () => { note(pos.side !== g.side && !E.status(pos) ? `Not that one. ${pos.side ? 'Black' : 'White'} gets away` : 'Not that one', 'bad'); sound.wrong(); });
      later(1500, () => { E.unmake(pos); g.moves.pop(); sans.pop(); boards.pop(); g.busy = false; g.missed = true; arrange(boards[boards.length - 1]); note(''); show(); });
      return;
    }
    if (left === 1) {
      game.busy = false; prize = 'solved'; game.result = { win: g.side, why: 'checkmate' };
      const d = puz.done[puz.kind], k = puz.at[puz.kind]; if (!d.includes(k)) d.push(k); write(KEYS.puzzles, puz);
      later(380, () => { const king = men.find((x) => x.t === 6 && x.c !== g.side); if (king) topple(king, (k2) => { king.fall = Math.pow(k2, 2.2); }, () => sound.fall()); sound.win(); });
      show(); return;
    }
    later(620, () => {
      const r = E.resist(pos, left), by = pos.side;
      sans.push(E.san(pos, r)); g.moves.push(E.uci(r)); E.make(pos, r); boards.push(E.board(pos)); carry(r, by); g.busy = false; note(''); show();
    });
  }
  function puzzleHint() {
    const left = game.need - (game.moves.length >> 1), m = game.moves.length ? E.mates(pos, left) : E.find(pos, game.key), same = tip && tip[0] === E.from(m);
    game.helps++; tip = same ? [E.from(m), E.to(m)] : [E.from(m)]; note(same ? `Play ${E.san(pos, m)}` : 'This piece moves first'); sel = -1; mark(); sound.tick();
  }

  /* ----------------------------------------------------------
     7. Showing where things stand
     ---------------------------------------------------------- */

  let words = '', tone2 = '';
  function note(text, how = '') { words = text; tone2 = how; sayNow(); }
  function sayNow() {
    let t = words, how = tone2;
    const name = (c) => (c ? 'Black' : 'White');
    if (review && phase === 'play') {
      const i = ply(), m = review.mark[i];
      how = '';
      if (!review.done && i === review.n) t = `Going over it… ${Math.round(review.at / Math.max(1, review.n) * 100)}%`;
      else if (m) { t = `${sans[i - 1]}: ${{ '??': 'blunder', '?': 'mistake', '?!': 'inaccurate' }[m]}. Better was ${review.best[i - 1][0]}`; how = m === '??' ? 'bad' : ''; }
      else if (i && review.best[i - 1] && review.best[i - 1][1] === game.moves[i - 1]) t = `${sans[i - 1]}: the best move`;
      else if (i && review.cp[i] !== undefined) { const cp = review.cp[i]; t = Math.abs(cp) > E.MATE - 200 ? `${name(cp < 0)} has a forced mate` : Math.abs(cp) < 40 ? 'About level' : `${name(cp < 0)} is ahead by ${(Math.abs(cp) / 100).toFixed(1)}`; }
      else t = i ? '' : 'The starting position';
    } else if (game && !live() && !game.result) t = 'Looking back. Tap the board to return';
    else if (!t && game && phase === 'play') {
      if (game.mode === 'puzzle') {
        if (prize) { t = game.missed || game.helps ? 'Checkmate' : 'Checkmate, first try'; how = 'loud'; }
        else { const n = game.need - (game.moves.length >> 1); t = `${name(game.side)} to play, mate in ${n}`; }
      } else if (game.result) { t = game.result.win < 0 ? `Draw: ${game.result.why}` : `${name(game.result.win)} wins by ${game.result.why}`; how = 'loud'; }
      else if (E.checked(pos)) { t = 'Check'; how = 'loud'; }
      else t = O.called(game.moves) || (game.moves.length ? '' : pos.side === game.side || game.mode === 'pvp' ? `${name(pos.side)} to move` : '');
    }
    const s = $('say'); if (s.textContent !== t) s.textContent = t; s.className = how;
  }

  const pics = {};
  function portraits() { for (let c = 0; c < 2; c++) for (let t = 1; t < 7; t++) pics[c * 8 + t] = `url(${scene.portrait(t, c)})`; dirty = true; }

  function player(el, c, board) {
    const mine = game.mode === 'ai' && c === game.side, on = !game.result && pos.side === c;
    el.classList.toggle('on', on); el.classList.toggle('think', on && !!game.busy && game.mode === 'ai');
    el.style.setProperty('--c', c ? '#1B1512' : '#F6E9CF');
    el.firstElementChild.textContent = game.mode === 'ai' ? (mine ? 'You' : `Level ${game.level}`) : c ? 'Black' : 'White';
    const tray = el.children[1], n = [0, 8, 2, 2, 2, 1, 1], count = {}; let lead = 0; tray.textContent = '';
    for (const v of board) if (v) { count[v] = (count[v] || 0) + 1; lead += ((v >> 3) === c ? 1 : -1) * [0, 1, 3, 3, 5, 9, 0][v & 7]; }
    for (const t of [5, 4, 3, 2, 1]) for (let k = count[(c ^ 1) * 8 + t] || 0, first = true; k < n[t]; k++, first = false) { const i = document.createElement('i'); i.style.backgroundImage = pics[(c ^ 1) * 8 + t]; if (first && tray.childElementCount) i.className = 'gap'; tray.append(i); }
    if (lead > 0) { const e = document.createElement('em'); e.textContent = '+' + lead; tray.append(e); }
    showClock(el, c);
  }
  const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return ms < 1e4 && ms > 0 ? (ms / 1000).toFixed(1) : `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
  function showClock(el, c) { const t = el.lastElementChild; t.hidden = !game.clock; if (game.clock) { const x = mmss(game.left[c]); if (t.textContent !== x) t.textContent = x; t.classList.toggle('low', game.left[c] < 3e4); } }

  function showMoves() {
    const el = $('strip'), have = el.dataset.game === String(sans.key) ? el.querySelectorAll('button').length : -1;
    if (have < 0 || have > sans.length || have < sans.length - 1 || (have && el.querySelector(`[data-ply="${have}"]`).textContent !== sans[have - 1])) { el.textContent = ''; sans.key = sans.key || Math.random(); el.dataset.game = sans.key; }
    const black = game.fen && game.fen.split(' ')[1] === 'b' ? 1 : 0;
    for (let i = el.querySelectorAll('button').length; i < sans.length; i++) {
      if (!((i + black) & 1) || !i) { const s = document.createElement('span'); s.textContent = `${((i + black) >> 1) + 1}${(i + black) & 1 ? '…' : '.'}`; el.append(s); }
      const b = document.createElement('button'); b.type = 'button'; b.dataset.ply = i + 1; b.textContent = sans[i]; el.append(b);
    }
    const now = ply(), was2 = el.querySelector('.at'), b = el.querySelector(`[data-ply="${now}"]`);
    if (was2 && was2 !== b) was2.classList.remove('at');
    if (b) { b.classList.add('at'); const r = b.getBoundingClientRect(), q = el.getBoundingClientRect(); el.scrollTo({ left: el.scrollLeft + r.left - q.left - q.width / 2 + r.width / 2, top: el.scrollTop + r.top - q.top - q.height / 2 + r.height / 2 }); } else el.scrollTo(0, 0);
  }

  /** Light the squares that matter. */
  function mark() {
    const M = scene.marks; M.fill(0);
    if (game && phase === 'play') {
      const i = ply(), last = i && game.moves[i - 1];
      if (last) { M[E.square(last) * 4] = 85; M[E.square(last.slice(2)) * 4] = 85; }
      if (sel >= 0) { M[sel * 4] = 170; if (opts.dots) for (const m of legal) M[E.to(m) * 4 + 1] = E.isCapture(m) ? 255 : 128; }
      const now = live() || i === game.moves.length;
      if (now && E.checked(pos)) M[boards[i].indexOf(pos.side * 8 + 6) * 4] = 255;
      if (tip) for (const s of tip) M[s * 4 + 2] = 255;
      if (hover >= 0) M[hover * 4 + 3] = 255;
    }
    scene.fresh = true; dirty = true;
  }

  function show(keepWords) {
    if (!game || phase !== 'play') return;
    if (!keepWords) { words = ''; tone2 = ''; }
    const z = game.mode === 'puzzle', b = boards[ply()], bottom = game.mode === 'pvp' ? (opts.turn ? side : 0) : game.side;
    $('foe').hidden = z; $('z-kind').hidden = !z; $('graph').hidden = !review; $('me').hidden = !!review;
    if (z) {
      const d = puz.done[puz.kind]; $('me').className = 'player'; $('me').children[1].textContent = ''; $('me').lastElementChild.hidden = true; $('me').style.setProperty('--c', game.side ? '#1B1512' : '#F6E9CF');
      $('me').firstElementChild.textContent = `Puzzle ${puz.at[puz.kind] + 1} of ${Puzzles[puz.kind].length}, ${d.length} solved`;
      $('z-kind').querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', +x.dataset.v === puz.kind));
    } else { player($('foe'), bottom ^ 1, b); player($('me'), bottom, b); }
    showMoves(); mark(); sayNow();
    const over = !!game.result && !z, use = z ? ['retry', 'hint', 'view', 'next'] : over ? ['prev', 'fwd', 'view', 'done'] : ['undo', 'hint', 'view'];
    $('bar').querySelectorAll('button').forEach((x) => {
      const k = x.dataset.do; x.hidden = !use.includes(k);
      if (k === 'view') x.lastElementChild.textContent = opts.view === 'flat' ? 'Table' : 'Above';
      x.classList.toggle('main', k === 'next' && !!prize);
      x.disabled = k === 'undo' ? !game.moves.length || (game.mode === 'ai' && game.side === 1 && game.moves.length < 2) : k === 'hint' ? !myTurn() : k === 'prev' ? !ply() : k === 'fwd' ? ply() >= game.moves.length : k === 'retry' ? !game.moves.length : false;
    });
  }

  $('strip').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !(game.mode === 'puzzle' && game.busy)) { sound.tick(); look(+b.dataset.ply); } });
  $('bar').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !game) return;
    const k = b.dataset.do;
    if (k !== 'undo') sound.tick();
    if (k === 'undo') takeBack();
    else if (k === 'hint') hint();
    else if (k === 'view') { opts.view = opts.view === 'flat' ? 'deep' : 'flat'; write(KEYS.opts, opts); show(true); frameBoard(); dirty = true; }
    else if (k === 'prev') look(Math.max(0, ply() - 1));
    else if (k === 'fwd') look(Math.min(game.moves.length, ply() + 1));
    else if (k === 'done') showOver();
    else if (k === 'retry') puzzle();
    else if (k === 'next') { const d = puz.done[puz.kind], n = Puzzles[puz.kind].length; let at = puz.at[puz.kind] + 1; for (let i = 0; i < n && d.length < n && d.includes(at % n); i++) at++; puzzle(puz.kind, at); }
  });
  $('z-kind').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { sound.tick(); puzzle(+b.dataset.v); } });

  /* ----------------------------------------------------------
     8. Touch
     ---------------------------------------------------------- */

  const stage = $('stage');
  let grab = null;
  /** The square meant by a tap. Tall pieces lean over the squares behind, so a man counts from its foot to its shoulders. */
  function pick(x, y, own, goals) {
    const size = Math.hypot(...['0', '1'].map((k) => scene.toScreen(0.5, 0, 0)[k] - scene.toScreen(-0.5, 0, 0)[k]));
    let best = -1, near = 0.72;
    const test = (i, stand, edge) => {
      const [ax, ay] = scene.toScreen(px(i), 0, pz(i)), v = stand && view.flat < 0.5 ? scene.toScreen(px(i), X.HIGH[boards[ply()][i] & 7] * 0.62, pz(i)) : [ax, ay], dx = v[0] - ax, dy = v[1] - ay, l = dx * dx + dy * dy, t = l ? clamp(((x - ax) * dx + (y - ay) * dy) / l, 0, 1) : 0;
      const d = Math.hypot(x - ax - dx * t, (y - ay - dy * t) * (view.flat < 0.5 ? 1.15 : 1)) / size - edge;
      if (d < near) { near = d; best = i; }
    };
    const b = boards[ply()];
    for (const i of goals) test(i, !!b[i], 0.1);
    for (let i = 0; i < 64; i++) if (b[i] && (b[i] >> 3) === own && !goals.includes(i)) test(i, true, 0);
    return best;
  }
  const choose = (i) => { sel = i; legal = i < 0 ? [] : E.moves(pos).filter((m) => E.from(m) === i); tip = null; mark(); if (words && game.mode !== 'puzzle') note(''); };

  stage.addEventListener('pointerdown', (e) => {
    if (grab || !game) return;
    if (!live() && !game.result) { look(null); return; }
    if (!myTurn()) return;
    const goals = sel >= 0 ? [...new Set(legal.map(E.to))] : [], i = pick(e.clientX, e.clientY, pos.side, goals);
    if (i < 0) { if (sel >= 0) choose(-1); return; }
    if (goals.includes(i)) { grab = { id: e.pointerId, goal: i }; return; }
    const again = sel === i;
    finishTweens(); choose(i);
    const m = men.find((v) => v.i === i); if (!m) return;
    stage.setPointerCapture(e.pointerId);
    grab = { id: e.pointerId, m, i, x: e.clientX, y: e.clientY, again };
    m.warm = 1; if (!again) sound.lift();
  });
  stage.addEventListener('pointermove', (e) => {
    if (!grab || grab.id !== e.pointerId || !grab.m) return;
    if (!grab.on && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 9) return;
    if (!myTurn()) { drop(); return; }
    grab.on = true;
    const [x, z] = scene.toBoard(e.clientX, e.clientY), m = grab.m, f = Math.floor(x + 4), r = Math.floor(z + 4), i = f < 0 || f > 7 || r < 0 || r > 7 ? -1 : r * 8 + f, to = legal.some((v) => E.to(v) === i) ? i : -1;
    m.x = clamp(x, -4.6, 4.6); m.z = clamp(z, -4.6, 4.6); m.y = 0.5;
    if (to !== hover) { hover = to; mark(); }
    dirty = true;
  });
  function drop() { const g = grab; grab = null; hover = -1; if (g && g.m) { g.m.warm = 0; if (g.on) slide(g.m, g.i, 0, 180); } mark(); }
  stage.addEventListener('pointerup', (e) => {
    if (!grab || grab.id !== e.pointerId) return;
    const g = grab, to = g.goal !== undefined ? g.goal : g.on ? hover : -1;
    if (to >= 0 && myTurn()) { const list = legal.filter((m) => E.to(m) === to); if (list.length) { grab = null; hover = -1; if (list.length > 1) promote(list, g); else play(list[0]); return; } }
    drop();
    if (g.again && !g.on) choose(-1);
  });
  stage.addEventListener('pointercancel', () => drop());
  // Without this the same tap goes on to "click" whatever has just opened under the finger.
  stage.addEventListener('touchend', (e) => e.preventDefault(), { passive: false });
  const play = (m) => (game.mode === 'puzzle' ? tryMove(m) : commit(m));

  let promoting = null;
  function promote(list, g) {
    promoting = g; const el = $('promo'); el.textContent = '';
    for (const [t, name] of [[5, 'Queen'], [4, 'Rook'], [3, 'Bishop'], [2, 'Knight']]) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.style.backgroundImage = pics[pos.side * 8 + t];
      b.addEventListener('click', () => { promoting = null; $('d-promo').close(); play(list.find((m) => E.promo(m) === t)); }); el.append(b);
    }
    open('d-promo');
  }
  $('d-promo').addEventListener('close', () => { if (!promoting) return; const g = promoting; promoting = null; if (g.m) { g.m.warm = 0; slide(g.m, g.i, 0, 200); } choose(-1); });

  document.addEventListener('keydown', (e) => {
    if (phase !== 'play' || document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey) return;
    if (e.key === 'ArrowLeft') look(Math.max(0, ply() - 1)); else if (e.key === 'ArrowRight') look(Math.min(game.moves.length, ply() + 1)); else if (e.key === 'Escape') $('b-menu').click(); else return;
    e.preventDefault();
  });

  /* ----------------------------------------------------------
     9. The clock on the wall
     ---------------------------------------------------------- */

  // The game that plays itself on the first screen: Morphy at the Paris Opera, 1858.
  const OPERA = 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#'.split(' ');
  let show1 = null;
  function opera(dt) {
    if (calm.matches) return;
    show1.t -= dt;
    if (show1.t > 0) return;
    if (show1.n >= OPERA.length) { show1.t = 2.2; show1.n = 0; show1.p = E.parse(E.START); arrange(E.board(show1.p)); return; }
    const m = E.read(show1.p, OPERA[show1.n++]), by = show1.p.side; carry(m, by); E.make(show1.p, m); show1.t = show1.n === OPERA.length ? 6 : 1.7;
  }

  let last = 0, saved = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    if (document.hidden) { last = now; return; }
    if (phase === 'home' && now - last < 30 && !tweens.length) return;       // half speed is plenty for a slow turn
    last = now;
    if (phase === 'home') { orbit += dt; opera(dt); frameBoard(); dirty = dirty || !calm.matches; }
    else if (game && game.clock && !game.result && game.moves.length && !document.querySelector('dialog[open]')) {
      const c = pos.side; game.left[c] -= dt * 1000;
      const bottom = game.mode === 'pvp' ? (opts.turn ? side : 0) : game.side; showClock(c === bottom ? $('me') : $('foe'), c);
      if (now - saved > 5000) { saved = now; save(); }
      if (game.left[c] <= 0) { game.left[c] = 0; if (seenAt !== null) look(null); drop(); choose(-1); const alone = E.board(pos).filter((v) => v && (v >> 3) !== c).length === 1; finish(alone ? { win: -1, why: 'time ran out against a lone king' } : { win: c ^ 1, why: 'time' }); }
    }
    const moving = tweens.length;
    if (moving) { const all = tweens; tweens = []; for (const t of all) { t.at += dt * 1000; if (t.at < 0) { tweens.push(t); continue; } const k = clamp(t.at / t.ms, 0, 1); t.step(k); if (k < 1) tweens.push(t); else if (t.done) t.done(); } dirty = true; }
    if (moveCamera(dt)) dirty = true;
    if (tip && !calm.matches && phase === 'play') { scene.pulse = Math.sin(now / 220) * 0.5 + 0.5; dirty = true; }
    if (!dirty) return;
    dirty = false; scene.draw(men);
    // If this phone can't keep up, draw a little less sharply.
    if (moving && dt > 0.03) { if (++slow > 24 && quality > 0.6) { quality -= 0.15; slow = 0; const v = { ...view }; layout(); Object.assign(view, v); dirty = true; } } else if (slow) slow -= 0.5;
  }

  /* ----------------------------------------------------------
     10. Sound, synthesised so there are no files to cache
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
      const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
  }
  const heard = () => audio && opts.sound && audio.state === 'running';
  function out(vol, len, delay, pan) {
    const t = audio.currentTime + delay, g = audio.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, vol), t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    if (pan && audio.createStereoPanner) { const p = audio.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(audio.destination); } else g.connect(audio.destination);
    return { t, g };
  }
  function tone(freq, to, len, vol, delay = 0, pan = 0, type = 'sine') { if (!heard()) return; const { t, g } = out(vol, len, delay, pan), o = audio.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len); o.connect(g); o.start(t); o.stop(t + len + 0.02); }
  function noise(freq, q, len, vol, delay = 0, pan = 0) { if (!heard()) return; const { t, g } = out(vol, len, delay, pan), s = audio.createBufferSource(), f = audio.createBiquadFilter(); s.buffer = hiss; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; s.connect(f).connect(g); s.start(t, Math.random() * 0.2, len + 0.05); }
  const knock = (v, d = 0, pan = 0) => { const k = 0.92 + Math.random() * 0.16; tone(235 * k, 105, 0.075, 0.42 * v, d, pan); tone(610 * k, 380, 0.032, 0.16 * v, d, pan, 'triangle'); noise(1700 * k, 1.1, 0.028, 0.5 * v, d, pan); };
  const quiet = () => phase === 'home';
  const sound = {
    tick: () => tone(1100, 1000, 0.03, 0.05), lift: () => noise(900, 0.8, 0.035, 0.12),
    set: (pan) => { if (!quiet()) knock(0.8, 0, pan); }, take: (pan) => { if (!quiet()) { knock(1, 0, pan); knock(0.5, 0.07, pan); } },
    check: () => [0, 5].forEach((n, i) => tone(520 * 2 ** (n / 12), 518 * 2 ** (n / 12), 0.3, 0.09, i * 0.09, 0, 'triangle')),
    fall: () => { if (!quiet()) { knock(0.9); knock(0.4, 0.11); knock(0.2, 0.19); } },
    wrong: () => tone(190, 130, 0.22, 0.16, 0, 0, 'triangle'),
    win: () => [0, 4, 7, 12].forEach((n, i) => tone(294 * 2 ** (n / 12), 294 * 2 ** (n / 12), 0.7, 0.1, i * 0.11, 0, 'triangle')),
    lose: () => [7, 3, 0].forEach((n, i) => tone(220 * 2 ** (n / 12), 220 * 2 ** (n / 12), 0.7, 0.1, i * 0.16, 0, 'triangle')),
  };
  // iOS only lets sound start from a finished tap.
  document.addEventListener('pointerup', wakeAudio); document.addEventListener('touchend', wakeAudio);

  /* ----------------------------------------------------------
     11. Sheets and the first screen
     ---------------------------------------------------------- */

  function open(id) { if (!document.querySelector('dialog[open]')) $(id).showModal(); }
  document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) { d.close(); return; }
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();   // a tap on the backdrop lands on the dialog itself
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close();
  }));
  function figures(id, list) { $(id).textContent = ''; for (const [name, value] of list) { const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = name; dd.textContent = value; row.append(dt, dd); $(id).append(row); } }

  for (const [k, s] of Object.entries(X.SETS)) { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.v = k; b.setAttribute('aria-label', s.name); b.style.setProperty('--a', s.chip[0]); b.style.setProperty('--b', s.chip[1]); $('o-set').append(b); }
  const shows = [];
  function choice(id, key, then) {
    const all = [...$(id).querySelectorAll('[data-v]')], paint = () => all.forEach((b) => b.setAttribute('aria-checked', b.dataset.v === opts[key]));
    all.forEach((b) => b.addEventListener('click', () => { opts[key] = b.dataset.v; write(KEYS.opts, opts); paint(); sound.tick(); if (then) then(); })); shows.push(paint); paint();
  }
  choice('n-side', 'side'); choice('n-clock', 'clock');
  choice('o-set', 'set', () => { scene.wear(opts.set); portraits(); show(true); });
  choice('o-view', 'view', () => { frameBoard(); show(true); });
  document.querySelectorAll('[data-opt]').forEach((el) => { el.checked = opts[el.dataset.opt]; el.addEventListener('change', () => { opts[el.dataset.opt] = el.checked; write(KEYS.opts, opts); mark(); }); });

  let making = 'ai';
  function levelText() {
    const [n, w] = LEVEL[opts.level], box = $('n-level').querySelector('div'); box.children[0].textContent = n; box.children[1].textContent = w; box.setAttribute('aria-label', `Level ${opts.level} of 8, ${n}`);
    box.children[2].innerHTML = LEVEL.slice(1).map((_, i) => `<i${i < opts.level ? ' class="on"' : ''}></i>`).join(''); $('n-less').disabled = opts.level < 2; $('n-more').disabled = opts.level > 7;
  }
  const level = (d) => { opts.level = clamp(opts.level + d, 1, 8); write(KEYS.opts, opts); levelText(); sound.tick(); };
  $('n-less').addEventListener('click', () => level(-1)); $('n-more').addEventListener('click', () => level(1));
  function newGame(mode) { making = mode; $('t-new').textContent = mode === 'ai' ? 'Play the computer' : 'Two players'; $('n-ai').hidden = mode !== 'ai'; $('n-turn').hidden = mode === 'ai'; $('n-note').hidden = !read(KEYS.game); levelText(); shows.forEach((f) => f()); open('d-new'); }
  $('n-start').addEventListener('click', () => { $('d-new').close(); begin(making); });

  let sure = 0;
  $('b-menu').addEventListener('click', () => {
    if (!game) return;
    sure = 0; const z = game.mode === 'puzzle'; $('t-menu').textContent = z ? 'Puzzles' : 'Paused'; $('m-game').hidden = false;
    $('m-end').hidden = z || !!game.result || !game.moves.length; $('m-end').textContent = game.mode === 'ai' ? 'Resign' : 'Agree a draw'; $('m-new').hidden = z; $('m-copy').hidden = z || !game.moves.length; $('m-copy').textContent = 'Copy the moves'; shows.forEach((f) => f()); open('d-menu');
  });
  $('m-end').addEventListener('click', () => {
    if (!sure) { sure = 1; $('m-end').textContent = 'Tap again to confirm'; return; }
    $('d-menu').close(); if (seenAt !== null) look(null); finish(game.mode === 'ai' ? { win: game.side ^ 1, why: 'resignation' } : { win: -1, why: 'agreed' });
  });
  $('m-new').addEventListener('click', () => { $('d-menu').close(); newGame(game.mode); });
  $('m-home').addEventListener('click', () => { $('d-menu').close(); home(); });
  $('m-copy').addEventListener('click', async () => {
    const r = game.result ? (game.result.win < 0 ? '1/2-1/2' : game.result.win ? '0-1' : '1-0') : '*', body = sans.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ') + ' ' + r;
    try { await navigator.clipboard.writeText(`[Result "${r}"]\n\n${body}\n`); $('m-copy').textContent = 'Copied'; } catch { $('m-copy').textContent = 'Couldn’t copy'; }
  });

  function showOver() {
    const { win, why } = game.result, ai = game.mode === 'ai';
    $('t-over').textContent = win < 0 ? 'Draw' : ai ? (win === game.side ? 'You won' : 'You lost') : win ? 'Black wins' : 'White wins';
    $('over-why').textContent = why === 'checkmate' ? 'By checkmate.' : why === 'stalemate' ? 'Stalemate: no legal move, and no check.' : why === 'agreed' ? 'You agreed to share the point.' : why === 'time' ? `${win ? 'White' : 'Black'} ran out of time.` : why === 'resignation' ? 'By resignation.' : `By rule: ${why}.`;
    const list = [['Moves', Math.ceil(game.moves.length / 2)]];
    if (ai) { const s = stats.ai[game.level] || [0, 0, 0]; list.push(['Level', game.level], [`Won at level ${game.level}`, `${s[0]} of ${s[0] + s[1] + s[2]}`], ['Wins in a row', stats.streak]); if (game.hints) list.push(['Hints', game.hints]); }
    if (review && review.done) { if (ai) list.push(['Your accuracy', accuracy(game.side) + '%']); else list.push(['White’s accuracy', accuracy(0) + '%'], ['Black’s accuracy', accuracy(1) + '%']); }
    figures('over-list', list); $('over-review').hidden = !game.moves.length || !!review; open('d-over');
  }
  $('over-review').addEventListener('click', () => { $('d-over').close(); goOver(); });
  $('over-again').addEventListener('click', () => { const g = game; $('d-over').close(); if (g.mode === 'ai') opts.level = g.level; begin(g.mode); });
  $('over-home').addEventListener('click', () => { $('d-over').close(); home(); });

  const reset = $('s-reset'), calmReset = () => { reset.textContent = 'Reset stats'; delete reset.dataset.sure; };
  function showStats() {
    const wld = (s) => `${s[0]}–${s[1]}–${s[2]}`, all = [0, 1, 2].map((k) => stats.before[k] + Object.values(stats.ai).reduce((a, s) => a + s[k], 0));
    figures('s-list', [['Against the computer, won–lost–drawn', wld(all)], ['Most wins in a row', stats.best], ...Object.keys(stats.ai).map((l) => [`Level ${l}`, wld(stats.ai[l])]), ['Two players, White–Black–drawn', wld(stats.pvp)], ['Puzzles solved', [1, 2, 3].reduce((a, k) => a + puz.done[k].length, 0)]]);
  }
  $('h-stats').addEventListener('click', () => { calmReset(); showStats(); open('d-stats'); });
  reset.addEventListener('click', () => { if (!reset.dataset.sure) { reset.dataset.sure = '1'; reset.textContent = 'Tap again to erase every stat'; return; } stats = newStats(); write(KEYS.stats, stats); calmReset(); showStats(); homeText(); });

  function homeText() {
    const s = stats.ai[opts.level], n = [1, 2, 3].reduce((a, k) => a + Puzzles[k].length, 0), d = [1, 2, 3].reduce((a, k) => a + puz.done[k].length, 0);
    $('h-ai').lastElementChild.textContent = s ? `Won ${s[0]} of ${s[0] + s[1] + s[2]} at level ${opts.level}` : 'Eight levels, from first steps to full strength';
    $('h-puzzles').lastElementChild.textContent = d ? `${d} of ${n} solved` : `${n} positions, mate in one, two or three`;
  }
  function home() {
    if (game && !game.result) save();
    token++; finishTweens(); phase = 'home'; game = null; sel = -1; tip = null; review = null; grab = null;
    const g = read(KEYS.game); $('h-resume').hidden = !g;
    if (g) $('h-resume').lastElementChild.textContent = (g.mode === 'ai' ? `Level ${g.level}` : 'Two players') + (g.moves.length ? `, move ${(g.moves.length >> 1) + 1}` : '');
    homeText(); $('home').hidden = false; $('app').hidden = true;
    show1 = { p: E.parse(E.START), n: 0, t: 2.4 };
    if (calm.matches) for (; show1.n < 21; show1.n++) E.make(show1.p, E.read(show1.p, OPERA[show1.n]));
    arrange(E.board(show1.p), !men.length); mark(); frameBoard();
  }
  $('h-resume').addEventListener('click', () => { const g = read(KEYS.game); if (g) { load(g); sit(); } else home(); });
  $('h-ai').addEventListener('click', () => newGame('ai'));
  $('h-pvp').addEventListener('click', () => newGame('pvp'));
  $('h-puzzles').addEventListener('click', () => puzzle());
  $('h-options').addEventListener('click', () => { $('t-menu').textContent = 'Options'; $('m-game').hidden = true; shows.forEach((f) => f()); open('d-menu'); });

  /* ----------------------------------------------------------
     12. Living on a phone
     ---------------------------------------------------------- */

  ['gesturestart', 'contextmenu', 'dblclick'].forEach((type) => document.addEventListener(type, (e) => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', (e) => { if (!e.target.closest('dialog, #home, #strip')) e.preventDefault(); }, { passive: false });
  const keep = () => { if (game && !game.result) save(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) keep(); else dirty = true; });
  addEventListener('pagehide', keep);
  new ResizeObserver(() => layout()).observe(document.body);
  new ResizeObserver(() => { frameBoard(); dirty = true; }).observe(stage);
  scene.onback = () => { portraits(); show(true); };

  // On its own home-screen icon the game caches itself. Inside the arcade, the
  // arcade's worker already does.
  if (!embedded && 'serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});

  scene.wear(opts.set); layout(); portraits(); home(); layout();
  requestAnimationFrame(frame);
  window.__booted = true;
})();
