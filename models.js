/* ===========================================================
   ARCADE — models
   Builds the cabinet, the things that stand on top of cabinets
   and the bits of the room, as triangles. No DOM and no GL here,
   so the light in light.js can be worked out from the same shapes.
   Metres. x along the row, y up, z towards the player.

   Moving anything in cabinet() means tracing light.js again.
   =========================================================== */

/* What a surface is. hall.js has the matching list in its shader. */
export const MAT = { SIDE: 0, TRIM: 1, BLACK: 2, SCREEN: 3, MARQUEE: 4, PANEL: 5, METAL: 6, KEY: 7, KEY2: 8, FRONT: 9, LAMP: 10, GRILLE: 11, PAINT: 20, CHROME: 21, DECAL: 22, GLOW: 23, GLASS: 24 };

export const SPACING = 1.06;                       // between cabinets
export const SCREEN = { w: 0.50, h: 0.667, y: 1.366, z: -0.034, tilt: 0.2027 };   // where the glass is
export const TOP = 2.09;                           // where toppers stand
export const WALL = -0.47;                         // the back wall
const M = MAT, STRIDE = 13;                        // position 3, normal 3, uv 2, kind 1, colour 3, roughness 1
export { STRIDE };

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const linear = (hex) => [1, 3, 5].map((i) => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2));

