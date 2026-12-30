/* ===========================================================
   CASCADE — the rules, with no DOM.

   A game is one plain object, so saving it is JSON.stringify.
   What just happened is left in st.ev for the screen and the
   speakers to pick up.

   A cell is colour (1-7) plus which neighbours it is moulded to:
   colour | mask << 3, mask bits N 1, E 2, S 4, W 8.
   =========================================================== */

(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Engine = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const COLS = 10, HID = 4, ROWS = 24;      // four hidden rows above the twenty on screen
  const TYPES = ['', 'I', 'O', 'T', 'S', 'Z', 'J', 'L'];
  const LOCK = 500, RESETS = 15, STEP = 1000 / 120;

  const BASE = [null,
    ['0000', '1111', '0000', '0000'], ['11', '11'], ['010', '111', '000'],
    ['011', '110', '000'], ['110', '011', '000'], ['100', '111', '000'], ['001', '111', '000']];

  /** SHAPE[type][rotation] = list of [x, y, mask]. */
  const SHAPE = BASE.map((rows) => {
    if (!rows) return null;
    let m = rows.map((r) => [...r].map(Number));
    const n = m.length, out = [];
    for (let r = 0; r < 4; r++) {
      const at = (x, y) => (m[y] && m[y][x]) || 0, cells = [];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) cells.push([x, y, at(x, y - 1) | at(x + 1, y) << 1 | at(x, y + 1) << 2 | at(x - 1, y) << 3]);
      out.push(cells);
      const p = m;
      m = p.map((_, y) => p.map((__, x) => p[n - 1 - x][y]));
    }
    return out;
  });

  // Standard wall kicks, y pointing down.
  const KICK = {
    '01': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]], '10': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '12': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]], '21': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '23': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]], '32': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '30': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]], '03': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  };
  const KICK_I = {
    '01': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]], '10': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
    '12': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]], '21': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
    '23': [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]], '32': [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
    '30': [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]], '03': [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  };

  const MODES = {
    marathon: { name: 'Marathon' },
    sprint: { name: 'Sprint', lines: 40 },
    ultra: { name: 'Two minutes', time: 120000 },
    chain: { name: 'Avalanche' },
  };

  const gravity = (level) => { const l = Math.min(level, 20) - 1; return Math.max(0.5, Math.pow(0.8 - l * 0.007, l) * 1000); };

  /* ---------- pieces ---------- */

  function random(st) {
    st.seed = (st.seed + 0x6D2B79F5) | 0;
    let t = Math.imul(st.seed ^ (st.seed >>> 15), 1 | st.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function refill(st) {
    while (st.queue.length < 7) {
      const bag = [1, 2, 3, 4, 5, 6, 7];
      for (let i = 6; i > 0; i--) { const j = Math.floor(random(st) * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      st.queue.push(...bag);
    }
  }

  function hits(st, t, r, x, y) {
    for (const [cx, cy] of SHAPE[t][r]) {
      const bx = x + cx, by = y + cy;
      if (bx < 0 || bx >= COLS || by >= ROWS || by < 0 || st.board[by][bx]) return true;
    }
    return false;
  }

  function newGame(mode, level, seed) {
    const st = {
      v: 1, mode, start: level || 1, level: level || 1, seed: seed === undefined ? (Math.random() * 2 ** 31) | 0 : seed,
      board: Array.from({ length: ROWS }, () => Array(COLS).fill(0)), queue: [], piece: null, hold: 0, held: false,
      score: 0, lines: 0, time: 0, pieces: 0, combo: -1, b2b: false, chain: 0, bestChain: 0, bestCombo: 0, quads: 0, spins: 0,
      clear: null, wait: 0, over: null, ev: [],
    };
    refill(st);
    spawn(st);
    return st;
  }

  function spawn(st, type) {
    const t = type || st.queue.shift();
    refill(st);
    const p = { t, r: 0, x: t === 2 ? 4 : 3, y: HID - 2 - (t === 1 ? 1 : 0), fall: 0, lock: 0, resets: 0, low: 0, spun: 0 };
    st.piece = p;
    if (hits(st, t, 0, p.x, p.y)) { st.piece = null; end(st, 'top'); return; }
    // Come fully into view at once if there is room.
    for (let i = 0; i < 2 && !hits(st, t, 0, p.x, p.y + 1); i++) p.y++;
    p.low = p.y;
    st.ev.push({ k: 'spawn', t });
  }

  function end(st, why) { st.over = why; st.ev.push({ k: 'over', why }); }

  const playing = (st) => !st.over && !!st.piece;

  /* ---------- what the player can do ---------- */

  const grounded = (st) => { const p = st.piece; return hits(st, p.t, p.r, p.x, p.y + 1); };
  function touched(st) {
    const p = st.piece;
    if (p.lock > 0 && p.resets < RESETS) { p.lock = 0; p.resets++; }
  }

  function move(st, dx) {
    if (!playing(st)) return false;
    const p = st.piece;
    if (hits(st, p.t, p.r, p.x + dx, p.y)) return false;
    p.x += dx;
    p.spun = 0;
    touched(st);
    st.ev.push({ k: 'move' });
    return true;
  }

  function rotate(st, dir) {
    if (!playing(st)) return false;
    const p = st.piece, to = (p.r + (dir > 0 ? 1 : 3)) % 4;
    if (p.t === 2) { st.ev.push({ k: 'turn' }); return true; }
    const list = (p.t === 1 ? KICK_I : KICK)['' + p.r + to];
    for (let i = 0; i < 5; i++) {
      const [dx, dy] = list[i];
      if (hits(st, p.t, to, p.x + dx, p.y + dy)) continue;
      p.x += dx; p.y += dy; p.r = to;
      p.spun = i + 1;
      touched(st);
      st.ev.push({ k: 'turn' });
      return true;
    }
    return false;
  }

  function down(st) {   // one row, by hand
    if (!playing(st) || grounded(st)) return false;
    fallOne(st);
    st.piece.fall = 0;
    st.score++;
    return true;
  }

  function fallOne(st) {
    const p = st.piece;
    p.y++;
    p.spun = 0;
    p.lock = 0;
    if (p.y > p.low) { p.low = p.y; p.resets = 0; }
  }

  function ghost(st) {
    const p = st.piece;
    let y = p.y;
    while (!hits(st, p.t, p.r, p.x, y + 1)) y++;
    return y;
  }

  function drop(st) {
    if (!playing(st)) return false;
    const p = st.piece, y = ghost(st), d = y - p.y;
    if (d) p.spun = 0;
    p.y = y;
    st.score += d * 2;
    st.ev.push({ k: 'drop', d, t: p.t, r: p.r, x: p.x, y });
    lock(st);
    return true;
  }

  function hold(st) {
    if (!playing(st) || st.held) return false;
    const back = st.hold;
    st.hold = st.piece.t;
    st.ev.push({ k: 'hold' });
    spawn(st, back);
    st.held = true;
    return true;
  }

  /* ---------- landing ---------- */

  /** 0 none, 1 a mini spin, 2 a full one: three of the T's four corners filled. */
  function spin(st) {
    const p = st.piece;
    if (p.t !== 3 || !p.spun) return 0;
    const f = (dx, dy) => { const x = p.x + 1 + dx, y = p.y + 1 + dy; return x < 0 || x >= COLS || y >= ROWS || (y >= 0 && !!st.board[y][x]) ? 1 : 0; };
    const c = [f(-1, -1), f(1, -1), f(1, 1), f(-1, 1)];
    if (c[0] + c[1] + c[2] + c[3] < 3) return 0;
    return (c[p.r] && c[(p.r + 1) % 4]) || p.spun === 5 ? 2 : 1;
  }

  function lock(st) {
    const p = st.piece, s = spin(st), cells = [];
    let hidden = true;
    for (const [cx, cy, m] of SHAPE[p.t][p.r]) {
      const x = p.x + cx, y = p.y + cy;
      st.board[y][x] = p.t | m << 3;
      cells.push([x, y]);
      if (y >= HID) hidden = false;
    }
    st.piece = null;
    st.held = false;
    st.pieces++;
    st.chain = 0;
    if (st.mode === 'chain') mould(st.board);
    st.ev.push({ k: 'lock', cells, t: p.t });
    if (hidden) { end(st, 'top'); return; }
    if (!sweep(st, s)) {
      st.combo = -1;
      if (s) { st.spins++; award(st, 0, s, false); }
      spawn(st);
    }
  }

  const NAME = ['', 'Single', 'Double', 'Triple', 'Quad'];
  const POINTS = [[0, 100, 300, 500, 800], [100, 200, 400, 800, 1600], [400, 800, 1200, 1600, 2000]];

  function award(st, n, s, empty) {
    const size = Math.min(n, 4), hard = n >= 4 || (s && n > 0);
    let pts = POINTS[s][size] + (n > 4 ? (n - 4) * 300 : 0);
    const again = hard && st.b2b;
    if (again) pts *= 1.5;
    if (n) st.b2b = !!hard;
    if (st.combo > 0) pts += 50 * st.combo;
    if (empty) pts += [0, 800, 1200, 1800, 2000][size];
    pts = Math.round(pts * st.level * (st.chain > 1 ? 2 ** Math.min(st.chain - 1, 6) : 1));
    st.score += pts;
    const name = s ? (s === 1 ? 'Mini T-spin' : 'T-spin') + (n ? ' ' + NAME[size].toLowerCase() : '') : n > 4 ? n + ' lines' : NAME[size];
    st.ev.push({ k: 'award', n, s, pts, name, again, combo: st.combo, chain: st.chain, empty });
  }

  /** Any full rows? Score them and start them clearing. */
  function sweep(st, s) {
    const rows = [];
    for (let y = 0; y < ROWS; y++) if (st.board[y].every(Boolean)) rows.push(y);
    if (!rows.length) return false;
    st.chain++;
    if (st.chain === 1) st.combo++;
    st.bestCombo = Math.max(st.bestCombo, st.combo);
    st.bestChain = Math.max(st.bestChain, st.chain);
    if (rows.length === 4) st.quads++;
    if (s) st.spins++;
    award(st, rows.length, s, st.board.every((r, y) => rows.includes(y) || !r.some(Boolean)));
    const ms = st.mode === 'sprint' ? 190 : st.level > 14 ? 230 : 330;
    st.clear = { rows, ms, t: 0 };
    st.ev.push({ k: 'clear', rows, chain: st.chain });
    return true;
  }

  function cleared(st) {
    const { rows } = st.clear, b = st.board, moved = [];
    st.clear = null;
    st.lines += rows.length;
    const level = Math.max(st.level, st.start + Math.floor(st.lines / 10));
    if (level !== st.level && st.mode !== 'sprint') { st.level = level; st.ev.push({ k: 'level', level }); }
    for (const y of rows) {   // a piece cut through keeps a clean edge
      if (y) b[y - 1] = b[y - 1].map((c) => c & ~(4 << 3));
      if (y < ROWS - 1) b[y + 1] = b[y + 1].map((c) => c & ~(1 << 3));
    }
    if (st.mode === 'chain') {
      for (const y of rows) b[y] = Array(COLS).fill(0);
      const far = tumble(b, moved);
      if (far) {
        st.wait = 90 + 75 * Math.sqrt(far);
        st.ev.push({ k: 'fall', cells: moved, ms: st.wait });
        return;
      }
    } else {
      for (let y = ROWS - 1, d = 0; y >= 0; y--) {
        if (rows.includes(y)) { d++; continue; }
        if (d) b[y].forEach((c, x) => { if (c) moved.push([x, y + d, d]); });
      }
      for (const y of rows) { b.splice(y, 1); b.unshift(Array(COLS).fill(0)); }
      if (moved.length) st.ev.push({ k: 'fall', cells: moved, ms: 150 });
    }
    next(st);
  }

  function next(st) {
    const goal = MODES[st.mode];
    if (goal.lines && st.lines >= goal.lines) { end(st, 'done'); return; }
    spawn(st);
  }

  /* ---------- avalanche mode: colours stick together, and whatever is loose falls ---------- */

  function mould(b) {
    const at = (x, y) => (b[y] && b[y][x] || 0) & 7;
    const m = b.map((r, y) => r.map((c, x) => { const k = c & 7; return k && (k | (+(at(x, y - 1) === k) | (at(x + 1, y) === k) << 1 | (at(x, y + 1) === k) << 2 | (at(x - 1, y) === k) << 3) << 3); }));
    m.forEach((r, y) => { b[y] = r; });
  }

  function tumble(b, moved) {
    const dist = b.map((r) => r.map(() => 0));
    let far = 0;
    for (let pass = 0; pass < ROWS; pass++) {
      // Flood up from the floor: a lump is held if any cell rests on the floor or on a held lump.
      const held = b.map((r) => r.map(() => false)), todo = [];
      const take = (x, y) => { if (x >= 0 && x < COLS && y >= 0 && y < ROWS && b[y][x] && !held[y][x]) { held[y][x] = true; todo.push([x, y]); } };
      for (let x = 0; x < COLS; x++) take(x, ROWS - 1);
      while (todo.length) {
        const [x, y] = todo.pop(), k = b[y][x] & 7;
        take(x, y - 1);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1]]) if (b[y + dy] && (b[y + dy][x + dx] & 7) === k) take(x + dx, y + dy);
      }
      let any = false;
      for (let y = ROWS - 2; y >= 0; y--) for (let x = 0; x < COLS; x++) {
        if (!b[y][x] || held[y][x]) continue;
        any = true;
        b[y + 1][x] = b[y][x]; dist[y + 1][x] = dist[y][x] + 1;
        b[y][x] = 0; dist[y][x] = 0;
      }
      if (!any) break;
    }
    mould(b);
    dist.forEach((r, y) => r.forEach((d, x) => { if (d) { moved.push([x, y, d]); far = Math.max(far, d); } }));
    return far;
  }

  /* ---------- time ---------- */

  /** Advance by STEP milliseconds. */
  function step(st, soft) {
    if (st.over) return;
    st.time += STEP;
    const limit = MODES[st.mode].time;
    if (limit && st.time >= limit) { st.time = limit; end(st, 'done'); return; }
    if (st.clear) { st.clear.t += STEP; if (st.clear.t >= st.clear.ms) cleared(st); return; }
    if (st.wait > 0) {
      st.wait -= STEP;
      if (st.wait <= 0) { st.wait = 0; if (!sweep(st, 0)) next(st); }
      return;
    }
    const p = st.piece, g = gravity(st.level), every = soft ? Math.min(g, Math.max(g / 20, 12)) : g;
    p.fall += STEP;
    while (p.fall >= every) {
      p.fall -= every;
      if (grounded(st)) { p.fall = 0; break; }
      fallOne(st);
      if (soft) st.score++;
    }
    if (grounded(st)) { p.lock += STEP; if (p.lock >= LOCK) lock(st); } else p.lock = 0;
  }

  /** A saved game, checked before anyone trusts it. */
  function revive(g) {
    try {
      const ok = g.v === 1 && MODES[g.mode] && !g.over && g.board.length === ROWS && g.board.every((r) => r.length === COLS && r.every((c) => Number.isInteger(c) && c >= 0 && c < 128))
        && g.queue.length && g.queue.every((t) => SHAPE[t]) && isFinite(g.score + g.lines + g.level + g.time) && (g.piece || g.clear || g.wait > 0);
      if (!ok) return null;
      g.ev = [];
      return g;
    } catch { return null; }
  }

  return { COLS, ROWS, HID, STEP, LOCK, TYPES, SHAPE, MODES, gravity, newGame, move, rotate, down, drop, hold, ghost, grounded, hits, step, revive, mould, tumble };
});
