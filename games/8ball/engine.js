/* ===========================================================
   BREAK — the table, the rules and the computer player.

   Pure logic, no page. Loaded by the page (script.js), by the
   background worker (worker.js), and by Node for testing.

   Units: the cloth is 880 × 440, a seven-foot table, so one unit
   is 2.25 mm. Seconds are real seconds. x runs along the table,
   y across it, z up towards the player.
   =========================================================== */

(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Engine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const W = 880, H = 440, R = 12.2, D = R * 2;

  /* ----------------------------------------------------------
     1. The table
     ---------------------------------------------------------- */

  const CM = 39;     // corner: cushion stops this far from the corner
  const SM = 29;     // side: half the mouth
  const FOOT = { x: W * 0.72, y: H / 2 };
  const HEAD = { x: W * 0.25, y: H / 2 };

  // hole centre, and how close a ball's centre must come to drop
  const POCKETS = [
    { x: -9, y: -9, r: 28 },
    { x: W / 2, y: -20, r: 25, side: true },
    { x: W + 9, y: -9, r: 28 },
    { x: -9, y: H + 9, r: 28 },
    { x: W / 2, y: H + 20, r: 25, side: true },
    { x: W + 9, y: H + 9, r: 28 },
  ];

  // Six cushions, each: back of jaw, nose, nose, back of jaw.
  const CUSHIONS = (() => {
    const cj = [26 * Math.cos(0.68), 26 * Math.sin(0.68)];
    const sj = [26 * Math.cos(1.32), 26 * Math.sin(1.32)];
    const top = [[CM - cj[0], -cj[1]], [CM, 0], [W / 2 - SM, 0], [W / 2 - SM + sj[0], -sj[1]]];
    const left = [[-cj[1], CM - cj[0]], [0, CM], [0, H - CM], [-cj[1], H - CM + cj[0]]];
    const mx = (c) => c.map(([x, y]) => [W - x, y]);
    const my = (c) => c.map(([x, y]) => [x, H - y]);
    return [top, mx(top), my(top), my(mx(top)), left, mx(left)];
  })();
  const SEGS = CUSHIONS.flatMap((c) => [0, 1, 2].map((k) => {
    const [ax, ay] = c[k], [bx, by] = c[k + 1];
    return { ax, ay, dx: bx - ax, dy: by - ay, l2: (bx - ax) ** 2 + (by - ay) ** 2 };
  }));

  /* ----------------------------------------------------------
     2. Physics

     A struck ball slides, then the cloth turns the slide into
     roll. Follow, draw and side all come out of that one rule.
     ---------------------------------------------------------- */

  const SLIDE = 820;       // cloth drag while sliding, units/s²
  const ROLL = 92;         // and once rolling
  const TWIRL = 34;        // side spin dying away, rad/s²
  const BALL_E = 0.95;     // ball on ball
  const RAIL_MU = 0.22;    // cushion grip
  const TOP_SPEED = 3500;

  const speedOf = (power) => 80 + TOP_SPEED * Math.pow(Math.max(0, Math.min(1, power)), 1.7);

  const ball = (id, x, y) => ({ id, x, y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, out: false });
  const copy = (balls) => balls.map((b) => ({ id: b.id, x: b.x, y: b.y, vx: b.vx || 0, vy: b.vy || 0, wx: b.wx || 0, wy: b.wy || 0, wz: b.wz || 0, out: b.out }));
  const live = (b) => !b.out && (b.vx !== 0 || b.vy !== 0 || b.wx !== 0 || b.wy !== 0);
  const moving = (balls) => balls.some(live);

  /** shot: { angle, power 0–1, side −1–1, top −1–1 } */
  function strike(balls, shot) {
    const v = speedOf(shot.power);
    const c = Math.cos(shot.angle), s = Math.sin(shot.angle);
    const b = balls[0];
    const k = 2.5 * v / R * 0.5;     // the tip can reach half a radius off centre
    b.vx = c * v; b.vy = s * v;
    b.wx = -s * k * (shot.top || 0);
    b.wy = c * k * (shot.top || 0);
    b.wz = -k * (shot.side || 0);
  }

  const newLog = () => ({ first: null, potted: [], rail: false, cueRails: 0, sounds: null });

  /** Advance by one short step. Returns its length in seconds. */
  function step(balls, log) {
    let top = 0;
    for (const b of balls) if (!b.out) top = Math.max(top, b.vx * b.vx + b.vy * b.vy);
    const dt = Math.min(1 / 300, 3 / Math.sqrt(top || 1));

    for (const b of balls) {
      if (!live(b)) continue;
      if (b.m) turn(b, dt);
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      // slip: how fast the bottom of the ball rubs over the cloth
      const ux = b.vx - R * b.wy, uy = b.vy + R * b.wx;
      const u = Math.hypot(ux, uy);
      if (u > 3.5 * SLIDE * dt) {
        const ax = -SLIDE * ux / u * dt, ay = -SLIDE * uy / u * dt;
        b.vx += ax; b.vy += ay;
        b.wx += 2.5 / R * ay; b.wy -= 2.5 / R * ax;
      } else {
        if (u > 0) { b.vx -= ux * 2 / 7; b.vy -= uy * 2 / 7; }
        const v = Math.hypot(b.vx, b.vy);
        if (v <= ROLL * dt) { b.vx = b.vy = b.wx = b.wy = b.wz = 0; continue; }
        const k = 1 - ROLL * dt / v;
        b.vx *= k; b.vy *= k;
        b.wx = -b.vy / R; b.wy = b.vx / R;
      }
      const tw = TWIRL * dt;
      b.wz = Math.abs(b.wz) <= tw ? 0 : b.wz - Math.sign(b.wz) * tw;
    }

    // ball on ball
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (a.out) continue;
      const am = live(a);
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (b.out || !(am || live(b))) continue;
        let dx = b.x - a.x, dy = b.y - a.y;
        if (dx > D || dx < -D || dy > D || dy < -D) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 >= D * D) continue;
        const rx = b.vx - a.vx, ry = b.vy - a.vy;
        const along = dx * rx + dy * ry;
        if (along < 0) {
          // Step back to the instant they touched, so the angle is exact.
          const rr = rx * rx + ry * ry;
          const back = Math.min(dt * 1.2, (along + Math.sqrt(along * along + rr * (D * D - d2))) / rr);
          a.x -= a.vx * back; a.y -= a.vy * back; b.x -= b.vx * back; b.y -= b.vy * back;
          dx = b.x - a.x; dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 1;
          const nx = dx / d, ny = dy / d;
          const vn = rx * nx + ry * ny;
          const J = -(1 + BALL_E) / 2 * vn;
          a.vx -= J * nx; a.vy -= J * ny; b.vx += J * nx; b.vy += J * ny;
          a.x += a.vx * back; a.y += a.vy * back; b.x += b.vx * back; b.y += b.vy * back;
          if (a.id === 0 && log.first === null) log.first = b.id;
          if (log.sounds) log.sounds.push(['ball', -vn, a.x]);
        }
        dx = b.x - a.x; dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < D) {
          const p = (D - d) / 2 / d;
          a.x -= dx * p; a.y -= dy * p; b.x += dx * p; b.y += dy * p;
        }
      }
    }

    // pockets and cushions
    for (const b of balls) {
      if (b.out || (b.x > R && b.x < W - R && b.y > R && b.y < H - R)) continue;
      let hole = -1;
      for (let p = 0; p < 6; p++) {
        const P = POCKETS[p];
        if ((b.x - P.x) ** 2 + (b.y - P.y) ** 2 < P.r * P.r) { hole = p; break; }
      }
      if (hole < 0 && (b.x < -24 || b.x > W + 24 || b.y < -30 || b.y > H + 30)) {
        hole = POCKETS.reduce((best, P, p) => (Math.hypot(b.x - P.x, b.y - P.y) < Math.hypot(b.x - POCKETS[best].x, b.y - POCKETS[best].y) ? p : best), 0);
      }
      if (hole >= 0) {
        if (log.sounds) log.sounds.push(['pocket', Math.hypot(b.vx, b.vy), b.x]);
        log.potted.push({ id: b.id, pocket: hole, vx: b.vx, vy: b.vy });
        b.out = true;
        b.vx = b.vy = b.wx = b.wy = b.wz = 0;
        continue;
      }
      for (const s of SEGS) {
        let t = ((b.x - s.ax) * s.dx + (b.y - s.ay) * s.dy) / s.l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const nx0 = b.x - s.ax - s.dx * t, ny0 = b.y - s.ay - s.dy * t;
        const d = Math.hypot(nx0, ny0);
        if (d >= R || d === 0) continue;
        const nx = nx0 / d, ny = ny0 / d;
        b.x += nx * (R - d); b.y += ny * (R - d);
        const vn = b.vx * nx + b.vy * ny;
        if (vn >= 0) continue;
        const e = 0.86 - 0.16 * Math.min(1, -vn / 2200);
        // The nose grips the ball: side spin kicks it along the cushion.
        const tx = -ny, ty = nx;
        const slip = b.vx * tx + b.vy * ty - R * b.wz;
        const most = -RAIL_MU * (1 + e) * vn;
        const J = Math.max(-most, Math.min(most, slip * 2 / 7));
        b.vx -= (1 + e) * vn * nx + J * tx;
        b.vy -= (1 + e) * vn * ny + J * ty;
        b.wz += 2.5 * J / R;
        // and rubs off most of the roll it arrived with.
        b.wx = b.wx * 0.35 - b.vy / R * 0.65;
        b.wy = b.wy * 0.35 + b.vx / R * 0.65;
        if (log.first !== null) log.rail = true;
        if (b.id === 0) log.cueRails++;
        if (log.sounds) log.sounds.push(['rail', -vn, b.x]);
      }
    }
    return dt;
  }

  /** Turn a ball's painted surface with its spin (only while it is on show). */
  function turn(b, dt) {
    const w = Math.hypot(b.wx, b.wy, b.wz);
    if (!w) return;
    const x = b.wx / w, y = b.wy / w, z = b.wz / w;
    const s = Math.sin(w * dt), c = Math.cos(w * dt), k = 1 - c;
    const m = b.m;
    for (let i = 0; i < 9; i += 3) {
      const px = m[i], py = m[i + 1], pz = m[i + 2];
      const dot = (x * px + y * py + z * pz) * k;
      m[i] = px * c + (y * pz - z * py) * s + x * dot;
      m[i + 1] = py * c + (z * px - x * pz) * s + y * dot;
      m[i + 2] = pz * c + (x * py - y * px) * s + z * dot;
    }
  }

  /** Play a shot out on a copy. */
  function simulate(balls, shot) {
    const b = copy(balls), log = newLog();
    strike(b, shot);
    let t = 0;
    while (t < 25 && moving(b)) t += step(b, log);
    return { balls: b, log, time: t };
  }

  /** What the aim guide draws: the cue ball's path to its first contact, then both paths after. */
  function preview(balls, shot, after = 110, rails = 1) {
    const b = copy(balls), log = newLog();
    strike(b, { ...shot, power: Math.max(0.32, shot.power) });
    const cue = b[0];
    const path = [[cue.x, cue.y]];
    let seen = 0, t = 0;
    while (t < 6 && moving(b) && log.first === null && !cue.out) {
      t += step(b, log);
      if (log.cueRails !== seen) {
        path.push([cue.x, cue.y]);
        seen = log.cueRails;
        if (seen > rails) return { path, hit: null };
      }
    }
    path.push([cue.x, cue.y]);
    if (log.first === null || cue.out) return { path, hit: null };
    const o = b[log.first], from = [balls[o.id].x, balls[o.id].y];
    const speed = Math.hypot(o.vx, o.vy), dir = [o.vx / (speed || 1), o.vy / (speed || 1)];
    const ghost = [cue.x, cue.y], trail = [ghost];
    const full = Math.hypot(cue.vx, cue.vy) + speed || 1;
    const reach = after * Math.min(1, 0.25 + speed / full);
    let run = 0;
    const far = after * Math.min(1, 1.15 * Math.hypot(cue.vx, cue.vy) / full + 0.1);
    log.sounds = [];
    while (run < far && t < 8 && live(cue) && !log.sounds.length) {
      const x = cue.x, y = cue.y;
      t += step(b, log);
      run += Math.hypot(cue.x - x, cue.y - y);
      trail.push([cue.x, cue.y]);
    }
    return { path, hit: { id: o.id, ghost, trail, line: [from, [from[0] + dir[0] * reach, from[1] + dir[1] * reach]] } };
  }

  /* ----------------------------------------------------------
     3. The game

     st: { mode 'ai'|'pvp'|'solo', level, turn, groups, broken, balls,
           hand: false | 'kitchen' | 'any', called, legal, winner, shots, run }
     ---------------------------------------------------------- */

  const kind = (id) => (id === 0 ? 'cue' : id === 8 ? 'eight' : id < 8 ? 'solid' : 'stripe');
  const left = (st, group) => st.balls.filter((b) => !b.out && kind(b.id) === group).map((b) => b.id);

  function rack(rand = Math.random) {
    // Corners get one of each, the eight sits in the middle, the rest is luck.
    const mix = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const solids = mix([1, 2, 3, 4, 5, 6, 7]), stripes = mix([9, 10, 11, 12, 13, 14, 15]);
    const corners = mix([solids.pop(), stripes.pop()]);
    const rest = mix(solids.concat(stripes));
    const order = [];
    for (let k = 0; k < 15; k++) order.push(k === 4 ? 8 : k === 10 ? corners[0] : k === 14 ? corners[1] : rest.pop());
    const balls = [ball(0, HEAD.x, HEAD.y)];
    let k = 0;
    for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) {
      const j = () => (rand() - 0.5) * 0.12;
      balls.push(ball(order[k++], FOOT.x + row * (D + 0.12) * 0.8661 + j(), FOOT.y + (i - row / 2) * (D + 0.12) + j()));
    }
    return balls.sort((a, b) => a.id - b.id);
  }

  function newGame(mode, level, turnFirst = 0, rand = Math.random) {
    return { v: 2, mode, level, turn: turnFirst, groups: [null, null], broken: false, balls: rack(rand), hand: 'kitchen', called: null, winner: null, shots: 0, run: 0 };
  }

  function targets(st, who = st.turn) {
    const all = st.balls.filter((b) => !b.out && b.id).map((b) => b.id);
    if (st.mode === 'solo' || !st.broken) return all;
    const g = st.groups[who];
    if (!g) return all.filter((id) => id !== 8);
    const mine = left(st, g);
    return mine.length ? mine : [8];
  }
  const onEight = (st, who = st.turn) => st.mode !== 'solo' && st.broken && !!st.groups[who] && !left(st, st.groups[who]).length;

  function canPlace(st, x, y) {
    if (x < R || y < R || y > H - R || x > (st.hand === 'kitchen' ? HEAD.x : W - R)) return false;
    if (POCKETS.some((P) => Math.hypot(x - P.x, y - P.y) < P.r + 4)) return false;
    return st.balls.every((b) => b.out || !b.id || Math.hypot(b.x - x, b.y - y) >= D);
  }

  /** Put a ball on its spot, or as near as it will go. */
  function spot(st, id, at) {
    const free = (x, y) => st.balls.every((b) => b.out || b.id === id || Math.hypot(b.x - x, b.y - y) >= D + 0.05);
    const b = st.balls[id];
    b.out = false;
    b.vx = b.vy = b.wx = b.wy = b.wz = 0;
    for (let r = 0; r < 300; r += 4) for (let a = 0; a < 12; a++) {
      const x = at.x + r * Math.cos(a * Math.PI / 6), y = at.y + r * Math.sin(a * Math.PI / 6);
      if (x > R && x < W - R && y > R && y < H - R && free(x, y)) { b.x = x; b.y = y; return; }
    }
  }

  /** Everything has stopped: say what the shot meant. st.legal was set before it was played. */
  function settle(st, log) {
    const me = st.turn, opp = 1 - me;
    const ids = log.potted.map((p) => p.id);
    const scratch = ids.includes(0);
    const made = ids.filter((id) => id && id !== 8);
    const eight = log.potted.find((p) => p.id === 8);
    const out = { foul: '', win: null, why: '', group: null, again: false, made: ids.filter(Boolean).length };
    const wasBreak = !st.broken;
    st.shots++;
    st.broken = true;

    if (st.mode === 'solo') {
      if (scratch) { out.foul = 'Scratch, one shot added'; st.shots++; spot(st, 0, HEAD); }
      st.hand = scratch ? 'any' : false;
      out.again = true;
      if (!left(st, 'solid').length && !left(st, 'stripe').length && st.balls[8].out) { st.winner = 0; out.win = 0; }
      return out;
    }

    if (scratch) out.foul = 'Scratch';
    else if (log.first === null) out.foul = 'Nothing hit';
    else if (!st.legal.includes(log.first)) out.foul = st.groups[me] ? 'Wrong ball first' : 'The eight can’t go first';
    else if (!log.rail && !ids.length) out.foul = 'No ball reached a cushion';

    if (eight && !wasBreak) {
      const fair = !out.foul && st.legal.length === 1 && st.legal[0] === 8 && st.called === eight.pocket;
      st.winner = out.win = fair ? me : opp;
      out.why = fair ? 'The eight went where it was called.'
        : !(st.legal.length === 1 && st.legal[0] === 8) ? 'The eight went down early.'
          : scratch ? 'The cue ball followed the eight down.'
            : out.foul ? 'The eight dropped on a foul.' : 'The eight found the wrong pocket.';
      return out;
    }
    if (eight) spot(st, 8, FOOT);
    if (scratch) spot(st, 0, HEAD);

    if (!st.groups[me] && !wasBreak && !out.foul && made.length) {
      const g = kind(made[0]);
      st.groups[me] = g;
      st.groups[opp] = g === 'solid' ? 'stripe' : 'solid';
      out.group = g;
    }
    out.again = !out.foul && made.some((id) => !st.groups[me] || kind(id) === st.groups[me]);
    st.called = null;
    st.hand = out.foul ? 'any' : false;
    if (out.again) st.run += made.length;
    else { st.turn = opp; st.run = 0; }
    return out;
  }

  /* ----------------------------------------------------------
     4. The computer player

     It lists the shots a person would see, plays each one out in
     its head with the real physics, and keeps the one that leaves
     the best table. Then its hands shake, more or less.
     ---------------------------------------------------------- */

  const SKILL = {
    easy: { shake: 0.016, pace: 0.16, looks: 5, plan: 0, spin: false },
    medium: { shake: 0.0055, pace: 0.07, looks: 7, plan: 0.5, spin: false },
    hard: { shake: 0.0011, pace: 0.025, looks: 10, plan: 1, spin: true },
  };

  function clear(balls, ax, ay, bx, by, skip) {
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1;
    for (const b of balls) {
      if (b.out || !b.id || b.id === skip) continue;
      const t = Math.max(0, Math.min(l, ((b.x - ax) * dx + (b.y - ay) * dy) / l));
      if (Math.hypot(ax + dx / l * t - b.x, ay + dy / l * t - b.y) < D - 0.2) return false;
    }
    return true;
  }

  /** Where to send a ball so it enters pocket p with the most room between the jaws. */
  function mouth(p, t) {
    const P = POCKETS[p], fx = P.x > W / 2 ? W : 0, fy = P.y > H / 2 ? H : 0, sx = fx ? -1 : 1, sy = fy ? -1 : 1;
    const noses = P.side ? [[W / 2 - SM, fy], [W / 2 + SM, fy]] : [[fx + sx * CM, fy], [fx, fy + sy * CM]];
    let best = null;
    for (const k of P.side ? [-8, -4, 0, 4, 8] : [5, 9, 13, 17, 21]) {
      const x = P.side ? W / 2 + k : fx + sx * k, y = P.side ? fy - sy * 3 : fy + sy * k;
      const l = Math.hypot(x - t.x, y - t.y) || 1;
      const room = Math.min(...noses.map(([nx, ny]) => Math.abs((nx - t.x) * (y - t.y) - (ny - t.y) * (x - t.x)) / l)) - R;
      if (!best || room > best.room) best = { x, y, room };
    }
    return best;
  }

  /** Every pot on offer, easiest first. slack = how far off (radians) the aim may be. */
  function pots(balls, ids, cue = balls[0]) {
    const list = [];
    if (cue.out) return list;
    for (const id of ids) {
      const t = balls[id];
      if (t.out) continue;
      for (let p = 0; p < 6; p++) {
        const { x: px, y: py, room } = mouth(p, t);
        const tp = Math.hypot(px - t.x, py - t.y) || 1;
        const ux = (px - t.x) / tp, uy = (py - t.y) / tp;
        if (room < 1 || (POCKETS[p].side && Math.abs(uy) < 0.5)) continue;
        const open = room + 2;
        const gx = t.x - ux * D, gy = t.y - uy * D;
        if (gx < R || gx > W - R || gy < R || gy > H - R) continue;
        const cg = Math.hypot(gx - cue.x, gy - cue.y) || 1;
        const cut = ((gx - cue.x) * ux + (gy - cue.y) * uy) / cg;
        if (cut < 0.18) continue;
        if (!clear(balls, cue.x, cue.y, gx, gy, id) || !clear(balls, t.x, t.y, px, py, id)) continue;
        // Pace: enough for the object ball to arrive, through the cut and the slide.
        const vo = 1.7 * Math.sqrt(2 * ROLL * tp) + 60;
        const vc = 1.12 * Math.sqrt((vo / cut) ** 2 + 2 * ROLL * cg);
        list.push({ id, pocket: p, pace: Math.pow(Math.max(0, vc - 80) / TOP_SPEED, 1 / 1.7), angle: Math.atan2(gy - cue.y, gx - cue.x), cut, slack: open / tp * D * cut / Math.max(cg, 30) });
      }
    }
    return list.sort((a, b) => b.slack - a.slack);
  }

  const chance = (slack, shake) => { const z = slack / (shake + 0.0006); return Math.min(1, z / (0.8 + z) * 1.35); };
  const gauss = (rand) => (rand() + rand() + rand() + rand() - 2) * 1.22;

  /** How good a table is for whoever shoots next. */
  function outlook(balls, st, who, shake) {
    const after = { ...st, balls, broken: true };
    const best = pots(balls, targets(after, who)).slice(0, 2);
    return (best[0] ? chance(best[0].slack, shake) : 0) * 0.85 + (best[1] ? chance(best[1].slack, shake) : 0) * 0.15;
  }

  function think(st, rand = Math.random, budget = 900) {
    const skill = SKILL[st.level] || SKILL.medium;
    const start = Date.now();
    const late = () => Date.now() - start > budget;
    const me = st.turn, opp = 1 - me;
    const shaken = (s) => ({
      ...s,
      angle: s.angle + gauss(rand) * skill.shake,
      power: Math.max(0.08, Math.min(1, s.power * (1 + gauss(rand) * skill.pace))),
    });

    if (!st.broken) {
      const y = HEAD.y + (rand() - 0.5) * 120;
      const apex = st.balls.reduce((a, b) => (b.id && b.x < a.x ? b : a), { x: 1e9 });
      return { place: [HEAD.x, y], ...shaken({ angle: Math.atan2(apex.y - y, apex.x - HEAD.x), power: st.level === 'easy' ? 0.8 : 0.97, side: 0, top: 0 }), call: null };
    }

    const ids = targets(st);
    const calling = onEight(st);
    let balls = st.balls, place = null;

    if (st.hand) {
      // Stand the cue ball behind the most natural pot.
      let best = -1;
      for (const id of ids) for (let p = 0; p < 6; p++) for (const d of [70, 130, 210]) for (const off of [-0.35, 0, 0.35]) {
        const t = st.balls[id], { x: px, y: py } = mouth(p, t);
        const a = Math.atan2(t.y - py, t.x - px) + off;
        const x = t.x + Math.cos(a) * (D + d), y = t.y + Math.sin(a) * (D + d);
        if (!canPlace(st, x, y)) continue;
        const shot = pots(st.balls, [id], { x, y }).find((s) => s.pocket === p);
        const worth = shot ? chance(shot.slack, 0.004) + rand() * 0.04 + (off && skill.plan ? 0.03 : 0) : 0;
        if (worth > best) { best = worth; place = [x, y]; }
      }
      if (!place) place = [st.balls[0].x, st.balls[0].y];
      balls = copy(st.balls);
      balls[0].x = place[0]; balls[0].y = place[1];
    }

    const judge = (shot, want) => {
      const r = simulate(balls, shot);
      const got = r.log.potted.map((p) => p.id);
      const foul = got.includes(0) || r.log.first === null || !ids.includes(r.log.first) || (!r.log.rail && !got.length);
      const eight = r.log.potted.find((p) => p.id === 8);
      if (eight) return calling && !foul && want && eight.pocket === want.pocket ? 10 : -10;
      const good = got.filter((id) => id && (!st.groups[me] || kind(id) === st.groups[me])).length;
      if (foul) return -1.6 - outlook(r.balls, st, opp, 0.004);
      if (good) return 1 + 0.12 * (good - 1) + skill.plan * outlook(r.balls, st, me, skill.shake) - 0.1 * (got.length - good);
      return -0.9 * outlook(r.balls, st, opp, 0.004);
    };

    let best = null;
    const keep = (value, shot, want) => { if (!best || value > best.value) best = { value, shot, want }; };

    for (const s of pots(balls, ids).slice(0, skill.looks)) {
      const powers = skill.plan ? [s.pace, s.pace * 1.25, s.pace * 1.6] : [s.pace * 1.25];
      for (const power of powers) for (const top of skill.spin ? [0, -0.7, 0.7] : [0]) {
        if (late() && best) break;
        const shot = { angle: s.angle, power: Math.max(0.16, Math.min(0.92, power)), side: 0, top };
        const v = judge(shot, s);
        if (v < 0) continue;
        const p = chance(s.slack, skill.shake);
        keep(p * v - (1 - p) * 0.55, shot, s);
      }
    }

    // Nothing worth going for: find a legal hit that leaves little behind.
    if (!best || best.value < 0.1) {
      const cue = balls[0];
      for (const id of ids) {
        const t = balls[id], a = Math.atan2(t.y - cue.y, t.x - cue.x);
        const wide = Math.asin(Math.min(1, D / Math.max(D, Math.hypot(t.x - cue.x, t.y - cue.y))));
        for (const off of [-0.8, -0.4, 0, 0.4, 0.8]) for (const power of [0.24, 0.38]) {
          if (late() && best) break;
          const shot = { angle: a + off * wide, power, side: 0, top: 0 };
          keep(judge(shot, null), shot, null);
        }
      }
      // Still snookered: try off the cushions, all the way round.
      if (!best || best.value < -1.2) {
        const spin = rand() * 0.05;
        for (let a = 0; a < 6.283 && !(Date.now() - start > budget * 2); a += 0.05) for (const power of [0.42, 0.58]) {
          const shot = { angle: a + spin, power, side: 0, top: 0 };
          keep(judge(shot, null), shot, null);
        }
      }
    }
    if (!best) best = { shot: { angle: rand() * 6.283, power: 0.5, side: 0, top: 0 }, want: null };
    let call = null;
    if (calling) call = best.want ? best.want.pocket : POCKETS.reduce((b, P, p) => (Math.hypot(P.x - balls[8].x, P.y - balls[8].y) < Math.hypot(POCKETS[b].x - balls[8].x, POCKETS[b].y - balls[8].y) ? p : b), 0);
    return { place, ...shaken(best.shot), call };
  }

  return {
    W, H, R, D, HEAD, FOOT, POCKETS, CUSHIONS, SKILL,
    ball, copy, live, moving, strike, newLog, step, simulate, preview, speedOf,
    kind, left, rack, newGame, targets, onEight, canPlace, spot, settle, pots, mouth, think,
  };
});