class Build {
  constructor() { this.v = []; this.kind = M.PAINT; this.col = [1, 1, 1]; this.rough = 0.5; this.at = null; }
  paint(kind, hex = '#ffffff', rough = 0.5) { this.kind = kind; this.col = linear(hex); this.rough = rough; return this; }
  /** Everything built inside `fn` is moved: [x, y, z], then turned about z, then x. */
  place(p, fn, rz = 0, rx = 0, s = 1) {
    const old = this.at, cz = Math.cos(rz), sz = Math.sin(rz), cx = Math.cos(rx), sx = Math.sin(rx);
    const turn = (a) => { const x = a[0] * cz - a[1] * sz, y = a[0] * sz + a[1] * cz; return [x, y * cx - a[2] * sx, y * sx + a[2] * cx]; };
    this.at = (a, n) => { let q = turn(a); if (!n) q = add(p, q, s); return old ? old(q, n) : q; };
    fn(this); this.at = old; return this;
  }
  tri(a, b, c) {
    const n = cross(sub(b[0], a[0]), sub(c[0], a[0]));
    if (Math.hypot(...n) < 1e-12) return;
    for (const p of dot(n, a[1]) + dot(n, b[1]) + dot(n, c[1]) < 0 ? [a, c, b] : [a, b, c]) {
      const q = this.at ? this.at(p[0]) : p[0], m = this.at ? this.at(p[1], true) : p[1], t = p[2] || [0, 0];
      this.v.push(q[0], q[1], q[2], m[0], m[1], m[2], t[0], t[1], this.kind, this.col[0], this.col[1], this.col[2], this.rough);
    }
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  /** A curved or flat sheet: f(u, v) gives [position, normal]. */
  sheet(nu, nv, f, uv = (u, v) => [u, v]) {
    const g = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv; g.push([...f(u, v), uv(u, v)]); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i; this.quad(g[k], g[k + 1], g[k + nu + 2], g[k + nu + 1]); }
    return this;
  }
  /** A box with rounded edges. */
  box(c, s, r = 0.004, seg = 2, uvFront = null) {
    const h = s.map((x) => x / 2 - r);
    for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
      const a1 = (ax + 1) % 3, a2 = (ax + 2) % 3, line = (n) => { const o = []; for (let i = 0; i <= seg; i++) o.push([-h[n], -Math.PI / 4 * (1 - i / seg)]); for (let i = 0; i <= seg; i++) o.push([h[n], Math.PI / 4 * i / seg]); return o; };
      const A = line(a1), B = line(a2), g = A.map((p) => B.map((q) => { const n = [0, 0, 0]; n[ax] = sg; n[a1] = Math.tan(p[1]); n[a2] = Math.tan(q[1]); const m = unit(n), at = [0, 0, 0]; at[ax] = c[ax] + sg * h[ax] + m[ax] * r; at[a1] = c[a1] + p[0] + m[a1] * r; at[a2] = c[a2] + q[0] + m[a2] * r; return [at, m, uvFront && ax === 2 && sg === 1 ? uvFront((at[0] - c[0]) / s[0] + 0.5, (at[1] - c[1]) / s[1] + 0.5) : [-1, -1]]; }));
      for (let i = 0; i + 1 < A.length; i++) for (let j = 0; j + 1 < B.length; j++) this.quad(g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]);
    }
    return this;
  }
  /** Spin a profile of [radius, height] about y. A repeated point makes a crease. */
  lathe(P, seg = 24, c = [0, 0, 0]) {
    if (P[0][0] === 0 && P[0][1] > P[P.length - 1][1]) P = P.slice().reverse();   // profiles run upwards; caps are easier to write downwards
    const N = P.map((p, i) => { const a = i && (P[i - 1][0] !== p[0] || P[i - 1][1] !== p[1]) ? P[i - 1] : null, b = i + 1 < P.length && (P[i + 1][0] !== p[0] || P[i + 1][1] !== p[1]) ? P[i + 1] : null; let x = 0, y = 0; for (const [q, w] of [[a, p], [p, b]]) if (q && w) { const l = Math.hypot(w[0] - q[0], w[1] - q[1]) || 1; x += (w[1] - q[1]) / l; y -= (w[0] - q[0]) / l; } const l = Math.hypot(x, y) || 1; return [x / l, y / l]; });
    for (let i = 0; i + 1 < P.length; i++) for (let k = 0; k < seg; k++) {
      const at = (j, q) => { const t = q / seg * Math.PI * 2, s = Math.sin(t), o = Math.cos(t); return [[c[0] + P[j][0] * s, c[1] + P[j][1], c[2] + P[j][0] * o], [N[j][0] * s, N[j][1], N[j][0] * o], [-1, -1]]; };
      this.quad(at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k));
    }
    return this;
  }
  ball(c, r, seg = 20, uv = null) {
    return this.sheet(seg, seg >> 1, (u, v) => { const a = u * Math.PI * 2 - Math.PI, b = (v - 0.5) * Math.PI, n = [Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a)]; return [add(c, n, r), n]; }, uv || (() => [-1, -1]));
  }
  tube(a, b, r, seg = 10) {
    const d = unit(sub(b, a)), s = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), t = cross(d, s);
    return this.sheet(seg, 1, (u, v) => { const k = u * Math.PI * 2, n = add([s[0] * Math.cos(k), s[1] * Math.cos(k), s[2] * Math.cos(k)], t, Math.sin(k)); return [add(v ? b : a, n, r), n]; }, () => [-1, -1]);
  }
  /** Push a flat outline [x, y] forwards, with a small bevel. */
  slab(P, depth, bevel = 0.008) {
    const n = P.length, area = P.reduce((s, p, i) => s + p[0] * P[(i + 1) % n][1] - P[(i + 1) % n][0] * p[1], 0), Q = area < 0 ? P.slice().reverse() : P, z = depth / 2;
    const e = Q.map((p, i) => { const q = Q[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; });
    const inset = Q.map((p, i) => { const a = e[(i + n - 1) % n], b = e[i], k = bevel / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] - (a[0] + b[0]) * k, p[1] - (a[1] + b[1]) * k]; });
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, m = [e[i][0], e[i][1], 0], u = [-1, -1]; this.quad([[...Q[i], -z + bevel], m, u], [[...Q[j], -z + bevel], m, u], [[...Q[j], z - bevel], m, u], [[...Q[i], z - bevel], m, u]); for (const s of [-1, 1]) { const o = unit([e[i][0], e[i][1], s]); this.quad([[...Q[i], s * (z - bevel)], o, u], [[...Q[j], s * (z - bevel)], o, u], [[...inset[j], s * z], o, u], [[...inset[i], s * z], o, u]); } }
    const left = inset.map((_, i) => i), side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    for (let guard = 0; left.length > 2 && guard < 999; guard++) for (let k = 0; k < left.length; k++) {
      const [a, b, c] = [left[(k + left.length - 1) % left.length], left[k], left[(k + 1) % left.length]].map((i) => inset[i]);
      if (side(a, b, c) <= 1e-9 && left.length > 3) continue;
      if (left.some((i) => { const p = inset[i]; return p !== a && p !== b && p !== c && side(a, b, p) >= 0 && side(b, c, p) >= 0 && side(c, a, p) >= 0; })) continue;
      for (const s of [-1, 1]) this.tri([[...a, s * z], [0, 0, s]], [[...b, s * z], [0, 0, s]], [[...c, s * z], [0, 0, s]]);
      left.splice(k, 1); break;
    }
    return this;
  }
  done() { return new Float32Array(this.v); }
}

