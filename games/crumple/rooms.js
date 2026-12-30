/* ===========================================================
   CRUMPLE — the rooms, the people in them and the things you
   throw, all built here from boxes, lathes and tubes.

   Metres. You sit at the origin looking down -z; the floor is y = 0.
   The light in each room was worked out beforehand from exactly this
   geometry (light/*.webp), so moving a wall means baking again.
   =========================================================== */

(function (root) {
  'use strict';

  const TAU = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t;
  const hex = (h) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));
  // Surface patterns, understood by graphics.js.
  const K = { plain: 0, wood: 1, planks: 2, tiles: 3, cloth: 4, brushed: 5, brick: 6, picture: 7, plaster: 8, leaf: 9, wet: 10, passing: 11, ceiling: 12, paper: 13 };

  function random(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  /* ---------- the workshop ---------- */

  const STRIDE = 11;                                       // position 3, normal 3, picture 2, light 2, material 1
  class Build {
    constructor() { this.v = []; this.i = []; this.floor = []; this.mats = []; this.charts = []; this.of = []; this.lights = []; this.solids = []; this.pics = []; this.m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]; this.px = 4; this.py = 4; this.row = 0; }
    /** A material: colour, roughness, pattern. `emit` makes it glow. */
    mat(c, rough = 0.6, o = {}) { this.mats.push({ c: typeof c === 'string' ? hex(c) : c, rough, kind: K[o.kind || 'plain'], metal: o.metal || 0, emit: o.emit || 0, scale: o.scale === undefined ? 1 : o.scale, nee: !!o.nee, sky: !!o.sky, thin: !!o.thin, clear: !!o.clear }); return this.mats.length - 1; }
    /** A painted surface: posters, screens, signs, the view outside. */
    pic(w, h, c, draw, rough = 0.5, o = {}) {
      if (this.px + w + 4 > 2048) { this.px = 4; this.py += this.row + 6; this.row = 0; }
      const p = { x: this.px, y: this.py, w, h, draw }; this.px += w + 6; this.row = Math.max(this.row, h); this.pics.push(p);
      if (this.py + h > 2048) throw new Error('pictures full');
      const m = this.mat(c, rough, { kind: 'picture', ...o }); this.mats[m].box = [(p.x + 1) / 2048, (p.y + 1) / 2048, (p.x + w - 1) / 2048, (p.y + h - 1) / 2048]; return m;
    }
    /** Build inside a moved and turned frame. */
    put(x, y, z, ry, fn, rx = 0, rz = 0) {
      const keep = this.m, c = Math.cos(ry), s = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz);
      const Y = [c, 0, s, 0, 1, 0, -s, 0, c], X = [1, 0, 0, 0, cx, -sx, 0, sx, cx], Z = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
      const mm = (a, b) => { const o = []; for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) o.push(a[r * 3] * b[q] + a[r * 3 + 1] * b[3 + q] + a[r * 3 + 2] * b[6 + q]); return o; };
      const p = this.pt([x, y, z]); this.m = [...mm(keep.slice(0, 9), mm(Y, mm(X, Z))), ...p]; fn(); this.m = keep;
    }
    pt(p) { const m = this.m; return [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[9], m[3] * p[0] + m[4] * p[1] + m[5] * p[2] + m[10], m[6] * p[0] + m[7] * p[1] + m[8] * p[2] + m[11]]; }
    dir(p) { const m = this.m; return [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[3] * p[0] + m[4] * p[1] + m[5] * p[2], m[6] * p[0] + m[7] * p[1] + m[8] * p[2]]; }
    chart(w, h, k = 1) { this.charts.push({ w: Math.max(w, 0.01), h: Math.max(h, 0.01), k }); return this.charts.length - 1; }
    vert(p, n, t, m, c, u, v) { const P = this.pt(p), N = this.dir(n), l = Math.hypot(...N) || 1, b = this.mats[m].box; if (b) t = [lerp(b[0], b[2], t[0]), lerp(b[1], b[3], t[1])]; this.v.push(...P, N[0] / l, N[1] / l, N[2] / l, t[0], t[1], u, v, m); this.of.push(c); return this.of.length - 1; }

    /** A flat sheet a-b-c-d, counter-clockwise from its lower left, seen from the front. */
    sheet(a, b, c, d, m, { k = 1, floor, cut = 1 } = {}) {
      const s = (p, q) => q.map((x, i) => x - p[i]), e = s(a, b), f = s(a, d), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], q = this.chart(Math.hypot(...e), Math.hypot(...f), k), at = [];
      for (let y = 0; y <= cut; y++) for (let x = 0; x <= cut; x++) { const u = x / cut, v = y / cut; at.push(this.vert([0, 1, 2].map((i) => lerp(lerp(a[i], b[i], u), lerp(d[i], c[i], u), v)), n, [u, 1 - v], m, q, u, v)); }
      const w = cut + 1; for (let y = 0; y < cut; y++) for (let x = 0; x < cut; x++) { const o = y * w + x; (floor ? this.floor : this.i).push(at[o], at[o + 1], at[o + w + 1], at[o], at[o + w + 1], at[o + w]); }
    }
    /** A box standing on y. `front` puts a picture on one face; `hit` lets things bounce off it. */
    box(x, y, z, w, h, d, m, { b = 0.006, k = 1, ry = 0, rx = 0, rz = 0, skip = '', front, top, hit, bounce } = {}) {
      this.put(x, y, z, ry, () => {
        const H = [w / 2, h / 2, d / 2], cy = h / 2; b = Math.min(b, w / 2.2, h / 2.2, d / 2.2);
        for (const [name, ax, sg] of [['r', 0, 1], ['l', 0, -1], ['t', 1, 1], ['b', 1, -1], ['f', 2, 1], ['k', 2, -1]]) {
          if (skip.includes(name)) continue;
          // u runs right and v runs up, as seen from outside the face
          const U = ax === 0 ? [0, 0, -sg] : ax === 1 ? [1, 0, 0] : [sg, 0, 0], V = ax === 1 ? [0, 0, -sg] : [0, 1, 0], hu = Math.abs(U[0]) * H[0] + Math.abs(U[2]) * H[2], hv = Math.abs(V[1]) * H[1] + Math.abs(V[2]) * H[2], mm = name === 'f' && front !== undefined ? front : name === 't' && top !== undefined ? top : m;
          const q = this.chart(hu * 2, hv * 2, k), g = b > 0 ? [[-hu + b * 0.29, -0.7], [-hu + b, 0], [hu - b, 0], [hu - b * 0.29, 0.7]] : [[-hu, 0], [hu, 0]], gv = b > 0 ? [[-hv + b * 0.29, -0.7], [-hv + b, 0], [hv - b, 0], [hv - b * 0.29, 0.7]] : [[-hv, 0], [hv, 0]], at = [];
          for (const [v, nv] of gv) for (const [u, nu] of g) {
            const P = [0, 0, 0], N = [0, 0, 0], in_ = nu || nv ? H[ax] - b * 0.29 : H[ax]; P[ax] = in_ * sg; N[ax] = sg;
            for (let i = 0; i < 3; i++) { P[i] += U[i] * u + V[i] * v; N[i] += U[i] * nu + V[i] * nv; } P[1] += cy;
            at.push(this.vert(P, N, [(u + hu) / hu / 2, 1 - (v + hv) / hv / 2], mm, q, (u + hu) / hu / 2, (v + hv) / hv / 2));
          }
          const n = g.length; for (let j = 0; j < gv.length - 1; j++) for (let i = 0; i < n - 1; i++) { const o = j * n + i; this.i.push(at[o], at[o + 1], at[o + n + 1], at[o], at[o + n + 1], at[o + n]); }
        }
        if (hit) { const c = [[-1, 0], [1, 1]].flatMap(([s, t]) => [-1, 1].map((r) => this.pt([s * w / 2, t * h, r * d / 2]))), c2 = [...c, ...[-1, 1].map((r) => this.pt([w / 2, 0, r * d / 2])), ...[-1, 1].map((r) => this.pt([-w / 2, h, r * d / 2]))]; this.solids.push({ lo: [0, 1, 2].map((i) => Math.min(...c2.map((p) => p[i]))), hi: [0, 1, 2].map((i) => Math.max(...c2.map((p) => p[i]))), name: typeof hit === 'string' ? hit : '', bounce: bounce || 0.42 }); }
      }, rx, rz);
    }
    /** Turn a profile of [radius, height] points. Points marked with a third value start a crisp edge. */
    turn(x, y, z, prof, m, { n = 28, sx = 1, sz = 1, k = 1, rx = 0, rz = 0, ry = 0, from = 0, to = TAU, rep = 1 } = {}) {
      this.put(x, y, z, ry, () => {
        const runs = [[]]; for (const p of prof) { runs[runs.length - 1].push(p); if (p[2]) runs.push([p]); }
        for (const r of runs) {
          if (r.length < 2) continue; let len = 0; const L = r.map((p, i) => (len += i ? Math.hypot(p[0] - r[i - 1][0], p[1] - r[i - 1][1]) : 0)), R = Math.max(...r.map((p) => p[0])), q = this.chart((to - from) * R * Math.max(sx, sz), len, k), base = this.of.length;
          r.forEach((p, i) => { const a = r[Math.max(0, i - 1)], c = r[Math.min(r.length - 1, i + 1)], nx = c[1] - a[1], ny = a[0] - c[0]; for (let j = 0; j <= n; j++) { const t = from + (to - from) * j / n, C = Math.cos(t), S = -Math.sin(t); this.vert([C * p[0] * sx, p[1], S * p[0] * sz], [C * nx / sx, ny, S * nx / sz], [j / n * rep, 1 - L[i] / len], m, q, j / n, L[i] / len); } });
          for (let i = 0; i < r.length - 1; i++) for (let j = 0; j < n; j++) { const o = base + i * (n + 1) + j; this.i.push(o, o + 1, o + n + 2, o, o + n + 2, o + n + 1); }
        }
      }, rx, rz);
    }
    /** A round picture facing you. */
    disc(x, y, z, r, m) { const q = this.chart(r * 2, r * 2), c = this.vert([x, y, z], [0, 0, 1], [0.5, 0.5], m, q, 0.5, 0.5), n = 40, a = []; for (let i = 0; i < n; i++) { const t = i / n * TAU, C = Math.cos(t), S = Math.sin(t); a.push(this.vert([x + C * r, y + S * r, z], [0, 0, 1], [0.5 + C / 2, 0.5 - S / 2], m, q, 0.5 + C / 2, 0.5 + S / 2)); } for (let i = 0; i < n; i++) this.i.push(c, a[i], a[(i + 1) % n]); }
    ball(x, y, z, r, m, o = {}) { const p = [], n = o.rows || 14, a0 = o.a0 === undefined ? -Math.PI / 2 : o.a0, a1 = o.a1 === undefined ? Math.PI / 2 : o.a1; for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n); p.push([Math.max(1e-4, Math.cos(a) * r), Math.sin(a) * r * (o.sy || 1)]); } this.turn(x, y, z, p, m, { n: 24, ...o }); }
    /** A round bar through a list of points. */
    tube(pts, r, m, { n = 8, k = 1, smooth = 0, closed } = {}) {
      if (smooth) { const o = [], N = pts.length; for (let i = 0; i < N - (closed ? 0 : 1); i++) { const g = (j) => closed ? pts[(j + N) % N] : pts[Math.max(0, Math.min(N - 1, j))], [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)]; for (let s = 0; s < smooth; s++) { const t = s / smooth; o.push([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t))); } } o.push(closed ? pts[0] : pts[N - 1]); pts = o; }
      let len = 0; const L = pts.map((p, i) => (len += i ? Math.hypot(...p.map((v, j) => v - pts[i - 1][j])) : 0)), R = typeof r === 'function' ? r : () => r, q = this.chart(TAU * R(0.5), len, k), base = this.of.length; let up = null;
      pts.forEach((p, i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], T = b.map((v, j) => v - a[j]), l = Math.hypot(...T) || 1; T.forEach((v, j) => { T[j] = v / l; });
        if (!up) up = Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; const d = up[0] * T[0] + up[1] * T[1] + up[2] * T[2]; let A = up.map((v, j) => v - d * T[j]); const al = Math.hypot(...A) || 1; A = A.map((v) => v / al); up = A; const B = [T[1] * A[2] - T[2] * A[1], T[2] * A[0] - T[0] * A[2], T[0] * A[1] - T[1] * A[0]], rr = R(L[i] / len);
        for (let j = 0; j <= n; j++) { const t = j / n * TAU, c = Math.cos(t), s = Math.sin(t), N = A.map((v, w) => v * c + B[w] * s); this.vert(p.map((v, w) => v + N[w] * rr), N, [j / n, L[i] / len], m, q, j / n, L[i] / len); }
      });
      for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < n; j++) { const o = base + i * (n + 1) + j; this.i.push(o, o + 1, o + n + 2, o, o + n + 2, o + n + 1); }
    }
    ring(x, y, z, R, r, m, o = {}) { const p = []; for (let i = 0; i < 28; i++) { const a = i / 28 * TAU; p.push(o.flat ? [x + Math.cos(a) * R, y, z + Math.sin(a) * R] : [x + Math.cos(a) * R, y + Math.sin(a) * R, z]); } this.tube(p, r, m, { ...o, closed: true, smooth: 1 }); }
    /** A lamp the light-bake samples directly: a rectangle facing down, or along `n`. */
    lamp(p, u, v, col) { this.lights.push({ p: this.pt(p), u: this.dir(u), v: this.dir(v), col }); }

    /** Lay every surface out on one square of light, then hand over typed arrays. */
    done(size = 1024) {
      const c = this.charts, order = c.map((_, i) => i).sort((a, b) => c[b].h * c[b].k - c[a].h * c[a].k);
      const lay = (d) => { let x = 1, y = 1, row = 0; for (const i of order) { const q = c[i]; q.W = Math.max(2, Math.min(size - 4, Math.ceil(q.w * d * q.k))); q.H = Math.max(2, Math.min(size - 4, Math.ceil(q.h * d * q.k))); if (x + q.W + 2 > size) { x = 1; y += row + 2; row = 0; } if (y + q.H + 2 > size) return false; q.x = x; q.y = y; x += q.W + 2; row = Math.max(row, q.H); } return true; };
      let lo = 1, hi = 400; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (lay(m)) lo = m; else hi = m; } lay(lo);
      // Lights are read at texel centres, so a surface never borrows from its neighbour.
      for (let i = 0; i < this.of.length; i++) { const q = c[this.of[i]], o = i * STRIDE + 8; this.v[o] = (q.x + 0.5 + this.v[o] * (q.W - 1)) / size; this.v[o + 1] = (q.y + 0.5 + this.v[o + 1] * (q.H - 1)) / size; }
      this.verts = new Float32Array(this.v); this.index = new Uint32Array([...this.i, ...this.floor]); this.body = this.i.length; this.density = lo; this.v = this.i = null; return this;
    }
  }

  /* ---------- brushes ---------- */

  const FONT = '"Avenir Next", "Gill Sans", Candara, "Segoe UI", sans-serif';
  const fill = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const text = (g, s, x, y, size, c, weight = 700, align = 'center', font = FONT) => { g.fillStyle = c; g.font = `${weight} ${size}px ${font}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  const grad = (g, h, stops) => { const q = g.createLinearGradient(0, 0, 0, h); stops.forEach(([a, c]) => q.addColorStop(a, c)); return q; };
  function city(g, w, h, seed, sky, near, far, lit, base = 0.55) {
    const r = random(seed); g.fillStyle = grad(g, h, sky); g.fillRect(0, 0, w, h);
    for (let layer = 0; layer < 3; layer++) {
      let x = -20; const t = layer / 2, c = [0, 1, 2].map((i) => Math.round(lerp(far[i], near[i], t)));
      while (x < w) { const bw = w * lerp(0.035, 0.085, r()) * lerp(0.8, 1.25, t), bh = h * lerp(0.10, 0.42, r() ** 1.6) * lerp(1.1, 0.85, t), y = h * (base + t * 0.18) - bh; fill(g, `rgb(${c})`, x, y, bw + 1, h); if (r() > 0.6) fill(g, `rgb(${c})`, x + bw * 0.35, y - bh * 0.12, bw * 0.3, bh * 0.12); if (r() > 0.8) fill(g, `rgb(${c})`, x + bw * 0.5, y - bh * 0.32, 2, bh * 0.35);
        const s = Math.max(4, w / 170), q = s * 1.7; for (let yy = y + q; yy < h; yy += q) for (let xx = x + s; xx < x + bw - s; xx += q) if (r() < lit) fill(g, `rgba(${r() > 0.8 ? '190,220,255' : '255,214,140'},${(0.35 + r() * 0.6) * lerp(0.5, 1, t)})`, xx, yy, s * 0.8, s * 0.95);
        x += bw + (r() > 0.75 ? w * 0.012 : 0); }
    }
  }
  const spines = (g, w, h, seed, pal) => { const r = random(seed); fill(g, '#120d0a', 0, 0, w, h); let x = 2; while (x < w - 8) { const bw = 10 + r() * 20, bh = h * (0.70 + r() * 0.27), c = pal[r() * pal.length | 0]; fill(g, c, x, h - bh, bw, bh); fill(g, 'rgba(255,255,255,.14)', x, h - bh, 2, bh); fill(g, 'rgba(0,0,0,.3)', x + bw - 2, h - bh, 2, bh); if (r() > 0.3) { fill(g, 'rgba(255,236,200,.75)', x + 3, h - bh * 0.82, bw - 6, 3); fill(g, 'rgba(255,236,200,.75)', x + 3, h - bh * 0.3, bw - 6, 3); } x += bw + (r() > 0.9 ? 8 : 0.5); } };
  const clock = (g, w) => { fill(g, '#f4f0e6', 0, 0, w, w); g.save(); g.translate(w / 2, w / 2); for (let i = 0; i < 12; i++) { g.save(); g.rotate(i / 12 * TAU); fill(g, '#222', -w * 0.012, -w * 0.45, w * 0.024, w * (i % 3 ? 0.06 : 0.11)); g.restore(); } g.lineCap = 'round'; g.strokeStyle = '#1b1b1b'; for (const [a, l, t] of [[0.70 * TAU, 0.24, 0.035], [0.83 * TAU, 0.36, 0.024]]) { g.lineWidth = w * t; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.sin(a) * w * l, -Math.cos(a) * w * l); g.stroke(); } g.strokeStyle = '#D8452E'; g.lineWidth = w * 0.01; g.beginPath(); g.moveTo(0, w * 0.08); g.lineTo(w * 0.2, -w * 0.36); g.stroke(); g.restore(); };

  /* ---------- furniture ---------- */

  function plant(b, x, y, z, s, seed, pot, leaf, soil, { n = 13, long = 0.62, wide = 0.055, lift = 1 } = {}) {
    const r = random(seed); b.turn(x, y, z, [[0.0, 0], [0.11 * s, 0, 1], [0.15 * s, 0.26 * s, 1], [0.135 * s, 0.26 * s, 1], [0.13 * s, 0.22 * s]], pot); b.turn(x, y + 0.215 * s, z, [[0.13 * s, 0], [0.001, 0.012 * s]], soil, { n: 16 });
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + r() * 0.6, L = s * long * (0.65 + r() * 0.5), out = 0.25 + r() * 0.75, W = s * wide * (0.8 + r() * 0.5), q = b.chart(W * 2, L), rows = 7, base = b.of.length, ca = Math.cos(a), sa = Math.sin(a);
      for (let j = 0; j <= rows; j++) { const t = j / rows, d = out * L * 0.75 * t * t + t * 0.03, h = 0.22 * s + lift * L * (1.35 * t - 0.75 * out * t * t), w = W * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) ** 0.7; for (const e of [-1, 0, 1]) { const nx = -out * 1.2 * t, ny = 1; b.vert([x + ca * d - sa * w * e, y + h + (e ? w * 0.35 : 0), z + sa * d + ca * w * e], [ca * nx - sa * -e * 0.5, ny, sa * nx + ca * -e * 0.5], [e * 0.5 + 0.5, t], leaf, q, e * 0.5 + 0.5, t); } }
      for (let j = 0; j < rows; j++) for (let e = 0; e < 2; e++) { const o = base + j * 3 + e; b.i.push(o, o + 1, o + 4, o, o + 4, o + 3); }
    }
  }
  function mug(b, x, y, z, m, ry = 0.6, dark) { b.turn(x, y, z, [[0, 0], [0.034, 0, 1], [0.038, 0.09, 1], [0.034, 0.09, 1], [0.031, 0.07]], m, { n: 20 }); b.turn(x, y + 0.07, z, [[0.032, 0], [0.001, 0]], dark, { n: 14 }); b.put(x, y, z, ry, () => b.tube([[0.036, 0.072, 0], [0.060, 0.070, 0], [0.064, 0.045, 0], [0.054, 0.022, 0], [0.035, 0.020, 0]], 0.0052, m, { smooth: 4 })); }
  function frame(b, x, y, z, w, h, pic, wood) { b.box(x, y, z, w + 0.05, h + 0.05, 0.025, wood, { b: 0.004 }); b.sheet([x - w / 2, y + 0.025, z + 0.0135], [x + w / 2, y + 0.025, z + 0.0135], [x + w / 2, y + 0.025 + h, z + 0.0135], [x - w / 2, y + 0.025 + h, z + 0.0135], pic); }
  function wallClock(b, x, y, z, r, face, rim) { b.turn(x, y, z, [[0, 0.03], [r - 0.012, 0.03, 1], [r - 0.010, 0.040], [r, 0.036], [r, 0]], rim, { rx: Math.PI / 2, n: 32 }); b.disc(x, y, z + 0.032, r - 0.011, face); }
  /** The desk under your nose, with the pile you're working through. */
  function yours(b, wood, { edge, pen, pad, y = 0.80 } = {}) {
    b.box(0, y - 0.035, -0.42, 1.7, 0.035, 0.62, wood, { b: 0.008, k: 1.2, hit: 'desk' }); if (edge !== undefined) b.box(0, y - 0.10, -0.70, 1.62, 0.065, 0.02, edge);
    if (pad !== undefined) { b.box(-0.20, y, -0.52, 0.15, 0.016, 0.21, pad, { b: 0.002, ry: 0.16 }); b.box(-0.198, y + 0.016, -0.522, 0.15, 0.004, 0.21, pad, { b: 0.001, ry: 0.10 }); }
    if (pen !== undefined) b.tube([[0.15, y + 0.005, -0.60], [0.245, y + 0.005, -0.50]], 0.0045, pen, { n: 8 });
  }

  /* ---------- 1. the office, a little after five ---------- */

  function office(b) {
    const oak = b.mat('#B98A5A', 0.34, { kind: 'planks' }), wall = b.mat('#D9CDBB', 0.9, { kind: 'plaster' }), blue = b.mat('#7FA3A6', 0.9, { kind: 'plaster' }), haze = b.mat([0.80, 0.62, 0.50], 1, { emit: 2.0, sky: true }), ceil = b.mat('#E4E0D6', 0.95, { kind: 'ceiling' }), white = b.mat('#E8E4DA', 0.5), trim = b.mat('#F0EBDF', 0.42), dark = b.mat('#23262A', 0.42), steel = b.mat('#B9BDC0', 0.30, { kind: 'brushed', metal: 1 }), walnut = b.mat('#7A4B2C', 0.38, { kind: 'wood' }), desk = b.mat('#A96F3F', 0.33, { kind: 'wood' }), cab = b.mat('#5B7078', 0.40), leaf = b.mat('#3F7A34', 0.42, { kind: 'leaf', thin: true }), leaf2 = b.mat('#5E9440', 0.42, { kind: 'leaf', thin: true }), terra = b.mat('#C8693F', 0.7), cream = b.mat('#EFE6D2', 0.45), soil = b.mat('#2C1D13', 1), lampM = b.mat([1, 0.95, 0.86], 0.5, { emit: 5.0, nee: true }), paper = b.mat('#F2EEE4', 0.85, { kind: 'paper' }), red = b.mat('#D8452E', 0.30), water = b.mat('#8FC6DE', 0.08), coffee = b.mat('#1C0F08', 0.15), cloth = b.mat('#38464F', 0.95, { kind: 'cloth' }), blind = b.mat('#E9DFC9', 0.6, { thin: true }), mustard = b.mat('#D9A235', 0.6), glow = b.mat([1, 0.78, 0.48], 0.5, { emit: 9 });
    const view = b.pic(1200, 700, [0.95, 0.55, 0.30], (g, w, h) => { city(g, w, h, 5, [[0, '#6E86B8'], [0.28, '#D9A7A0'], [0.46, '#FFC27A'], [0.60, '#FFE3A8']], [74, 58, 84], [226, 150, 122], 0.12, 0.60); const q = g.createRadialGradient(w * 0.66, h * 0.34, 4, w * 0.66, h * 0.34, w * 0.42); q.addColorStop(0, 'rgba(255,250,225,1)'); q.addColorStop(0.07, 'rgba(255,238,185,.95)'); q.addColorStop(0.16, 'rgba(255,205,120,.45)'); q.addColorStop(1, 'rgba(255,180,90,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); }, 1, { emit: 2.6, sky: true });
    const screen = b.pic(320, 200, [0.10, 0.28, 0.36], (g, w, h) => { g.fillStyle = grad(g, h, [[0, '#0E3A4A'], [1, '#0A2030']]); g.fillRect(0, 0, w, h); fill(g, '#12516a', 0, 0, w, 20); [40, 66, 58, 96, 88, 120, 134].forEach((v, i) => fill(g, i === 6 ? '#FF9A4A' : '#3BB7C9', 28 + i * 26, h - 24 - v, 16, v)); for (let i = 0; i < 6; i++) fill(g, 'rgba(210,240,250,.55)', 228, 44 + i * 20, 70 - (i * 17) % 40, 7); }, 0.2, { emit: 1.5 });
    const poster = b.pic(260, 340, [0.55, 0.30, 0.16], (g, w, h) => { fill(g, '#F0E2C6', 0, 0, w, h); g.fillStyle = '#D8552F'; g.beginPath(); g.arc(w / 2, h * 0.40, w * 0.30, 0, TAU); g.fill(); g.fillStyle = '#F0E2C6'; g.beginPath(); g.moveTo(w * 0.30, h * 0.52); g.lineTo(w * 0.36, h * 0.26); g.lineTo(w * 0.64, h * 0.26); g.lineTo(w * 0.70, h * 0.52); g.fill(); fill(g, '#24424C', 0, h * 0.70, w, h * 0.30); text(g, 'AIM HIGHER', w / 2, h * 0.80, 34, '#F0E2C6', 800); text(g, 'a message from management', w / 2, h * 0.905, 15, '#F0E2C6', 500); }, 0.35);
    const art = b.pic(300, 220, [0.35, 0.40, 0.38], (g, w, h) => { fill(g, '#E7DCC6', 0, 0, w, h); [['#2F5D62', 0.30, 0.62, 0.30], ['#DFA13C', 0.62, 0.40, 0.20], ['#C8553D', 0.70, 0.74, 0.22]].forEach(([c, x, y, r]) => { g.fillStyle = c; g.beginPath(); g.arc(w * x, h * y, w * r * 0.7, 0, TAU); g.fill(); }); fill(g, '#1f2a2c', w * 0.1, h * 0.5, w * 0.8, 4); }, 0.35);
    const face = b.pic(200, 200, [0.8, 0.78, 0.7], (g, w) => clock(g, w), 0.25), books = b.pic(512, 150, [0.22, 0.14, 0.11], (g, w, h) => spines(g, w, h, 8, ['#A8432F', '#2F5D62', '#D9A441', '#E6DCC4', '#44506B', '#6C7C4C', '#7B3B4B']), 0.55), notes = b.pic(300, 200, [0.5, 0.34, 0.2], (g, w, h) => { fill(g, '#B98A56', 0, 0, w, h); const r = random(4); for (let i = 0; i < 900; i++) fill(g, `rgba(${r() > 0.5 ? '90,55,25' : '225,180,120'},.35)`, r() * w, r() * h, 3, 2); [['#F6E27A', 24, 24, 'CALL', 'MUM'], ['#F29BB0', 108, 34, 'FIX', 'FAN'], ['#A5D8E6', 194, 22, 'NO', 'THROWING'], ['#F4F0E4', 40, 112, '17:30', 'HOME'], ['#F6E27A', 150, 110, 'BIN DAY', 'TUES']].forEach(([c, x, y, s, t], i) => { g.save(); g.translate(x + 38, y + 34); g.rotate((i % 2 ? 1 : -1) * 0.06); fill(g, 'rgba(0,0,0,.25)', -35, -31, 76, 70); fill(g, c, -38, -34, 76, 68); text(g, s, 0, -10, 17, '#2b2b2b', 700); text(g, t, 0, 12, t.length > 6 ? 11 : 16, '#2b2b2b', 700); g.fillStyle = '#C93A2A'; g.beginPath(); g.arc(0, -28, 5, 0, TAU); g.fill(); g.restore(); }); }, 0.9);

    b.sheet([-3, 0, 1.3], [3, 0, 1.3], [3, 0, -6], [-3, 0, -6], oak, { floor: true, k: 2.1 }); b.sheet([-3, 2.75, -6], [3, 2.75, -6], [3, 2.75, 1.3], [-3, 2.75, 1.3], ceil, { k: 0.5 });
    b.sheet([-3, 0, 1.3], [-3, 0, -6], [-3, 2.75, -6], [-3, 2.75, 1.3], wall, { k: 0.8 }); b.sheet([3, 0, -6], [3, 0, 1.3], [3, 2.75, 1.3], [3, 2.75, -6], blue, { k: 0.8 }); b.sheet([3, 0, 1.3], [-3, 0, 1.3], [-3, 2.75, 1.3], [3, 2.75, 1.3], wall, { k: 0.2 });
    // the back wall, round its window
    const wx0 = -0.42, wx1 = 1.86, wy0 = 0.86, wy1 = 2.36, z = -6; for (const [x0, x1, y0, y1] of [[-3, wx0, 0, 2.75], [wx1, 3, 0, 2.75], [wx0, wx1, 0, wy0], [wx0, wx1, wy1, 2.75]]) b.sheet([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], blue, { k: 1.2 });
    b.solids.push({ lo: [-3, 0, -6.6], hi: [3, 3, -6], name: 'wall', bounce: 0.5 }, { lo: [-6, 0, -8], hi: [-3, 4, 3], name: 'wall', bounce: 0.5 }, { lo: [3, 0, -8], hi: [6, 4, 3], name: 'wall', bounce: 0.5 });
    const d = 0.16; b.sheet([wx0, wy0, z], [wx1, wy0, z], [wx1, wy0, z - d], [wx0, wy0, z - d], trim); b.sheet([wx0, wy1, z - d], [wx1, wy1, z - d], [wx1, wy1, z], [wx0, wy1, z], trim); b.sheet([wx0, wy0, z], [wx0, wy0, z - d], [wx0, wy1, z - d], [wx0, wy1, z], trim); b.sheet([wx1, wy0, z - d], [wx1, wy0, z], [wx1, wy1, z], [wx1, wy1, z - d], trim);
    for (const x of [wx0 + 0.02, (wx0 + wx1) / 2, wx1 - 0.02]) b.box(x, wy0, z - 0.10, 0.045, wy1 - wy0, 0.05, trim, { b: 0.004 }); for (const y of [wy0, wy1 - 0.045]) b.box((wx0 + wx1) / 2, y, z - 0.10, wx1 - wx0, 0.045, 0.05, trim, { b: 0.004 }); b.box((wx0 + wx1) / 2, wy0 - 0.035, z + 0.04, wx1 - wx0 + 0.16, 0.035, 0.20, trim, { b: 0.008 });
    for (let i = 0; i < 17; i++) b.box((wx0 + wx1) / 2, wy1 - 0.075 - i * 0.043, z + 0.02, wx1 - wx0 - 0.02, 0.003, 0.046, blind, { b: 0, rx: 0.45 }); b.box((wx0 + wx1) / 2, wy1 - 0.05, z + 0.02, wx1 - wx0, 0.05, 0.055, blind); for (const x of [wx0 + 0.4, wx1 - 0.4]) b.tube([[x, wy1, z + 0.045], [x, wy1 - 0.79, z + 0.045]], 0.0018, blind, { n: 4 });
    b.sheet([-2.2, -0.6, -10], [4.6, -0.6, -10], [4.6, 3.6, -10], [-2.2, 3.6, -10], view, { k: 0.03 }); b.sheet([-9, -3, -10.3], [11, -3, -10.3], [11, 9, -10.3], [-9, 9, -10.3], haze, { k: 0.01 });
    b.sun = { dir: [0.36, 0.50, -1], col: [15, 9.8, 5.6], soft: 0.022 };
    b.box(0, 0, -5.985, 6, 0.10, 0.02, trim, { b: 0.004 });
    for (const zz of [-1.6, -4.1]) { b.box(-0.1, 2.72, zz, 1.24, 0.03, 0.34, trim, { b: 0.004 }); b.sheet([-0.69, 2.718, zz - 0.14], [0.49, 2.718, zz - 0.14], [0.49, 2.718, zz + 0.14], [-0.69, 2.718, zz + 0.14], lampM); b.lamp([-0.1, 2.715, zz], [1.18, 0, 0], [0, 0, 0.28], [8.6, 8.1, 7.3]); }

    // the wall to the left of the window
    frame(b, -0.88, 1.46, -5.985, 0.40, 0.52, poster, dark); wallClock(b, -1.46, 1.98, -6, 0.17, face, dark); b.box(-1.62, 1.22, -5.985, 0.60, 0.40, 0.02, walnut, { b: 0.004, front: notes });
    // a long low cupboard under the window
    b.box(0.86, 0.06, -5.72, 1.90, 0.60, 0.46, walnut, { b: 0.006, hit: 'cupboard' }); b.box(0.86, 0, -5.74, 1.84, 0.06, 0.40, dark); for (let i = 0; i < 3; i++) { b.box(0.26 + i * 0.60, 0.10, -5.485, 0.57, 0.52, 0.016, walnut, { b: 0.004 }); b.box(0.26 + i * 0.60, 0.555, -5.47, 0.14, 0.012, 0.016, steel, { b: 0.003 }); }
    b.box(0.32, 0.66, -5.72, 0.46, 0.19, 0.17, dark, { front: books }); b.ball(0.64, 0.73, -5.68, 0.07, red); b.turn(1.02, 0.66, -5.70, [[0, 0], [0.05, 0, 1], [0.065, 0.10], [0.03, 0.19], [0.026, 0.24], [0.034, 0.26, 1], [0.028, 0.26]], cream); plant(b, 1.50, 0.66, -5.70, 0.62, 9, terra, leaf2, soil, { n: 16, long: 0.8, wide: 0.07 });
    // the desk opposite, where Dale sits
    b.box(-1.14, 0.715, -4.45, 1.20, 0.032, 0.62, desk, { b: 0.007, hit: 'desk' }); b.box(-1.14, 0.30, -4.68, 1.10, 0.41, 0.018, desk); for (const x of [-1.70, -0.58]) b.box(x, 0, -4.45, 0.045, 0.715, 0.56, dark, { hit: 'desk' });
    b.box(-1.43, 0.747, -4.50, 0.20, 0.014, 0.15, dark); b.box(-1.43, 0.76, -4.545, 0.045, 0.12, 0.025, dark); b.put(-1.43, 0.84, -4.50, 0.32, () => { b.box(0, 0, 0, 0.44, 0.275, 0.022, dark, { b: 0.006, hit: 'screen' }); b.sheet([-0.208, 0.016, 0.0118], [0.208, 0.016, 0.0118], [0.208, 0.262, 0.0118], [-0.208, 0.262, 0.0118], screen); });
    b.box(-0.80, 0.747, -4.40, 0.21, 0.03, 0.29, paper, { b: 0.002, ry: 0.2 }); b.box(-0.80, 0.777, -4.40, 0.20, 0.022, 0.28, cab, { b: 0.003, ry: 0.32 }); mug(b, -1.04, 0.747, -4.30, red, 0.5, coffee);
    b.turn(-0.66, 0.747, -4.62, [[0, 0.018], [0.065, 0.016], [0.07, 0]], mustard); b.tube([[-0.66, 0.76, -4.62], [-0.66, 1.02, -4.64], [-0.74, 1.12, -4.58]], 0.007, mustard, { smooth: 5 }); b.turn(-0.775, 1.10, -4.55, [[0.025, 0.055], [0.034, 0.05], [0.085, -0.03, 1], [0.080, -0.03]], mustard, { rx: 0.35, rz: -0.25 }); b.ball(-0.785, 1.085, -4.535, 0.026, glow); b.lamp([-0.79, 1.055, -4.53], [0.05, 0, 0], [0, 0, 0.05], [60, 40, 20]);
    // right: a cabinet, the water, something green
    b.box(1.42, 0, -4.10, 0.44, 1.06, 0.56, cab, { b: 0.008, hit: 'cabinet', bounce: 0.5 }); for (let i = 0; i < 3; i++) { b.box(1.42, 0.05 + i * 0.335, -3.815, 0.40, 0.315, 0.016, cab, { b: 0.005 }); b.box(1.42, 0.24 + i * 0.335, -3.80, 0.12, 0.016, 0.022, steel, { b: 0.004 }); b.box(1.42, 0.285 + i * 0.335, -3.805, 0.07, 0.032, 0.006, paper, { b: 0.001 }); }
    plant(b, 1.36, 1.06, -4.10, 0.5, 3, cream, leaf, soil, { n: 18, long: 0.75, wide: 0.075, lift: 0.75 }); b.box(1.55, 1.06, -3.98, 0.16, 0.05, 0.22, paper, { b: 0.002, ry: -0.2 });
    b.box(2.25, 0, -5.55, 0.32, 0.98, 0.32, white, { b: 0.02, hit: 'cooler' }); b.turn(2.25, 0.98, -5.55, [[0.06, 0], [0.135, 0.07], [0.135, 0.33], [0.11, 0.38], [0, 0.385]], water);
    // for wider screens
    b.box(-2.78, 0, -3.6, 0.36, 1.95, 1.7, walnut, { b: 0.006, hit: 'shelf' }); for (let i = 0; i < 4; i++) { b.box(-2.592, 0.30 + i * 0.42, -3.6, 0.02, 0.33, 1.60, dark, { b: 0.002 }); b.put(-2.60, 0.30 + i * 0.42, -3.6 + (i % 2 ? 0.2 : -0.15), Math.PI / 2, () => b.box(0, 0, 0, 1.1, 0.27, 0.06, dark, { front: books })); }
    frame(b, 2.42, 1.35, -5.985, 0.62, 0.45, art, dark); b.box(2.55, 0.715, -2.6, 0.8, 0.032, 1.5, desk, { hit: 'desk' }); b.box(2.2, 0, -1.9, 0.04, 0.715, 0.05, dark); b.box(2.2, 0, -3.3, 0.04, 0.715, 0.05, dark);
    // Dale's chair
    b.box(-1.02, 0.42, -5.26, 0.46, 0.07, 0.44, cloth, { b: 0.03 }); b.box(-1.02, 0.52, -5.50, 0.44, 0.50, 0.06, cloth, { b: 0.03 }); b.tube([[-1.02, 0.42, -5.26], [-1.02, 0.09, -5.26]], 0.025, dark); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; b.tube([[-1.02, 0.10, -5.26], [-1.02 + Math.cos(a) * 0.28, 0.05, -5.26 + Math.sin(a) * 0.28]], 0.016, dark); }
    yours(b, desk, { edge: dark, pen: red, pad: paper });
  }

  /* ---------- 2. the classroom, mid-morning ---------- */

  function classroom(b) {
    const lino = b.mat('#D9CFB4', 0.22, { kind: 'tiles' }), wall = b.mat('#EBDDB8', 0.9, { kind: 'plaster' }), low = b.mat('#5F8F86', 0.55, { kind: 'plaster' }), ceil = b.mat('#EEEBE0', 0.95, { kind: 'ceiling' }), trim = b.mat('#F2ECDD', 0.45), birch = b.mat('#D9A765', 0.34, { kind: 'wood' }), oak = b.mat('#9A6233', 0.36, { kind: 'wood' }), steel = b.mat('#8E9AA0', 0.32, { kind: 'brushed', metal: 1 }), red = b.mat('#D34A34', 0.38), blue = b.mat('#3C78A8', 0.38), yellow = b.mat('#EDB83A', 0.4), green = b.mat('#4F9A5B', 0.4), leaf = b.mat('#4E8C3A', 0.42, { kind: 'leaf', thin: true }), terra = b.mat('#C8693F', 0.7), soil = b.mat('#2C1D13', 1), lampM = b.mat([1, 0.98, 0.92], 0.5, { emit: 3.6, nee: true }), paper = b.mat('#F4F0E6', 0.85, { kind: 'paper' }), dark = b.mat('#2A2622', 0.5), coffee = b.mat('#1C0F08', 0.15), brass = b.mat('#D9A648', 0.26, { metal: 1 });
    const sky = b.pic(700, 420, [0.55, 0.80, 0.95], (g, w, h) => { g.fillStyle = grad(g, h, [[0, '#6DB4E8'], [0.6, '#C6E6F5'], [1, '#E8F5EE']]); g.fillRect(0, 0, w, h); const r = random(3); for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${0.10 + r() * 0.16})`; g.beginPath(); g.ellipse(w * (0.2 + (i % 3) * 0.3 + r() * 0.12), h * (0.22 + (i % 2) * 0.14 + r() * 0.05), 30 + r() * 60, 14 + r() * 18, 0, 0, TAU); g.fill(); } for (let i = 0; i < 260; i++) { g.fillStyle = ['#3F7F3B', '#56974A', '#2F6B35', '#7DB45A'][r() * 4 | 0]; g.beginPath(); g.arc(r() * w, h * (0.80 + r() * 0.24), 14 + r() * 26, 0, TAU); g.fill(); } }, 1, { emit: 3.4, sky: true });
    const board = b.pic(1100, 460, [0.035, 0.085, 0.06], (g, w, h) => {
      fill(g, '#234A3C', 0, 0, w, h); const r = random(12); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(230,240,230,${r() * 0.035})`; g.beginPath(); g.ellipse(r() * w, r() * h, 60 + r() * 140, 20 + r() * 40, r() * 3, 0, TAU); g.fill(); }
      const chalk = (f, c = '#EEF3EA', t = 5) => { g.strokeStyle = c; g.lineWidth = t; g.lineCap = g.lineJoin = 'round'; for (let k = 0; k < 2; k++) { g.globalAlpha = 0.62; g.save(); g.translate(k * 1.4, k); g.beginPath(); f(); g.stroke(); g.restore(); } g.globalAlpha = 1; }, H = '"Chalkboard SE", "Segoe Print", "Comic Sans MS", cursive';
      text(g, 'Physics: how to throw paper', w * 0.5, 52, 44, '#F4F6EC', 600, 'center', H); chalk(() => { g.moveTo(w * 0.2, 84); g.lineTo(w * 0.8, 82); }, '#F4D77A', 4);
      chalk(() => { g.moveTo(120, 380); g.quadraticCurveTo(430, 40, 720, 330); }, '#F4D77A', 6); chalk(() => { g.arc(112, 386, 20, 0, TAU); }); chalk(() => { g.moveTo(676, 338); g.lineTo(694, 422); g.lineTo(752, 422); g.lineTo(770, 338); g.ellipse(723, 338, 47, 11, 0, 0, TAU); }, '#F2A48A', 6); chalk(() => { g.moveTo(80, 426); g.lineTo(820, 426); });
      chalk(() => { for (let i = 0; i < 3; i++) { g.moveTo(330, 210 + i * 26); g.lineTo(440 + i * 12, 210 + i * 26); g.lineTo(424 + i * 12, 200 + i * 26); g.moveTo(440 + i * 12, 210 + i * 26); g.lineTo(424 + i * 12, 220 + i * 26); } }, '#9CD4E8', 4); text(g, 'wind', 370, 178, 26, '#9CD4E8', 600, 'center', H);
      text(g, 'x = ½ a t²', 945, 180, 38, '#F4F6EC', 600, 'center', H); text(g, 'lean INTO it!', 945, 250, 32, '#F2A48A', 600, 'center', H); text(g, 'Homework: p. 47', 945, 350, 26, '#F4F6EC', 600, 'center', H);
    }, 0.75);
    const abc = b.pic(1100, 90, [0.6, 0.5, 0.35], (g, w, h) => { fill(g, '#F6EFD9', 0, 0, w, h); const p = ['#D34A34', '#3C78A8', '#4F9A5B', '#EDB83A', '#8A5AA0']; for (let i = 0; i < 13; i++) { fill(g, p[i % 5], i * w / 13 + 5, 8, w / 13 - 10, h - 16); text(g, String.fromCharCode(65 + i) + String.fromCharCode(97 + i), (i + 0.5) * w / 13, h / 2 + 2, 44, '#FFF9EA', 700); } }, 0.6);
    const face = b.pic(200, 200, [0.8, 0.78, 0.7], (g, w) => clock(g, w), 0.25), map = b.pic(420, 280, [0.3, 0.5, 0.55], (g, w, h) => { fill(g, '#8CC4D2', 0, 0, w, h); const r = random(21); [['#D9A648', 90, 90, 60], ['#7FAE5A', 120, 190, 42], ['#C97B54', 220, 80, 48], ['#D9C060', 235, 160, 52], ['#8FB765', 310, 95, 74], ['#C97B54', 350, 205, 34]].forEach(([c, x, y, q]) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= 22; i++) { const a = i / 22 * TAU, k = q * (0.72 + r() * 0.42); g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k * 0.72); } g.fill(); }); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1.5; for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(i * w / 8, 0); g.lineTo(i * w / 8, h); g.moveTo(0, i * h / 8); g.lineTo(w, i * h / 8); g.stroke(); } }, 0.6), kids = b.pic(500, 200, [0.6, 0.5, 0.4], (g, w, h) => { fill(g, '#B98A56', 0, 0, w, h); const r = random(33), p = ['#F6D55C', '#F29B82', '#9CD4E8', '#B7D98B', '#FFF6E4']; for (let i = 0; i < 6; i++) { g.save(); g.translate(48 + i * 80, h / 2 + (r() - 0.5) * 40); g.rotate((r() - 0.5) * 0.2); fill(g, p[i % 5], -34, -44, 68, 88); g.strokeStyle = '#333'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); if (i % 3 === 0) { g.arc(0, -10, 17, 0, TAU); g.moveTo(-8, -6); g.quadraticCurveTo(0, 2, 8, -6); g.moveTo(-6, -15); g.lineTo(-6, -14); g.moveTo(6, -15); g.lineTo(6, -14); } else if (i % 3 === 1) { g.moveTo(-20, 20); g.lineTo(-20, -8); g.lineTo(0, -26); g.lineTo(20, -8); g.lineTo(20, 20); g.closePath(); } else { g.moveTo(0, 26); g.lineTo(0, 0); g.arc(0, -10, 12, Math.PI / 2, TAU + Math.PI / 2); } g.stroke(); g.restore(); } }, 0.85), books = b.pic(512, 150, [0.3, 0.2, 0.14], (g, w, h) => spines(g, w, h, 17, ['#D34A34', '#3C78A8', '#EDB83A', '#4F9A5B', '#E6DCC4', '#8A5AA0']), 0.55), globe = b.pic(256, 128, [0.2, 0.4, 0.5], (g, w, h) => { fill(g, '#3F8FB8', 0, 0, w, h); const r = random(41); for (let i = 0; i < 11; i++) { g.fillStyle = ['#7FAE5A', '#D9C060', '#C99A54'][i % 3]; g.beginPath(); const x = r() * w, y = h * (0.2 + r() * 0.6), q = 10 + r() * 22; for (let j = 0; j < 14; j++) { const a = j / 14 * TAU, k = q * (0.6 + r() * 0.6); g.lineTo(x + Math.cos(a) * k * 1.3, y + Math.sin(a) * k); } g.fill(); } }, 0.2);

    b.sheet([-3.2, 0, 1.3], [3.2, 0, 1.3], [3.2, 0, -6], [-3.2, 0, -6], lino, { floor: true, k: 2.1 }); b.sheet([-3.2, 2.9, -6], [3.2, 2.9, -6], [3.2, 2.9, 1.3], [-3.2, 2.9, 1.3], ceil, { k: 0.5 });
    b.sheet([-3.2, 0, -6], [3.2, 0, -6], [3.2, 0.9, -6], [-3.2, 0.9, -6], low, { k: 1.2 }); b.sheet([-3.2, 0.9, -6], [3.2, 0.9, -6], [3.2, 2.9, -6], [-3.2, 2.9, -6], wall, { k: 1.2 }); b.box(0, 0.88, -5.99, 6.4, 0.05, 0.03, trim); b.box(0, 0, -5.985, 6.4, 0.10, 0.03, oak);
    b.solids.push({ lo: [-3.2, 0, -6.6], hi: [3.2, 3, -6], name: 'wall', bounce: 0.5 }, { lo: [-6.2, 0, -8], hi: [-3.2, 4, 3], name: 'wall', bounce: 0.5 }, { lo: [3.2, 0, -8], hi: [6.2, 4, 3], name: 'wall', bounce: 0.5 });
    b.sheet([3.2, 0, -6], [3.2, 0, 1.3], [3.2, 2.9, 1.3], [3.2, 2.9, -6], wall, { k: 0.8 }); b.sheet([3.2, 0, 1.3], [-3.2, 0, 1.3], [-3.2, 2.9, 1.3], [3.2, 2.9, 1.3], wall, { k: 0.2 });
    // three tall windows along the left
    const X = -3.2, WZ = [[-5.55, -4.15], [-3.75, -2.35], [-1.95, -0.55]]; let zp = -6; for (const [a, c] of [...WZ, [1.3, 1.3]]) { b.sheet([X, 0, a], [X, 0, zp], [X, 2.9, zp], [X, 2.9, a], wall, { k: 0.7 }); zp = c; }
    for (const [a, c] of WZ) { b.sheet([X, 0, c], [X, 0, a], [X, 0.85, a], [X, 0.85, c], low, { k: 0.7 }); b.sheet([X, 2.6, c], [X, 2.6, a], [X, 2.9, a], [X, 2.9, c], wall, { k: 0.4 }); b.box(X + 0.03, 0.82, (a + c) / 2, 0.20, 0.035, c - a + 0.1, trim); for (const z of [a + 0.02, (a + c) / 2, c - 0.02]) b.box(X - 0.06, 0.85, z, 0.05, 1.75, 0.05, trim, { b: 0.003 }); for (const y of [0.85, 1.72, 2.56]) b.box(X - 0.06, y, (a + c) / 2, 0.05, 0.045, c - a, trim, { b: 0.003 }); }
    b.sheet([-8, -1.4, 5], [-8, -1.4, -12], [-8, 6, -12], [-8, 6, 5], sky, { k: 0.02 }); b.sun = { dir: [-1, 0.86, -0.32], col: [13, 11.4, 8.6], soft: 0.02 };
    for (const z of [-1.4, -4.0]) { b.box(0, 2.84, z, 1.3, 0.05, 0.30, trim, { b: 0.01 }); b.sheet([-0.61, 2.838, z - 0.12], [0.61, 2.838, z - 0.12], [0.61, 2.838, z + 0.12], [-0.61, 2.838, z + 0.12], lampM); b.lamp([0, 2.835, z], [1.22, 0, 0], [0, 0, 0.24], [3.6, 3.5, 3.2]); }
    // the board
    b.box(0.0, 1.02, -5.98, 2.62, 1.14, 0.04, oak, { b: 0.008 }); b.sheet([-1.26, 1.07, -5.958], [1.26, 1.07, -5.958], [1.26, 2.11, -5.958], [-1.26, 2.11, -5.958], board, { k: 1.3 }); b.box(0, 1.00, -5.92, 2.5, 0.02, 0.09, oak); b.box(-0.3, 1.02, -5.92, 0.13, 0.04, 0.05, dark); for (let i = 0; i < 4; i++) b.tube([[0.1 + i * 0.09, 1.026, -5.91], [0.16 + i * 0.09, 1.026, -5.915]], 0.006, [paper, yellow, blue, red][i], { n: 6 });
    b.box(0, 2.24, -5.99, 2.62, 0.21, 0.01, trim, { b: 0.001, front: abc }); wallClock(b, 0, 2.66, -6, 0.15, face, oak); b.box(2.2, 1.35, -5.985, 0.98, 0.66, 0.015, oak, { b: 0.003, front: map }); b.box(-2.2, 1.35, -5.985, 0.98, 0.42, 0.015, oak, { b: 0.003, front: kids });
    // the teacher's desk
    b.box(-0.98, 0.72, -4.72, 1.24, 0.035, 0.62, birch, { b: 0.008, hit: 'desk' }); b.box(-0.98, 0.16, -4.46, 1.16, 0.56, 0.02, birch, { hit: 'desk' }); for (const x of [-1.55, -0.41]) b.box(x, 0, -4.72, 0.04, 0.72, 0.56, birch, { hit: 'desk' });
    b.turn(-0.60, 0.755, -4.66, [[0, 0.02], [0.05, 0.016], [0.06, 0]], brass); b.tube([[-0.60, 0.77, -4.66], [-0.60, 0.80, -4.66]], 0.008, brass); { const p = []; for (let i = 0; i <= 12; i++) { const a = -Math.PI / 2 + i / 12 * Math.PI; p.push([-0.60 + Math.cos(a) * 0.135, 0.925 + Math.sin(a) * 0.135, -4.66]); } b.tube(p, 0.006, brass); } b.ball(-0.60, 0.925, -4.66, 0.115, globe, { rz: -0.4, n: 32, rows: 18 });
    [[red, 0.24], [blue, 0.22], [green, 0.20]].forEach(([m, w], i) => b.box(-1.42, 0.755 + i * 0.035, -4.62, w, 0.034, 0.17, m, { b: 0.004, ry: 0.15 - i * 0.12 })); b.ball(-1.40, 0.885, -4.61, 0.036, red); b.tube([[-1.40, 0.915, -4.61], [-1.392, 0.94, -4.61]], 0.003, oak, { n: 5 });
    // pupils' desks down both sides
    const seat = (x, z, c, ry = 0) => b.put(x, 0, z, ry, () => { b.box(0, 0.66, 0, 0.60, 0.025, 0.42, birch, { b: 0.008, hit: 'desk' }); b.box(0, 0.56, 0, 0.52, 0.09, 0.34, steel, { b: 0.004 }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.tube([[sx * 0.25, 0.57, sz * 0.16], [sx * 0.27, 0, sz * 0.18]], 0.012, steel); b.box(0, 0.40, 0.42, 0.36, 0.02, 0.34, c, { b: 0.009 }); b.box(0, 0.52, 0.585, 0.36, 0.22, 0.018, c, { b: 0.008, rx: 0.12 }); for (const sx of [-1, 1]) { b.tube([[sx * 0.15, 0.72, 0.62], [sx * 0.15, 0.40, 0.56], [sx * 0.17, 0, 0.60]], 0.010, steel); b.tube([[sx * 0.15, 0.40, 0.28], [sx * 0.17, 0, 0.25]], 0.010, steel); } });
    seat(1.35, -4.35, red, 0.05); seat(1.45, -2.9, blue); seat(2.35, -4.3, yellow); seat(2.45, -2.8, green); seat(-1.55, -2.7, yellow, -0.04); seat(-2.45, -2.75, blue); seat(-2.5, -4.3, red);
    b.box(1.28, 0.685, -4.36, 0.17, 0.02, 0.23, blue, { ry: 0.25, b: 0.003 }); b.box(1.47, 0.685, -2.92, 0.16, 0.012, 0.22, paper, { ry: -0.2, b: 0.002 }); mug(b, 1.52, 0.685, -4.40, yellow, 0.4, dark); for (let i = 0; i < 4; i++) b.tube([[1.51 + (i % 2) * 0.02, 0.70, -4.40 - (i >> 1) * 0.015], [1.49 + i * 0.022, 0.855, -4.42 + (i % 2) * 0.03]], 0.0042, [red, blue, green, oak][i], { n: 6 });
    b.box(1.28, 0, -5.72, 0.86, 0.70, 0.36, birch, { b: 0.008, hit: 'shelf' }); b.box(1.28, 0.08, -5.545, 0.78, 0.26, 0.03, dark, { front: books }); b.box(1.28, 0.38, -5.545, 0.78, 0.26, 0.03, dark, { front: books }); plant(b, 1.48, 0.70, -5.70, 0.55, 5, terra, leaf, soil, { n: 16, long: 0.75, wide: 0.075 }); b.box(2.32, 0.685, -4.32, 0.20, 0.17, 0.17, yellow, { b: 0.01 }); b.ball(2.32, 0.925, -4.32, 0.07, red);
    yours(b, birch, { edge: steel, pen: yellow, pad: paper });
  }

  /* ---------- 3. the roof, after the rain ---------- */

  function rooftop(b) {
    const deck = b.mat('#3A3D44', 0.20, { kind: 'wet' }), brick = b.mat('#7A4638', 0.75, { kind: 'brick' }), conc = b.mat('#6E7178', 0.85, { kind: 'plaster' }), steel = b.mat('#8B939B', 0.34, { kind: 'brushed', metal: 1 }), dark = b.mat('#1F2228', 0.45), teal = b.mat('#2A5C66', 0.5), wood = b.mat('#8A5B38', 0.42, { kind: 'wood' }), cedar = b.mat('#7B4B2E', 0.7, { kind: 'wood' }), leaf = b.mat('#3E7240', 0.42, { kind: 'leaf', thin: true }), terra = b.mat('#B8603C', 0.7), soil = b.mat('#20160f', 1), bulb = b.mat([1, 0.62, 0.26], 0.5, { emit: 16 }), pink = b.mat([1, 0.10, 0.34], 0.4, { emit: 7 }), cyan = b.mat([0.08, 0.78, 1], 0.4, { emit: 6 }), wire = b.mat('#101114', 0.7), paper = b.mat('#F2EEE4', 0.85, { kind: 'paper' }), cloth = b.mat('#C65A3A', 0.9, { kind: 'cloth' }), amber = b.mat([1, 0.66, 0.30], 0.4, { emit: 6 }), red = b.mat([1, 0.08, 0.05], 0.4, { emit: 9 }), black = b.mat([0.004, 0.005, 0.01], 1), dusk = b.mat([0.0021, 0.0033, 0.0130], 1, { emit: 1.9, sky: true });
    const night = b.pic(2000, 760, [0.05, 0.07, 0.15], (g, w, h) => { city(g, w, h, 14, [[0, '#070B1E'], [0.32, '#15204A'], [0.56, '#4A3A78'], [0.72, '#B8587E']], [14, 16, 34], [58, 52, 100], 0.42, 0.62); const r = random(6); for (let i = 0; i < 160; i++) fill(g, `rgba(255,255,255,${r() * 0.8})`, r() * w, r() * h * 0.34, 1.6, 1.6); const m = g.createRadialGradient(w * 0.42, h * 0.16, 3, w * 0.42, h * 0.16, 130); m.addColorStop(0, 'rgba(255,248,226,1)'); m.addColorStop(0.17, 'rgba(255,246,222,1)'); m.addColorStop(0.2, 'rgba(200,205,255,.28)'); m.addColorStop(1, 'rgba(160,170,255,0)'); g.fillStyle = m; g.fillRect(0, 0, w, h); }, 1, { emit: 1.9, sky: true });
    const sign = b.pic(560, 220, [0.35, 0.05, 0.12], (g, w, h) => { fill(g, '#0D0E16', 0, 0, w, h); g.shadowBlur = 26; const neon = (s, x, y, z, c) => { g.shadowColor = c; for (let i = 0; i < 3; i++) text(g, s, x, y, z, c, 700, 'center', '"Snell Roundhand", "Segoe Script", "Brush Script MT", cursive'); text(g, s, x, y, z, '#fff6f2', 400, 'center', '"Snell Roundhand", "Segoe Script", "Brush Script MT", cursive'); }; neon('Hotel', 170, 78, 74, '#FF3E72'); neon('Wastepaper', 290, 158, 74, '#FF3E72'); g.shadowBlur = 0; }, 0.4, { emit: 3.2 });
    const doorPic = b.pic(160, 300, [0.08, 0.14, 0.15], (g, w, h) => { fill(g, '#2A5C66', 0, 0, w, h); g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 4; g.strokeRect(16, 16, w - 32, h * 0.4); g.strokeRect(16, h * 0.52, w - 32, h * 0.42); fill(g, '#E9C25A', 40, 60, 80, 34); text(g, 'ROOF', 80, 78, 24, '#222', 800); fill(g, '#c9ced2', w - 34, h * 0.5, 16, 26); }, 0.5);

    b.sheet([-4.5, 0, 1.3], [4.5, 0, 1.3], [4.5, 0, -6], [-4.5, 0, -6], deck, { floor: true, k: 1.5 }); b.sheet([-9, -1.9, -13], [9, -1.9, -13], [9, 4.94, -13], [-9, 4.94, -13], night, { k: 0.03 }); b.sheet([-15, -3.2, -13.2], [15, -3.2, -13.2], [15, 12, -13.2], [-15, 12, -13.2], dusk, { k: 0.01 }); b.sheet([-14, -3.2, 1.3], [-14, -3.2, -13], [-14, 8, -13], [-14, 8, 1.3], black, { k: 0.01 }); b.sheet([14, -3.2, -13], [14, -3.2, 1.3], [14, 8, 1.3], [14, 8, -13], black, { k: 0.01 });
    b.amb = [0.10, 0.13, 0.27];
    // the parapet and its coping
    b.box(0, 0, -6.05, 9, 0.86, 0.22, brick, { b: 0.004, hit: 'wall', bounce: 0.5 }); b.box(0, 0.86, -6.05, 9, 0.07, 0.30, conc, { b: 0.01 }); b.solids.push({ lo: [-4.5, 0, -7], hi: [4.5, 0.93, -5.94], name: 'wall', bounce: 0.5 }, { lo: [-9, -1, -9], hi: [9, 9, -8.6], name: 'sky', bounce: 0 }, { lo: [-7.4, 0, -8], hi: [-4.4, 4, 3], name: 'sky', bounce: 0 }, { lo: [4.4, 0, -8], hi: [7.4, 4, 3], name: 'sky', bounce: 0 });
    // the sign, on its legs
    b.box(0.62, 1.42, -5.72, 1.66, 0.68, 0.10, dark, { b: 0.012, front: sign, hit: 'sign' }); for (const x of [0.02, 1.22]) { b.box(x, 0, -5.78, 0.05, 1.42, 0.05, steel, { b: 0.004 }); b.tube([[x, 1.2, -5.8], [x, 0.0, -5.3]], 0.014, steel); } { const x0 = -0.20, x1 = 1.44, y0 = 1.44, y1 = 2.08; b.tube([[x0, y0, -5.655], [x1, y0, -5.655], [x1, y1, -5.655], [x0, y1, -5.655], [x0, y0, -5.655]], 0.011, cyan, { n: 8 }); }
    b.lamp([0.62, 1.76, -5.64], [1.6, 0, 0], [0, 0.6, 0], [15, 3.0, 7.0]);
    // stairs down
    b.box(-1.62, 0, -5.05, 1.50, 2.28, 1.35, brick, { b: 0.004, hit: 'hut', bounce: 0.5 }); b.box(-1.62, 2.28, -5.05, 1.66, 0.07, 1.50, conc, { b: 0.01 }); b.box(-1.30, 0, -4.375, 0.74, 1.72, 0.03, dark, { b: 0.004 }); b.sheet([-1.62, 0.02, -4.356], [-0.98, 0.02, -4.356], [-0.98, 1.66, -4.356], [-1.62, 1.66, -4.356], doorPic); b.box(-1.30, 1.84, -4.30, 0.12, 0.10, 0.10, steel); b.ball(-1.30, 1.83, -4.27, 0.045, amber); b.lamp([-1.30, 1.79, -4.24], [0.08, 0, 0], [0, 0, 0.08], [70, 42, 17]);
    // a water tower
    for (const [x, z] of [[1.9, -4.75], [2.9, -4.75], [1.9, -5.6], [2.9, -5.6]]) b.box(x, 0, z, 0.07, 1.25, 0.07, steel, { b: 0.004 }); b.box(2.4, 1.25, -5.18, 1.25, 0.08, 1.1, cedar); b.turn(2.4, 1.33, -5.18, [[0.55, 0], [0.58, 1.05, 1], [0.64, 1.05], [0.02, 1.48]], cedar, { n: 32 }); for (const y of [1.5, 1.85, 2.2]) b.ring(2.4, y, -5.18, 0.575, 0.012, steel, { flat: true }); b.ball(2.4, 2.86, -5.18, 0.035, red);
    // plant and machinery
    b.box(1.34, 0, -4.20, 0.66, 0.60, 0.56, steel, { b: 0.012, hit: 'vent', bounce: 0.55 }); for (let i = 0; i < 9; i++) b.box(1.34, 0.08 + i * 0.05, -3.912, 0.56, 0.028, 0.012, dark, { b: 0.002, rx: 0.4 }); b.tube([[1.02, 0.3, -4.2], [0.90, 0.3, -4.25], [0.88, 0.1, -4.6], [0.88, 0.05, -5.9]], 0.03, steel, { smooth: 5 });
    plant(b, -0.62, 0, -5.45, 0.75, 7, terra, leaf, soil, { n: 16, long: 0.8 }); b.box(-0.52, 0.0, -4.85, 0.36, 0.30, 0.36, wood, { b: 0.006, hit: 'crate' }); for (const y of [0.05, 0.19]) b.box(-0.52, y, -4.665, 0.38, 0.05, 0.012, cedar, { b: 0.003 });
    b.put(-2.9, 0, -2.9, 0.7, () => { b.box(0, 0.30, 0, 0.62, 0.05, 0.62, cloth, { b: 0.02 }); b.box(0, 0.35, -0.30, 0.62, 0.52, 0.05, cloth, { b: 0.02, rx: -0.25 }); for (const x of [-0.3, 0.3]) { b.tube([[x, 0.52, 0.3], [x, 0.52, -0.3]], 0.018, wood); b.tube([[x, 0.52, 0.28], [x, 0, 0.3]], 0.016, wood); b.tube([[x, 0.52, -0.25], [x, 0, -0.32]], 0.016, wood); } });
    // bulbs on a wire
    const hang = (a, c, n, sag) => { const p = []; for (let i = 0; i <= n; i++) { const t = i / n; p.push([lerp(a[0], c[0], t), lerp(a[1], c[1], t) - sag * 4 * t * (1 - t), lerp(a[2], c[2], t)]); } b.tube(p, 0.005, wire, { n: 5, k: 0.5 }); for (let i = 1; i < n; i++) { const [x, y, z] = p[i]; b.turn(x, y - 0.045, z, [[0.014, 0], [0.014, 0.045]], wire, { n: 8 }); b.ball(x, y - 0.075, z, 0.032, bulb, { n: 12, rows: 8, sy: 1.15 }); b.lamp([x, y - 0.11, z], [0.05, 0, 0], [0, 0, 0.05], [30, 17, 7]); } };
    hang([-1.0, 2.34, -4.5], [2.4, 2.5, -4.65], 9, 0.24); hang([-1.6, 2.36, -4.4], [-1.9, 2.5, 1.0], 9, 0.26); hang([2.4, 2.5, -4.6], [1.7, 2.5, 1.0], 9, 0.26); for (const x of [-1.9, 1.7]) b.box(x, 0, 1.0, 0.05, 2.5, 0.05, dark);
    b.box(0, 0, 1.28, 9, 2.6, 0.05, brick, { k: 0.2 });
    yours(b, wood, { edge: dark, pen: cloth, pad: paper });
  }

  /* ---------- 4. the last train ---------- */

  function train(b) {
    const floor = b.mat('#4C5560', 0.20, { kind: 'tiles', scale: 0 }), cream = b.mat('#E9E2D0', 0.34), panel = b.mat('#DAD6CB', 0.40), seatM = b.mat('#C2452F', 0.9, { kind: 'cloth' }), seat2 = b.mat('#1F6A73', 0.9, { kind: 'cloth' }), steel = b.mat('#C9CED2', 0.46, { metal: 1 }), brushed = b.mat('#A9B0B5', 0.30, { kind: 'brushed', metal: 1 }), dark = b.mat('#1D2126', 0.4), yellow = b.mat('#EDB52E', 0.35), lampM = b.mat([1, 0.96, 0.88], 0.5, { emit: 5, nee: true }), out = b.mat([0.05, 0.07, 0.14], 1, { kind: 'passing', emit: 1.5, sky: true }), glass = b.mat([0.02, 0.03, 0.04], 0.05), paper = b.mat('#F2EEE4', 0.85, { kind: 'paper' }), wood = b.mat('#A9743F', 0.35, { kind: 'wood' }), bag = b.mat('#3F5C3A', 0.85, { kind: 'cloth' }), leather = b.mat('#6E3D22', 0.5);
    const map = b.pic(900, 110, [0.7, 0.68, 0.62], (g, w, h) => { fill(g, '#F6F2E6', 0, 0, w, h); const stops = ['Mill Lane', 'Foundry', 'Paper Quay', 'St Bin’s', 'Old Market', 'Crumple Hill', 'Terminus']; g.lineCap = 'round'; g.strokeStyle = '#C2452F'; g.lineWidth = 11; g.beginPath(); g.moveTo(60, 72); g.lineTo(w - 60, 72); g.stroke(); stops.forEach((s, i) => { const x = 60 + i * (w - 120) / 6; g.fillStyle = '#fff'; g.strokeStyle = '#222'; g.lineWidth = 4; g.beginPath(); g.arc(x, 72, 9, 0, TAU); g.fill(); g.stroke(); text(g, s, x, 34, 20, '#222', 600); }); }, 0.3);
    const ad = (seed, bg, fg, a, c) => b.pic(230, 150, hex(bg), (g, w, h) => { fill(g, bg, 0, 0, w, h); const r = random(seed); g.fillStyle = fg; g.globalAlpha = 0.25; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(r() * w, r() * h, 20 + r() * 40, 0, TAU); g.fill(); } g.globalAlpha = 1; text(g, a, w / 2, h * 0.42, 34, fg, 800); text(g, c, w / 2, h * 0.70, 16, fg, 500); }, 0.35);
    const ads = [ad(1, '#1F6A73', '#F6E7C4', 'BIN THERE', 'the film. now showing.'), ad(2, '#EDB52E', '#2A2016', 'LOST: CAT', 'answers to “no”'), ad(3, '#C2452F', '#FFF1DC', 'FOLD & CO.', 'fine stationery'), ad(4, '#E6DCC4', '#1D3A44', 'MIND THE FAN', 'it bites')];
    const doorSign = b.pic(200, 60, [0.05, 0.12, 0.08], (g, w, h) => { fill(g, '#0b1512', 0, 0, w, h); text(g, 'CAR 4', w / 2, h / 2 + 2, 38, '#FFB23E', 700, 'center', 'Menlo, Consolas, monospace'); }, 0.3, { emit: 2.2 });

    const W = 1.42, H = 2.28, Z = -6; b.sheet([-W, 0, 1.3], [W, 0, 1.3], [W, 0, Z], [-W, 0, Z], floor, { floor: true, k: 1.9 });
    // the shell: straight to the shoulder, then curving over
    for (const s of [-1, 1]) {
      const wall = (y0, y1, z0, z1, m, k) => s < 0 ? b.sheet([-W, y0, z0], [-W, y0, z1], [-W, y1, z1], [-W, y1, z0], m, { k }) : b.sheet([W, y0, z1], [W, y0, z0], [W, y1, z0], [W, y1, z1], m, { k });
      wall(0, 0.98, 1.3, Z, panel, 0.9); wall(1.62, 1.84, 1.3, Z, cream, 0.9); const WZ = [[-5.45, -4.05], [-3.65, -2.25], [-1.85, -0.45]]; let p = Z; for (const [a, c] of [...WZ, [1.3, 1.3]]) { wall(0.98, 1.62, a, p, cream, 0.9); p = c; }
      for (const [a, c] of WZ) { const x = s * (W + 0.02), mid = (a + c) / 2; b.box(x, 0.955, mid, 0.09, 0.03, c - a + 0.08, brushed, { b: 0.008 }); b.box(x, 1.615, mid, 0.09, 0.03, c - a + 0.08, brushed, { b: 0.008 }); for (const z of [a, c]) b.box(x, 0.97, z, 0.09, 0.66, 0.035, brushed, { b: 0.008 }); b.box(x, 1.43, mid, 0.05, 0.018, c - a, brushed, { b: 0.004 }); }
      const n = 7, P = (i) => { const a = i / n * Math.PI / 2; return [s * (W - 0.44 + 0.44 * Math.cos(a)), 1.84 + 0.44 * Math.sin(a)]; };
      for (let i = 0; i < n; i++) { const [x0, y0] = P(i), [x1, y1] = P(i + 1); if (s < 0) b.sheet([x0, y0, 1.3], [x0, y0, Z], [x1, y1, Z], [x1, y1, 1.3], cream, { k: 0.6 }); else b.sheet([x0, y0, Z], [x0, y0, 1.3], [x1, y1, 1.3], [x1, y1, Z], cream, { k: 0.6 }); }
      for (let i = 0; i < 4; i++) b.put(s * (W - 0.055), 1.90, -1.15 - i * 1.25, s * -Math.PI / 2, () => b.box(0, 0, 0, 0.46, 0.28, 0.012, brushed, { b: 0.003, front: ads[(i + (s > 0 ? 2 : 0)) % 4] }), 0, 0);
      const X = s * (W + 0.5); if (s < 0) b.sheet([X, 0.2, 1.3], [X, 0.2, Z - 0.5], [X, 2.4, Z - 0.5], [X, 2.4, 1.3], out, { k: 0.05 }); else b.sheet([X, 0.2, Z - 0.5], [X, 0.2, 1.3], [X, 2.4, 1.3], [X, 2.4, Z - 0.5], out, { k: 0.05 });
      // benches
      for (const [z, L] of [[-4.75, 1.45], [-2.95, 1.45], [-1.0, 1.7]]) { const m = z === -2.95 ? seat2 : seatM; b.box(s * (W - 0.23), 0.36, z, 0.46, 0.09, L, m, { b: 0.03, hit: 'seat', bounce: 0.25 }); b.box(s * (W - 0.05), 0.45, z, 0.10, 0.44, L, m, { b: 0.035, rz: s * -0.06, hit: 'seat', bounce: 0.25 }); b.box(s * (W - 0.19), 0, z, 0.34, 0.36, L - 0.06, brushed, { b: 0.006 }); for (const e of [-1, 1]) { b.box(s * (W - 0.23), 0.28, z + e * (L / 2 + 0.02), 0.48, 0.66, 0.02, panel, { b: 0.008, hit: 'seat' }); b.tube([[s * (W - 0.46), 0.30, z + e * (L / 2 + 0.02)], [s * (W - 0.46), 1.84, z + e * (L / 2 + 0.02)], [s * (W - 0.42), 2.10, z + e * (L / 2 + 0.02)]], 0.016, steel, { n: 12 }); } }
      b.tube([[s * (W - 0.42), 2.10, 1.2], [s * (W - 0.42), 2.10, -5.75]], 0.016, steel, { n: 12 });
    }
    b.sheet([-W + 0.44, H, Z], [W - 0.44, H, Z], [W - 0.44, H, 1.3], [-W + 0.44, H, 1.3], cream, { k: 0.6 });
    for (const s of [-1, 1]) { b.box(s * 0.52, H - 0.045, -2.4, 0.22, 0.045, 6.6, brushed, { b: 0.01 }); b.sheet([s * 0.52 - 0.085, H - 0.047, -5.6], [s * 0.52 + 0.085, H - 0.047, -5.6], [s * 0.52 + 0.085, H - 0.047, 0.8], [s * 0.52 - 0.085, H - 0.047, 0.8], lampM); b.lamp([s * 0.52, H - 0.05, -2.4], [0.17, 0, 0], [0, 0, 6.4], [4.6, 4.35, 3.9]); }
    b.box(0, H - 0.03, -2.4, 0.5, 0.03, 6.6, panel, { b: 0.006 });
    // the end of the car
    b.sheet([-W, 0, Z], [-0.44, 0, Z], [-0.44, H, Z], [-W, H, Z], cream, { k: 1.2 }); b.sheet([0.44, 0, Z], [W, 0, Z], [W, H, Z], [0.44, H, Z], cream, { k: 1.2 }); b.sheet([-0.44, 1.92, Z], [0.44, 1.92, Z], [0.44, H, Z], [-0.44, H, Z], cream, { k: 1.2 });
    b.solids.push({ lo: [-W, 0, Z - 0.6], hi: [W, H, Z], name: 'door', bounce: 0.5 }, { lo: [-W - 0.6, 0, Z], hi: [-W, H, 1.3], name: 'wall', bounce: 0.5 }, { lo: [W, 0, Z], hi: [W + 0.6, H, 1.3], name: 'wall', bounce: 0.5 }, { lo: [-W, H, Z], hi: [W, H + 0.6, 1.3], name: 'ceiling', bounce: 0.4 });
    b.box(0, 0.02, Z - 0.03, 0.88, 1.90, 0.04, brushed, { b: 0.01 }); for (const s of [-1, 1]) { b.box(s * 0.22, 0.95, Z - 0.012, 0.30, 0.74, 0.012, dark, { b: 0.02 }); b.box(s * 0.22, 0.97, Z - 0.002, 0.27, 0.70, 0.006, glass, { b: 0.003 }); b.box(s * 0.045, 0.82, Z + 0.0, 0.02, 0.26, 0.025, steel, { b: 0.006 }); } b.box(0, 0.02, Z - 0.008, 0.012, 1.88, 0.014, dark, { b: 0 }); b.box(0, 0.10, Z - 0.004, 0.84, 0.10, 0.006, yellow, { b: 0.001 });
    b.box(0, 2.00, Z + 0.02, 0.44, 0.13, 0.05, dark, { b: 0.008, front: doorSign }); b.box(-0.93, 1.62, Z + 0.01, 0.80, 0.098, 0.012, brushed, { b: 0.002, front: map }); b.box(0.93, 1.40, Z + 0.01, 0.44, 0.29, 0.012, brushed, { b: 0.003, front: ads[0] }); b.box(0.78, 0.30, Z + 0.06, 0.15, 0.44, 0.13, yellow, { b: 0.015 }); b.box(-0.78, 0.0, Z + 0.10, 0.30, 0.42, 0.20, bag, { b: 0.05, ry: 0.2 });
    b.sheet([W, 0, 1.3], [-W, 0, 1.3], [-W, H, 1.3], [W, H, 1.3], panel, { k: 0.2 });
    b.box(-1.18, 0.45, -4.55, 0.16, 0.30, 0.30, leather, { b: 0.03, ry: 0.1 }); b.tube([[-1.18, 0.74, -4.63], [-1.18, 0.83, -4.60], [-1.18, 0.83, -4.50], [-1.18, 0.74, -4.47]], 0.008, leather, { smooth: 4 });
    b.straps = []; for (const s of [-1, 1]) for (let i = 0; i < 9; i++) b.straps.push([s * (W - 0.42), 2.10, -1.3 - i * 0.5]);
    yours(b, wood, { edge: brushed, pen: yellow, pad: paper });
  }

  /* ---------- things that move ---------- */

  const model = (f) => { const b = new Build(); f(b); return b; };

  const bin = (kind) => model((b) => {
    const R = 0.17, r = 0.125, H = 0.40;
    const body = kind === 'office' ? b.mat('#E2552C', 0.30) : kind === 'classroom' ? b.mat('#2F74B5', 0.32) : kind === 'rooftop' ? b.mat('#58C7AE', 0.26) : b.mat('#EDB52E', 0.30), inside = b.mat(b.mats[body].c.map((v) => v * 0.55), 0.5), rim = b.mat('#D5D9DC', 0.16, { metal: 1 });
    b.turn(0, 0, 0, [[0, 0.004], [r - 0.006, 0.004], [r, 0.010, 1], [r + 0.004, 0.03], ...(kind === 'rooftop' ? [[0.135, 0.09], [0.141, 0.10], [0.139, 0.11], [0.156, 0.27], [0.162, 0.28], [0.159, 0.29]] : []), [R - 0.002, H - 0.012]], body, { n: 48 });
    b.turn(0, 0, 0, [[R - 0.006, H - 0.008], [r - 0.003, 0.022, 1], [0, 0.018]], inside, { n: 48 });
    b.tube(Array.from({ length: 48 }, (_, i) => [Math.cos(i / 48 * TAU) * R, H - 0.004, Math.sin(i / 48 * TAU) * R]), 0.0085, rim, { closed: true, smooth: 1, n: 10 });
    if (kind === 'office' || kind === 'classroom' || kind === 'train' || kind === 'rooftop') for (const s of [-1, 1]) b.turn(0, 0.055, 0, [[r + 0.0065, 0], [r + 0.0095, 0.012]], b.mat('#F6EBD8', 0.4), { n: 48, sx: 1, from: s > 0 ? 0 : Math.PI, to: s > 0 ? Math.PI : TAU });
  });
  const fan = (tall, c) => model((b) => {
    const shell = b.mat(c, 0.28), chrome = b.mat('#D9DDE0', 0.18, { metal: 1 }), dark = b.mat('#2A2D31', 0.5);
    if (tall) { b.turn(0, 0, 0, [[0, 0.035], [0.05, 0.034], [0.15, 0.014], [0.155, 0]], shell, { n: 32 }); b.tube([[0, 0.02, 0], [0, tall - 0.16, 0]], 0.013, chrome, { n: 12 }); b.turn(0, tall - 0.30, 0, [[0.013, 0], [0.024, 0.01], [0.024, 0.09], [0.013, 0.10]], shell); }
    else b.box(0, -0.17, -0.10, 0.08, 0.10, 0.06, shell, { b: 0.01 });
    b.turn(0, tall, -0.115, [[0, 0], [0.035, 0.004], [0.052, 0.03], [0.052, 0.10], [0.03, 0.115]], shell, { rx: Math.PI / 2, n: 24 }); b.tube([[0, tall - 0.17, -0.02], [0, tall - 0.10, -0.07], [0, tall - 0.03, -0.07]], 0.014, shell, { smooth: 4 });
    for (const [z, R] of [[0.045, 0.205], [-0.015, 0.205], [0.062, 0.14], [0.068, 0.07], [-0.03, 0.12]]) b.ring(0, tall, z, R, 0.0024, chrome, { n: 6 });
    for (let i = 0; i < 20; i++) { const a = i / 20 * TAU, C = Math.cos(a), S = Math.sin(a), q = (r, z) => [C * r, tall + S * r, z]; b.tube([q(0.03, 0.070), q(0.12, 0.066), q(0.19, 0.052), q(0.205, 0.030), q(0.205, 0), q(0.18, -0.022), q(0.05, -0.034)], 0.0016, chrome, { n: 5 }); }
    b.turn(0, tall, 0.062, [[0.033, 0], [0.033, 0.010], [0, 0.013]], shell, { rx: Math.PI / 2 }); void dark;
  });
  const blades = (c) => model((b) => {
    const m = b.mat(c, 0.25, { thin: true }), hub = b.mat('#E9ECEE', 0.3); b.turn(0, 0, 0.0, [[0.034, -0.015], [0.034, 0.018], [0.02, 0.03], [0, 0.032]], hub, { rx: Math.PI / 2 });
    for (let i = 0; i < 3; i++) { const q = b.chart(1, 1), base = b.of.length, a0 = i / 3 * TAU; for (let j = 0; j <= 6; j++) for (let k = 0; k <= 6; k++) { const r = lerp(0.03, 0.178, j / 6), sp = lerp(0.55, 1.35, Math.sin(j / 6 * Math.PI * 0.62)), t = k / 6 - 0.45, a = a0 + t * sp + j * 0.05; b.vert([Math.cos(a) * r, Math.sin(a) * r, t * 0.045 + 0.004], [-Math.sin(a) * -0.35, Math.cos(a) * -0.35, 1], [0, 0], m, q, 0, 0); } for (let j = 0; j < 6; j++) for (let k = 0; k < 6; k++) { const o = base + j * 7 + k; b.i.push(o, o + 7, o + 8, o, o + 8, o + 1); } }
  });
  const strap = () => model((b) => { const web = b.mat('#D9D2C0', 0.8, { kind: 'cloth' }), ring = b.mat('#F4F1E8', 0.3); b.box(0, -0.17, 0, 0.026, 0.17, 0.006, web, { b: 0.002 }); b.ring(0, -0.235, 0, 0.062, 0.0085, ring, { n: 10 }); });

  /** People, somewhere between a toy and a neighbour. The head and brows are separate, so they can look up at you. */
  function person(o) {
    const skin = hex(o.skin), parts = {};
    parts.body = model((b) => {
      const top = b.mat(o.top, 0.88, { kind: 'cloth' }), sk = b.mat(skin, 0.5), legs = b.mat(o.legs || '#2B3038', 0.9, { kind: 'cloth' }), shoe = b.mat('#1B1613', 0.35);
      b.turn(0, 0, 0, [[0.001, 0.44], [0.15, 0.445], [0.172, 0.52], [0.165, 0.66], [0.178, 0.80], [0.172, 0.90], [0.13, 0.965], [0.07, 0.995], [0.056, 1.01]], top, { sz: 0.72, n: 32 }); b.turn(0, 0.985, 0, [[0.052, 0], [0.048, 0.08]], sk, { n: 18 });
      if (o.collar) { const w = b.mat(o.collar, 0.8, { kind: 'cloth' }); for (const s of [-1, 1]) b.box(s * 0.036, 0.965, 0.078, 0.07, 0.036, 0.014, w, { b: 0.005, rz: s * -0.55, rx: 0.35 }); b.turn(0, 0.99, 0, [[0.064, 0], [0.058, 0.028]], w, { n: 20 }); }
      if (o.tie) { const t = b.mat(o.tie, 0.6, { kind: 'cloth' }); b.box(0, 0.945, 0.098, 0.034, 0.036, 0.022, t, { b: 0.008 }); b.tube([[0, 0.95, 0.102], [0, 0.84, 0.128], [0, 0.70, 0.124]], (u) => 0.013 + 0.012 * u, t, { smooth: 4 }); }
      if (o.scarf) { const t = b.mat(o.scarf, 0.95, { kind: 'cloth' }); b.ring(0, 1.0, 0.004, 0.066, 0.030, t, { flat: true, n: 12 }); b.box(0.06, 0.72, 0.112, 0.07, 0.27, 0.024, t, { b: 0.01, rx: -0.08 }); }
      const arm = o.arms || [[0.30, 0.74, 0.06], [0.17, 0.775, 0.30]]; for (const s of [-1, 1]) { const [e, h] = arm; b.tube([[s * 0.135, 0.915, 0], [s * 0.195, 0.885, 0.005], [s * e[0], e[1], e[2]], [s * h[0], h[1], h[2]]], (u) => 0.056 - 0.016 * u, top, { smooth: 6, n: 14 }); b.ball(s * h[0] * 0.95, h[1], h[2] + 0.025, 0.042, sk, { n: 16, rows: 10 }); }
      if (o.sit) for (const s of [-1, 1]) { b.tube([[s * 0.08, 0.50, 0], [s * 0.10, 0.51, 0.22], [s * 0.10, 0.47, 0.42], [s * 0.10, 0.22, 0.44], [s * 0.10, 0.07, 0.44]], (u) => 0.080 - 0.030 * u, legs, { smooth: 6, n: 14 }); b.box(s * 0.10, 0, 0.49, 0.10, 0.075, 0.23, shoe, { b: 0.03 }); }
      if (o.news) { const p = b.pic(420, 290, [0.62, 0.60, 0.55], (g, w, h) => { fill(g, '#EDE8DA', 0, 0, w, h); for (const x of [14, w / 2 + 12]) { text(g, x < 50 ? 'THE DAILY BIN' : 'SPORT', x + (w / 2 - 26) / 2, 30, 24, '#1b1b1b', 800, 'center', 'Georgia, serif'); fill(g, '#1b1b1b', x, 48, w / 2 - 26, 3); text(g, x < 50 ? 'Local bin “full”' : 'Fan wins again', x + (w / 2 - 26) / 2, 68, 17, '#1b1b1b', 700, 'center', 'Georgia, serif'); fill(g, '#8c8a84', x, 86, w / 2 - 26, 74); for (let i = 0; i < 11; i++) fill(g, 'rgba(30,30,30,.5)', x + (i % 2) * (w / 4 - 11), 172 + (i >> 1) * 18, w / 4 - 18, 4); } fill(g, 'rgba(0,0,0,.12)', w / 2 - 3, 0, 6, h); }, 0.9, { thin: true }); for (const s of [-1, 1]) { const x0 = s < 0 ? -0.27 : 0, x1 = s < 0 ? 0 : 0.27, z0 = s < 0 ? 0.31 : 0.37, z1 = s < 0 ? 0.37 : 0.31, q = b.chart(1, 1), at = [[x0, 0.62, z0, 0, 1], [x1, 0.62, z1, 1, 1], [x1, 0.985, z1 - 0.06, 1, 0], [x0, 0.985, z0 - 0.06, 0, 0]].map(([x, y, z, u, v]) => b.vert([x, y, z], [s * 0.2, 0.15, 1], [(u + (s > 0 ? 1 : 0)) / 2, v], p, q, 0, 0)); b.i.push(at[0], at[1], at[2], at[0], at[2], at[3]); } }
    });
    parts.head = model((b) => {
      const sk = b.mat(skin, 0.48), hair = b.mat(o.hair, 0.55, { kind: 'cloth' }), white = b.mat('#FBF8F0', 0.2), eye = b.mat('#17120F', 0.1), lip = b.mat(skin.map((v, i) => v * [0.62, 0.36, 0.36][i]), 0.5), R = 0.132, y = 0.145;
      b.ball(0, y, 0, R, sk, { sy: 1.12, sx: 0.95, n: 36, rows: 22 }); b.ball(0, y - 0.055, 0.012, 0.100, sk, { sx: 1.02, sy: 0.85, n: 28 });
      b.ball(0, y - 0.008, R + 0.002, 0.022, sk, { sy: 0.9, n: 16, rows: 10 }); for (const s of [-1, 1]) { b.ball(s * R * 0.97, y - 0.005, -0.005, 0.028, sk, { sx: 0.5, n: 14, rows: 10 }); b.ball(s * 0.047, y + 0.030, R * 0.845, 0.025, white, { sz: 0.65, n: 18, rows: 12 }); b.ball(s * 0.045, y + 0.029, R * 0.845 + 0.011, 0.0125, eye, { sz: 0.65, n: 14, rows: 8 }); b.ball(s * 0.045 + 0.004, y + 0.034, R * 0.845 + 0.0185, 0.0032, white, { n: 8, rows: 5 }); }
      if (o.beard) b.ball(0, y - 0.062, 0.018, 0.108, hair, { sx: 1.04, sy: 0.92, a1: 0.05, n: 28 }); if (o.tache) for (const s of [-1, 1]) b.tube([[0, y - 0.036, R + 0.004], [s * 0.026, y - 0.037, R - 0.001], [s * 0.050, y - 0.050, R - 0.018]], (u) => 0.0115 - 0.007 * u, hair, { smooth: 4 });
      b.tube([[-0.026, y - 0.062, R * 0.93], [0, y - 0.067, R * 0.955], [0.026, y - 0.062, R * 0.93]], 0.0048, lip, { smooth: 4 });
      if (o.style === 'bald') b.turn(0, y - 0.01, -0.004, [[R * 1.0, -0.035], [R * 1.05, 0], [R * 1.035, 0.035], [R * 0.95, 0.055]], hair, { from: Math.PI * 0.02, to: Math.PI * 0.98, n: 24, sx: 0.98 });
      else { b.ball(0, y + 0.012, -0.012, R * 1.085, hair, { sy: 1.10, sx: 0.96, a0: 0.16, rx: -0.42, n: 32 }); b.ball(0, y - 0.01, -0.035, R * 1.0, hair, { sx: 1.0, a0: -0.7, a1: 1.0, n: 28 }); if (o.style === 'bun') { b.ball(0, y + 0.155, -0.075, 0.058, hair, { n: 18 }); } if (o.style === 'long') { b.ball(0, y - 0.09, -0.055, 0.118, hair, { sx: 1.12, sy: 1.15, n: 26 }); } if (o.style === 'quiff') b.ball(0.02, y + 0.135, 0.055, 0.060, hair, { sx: 1.35, sy: 0.72, rx: -0.3, n: 20 }); }
      if (o.glasses) { const g = b.mat(o.glasses, 0.25); for (const s of [-1, 1]) { b.put(s * 0.048, y + 0.030, R * 0.90 + 0.022, s * 0.12, () => b.ring(0, 0, 0, 0.034, 0.0042, g, { n: 8 })); b.tube([[s * 0.082, y + 0.034, R * 0.90 + 0.016], [s * 0.128, y + 0.030, 0.01]], 0.0035, g, { n: 6 }); } b.tube([[-0.014, y + 0.036, R * 0.90 + 0.024], [0.014, y + 0.036, R * 0.90 + 0.024]], 0.0038, g, { n: 6 }); }
      if (o.hat) { const h = b.mat(o.hat, 0.9, { kind: 'cloth' }); b.ball(0, y + 0.045, -0.006, R * 1.10, h, { sy: 0.98, a0: 0.05, n: 32 }); b.ring(0, y + 0.052, -0.006, R * 1.085, 0.020, h, { flat: true, n: 12 }); b.ball(0, y + 0.045 + R * 1.10, -0.006, 0.032, h, { n: 14, rows: 9 }); }
    });
    parts.brow = model((b) => { const hair = b.mat(o.hat ? '#5B3A22' : o.hair, 0.6); for (const s of [-1, 1]) b.tube([[s * 0.024, 0.145 + 0.066, 0.132], [s * 0.048, 0.145 + 0.074, 0.126], [s * 0.072, 0.145 + 0.066, 0.112]], 0.0062, hair, { smooth: 4 }); });
    return parts;
  }
  function cat() {
    const c = '#2B2B33', parts = {};
    parts.body = model((b) => { const f = b.mat(c, 0.7, { kind: 'cloth' }), w = b.mat('#EFE9DD', 0.8, { kind: 'cloth' }), red = b.mat('#D8452E', 0.4); b.turn(0, 0, 0, [[0.001, 0], [0.105, 0.01], [0.128, 0.07], [0.105, 0.17], [0.070, 0.25], [0.05, 0.29]], f, { sz: 1.05 }); b.ball(0, 0.15, 0.055, 0.062, w, { sy: 1.5, sz: 0.75 }); for (const s of [-1, 1]) { b.tube([[s * 0.042, 0.19, 0.06], [s * 0.045, 0.09, 0.095], [s * 0.045, 0.02, 0.10]], (u) => 0.026 - 0.005 * u, f, { smooth: 4, n: 12 }); b.ball(s * 0.045, 0.016, 0.115, 0.024, w, { sy: 0.7, n: 14, rows: 8 }); b.ball(s * 0.088, 0.05, 0.03, 0.055, f, { sz: 1.3 }); } b.ring(0, 0.262, 0.0, 0.060, 0.010, red, { flat: true, n: 8 }); b.ball(0, 0.245, 0.066, 0.012, b.mat('#E9C25A', 0.2, { metal: 1 }), { n: 12, rows: 8 }); });
    parts.head = model((b) => { const f = b.mat(c, 0.7, { kind: 'cloth' }), w = b.mat('#EFE9DD', 0.8), p = b.mat('#E79A94', 0.5), e = b.mat([0.65, 0.95, 0.25], 0.15, { emit: 0.9 }), k = b.mat('#0B0B0D', 0.1), y = 0.075; b.ball(0, y, 0, 0.092, f, { sx: 1.08, sy: 0.92, n: 30, rows: 18 }); for (const s of [-1, 1]) { b.turn(s * 0.055, y + 0.045, -0.005, [[0.036, 0], [0.026, 0.035], [0.001, 0.078]], f, { sz: 0.55, rz: s * -0.28, n: 14 }); b.turn(s * 0.054, y + 0.050, 0.006, [[0.022, 0], [0.015, 0.026], [0.001, 0.052]], p, { sz: 0.55, rz: s * -0.28, n: 12 }); b.ball(s * 0.038, y + 0.012, 0.073, 0.021, e, { sz: 0.6, n: 16, rows: 10 }); b.ball(s * 0.037, y + 0.012, 0.083, 0.013, k, { sx: 0.5, sz: 0.5, n: 12, rows: 8 }); b.ball(s * 0.017, y - 0.028, 0.080, 0.021, w, { sy: 0.8, n: 14, rows: 9 }); for (let i = 0; i < 3; i++) b.tube([[s * 0.026, y - 0.026, 0.090], [s * 0.105, y - 0.035 + i * 0.014, 0.075]], 0.0008, w, { n: 4 }); } b.ball(0, y - 0.013, 0.095, 0.0085, p, { sy: 0.75, n: 10, rows: 7 }); });
    parts.brow = model((b) => { const f = b.mat(c, 0.7, { kind: 'cloth' }); b.tube([[0.08, -0.25, -0.09], [0.17, -0.27, -0.06], [0.20, -0.36, -0.01], [0.17, -0.47, 0.03]], 0.019, f, { smooth: 5, n: 10 }); });
    return parts;
  }

  /* ---------- what you throw ---------- */

  /** A sheet of paper screwed into a ball: a sphere creased along dozens of random planes. */
  function crumpled(seed, detail = 5) {
    const r = random(seed), P = [], F = [], key = new Map(), t = (1 + Math.sqrt(5)) / 2; for (const [x, y, z] of [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]) { const l = Math.hypot(x, y, z); P.push([x / l, y / l, z / l]); }
    F.push([0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]);
    let f = F; for (let d = 0; d < detail; d++) { const n = []; const mid = (a, b) => { const k = a < b ? a * 1e6 + b : b * 1e6 + a; if (!key.has(k)) { const p = P[a].map((v, i) => v + P[b][i]), l = Math.hypot(...p); key.set(k, P.push(p.map((v) => v / l)) - 1); } return key.get(k); }; for (const [a, b, c] of f) { const x = mid(a, b), y = mid(b, c), z = mid(c, a); n.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]); } f = n; }
    const folds = []; for (let i = 0; i < 46; i++) { const a = r() * TAU, z = r() * 2 - 1, q = Math.sqrt(1 - z * z); folds.push([Math.cos(a) * q, Math.sin(a) * q, z, (r() - 0.5) * 1.5, (i < 12 ? 0.105 : 0.036) * (0.5 + r()), 0.10 + r() * 0.28]); }
    const out = P.map((p) => { let d = 0; for (const [a, b, c, o, h, w] of folds) { const s = Math.abs(p[0] * a + p[1] * b + p[2] * c - o) / w; if (s < 1) d += h * (s - 0.5) * (1 - s * 0.35); } const k = 0.90 + Math.max(-0.20, Math.min(0.10, d)); return p.map((v) => v * k * 0.056); });
    return model((b) => {
      const m = b.mat('#F6F3EA', 0.82, { kind: 'paper', scale: 2 }), q = b.chart(1, 1), N = P.map(() => [0, 0, 0]);
      for (const [a, c, e] of f) { const u = out[c].map((v, i) => v - out[a][i]), w = out[e].map((v, i) => v - out[a][i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (const v of [a, c, e]) for (let i = 0; i < 3; i++) N[v][i] += n[i]; }
      out.forEach((p, i) => b.vert(p, N[i], [P[i][0] * 0.5 + P[i][1] * 0.23, P[i][1] * 0.6 - P[i][2] * 0.4], m, q, 0, 0)); for (const t3 of f) b.i.push(...t3);
    });
  }
  const cup = () => model((b) => { const white = b.mat('#F5F1E8', 0.6), sleeve = b.mat('#A9743F', 0.9, { kind: 'cloth' }), lid = b.mat('#F9F9F6', 0.25), logo = b.mat('#D8452E', 0.5); b.turn(0, -0.062, 0, [[0, 0.004], [0.034, 0.002, 1], [0.047, 0.112]], white, { n: 32 }); b.turn(0, -0.062, 0, [[0.0385, 0.028], [0.0392, 0.029], [0.0445, 0.078], [0.0438, 0.079]], sleeve, { n: 32 }); b.turn(0, 0.048, 0, [[0.0505, 0], [0.051, 0.006], [0.0475, 0.010], [0.0445, 0.022, 1], [0.038, 0.022], [0.036, 0.016], [0, 0.016]], lid, { n: 32 }); b.ball(0, -0.008, 0.0405, 0.013, logo, { sz: 0.25, n: 14, rows: 8 }); });
  const banana = () => model((b) => {
    const y = b.mat('#F2C62F', 0.42, { thin: true }), inn = b.mat('#F6E7B4', 0.7, { thin: true }), tip = b.mat('#4A3312', 0.7); b.tube([[0, 0.075, 0], [0.004, 0.052, 0], [0, 0.030, 0]], (u) => 0.0075 + 0.012 * u * u, y, { smooth: 4, n: 10 }); b.turn(0, 0.073, 0, [[0.0085, 0], [0.0075, 0.008], [0, 0.009]], tip, { n: 10 });
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.3, C = Math.cos(a), S = Math.sin(a), L = 0.082 + (i % 2) * 0.014; for (const side of [1, -1]) { const q = b.chart(1, 1), base = b.of.length; for (let j = 0; j <= 9; j++) { const t = j / 9, d = 0.008 + L * Math.sin(t * 1.9) * 0.62, h = 0.036 + 0.018 * Math.sin(t * 2.4) - 0.094 * t * t, w = 0.0155 * (1 - t * t * 0.75) + 0.002; for (const e of [-1, 0, 1]) { const bend = (e ? -0.006 : 0) + side * 0.0010; b.vert([C * (d + bend) - S * w * e, h + (e ? -0.004 : 0) + side * 0.0012, S * (d + bend) + C * w * e], [C * 0.5 * side - S * e * 0.4 * side, 0.8 * side, S * 0.5 * side + C * e * 0.4 * side], [0, 0], j > 8 ? tip : side > 0 ? y : inn, q, 0, 0); } } for (let j = 0; j < 9; j++) for (let e = 0; e < 2; e++) { const o = base + j * 3 + e; b.i.push(o, o + 1, o + 4, o, o + 4, o + 3); } } }
  });
  const plane = () => model((b) => {
    const m = b.mat('#F7F4EC', 0.8, { kind: 'paper', scale: 2, thin: true }), nose = [0, 0.006, -0.105], tri = (p, q, r) => { const u = q.map((v, i) => v - p[i]), w = r.map((v, i) => v - p[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], c = b.chart(1, 1), a = [p, q, r].map((v) => b.vert(v, n[1] < 0 ? n.map((x) => -x) : n, [v[0] * 9, v[2] * 9], m, c, 0, 0)); b.i.push(...a); };
    for (const s of [-1, 1]) { tri(nose, [s * 0.010, 0.012, 0.085], [s * 0.082, 0.022, 0.085]); tri(nose, [s * 0.082, 0.022, 0.085], [s * 0.088, 0.014, 0.078]); tri(nose, [0, -0.028, 0.085], [s * 0.010, 0.012, 0.085]); tri([0, 0.0065, -0.10], [s * 0.030, 0.0165, 0.02], [s * 0.004, 0.0125, 0.02]); }
  });

  /* ---------- the register ---------- */

  const ROOMS = {
    office: { name: 'Office', note: 'Half past five', make: office, bin: 'office', fan: { tall: 0.80, c: '#2F6A72', b: '#9FD0CF', at: [0.86, 0, -3.05] }, who: { at: [-1.02, 0, -5.24], ry: 0.22, name: 'Dale', body: () => person({ skin: '#E3A97E', hair: '#8B8D90', top: '#7E93B5', collar: '#EDEFF2', tie: '#A8332A', glasses: '#2A2320', style: 'bald', tache: true, sit: true }) } },
    classroom: { name: 'Classroom', note: 'Second period', make: classroom, bin: 'classroom', fan: { tall: 0.80, c: '#E9E4D6', b: '#7FB6D9', at: [0.86, 0, -3.35] }, who: { at: [-1.0, 0, -5.28], ry: 0.18, name: 'Ms Okafor', body: () => person({ skin: '#7A4A2E', hair: '#1D1410', top: '#D98A2B', scarf: '#2F6F73', glasses: '#B23A2C', style: 'bun', sit: true }) } },
    rooftop: { name: 'Rooftop', note: 'After the rain', make: rooftop, bin: 'rooftop', gust: true, fan: { tall: 0.80, c: '#3A3F47', b: '#D8452E', at: [0.86, 0, -3.05] }, who: { at: [-0.52, 0.30, -4.84], ry: 0.12, name: 'The cat', cat: true, body: cat } },
    train: { name: 'Last train', note: 'It sways', make: train, bin: 'train', gust: true, fan: { tall: 0, c: '#E9E4D6', b: '#C9D6D2', at: [0.94, 1.62, -3.75] }, who: { at: [1.17, -0.05, -4.80], ry: -0.95, name: 'A passenger', body: () => person({ skin: '#F0C3A0', hair: '#7B3A1E', top: '#33505C', hat: '#D8A531', style: 'long', scarf: '#B23A2C', sit: true, news: true, arms: [[0.29, 0.72, 0.10], [0.24, 0.79, 0.32]] }) } },
  };
  const THINGS = {
    paper: { name: 'Paper ball', make: () => crumpled(3), need: 0 }, cup: { name: 'Coffee cup', make: cup, need: 25 }, banana: { name: 'Banana skin', make: banana, need: 60 }, plane: { name: 'Paper plane', make: plane, need: 120 },
  };
  const make = (id) => { const b = new Build(); ROOMS[id].make(b); return b.done(); };

  root.Rooms = { ROOMS, THINGS, K, STRIDE, make, bin, fan, blades, strap, crumpled, random, hex };
})(typeof module === 'object' && module.exports ? module.exports : self);
