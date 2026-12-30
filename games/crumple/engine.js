/* ===========================================================
   CRUMPLE — what happens after you let go: flight, wind, the rim,
   the floor and the furniture. No drawing, so it can be tested alone.

   Metres and seconds. You throw from START towards -z.
   =========================================================== */

(function (root) {
  'use strict';

  const G = 9.8, START = [0, 0.856, -0.58];
  const BIN = { H: 0.396, R: 0.168, r: 0.125, tube: 0.009 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /** How each thing flies. g: how fast it falls, T: hang time, wind: how hard it's pushed, hop: bounce, grip: how fast it stops. */
  const THINGS = {
    paper: { r: 0.050, g: 1, T: 1, wind: 1, hop: 0.40, grip: 2.6, spin: 9, rest: 'any', low: 0.047 },
    cup: { r: 0.048, wide: 0.060, g: 1, T: 0.96, wind: 0.62, hop: 0.52, grip: 1.5, spin: 7, rest: 'side', low: 0.045 },
    banana: { r: 0.050, wide: 0.066, g: 1, T: 1.02, wind: 0.82, hop: 0.12, grip: 7, spin: 8, rest: 'up', low: 0.053 },
    plane: { r: 0.040, wide: 0.092, g: 0.36, T: 1.5, wind: 0.60, hop: 0.16, grip: 5, spin: 0, rest: 'up', low: 0.030 },
  };

  /** Turn how hard you flicked (1 is your usual flick) into how far it goes. Near enough counts as right. */
  function reach(power, D) {
    const e = Math.log(clamp(power, 0.25, 3.2)), slack = e < 0 ? 0.42 : 0.32, over = Math.sign(e) * Math.max(0, Math.abs(e) - slack);
    return D * Math.exp(over * 0.9);
  }

  /** The push that lands a thing `range` metres away, passing over x = aim at the bin's distance D. */
  function push(thing, aim, range, D, from = START, up = BIN.H) {
    const t = THINGS[thing], g = G * t.g;
    let T = 0.98 * t.T * Math.sqrt(range / 2.62); const drop = up + 0.02 - from[1];
    const top = Math.min(5.15, 5.15 * Math.sqrt(t.g) * 1.05); let vy = (drop + g * T * T / 2) / T;
    if (vy > top) { vy = top; T = (vy + Math.sqrt(vy * vy - 2 * g * drop)) / g; }
    return { v: [(aim - from[0]) / D * range / T, vy, -range / T], T };
  }

  const spinBy = (q, w, dt) => { const [x, y, z, s] = q, a = w[0] * dt / 2, b = w[1] * dt / 2, c = w[2] * dt / 2, o = [x + a * s + b * z - c * y, y + b * s + c * x - a * z, z + c * s + a * y - b * x, s - a * x - b * y - c * z], l = Math.hypot(...o); return o.map((v) => v / l); };
  const turnV = (q, v) => { const [x, y, z, w] = q, t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]; return [v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0]]; };

  class World {
    constructor(solids = []) { this.solids = solids; this.bins = [{ x: 0, y: 0, z: -3.2 }]; this.balls = []; this.wind = 0; this.events = []; this.time = 0; this.left = 0; this.via = null; this.soft = 1; }

    throwIt(thing, aim, power, { D, up, from = START, q, seed = Math.random() } = {}) {
      const b = this.bins[0], dist = D || from[2] - b.z, p = push(thing, aim, reach(power, dist), dist, from, up === undefined ? b.y + BIN.H : up), t = THINGS[thing], s = t.spin;
      const ball = { thing, p: [...from], v: p.v, q: q ? [...q] : [0, 0, 0, 1], w: [-s * (0.7 + seed * 0.6), s * (seed - 0.5), s * 0.6 * (((seed * 7) % 1) - 0.5)], live: true, state: 'air', wind: this.wind, touched: [], rims: 0, age: 0, still: 0, k: 0, s: 1, fade: 1 };
      this.balls.push(ball); return ball;
    }

    say(type, ball, o = {}) { this.events.push({ type, ball, ...o }); }

    /** Move everything on by dt, in small even steps, and hand back what happened. */
    step(dt) {
      this.events = []; this.left += Math.min(dt, 0.1);
      const h = 1 / 240;
      while (this.left >= h) { this.left -= h; this.time += h; if (this.move) this.move(h); for (const b of this.balls) if (b.state !== 'rest') this.one(b, h); }
      return this.events;
    }

    knock(b, n, depth, hop, grip) {
      const { p, v } = b; for (let i = 0; i < 3; i++) p[i] += n[i] * depth;
      const vn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2]; if (vn >= 0) return 0;
      const back = vn < -0.35 ? hop : 0, r = THINGS[b.thing].r;
      for (let i = 0; i < 3; i++) v[i] -= n[i] * vn * (1 + back);
      const nv = v[0] * n[0] + v[1] * n[1] + v[2] * n[2], tan = v.map((x, i) => x - n[i] * nv), f = clamp(-vn * grip, 0, 0.9);
      for (let i = 0; i < 3; i++) v[i] -= tan[i] * f * 0.45;
      const roll = [n[1] * tan[2] - n[2] * tan[1], n[2] * tan[0] - n[0] * tan[2], n[0] * tan[1] - n[1] * tan[0]].map((x) => x / r), m = Math.min(1, 0.25 + f);
      for (let i = 0; i < 3; i++) b.w[i] += (roll[i] - b.w[i]) * m;
      return -vn;
    }

    one(b, h) {
      const t = THINGS[b.thing], { p, v } = b, r = t.r; b.age += h;
      const air = b.state === 'air';
      v[1] -= G * (air ? t.g : 1) * h; if (air) v[0] += b.wind * 0.30 * t.wind * h;
      for (let i = 0; i < 3; i++) p[i] += v[i] * h;
      if (b.thing === 'plane' && air) this.glide(b, h); else b.q = spinBy(b.q, b.w, h);

      // The bins
      let inside = null;
      for (const bin of this.bins) {
        const dx = p[0] - bin.x, dz = p[2] - bin.z, d = Math.hypot(dx, dz) || 1e-6, y = p[1] - bin.y, ux = dx / d, uz = dz / d;
        if (d > 0.4 || y > 0.6 || y < -0.1) continue;
        const a = d - BIN.R, c = y - BIN.H, l = Math.hypot(a, c) || 1e-6, reachR = r + BIN.tube;
        if (l < reachR) { const n = [ux * a / l, c / l, uz * a / l], hit = this.knock(b, n, reachR - l, t.hop * 0.8, 0.10); if (hit > 0.3) { b.rims++; this.say('rim', b, { v: hit, bin }); } if (b.state === 'air') b.state = 'loose'; }
        else if (y < BIN.H && y > 0) {
          const w = BIN.r + (BIN.R - BIN.r) * y / BIN.H;
          if (d < w) {
            inside = bin; const room = Math.max(0.004, w - 0.006 - (t.wide || r)); if (b.state === 'air') b.state = 'loose';
            if (d > room) { const hit = this.knock(b, [-ux, 0.08, -uz], Math.min(d - room, Math.max(0.002, d + r + 0.006 - w)), 0.34, 0.06); if (hit > 0.5) this.say('rattle', b, { v: hit, bin }); }
            const base = 0.02 + r + Math.min(bin.n || 0, 8) * 0.020;
            if (p[1] - bin.y < base) { const hit = this.knock(b, [0, 1, 0], base - p[1] + bin.y, 0.2, 0.4); if (hit > 0.5) this.say('rattle', b, { v: hit, bin, deep: true }); v[0] *= 1 - 5 * h; v[2] *= 1 - 5 * h; }
            if (!b.done && y < BIN.H - 0.05) { b.done = 'in'; bin.n = (bin.n || 0) + 1; this.say('in', b, { bin }); }
          } else if (d < w + r) { const hit = this.knock(b, [ux, 0, uz], w + r - d, t.hop, 0.1); if (hit > 0.4) this.say('side', b, { v: hit, bin }); if (b.state === 'air') b.state = 'loose'; }
        }
      }
      if (inside) { b.bin = inside; b.off = b.off || 0; }

      // The furniture, the walls and whoever's sitting there
      if (!inside) for (const s of this.solids) {
        if (s.name === 'desk' && s.hi[2] > -1) { if (b.age < 0.3) continue; }
        const c = [clamp(p[0], s.lo[0], s.hi[0]), clamp(p[1], s.lo[1], s.hi[1]), clamp(p[2], s.lo[2], s.hi[2])], d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], l = Math.hypot(...d);
        if (l >= r) continue;
        let n, deep;
        if (l > 1e-5) { n = d.map((x) => x / l); deep = r - l; }
        else { let best = 1e9; for (let i = 0; i < 3; i++) for (const [q, sg] of [[p[i] - s.lo[i], -1], [s.hi[i] - p[i], 1]]) if (q < best) { best = q; n = [0, 0, 0]; n[i] = sg; } deep = best + r; }
        if (s.name === 'sky') { b.gone = true; b.state = 'rest'; if (!b.done) { b.done = 'miss'; this.say('miss', b); } this.say('gone', b); return; }
        const hit = this.knock(b, n, deep, s.bounce * (0.4 + t.hop) * (s.name === this.via ? this.soft : 1), n[1] > 0.7 ? 0.25 : 0.12);
        if (b.state === 'air') b.state = 'loose';
        if (hit > 0.4) { if (!b.touched.includes(s.name)) b.touched.push(s.name); this.say('hit', b, { v: hit, name: s.name, at: [...p] }); }
        if (n[1] > 0.7) this.drag(b, t, h);
      }

      // Paper already lying about
      if (!inside && p[1] < 0.3) for (const o of this.balls) if (o !== b && o.state === 'rest' && !o.bin && !o.going) { const d = [p[0] - o.p[0], p[1] - o.p[1], p[2] - o.p[2]], l = Math.hypot(...d) || 1e-6, w = r + THINGS[o.thing].r; if (l < w) this.knock(b, l < 1e-4 ? [1, 0, 0] : [d[0] / l, Math.max(0, d[1] / l), d[2] / l], (w - l) * 0.5, 0.2, 0.2); }

      // The floor
      if (p[1] < r && !inside) {
        const hit = this.knock(b, [0, 1, 0], r - p[1], t.hop, 0.2); if (b.state === 'air') b.state = 'loose';
        if (hit > 0.35) this.say('floor', b, { v: hit });
        this.drag(b, t, h);
        const low = Math.min(...this.bins.map((c) => c.y));
        if (!b.done && v[1] * v[1] / (2 * G) + r < low + BIN.H * 0.9) { b.done = 'miss'; this.say('miss', b); }
      }

      const speed = Math.hypot(...v), low = speed < 0.12 && b.state !== 'air';
      b.still = low ? b.still + h : 0;
      if (b.still > 0.12 || b.age > 7) {
        if (!b.done) { b.done = 'miss'; this.say('miss', b); }
        b.settle = (b.settle || 0) + h; this.lie(b, t, h);
        if (b.settle > 0.5 || b.age > 8) { b.state = 'rest'; v.fill(0); b.w = [0, 0, 0]; this.say('rest', b); }
      }
    }

    drag(b, t, h) { const k = Math.max(0, 1 - t.grip * h); b.v[0] *= k; b.v[2] *= k; b.w = b.w.map((x) => x * Math.max(0, 1 - t.grip * 0.8 * h)); }

    /** Cups end up on their sides, banana skins on their feet. */
    lie(b, t, h) {
      b.w = b.w.map((x) => x * (1 - 12 * h)); if (t.rest === 'any' || b.bin) return;
      const up = turnV(b.q, [0, 1, 0]), k = 9;
      if (t.rest === 'up') b.q = spinBy(b.q, [-up[2] * k, 0, up[0] * k], h);
      else { const l = Math.hypot(up[0], up[2]) || 1; b.q = spinBy(b.q, [up[1] * up[2] / l * k, 0, -up[1] * up[0] / l * k], h); }
    }

    /** A paper plane points where it's going and leans with the wind. */
    glide(b, h) {
      const { v } = b, l = Math.hypot(...v) || 1, yaw = Math.atan2(-v[0], -v[2]), pitch = Math.asin(clamp(v[1] / l, -1, 1)) * 0.8, roll = clamp(-b.wind * 0.09, -0.6, 0.6) + Math.sin(b.age * 7) * 0.08;
      const s = (a) => Math.sin(a / 2), c = (a) => Math.cos(a / 2), mul = (a, q) => [a[3] * q[0] + a[0] * q[3] + a[1] * q[2] - a[2] * q[1], a[3] * q[1] - a[0] * q[2] + a[1] * q[3] + a[2] * q[0], a[3] * q[2] + a[0] * q[1] - a[1] * q[0] + a[2] * q[3], a[3] * q[3] - a[0] * q[0] - a[1] * q[1] - a[2] * q[2]];
      const want = mul(mul([0, s(yaw), 0, c(yaw)], [s(pitch), 0, 0, c(pitch)]), [0, 0, s(roll), c(roll)]), k = Math.min(1, 14 * h), sign = want.reduce((a, x, i) => a + x * b.q[i], 0) < 0 ? -1 : 1, o = b.q.map((x, i) => x + (want[i] * sign - x) * k), n = Math.hypot(...o); b.q = o.map((x) => x / n);
    }
  }

  /** Where to aim, dead straight, to cancel a wind: used by the tests and the hint. */
  function lean(thing, wind, D, power = 1, up) { const p = push(thing, 0, reach(power, D), D, START, up); return -0.5 * wind * 0.30 * THINGS[thing].wind * p.T * p.T; }

  root.Engine = { World, THINGS, BIN, START, G, reach, push, lean, clamp };
})(typeof module === 'object' && module.exports ? module.exports : self);