/** Round the corners of an outline of [x, y, radius]. */
function rounded(P, seg = 5) {
  const out = [], n = P.length;
  P.forEach((p, i) => {
    const a = P[(i + n - 1) % n], b = P[(i + 1) % n], r = p[2] || 0; if (!r) { out.push([p[0], p[1]]); return; }
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), k = Math.min(r, la * 0.49, lb * 0.49), s = [p[0] + (a[0] - p[0]) / la * k, p[1] + (a[1] - p[1]) / la * k], e = [p[0] + (b[0] - p[0]) / lb * k, p[1] + (b[1] - p[1]) / lb * k];
    for (let j = 0; j <= seg; j++) { const t = j / seg, u = 1 - t; out.push([u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]]); }
  });
  return out;
}

/* ----------------------------------------------------------
   The cabinet
   ---------------------------------------------------------- */

const OUTLINE = rounded([[-0.44, 0.03, 0.02], [0.30, 0.03, 0.03], [0.30, 0.75, 0.05], [0.455, 0.835, 0.03], [0.465, 0.925, 0.025], [0.20, 1.06, 0.14], [0.115, 1.40, 0.24], [0.17, 1.70, 0.14], [0.325, 1.785, 0.03], [0.345, 2.07, 0.035], [-0.40, 2.09, 0.03]], 6);

export function cabinet() {
  const b = new Build(), I = 0.33, X = 0.362;
  // side panels, with a rubber edge
  const ys = []; { const all = [...new Set(OUTLINE.map((p) => +p[1].toFixed(4)))].sort((p, q) => p - q); all.forEach((y, i) => { if (i) { const n = Math.ceil((y - all[i - 1]) / 0.07); for (let k = 1; k < n; k++) ys.push(all[i - 1] + (y - all[i - 1]) * k / n); } ys.push(y); }); }
  const span = (y) => { let lo = 9, hi = -9; OUTLINE.forEach((p, i) => { const q = OUTLINE[(i + 1) % OUTLINE.length]; if ((p[1] <= y && q[1] >= y) || (q[1] <= y && p[1] >= y)) { const t = Math.abs(q[1] - p[1]) < 1e-6 ? 0 : (y - p[1]) / (q[1] - p[1]), z = p[0] + (q[0] - p[0]) * t; lo = Math.min(lo, z); hi = Math.max(hi, z); if (Math.abs(q[1] - p[1]) < 1e-6) { lo = Math.min(lo, q[0]); hi = Math.max(hi, q[0]); } } }); return [lo, hi]; };
  for (const s of [-1, 1]) for (const [x, n] of [[X, 1], [I, -1]]) {
    b.paint(n > 0 ? M.SIDE : M.BLACK, '#ffffff', 0.4);
    for (let j = 0; j + 1 < ys.length; j++) { const A = span(ys[j] + 1e-5), B = span(ys[j + 1] - 1e-5), K = 10, at = (S, y, k) => { const z = S[0] + (S[1] - S[0]) * k / K; return [[s * x, y, z], [s * n, 0, 0], [z, y]]; }; for (let k = 0; k < K; k++) b.quad(at(A, ys[j], k), at(A, ys[j], k + 1), at(B, ys[j + 1], k + 1), at(B, ys[j + 1], k)); }
  }
  b.paint(M.TRIM, '#ffffff', 0.3);
  const n = OUTLINE.length, nor = OUTLINE.map((p, i) => { const a = OUTLINE[(i + n - 1) % n], c = OUTLINE[(i + 1) % n], l = Math.hypot(c[0] - a[0], c[1] - a[1]); return [(c[1] - a[1]) / l, -(c[0] - a[0]) / l]; });
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const j = (i + 1) % n, R = 6, at = (q, k) => { const t = k / R * Math.PI, bulge = Math.sin(t) * 0.007, x = (I + X) / 2 - Math.cos(t) * (X - I) / 2; return [[s * x, OUTLINE[q][1] + nor[q][1] * bulge, OUTLINE[q][0] + nor[q][0] * bulge], unit([s * -Math.cos(t) * 0.8, nor[q][1] * (0.25 + Math.sin(t)), nor[q][0] * (0.25 + Math.sin(t))]), [0, 0]]; }; const L = Math.max(1, Math.ceil(Math.hypot(OUTLINE[j][0] - OUTLINE[i][0], OUTLINE[j][1] - OUTLINE[i][1]) / 0.1)); for (let m = 0; m < L; m++) for (let k = 0; k < R; k++) { const mix = (w, k2) => { const a = at(i, k2), c = at(j, k2); return [a[0].map((v, h) => v + (c[0][h] - v) * w), unit(a[1].map((v, h) => v + (c[1][h] - v) * w)), [0, 0]]; }; b.quad(mix(m / L, k), mix((m + 1) / L, k), mix((m + 1) / L, k + 1), mix(m / L, k + 1)); } }
  // what's between them: strips across, given as a line of [z, y]
  const strip = (z0, y0, z1, y1, nv, nu = 12, x = I) => { const l = Math.hypot(z1 - z0, y1 - y0), nn = [0, -(z1 - z0) / l, (y1 - y0) / l]; b.sheet(nu, nv, (u, v) => [[(u * 2 - 1) * x, y0 + (y1 - y0) * v, z0 + (z1 - z0) * v], nn], (u, v) => [(u * 2 - 1) * x, y0 + (y1 - y0) * v]); };
  b.paint(M.BLACK, '#ffffff', 0.6); strip(0.235, 0.0, 0.235, 0.09, 2); strip(0.265, 0.09, 0.235, 0.09, 1);
  b.paint(M.FRONT, '#ffffff', 0.35); strip(0.265, 0.09, 0.265, 0.77, 12);
  b.paint(M.BLACK, '#ffffff', 0.5); strip(0.265, 0.77, 0.415, 0.845, 3); strip(0.415, 0.845, 0.425, 0.905, 1);
  b.paint(M.PANEL, '#ffffff', 0.28); strip(0.425, 0.905, 0.085, 1.0, 8, 16);
  b.paint(M.BLACK, '#ffffff', 0.7); strip(-0.075, 1.745, 0.262, 1.80, 5); strip(-0.40, 2.082, -0.44, 0.1, 6); strip(0.30, 2.076, -0.40, 2.082, 5);
  // screen surround: in the plane of the screen, a frame, a slope down to the glass, then the glass
  const T = SCREEN.tilt, c = Math.cos(T), sn = Math.sin(T), O = [0, SCREEN.y, SCREEN.z], pl = (x, y, d) => [x, O[1] + y * c + d * sn, O[2] - y * sn + d * c], face = [0, sn, c];
  const hw = SCREEN.w / 2, hh = SCREEN.h / 2, F = 0.032;
  const flat = (x0, x1, y0, y1, d, nu, nv) => b.sheet(nu, nv, (u, v) => [pl(x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, d), face], (u, v) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * v]);
  b.paint(M.BLACK, '#ffffff', 0.3); flat(-I, -hw - 0.012, -0.385, 0.385, F, 3, 14); flat(hw + 0.012, I, -0.385, 0.385, F, 3, 14); flat(-hw - 0.012, hw + 0.012, -0.385, -hh - 0.012, F, 12, 2); flat(-hw - 0.012, hw + 0.012, hh + 0.012, 0.385, F, 12, 2);
  const wall = (p, q, m) => b.sheet(12, 2, (u, v) => { const x = p[0] + (q[0] - p[0]) * u, y = p[1] + (q[1] - p[1]) * u, g = 0.012 * v; return [pl(x + Math.sign(m[0]) * -g, y + Math.sign(m[1]) * -g, F * v), unit(add([m[0], m[1] * c, -m[1] * sn], face, 0.4))]; }, () => [0, 0]);
  wall([-hw, -hh], [hw, -hh], [0, 1]); wall([-hw, hh], [hw, hh], [0, -1]); wall([-hw, -hh], [-hw, hh], [1, 0]); wall([hw, -hh], [hw, hh], [-1, 0]);
  b.paint(M.SCREEN, '#ffffff', 0.08); b.sheet(12, 16, (u, v) => { const x = u * 2 - 1, y = v * 2 - 1, d = 0.016 * (1 - x * x) * (1 - y * y * 0.6); return [pl(x * hw, y * hh, d - 0.004), unit(add(add(face, [1, 0, 0], x * 0.12), [0, c, -sn], y * 0.10))]; });
  // speaker behind a grille, in the shade under the sign
  b.paint(M.GRILLE, '#ffffff', 0.5); for (const s of [-1, 1]) b.sheet(4, 2, (u, v) => { const t = 0.2 + v * 0.5; return [[s * 0.19 + (u - 0.5) * 0.17, 1.745 + 0.055 * t - 0.002, -0.075 + 0.337 * t], unit([0, -0.337, 0.055])]; });
  // the sign: lit from behind, held by two metal rails
  b.paint(M.MARQUEE, '#ffffff', 0.25); b.sheet(24, 6, (u, v) => [[(u * 2 - 1) * I, 1.81 + v * 0.245, 0.295 + v * 0.010 + 0.006 * Math.sin(u * Math.PI)], unit([(u - 0.5) * -0.1, -0.04, 1])]);
  b.paint(M.METAL, '#ffffff', 0.3); b.box([0, 1.804, 0.30], [0.66, 0.016, 0.026], 0.005); b.box([0, 2.063, 0.308], [0.66, 0.016, 0.026], 0.005);
  // on the control panel: a stick and six buttons
  const ph = Math.atan2(0.095, 0.34), on = (x, t) => [x, 0.905 + 0.095 * t, 0.425 - 0.34 * t];
  b.place(on(-0.185, 0.47), () => {
    b.paint(M.BLACK, '#ffffff', 0.4).lathe([[0, 0.006], [0.034, 0.005], [0.040, 0]], 20); b.paint(M.METAL, '#ffffff', 0.2).tube([0, 0, 0], [0.006, 0.075, 0.004], 0.0062); b.paint(M.KEY, '#ffffff', 0.12).ball([0.0065, 0.088, 0.004], 0.0235, 20);
  }, 0, ph);
  const key = (x, t, m) => b.place(on(x, t), () => { b.paint(m, '#ffffff', 0.18).lathe([[0, 0.0135], [0.0135, 0.013], [0.0165, 0.011], [0.0170, 0.004]], 18); b.paint(m, '#ffffff', 0.3).lathe([[0.0250, 0], [0.0245, 0.003], [0.0215, 0.005], [0.0175, 0.0045]], 18); }, 0, ph);
  for (let i = 0; i < 3; i++) { key(0.045 + i * 0.075, 0.38 + i * 0.05, M.KEY); key(0.055 + i * 0.075, 0.62 + i * 0.05, M.KEY2); }
  for (const x of [-0.045, 0.0]) key(x - 0.01, 0.86, M.KEY2);
  // coin door
  b.paint(M.BLACK, '#ffffff', 0.45); b.box([0, 0.40, 0.268], [0.29, 0.36, 0.022], 0.007, 3); b.paint(M.METAL, '#ffffff', 0.35); for (const x of [-0.128, 0.128]) for (const y of [0.24, 0.56]) b.place([x, y, 0.279], () => b.lathe([[0, 0.0045], [0.004, 0.0035], [0.006, 0]], 10), 0, Math.PI / 2);
  for (const s of [-1, 1]) { b.paint(M.METAL, '#ffffff', 0.35); b.box([s * 0.062, 0.475, 0.281], [0.072, 0.092, 0.012], 0.005); b.paint(M.LAMP, '#ffffff', 0.3); b.box([s * 0.062, 0.475, 0.288], [0.050, 0.066, 0.008], 0.004); b.paint(M.METAL, '#ffffff', 0.3); b.box([s * 0.062, 0.315, 0.281], [0.078, 0.070, 0.010], 0.005); b.paint(M.BLACK, '#ffffff', 0.6); b.box([s * 0.062, 0.312, 0.2845], [0.058, 0.046, 0.008], 0.003); }
  b.paint(M.METAL, '#ffffff', 0.2); b.place([0, 0.395, 0.279], () => b.lathe([[0, 0.008], [0.009, 0.0075], [0.011, 0.005], [0.012, 0]], 16), 0, Math.PI / 2);
  return b.done();
}

/* ----------------------------------------------------------
   Toppers: what stands on each cabinet. Built around x = z = 0,
   feet at y = 0, about 0.36 tall. A picture cell is [column, row]
   of the sheet drawn in hall.js.
   ---------------------------------------------------------- */

const cell = (i, j, w = 1, h = 1) => (u, v) => [(i + u * w) / 4, (j + 1 - v * h) / 4];
const plinth = (b, hex) => b.paint(M.PAINT, hex, 0.3).lathe([[0, 0.030], [0.120, 0.030], [0.130, 0.022], [0.135, 0.022], [0.140, 0.014], [0.140, 0]], 36);

/** A ball of paper: a sphere pushed about along random folds. */
function crumpled(b, c, r) {
  let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, F = Array.from({ length: 46 }, () => [unit([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), 0.72 + rnd() * 0.24]);
  const at = (d) => { let k = 1, m = 1; for (const [f, h] of F) { const q = dot(d, f); if (q > h * 0.94) { const t = h / q; if (t < k) k = t; } m = Math.min(m, 0.9 + Math.abs(q) * 0.5); } return add(c, d, r * k * (0.93 + 0.07 * m)); }, S = 34, H = 20;
  const dir = (i, j) => { const a = i / S * Math.PI * 2, t = (j / H - 0.5) * Math.PI; return [Math.cos(t) * Math.sin(a), Math.sin(t), Math.cos(t) * Math.cos(a)]; };
  for (let j = 0; j < H; j++) for (let i = 0; i < S; i++) for (const q of [[[i, j], [i + 1, j], [i + 1, j + 1]], [[i, j], [i + 1, j + 1], [i, j + 1]]]) { const d = q.map((p) => dir(...p)), p = d.map(at), f = cross(sub(p[1], p[0]), sub(p[2], p[0])); if (Math.hypot(...f) < 1e-12) continue; const n = unit(f), o = dot(n, d[0]) < 0 ? n.map((x) => -x) : n; b.tri(...p.map((x, k) => [x, unit(add(o, d[k], 0.35)), [-1, -1]])); }
}

export const TOPPERS = {
  cards(b) {
    plinth(b, '#3A2A17'); [[-0.30, -0.105, -0.016, [2, 0]], [0, 0, 0, [1, 0]], [0.30, 0.105, 0.016, [0, 0]]].forEach(([a, x, z, p]) => b.place([x, 0.19 - Math.abs(a) * 0.045, z], () => { b.paint(M.PAINT, '#F6F1E4', 0.35).slab(rounded([[-0.085, -0.125, 0.018], [0.085, -0.125, 0.018], [0.085, 0.125, 0.018], [-0.085, 0.125, 0.018]], 4), 0.010, 0.002); b.paint(M.DECAL, '#F6F1E4', 0.35).sheet(1, 1, (u, v) => [[(u - 0.5) * 0.156, (v - 0.5) * 0.236, 0.0056], [0, 0, 1]], cell(...p)); }, -a));
  },
  grid(b) {
    plinth(b, '#20303A'); const D = [[3, 1], [0, 2], [1, 2], [0, 1], [1, 1], [2, 2], [2, 1], [3, 2], [0, 3]];
    for (let k = 0; k < 9; k++) { const i = k % 3, j = k / 3 | 0, hot = k === 4, hex = hot ? '#45D6A0' : (i + j) % 2 ? '#E9E4D4' : '#CFE7DB'; b.paint(M.DECAL, hex, 0.25).box([(i - 1) * 0.104, 0.082 + j * 0.104, hot ? 0.030 : 0], [0.098, 0.098, 0.098], 0.012, 3, cell(...D[k])); }
  },
  blocks(b) {
    plinth(b, '#1C2030'); b.paint(M.DECAL, '#C22E50', 0.22).box([-0.074, 0.105, 0], [0.144, 0.144, 0.144], 0.018, 3, cell(1, 3)); b.paint(M.DECAL, '#CF7A1E', 0.22).box([0.080, 0.105, 0.004], [0.144, 0.144, 0.144], 0.018, 3, cell(2, 3)); b.place([0.0, 0.258, 0], () => b.paint(M.DECAL, '#C9A227', 0.22).box([0, 0, 0], [0.150, 0.150, 0.150], 0.018, 3, cell(3, 3)), 0.10);
  },
  eight(b) {
    b.paint(M.CHROME, '#D9B25A', 0.22).lathe([[0, 0.020], [0.10, 0.020], [0.118, 0.012], [0.120, 0]], 36); b.lathe([[0.080, 0.02], [0.066, 0.040], [0.082, 0.062], [0.074, 0.062], [0.060, 0.045]], 36);
    b.paint(M.DECAL, '#0B0C10', 0.06).ball([0, 0.205, 0], 0.160, 48, (u, v) => { const a = (u - 0.5) * Math.PI * 2, t = (v - 0.5) * Math.PI, z = Math.cos(t) * Math.cos(a); return z > 0.2 ? cell(3, 0)(0.5 + Math.cos(t) * Math.sin(a) / 1.25, 0.5 + Math.sin(t) / 1.25) : [0.751, 0.249]; });
  },
  king(b) {
    b.paint(M.PAINT, '#DCC79C', 0.20).lathe([[0, 0], [0.105, 0], [0.110, 0.012], [0.110, 0.030], [0.096, 0.044], [0.090, 0.046], [0.094, 0.060], [0.080, 0.078], [0.052, 0.105], [0.040, 0.150], [0.034, 0.215], [0.034, 0.225], [0.062, 0.232], [0.066, 0.240], [0.060, 0.248], [0.046, 0.252], [0.046, 0.262], [0.036, 0.264], [0.044, 0.300], [0.060, 0.346], [0.058, 0.352], [0.044, 0.360], [0.016, 0.374], [0, 0.376]], 48);
    b.box([0, 0.408, 0], [0.018, 0.078, 0.018], 0.004); b.box([0, 0.414, 0], [0.054, 0.018, 0.018], 0.004);
  },
  tetro(b) {
    plinth(b, '#141A2C'); const s = 0.112, B = (x, y, hex) => b.paint(M.GLOW, hex, 0.12).box([x * s, 0.034 + (y + 0.5) * s, 0], [s * 0.97, s * 0.97, s * 0.97], 0.014, 3); B(-1, 0, '#9B4DFF'); B(0, 0, '#9B4DFF'); B(1, 0, '#9B4DFF'); B(0, 1, '#9B4DFF'); B(1, 1, '#19C8F0'); B(1, 2, '#19C8F0'); B(0, 2, '#19C8F0');
  },
  bin(b) {
    b.paint(M.PAINT, '#E4441C', 0.35).lathe([[0, 0.006], [0.082, 0.006], [0.086, 0], [0.090, 0.004], [0.116, 0.222]], 40); b.lathe([[0.110, 0.222], [0.084, 0.012], [0, 0.012]], 40); b.paint(M.CHROME, '#E8E8E8', 0.2).lathe([[0.115, 0.218], [0.123, 0.220], [0.124, 0.229], [0.117, 0.233], [0.110, 0.230], [0.108, 0.222]], 40);
    b.paint(M.PAINT, '#F4F0E6', 0.8); crumpled(b, [0.012, 0.268, 0.01], 0.088); crumpled(b, [0.175, 0.045, 0.05], 0.050);
  },
  bumper(b) {
    b.paint(M.PAINT, '#E9EDF5', 0.3).lathe([[0, 0], [0.150, 0], [0.156, 0.010], [0.150, 0.020], [0.100, 0.026], [0.092, 0.036], [0.092, 0.110]], 40); b.paint(M.CHROME, '#EDEDED', 0.12).lathe([[0.110, 0.104], [0.136, 0.110], [0.142, 0.117], [0.136, 0.124], [0.110, 0.126]], 40);
    b.paint(M.GLOW, '#FF4A2E', 0.15).lathe([[0.104, 0.126], [0.122, 0.134], [0.128, 0.148], [0.114, 0.168], [0.070, 0.184], [0, 0.188]], 40); b.paint(M.GLOW, '#FFC93A', 0.2); const P = []; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.030 : 0.070; P.push([Math.cos(a) * r, Math.sin(a) * r]); } b.place([0, 0.190, 0], () => b.slab(P, 0.014, 0.003), 0, -Math.PI / 2);
    b.paint(M.CHROME, '#F2F2F2', 0.04).ball([0.085, 0.244, 0.055], 0.058, 32); b.paint(M.CHROME, '#C8CCD4', 0.3).tube([0.085, 0.15, 0.055], [0.085, 0.20, 0.055], 0.006);
  },
  star(b) {
    plinth(b, '#23283C'); b.paint(M.GLOW, '#FFB020', 0.15); const P = []; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.075 : 0.165; P.push([Math.cos(a) * r, 0.18 + Math.sin(a) * r]); } b.slab(P, 0.07, 0.014);
  },
};
export const topper = (name) => { const b = new Build(); (TOPPERS[name] || TOPPERS.star)(b); return b.done(); };

/* ----------------------------------------------------------
   The room
   ---------------------------------------------------------- */

/** Rail, lamps and skirting along a wall from x0 to x1. The lamps are one mesh, lit in turn by the shader. */
export function rail(x0, x1) {
  const b = new Build(); b.paint(M.CHROME, '#C98F3C', 0.32); const R = [[-0.05, 0.05], [0, 0.05], [0.012, 0.044], [0.012, -0.044], [0, -0.05], [-0.05, -0.05]], y = 2.20, z = WALL + 0.05;
  R.forEach((p, i) => { const q = R[i + 1]; if (!q) return; const l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = [0, (p[0] - q[0]) / l * -1, (p[1] - q[1]) / l]; b.quad([[x0, y + p[1], z + p[0]], n], [[x1, y + p[1], z + p[0]], n], [[x1, y + q[1], z + q[0]], n], [[x0, y + q[1], z + q[0]], n]); });
  b.paint(M.PAINT, '#20222E', 0.4); b.box([(x0 + x1) / 2, 0.06, WALL + 0.012], [x1 - x0, 0.12, 0.024], 0.006); b.paint(M.LAMP, '#ffffff', 0.2);
  for (let i = Math.ceil(x0 / 0.1767); i * 0.1767 < x1; i++) { const x = i * 0.1767; b.paint(M.CHROME, '#C98F3C', 0.3); b.place([x, y, z + 0.012], () => b.lathe([[0.026, 0.0], [0.022, 0.012], [0.017, 0.014]], 14), 0, Math.PI / 2); b.paint(M.LAMP, '#ffffff', 0.2); const from = b.v.length; b.ball([x, y, z + 0.040], 0.0255, 14); for (let k = from; k < b.v.length; k += STRIDE) { b.v[k + 6] = i; b.v[k + 7] = 1; } }
  return b.done();
}

/** A bubblegum machine for each end of the row. */
export function gumball() {
  const b = new Build(); b.paint(M.PAINT, '#D8322A', 0.22).lathe([[0, 0], [0.19, 0], [0.20, 0.015], [0.19, 0.035], [0.10, 0.06], [0.045, 0.10], [0.036, 0.16], [0.036, 0.60], [0.05, 0.64], [0.11, 0.67], [0.135, 0.70], [0.150, 0.86], [0.140, 0.90], [0.125, 0.905]], 40);
  b.paint(M.CHROME, '#E8E8E8', 0.2); b.box([0, 0.79, 0.145], [0.10, 0.11, 0.024], 0.008); b.place([0, 0.80, 0.157], () => b.lathe([[0, 0.02], [0.026, 0.019], [0.030, 0.012], [0.030, 0]], 20), 0, Math.PI / 2); b.box([0, 0.80, 0.182], [0.058, 0.013, 0.012], 0.004); b.lathe([[0.128, 0.905], [0.134, 0.913], [0.128, 0.921]], 40);
  b.paint(M.PAINT, '#D8322A', 0.22).lathe([[0.112, 1.236], [0.120, 1.246], [0.100, 1.268], [0.040, 1.290], [0, 1.294]], 40); b.paint(M.CHROME, '#E8E8E8', 0.15).ball([0, 1.305, 0], 0.018, 16);
  const C = ['#F2C230', '#E2452F', '#2F9BD8', '#F4F1E8', '#46B36B', '#F28AB2', '#F07F1F']; let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, P = [];
  for (let t = 0; t < 9000 && P.length < 190; t++) { const p = [(rnd() - 0.5) * 0.36, 0.925 + rnd() * 0.225, (rnd() - 0.5) * 0.36], d = Math.hypot(p[0], p[1] - 1.075, p[2]); if (d > 0.158 || d < 0.085 && p[1] < 1.1 || P.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.031)) continue; P.push(p); }
  P.forEach((p, i) => b.paint(M.PAINT, C[i % 7], 0.18).ball(p, 0.0172, 8)); b.paint(M.BLACK, '#ffffff', 0.9).ball([0, 1.03, 0], 0.085, 12);
  const g = new Build(); g.paint(M.GLASS, '#ffffff', 0.03).ball([0, 1.075, 0], 0.182, 36);
  return { solid: b.done(), glass: g.done() };
}
