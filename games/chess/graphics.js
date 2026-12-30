/* ===========================================================
   CHESS — the set, in 3D. The pieces are turned and carved here
   from a few numbers, and lit with WebGL. No models, no images.

   One square is one unit. White sits at +z; a8 is at (-3.5, -3.5).
   =========================================================== */

(function (root) {
  'use strict';

  /* ---------- the sets ---------- */

  // kind: 0 wood, 1 marble, 2 lacquer, 3 metal. Colours are linear-ish RGB.
  const SETS = {
    walnut: { name: 'Walnut', chip: ['#D9B27C', '#5B3520'], board: 0, light: [0.44, 0.265, 0.120], dark: [0.135, 0.052, 0.022], frame: [0.10, 0.042, 0.02], men: [{ kind: 0, a: [0.80, 0.55, 0.29], b: [0.62, 0.36, 0.15], rough: 0.36 }, { kind: 0, a: [0.052, 0.030, 0.022], b: [0.10, 0.045, 0.026], rough: 0.26 }], table: [0.020, 0.052, 0.050], ink: [0.86, 0.68, 0.42] },
    marble: { name: 'Marble', chip: ['#EDEAE2', '#2F5B49'], board: 1, light: [0.285, 0.275, 0.235], dark: [0.022, 0.078, 0.056], frame: [0.035, 0.085, 0.066], men: [{ kind: 1, a: [0.86, 0.84, 0.79], b: [0.42, 0.42, 0.43], rough: 0.20 }, { kind: 1, a: [0.022, 0.030, 0.030], b: [0.30, 0.33, 0.30], rough: 0.14 }], table: [0.075, 0.046, 0.030], ink: [0.85, 0.82, 0.72] },
    club: { name: 'Club', chip: ['#EAE3C9', '#6F9152'], board: 2, light: [0.36, 0.305, 0.175], dark: [0.048, 0.105, 0.040], frame: [0.045, 0.050, 0.048], men: [{ kind: 2, a: [0.86, 0.79, 0.62], b: [0.86, 0.79, 0.62], rough: 0.32 }, { kind: 2, a: [0.026, 0.026, 0.030], b: [0.026, 0.026, 0.030], rough: 0.28 }], table: [0.040, 0.046, 0.058], ink: [0.84, 0.80, 0.66] },
    brass: { name: 'Brass', chip: ['#E3B65C', '#5E6A7C'], board: 1, light: [0.230, 0.265, 0.325], dark: [0.028, 0.038, 0.062], frame: [0.020, 0.024, 0.036], men: [{ kind: 3, a: [1.0, 0.70, 0.30], b: [1.0, 0.70, 0.30], rough: 0.24 }, { kind: 3, a: [0.30, 0.34, 0.42], b: [0.30, 0.34, 0.42], rough: 0.24 }], table: [0.022, 0.024, 0.040], ink: [0.86, 0.72, 0.46] },
  };

  /* ---------- turning and carving ---------- */

  /** A profile for the lathe, built from lines, beads and curves. Each run keeps its own normals, so edges stay crisp. */
  class Profile {
    constructor() { this.runs = []; this.r = 0; this.y = 0; }
    at(r, y) { this.r = r; this.y = y; return this; }
    run(points) { this.runs.push([[this.r, this.y], ...points]); [this.r, this.y] = points[points.length - 1]; return this; }
    to(r, y) { return this.run([[r, y]]); }
    curve(cr, cy, r, y, n = 12) { const a = this.r, b = this.y, p = []; for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; p.push([u * u * a + 2 * u * t * cr + t * t * r, u * u * b + 2 * u * t * cy + t * t * y]); } return this.run(p); }
    bead(y, out, n = 9) { const r = this.r, b = this.y, h = (y - b) / 2, p = []; for (let i = 1; i <= n; i++) { const a = -Math.PI / 2 + Math.PI * i / n; p.push([r + Math.cos(a) * out, b + h + Math.sin(a) * h]); } return this.run(p); }
    ball(cy, rad, from, n = 18) { const p = []; for (let i = 1; i <= n; i++) { const a = from + (Math.PI / 2 - from) * i / n; p.push([Math.max(0, Math.cos(a) * rad), cy + Math.sin(a) * rad]); } this.r = Math.cos(from) * rad; this.y = cy + Math.sin(from) * rad; return this.run(p); }
  }

  /** Spin a profile. `wave(angle, r, y)` may push the surface in and out. */
  function lathe(out, prof, wave, around = 56) {
    for (const run of prof.runs) {
      const n = run.length, norm = run.map((p, i) => { const a = run[Math.max(0, i - 1)], b = run[Math.min(n - 1, i + 1)]; let x = b[1] - a[1], y = a[0] - b[0]; const l = Math.hypot(x, y) || 1; return [x / l, y / l]; });
      const base = out.p.length / 6;
      for (let i = 0; i < n; i++) for (let k = 0; k <= around; k++) {
        const a = k / around * Math.PI * 2; let [r, y] = run[i], nr = norm[i][0], na = 0;
        if (wave) { const w = wave(a, r, y), d = (wave(a + 0.01, r, y) - wave(a - 0.01, r, y)) / 0.02; r *= w; na = -d * nr / Math.max(w, 0.2); }
        const c = Math.cos(a), s = Math.sin(a), nx = c * nr - s * na, nz = s * nr + c * na, l = Math.hypot(nx, nz, norm[i][1]) || 1;
        out.p.push(c * r, y, s * r, nx / l, norm[i][1] / l, nz / l);
      }
      for (let i = 0; i < n - 1; i++) for (let k = 0; k < around; k++) { const a = base + i * (around + 1) + k, b = a + around + 1; out.i.push(a, b, a + 1, a + 1, b, b + 1); }
    }
  }

  /** Skin a solid given as a function that is negative inside (surface nets). */
  function carve(out, f, lo, hi, step) {
    const n = lo.map((v, i) => Math.ceil((hi[i] - v) / step) + 1), [nx, ny, nz] = n, val = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1);
    const at = (x, y, z) => x + nx * (y + ny * z);
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) val[at(x, y, z)] = f(lo[0] + x * step, lo[1] + y * step, lo[2] + z * step);
    const C = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1], EDGE = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const e = step * 0.6;
    for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
      const o = at(x, y, z); let k = 0, sx = 0, sy = 0, sz = 0;
      for (const [a, b] of EDGE) {
        const va = val[o + C[a]], vb = val[o + C[b]];
        if ((va < 0) === (vb < 0)) continue;
        const t = va / (va - vb); k++;
        sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
      }
      if (!k) continue;
      const px = lo[0] + (x + sx / k) * step, py = lo[1] + (y + sy / k) * step, pz = lo[2] + (z + sz / k) * step;
      let gx = f(px + e, py, pz) - f(px - e, py, pz), gy = f(px, py + e, pz) - f(px, py - e, pz), gz = f(px, py, pz + e) - f(px, py, pz - e); const l = Math.hypot(gx, gy, gz) || 1;
      id[o] = out.p.length / 6; out.p.push(px, py, pz, gx / l, gy / l, gz / l);
    }
    const quad = (a, b, c, d, turn) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (turn) out.i.push(a, b, c, a, c, d); else out.i.push(a, c, b, a, d, c); };
    for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
      const o = at(x, y, z), v = val[o] < 0;
      if (v !== val[o + 1] < 0) quad(id[o], id[o - nx], id[o - nx - nx * ny], id[o - nx * ny], v);
      if (v !== val[o + nx] < 0) quad(id[o], id[o - nx * ny], id[o - nx * ny - 1], id[o - 1], v);
      if (v !== val[o + nx * ny] < 0) quad(id[o], id[o - 1], id[o - 1 - nx], id[o - nx], v);
    }
  }

  const foot = (r, h = 1) => new Profile().at(r - 0.02, 0).to(r, 0.02).bead(0.105 * h, 0.012).to(r - 0.035, 0.115 * h).bead(0.165 * h, 0.018).to(r - 0.075, 0.175 * h);
  const mesh = () => ({ p: [], i: [] });

  function pawn() {
    const m = mesh(), f = foot(0.30, 0.9);
    f.curve(0.135, 0.24, 0.098, 0.56).to(0.17, 0.575).bead(0.625, 0.016).to(0.10, 0.65).ball(0.765, 0.152, -0.86);
    lathe(m, f); return m;
  }
  function rook() {
    const m = mesh(), f = foot(0.345);
    f.curve(0.205, 0.28, 0.185, 0.66).to(0.235, 0.685).bead(0.73, 0.014).to(0.215, 0.745).curve(0.235, 0.77, 0.262, 0.83).to(0.262, 0.885).to(0.185, 0.885).to(0.18, 0.86).to(0, 0.855);
    lathe(m, f);
    const box = (v, h) => Math.abs(v) - h;
    carve(m, (x, y, z) => {
      const r = Math.hypot(x, z), a = Math.atan2(z, x), s = Math.PI / 3, g = Math.abs(((a / s) % 1 + 1) % 1 - 0.5) * s * r;
      const dx = Math.max(box(r - 0.222, 0.030), g - (s * r / 2 - 0.036)), dy = box(y - 0.915, 0.050);
      return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - 0.012;
    }, [-0.29, 0.84, -0.29], [0.29, 1.0, 0.29], 0.0135);
    return m;
  }
  function bishop() {
    const m = mesh(), f = foot(0.335);
    f.curve(0.135, 0.28, 0.105, 0.80).to(0.195, 0.82).bead(0.868, 0.016).to(0.125, 0.885).bead(0.92, 0.014).to(0.10, 0.94);
    lathe(m, f);
    lathe(m, new Profile().ball(1.325, 0.047, -1.2, 10));
    const nx = 0.62, ny = 0.785;                                                  // the mitre's cut, leaning back
    carve(m, (x, y, z) => {
      const t = (y - 0.93) / 0.36, w = t <= 0 || t >= 1 ? 0 : 0.163 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.72), r = Math.hypot(x, z);
      const body = t <= 0 ? 0.93 - y + r * 0.2 : t >= 1 ? y - 1.29 + r : (r - w) * 0.75, q = (x - 0.075) * nx * -1 + (y - 1.145) * ny;
      return Math.max(body, -Math.max(Math.abs(q) - 0.017, -(x + 0.015)));
    }, [-0.19, 0.91, -0.19], [0.19, 1.31, 0.19], 0.0105);
    return m;
  }
  function queen() {
    const m = mesh(), f = foot(0.365, 1.1);
    f.curve(0.145, 0.32, 0.115, 0.98).to(0.215, 1.0).bead(1.05, 0.017).to(0.14, 1.068).bead(1.105, 0.015).to(0.118, 1.12);
    lathe(m, f);
    const g = new Profile().at(0.118, 1.12).curve(0.135, 1.24, 0.222, 1.375, 14).to(0.196, 1.385).curve(0.15, 1.335, 0.10, 1.335, 6).curve(0.075, 1.40, 0, 1.415, 8);
    lathe(m, g, (a, r, y) => 1 + 0.085 * Math.max(0, (y - 1.22) / 0.16) * (r > 0.16 ? Math.pow(Math.abs(Math.cos(a * 4.5)), 0.8) - 0.6 : 0), 108);
    lathe(m, new Profile().ball(1.448, 0.052, -1.2, 12));
    return m;
  }
  function king() {
    const m = mesh(), f = foot(0.375, 1.15);
    f.curve(0.155, 0.34, 0.128, 1.05).to(0.225, 1.07).bead(1.122, 0.018).to(0.15, 1.14).bead(1.18, 0.016).to(0.128, 1.195).curve(0.145, 1.32, 0.205, 1.43).bead(1.462, 0.010).curve(0.13, 1.535, 0.05, 1.54);
    lathe(m, f);
    const bar = (x, y, z, a, b, c, r) => { const dx = Math.abs(x) - a + r, dy = Math.abs(y) - b + r, dz = Math.abs(z) - c + r; return Math.min(Math.max(dx, dy, dz), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) - r; };
    carve(m, (x, y, z) => Math.min(bar(x, y - 1.625, z, 0.030 + Math.abs(y - 1.645) * 0.17, 0.115, 0.030, 0.012), bar(x, y - 1.645, z, 0.088, 0.028 + Math.abs(x) * 0.17, 0.030, 0.012)), [-0.12, 1.49, -0.06], [0.12, 1.77, 0.06], 0.0098);
    return m;
  }

  // The knight's outline, facing left, before smoothing.
  const HORSE = [[-0.205, 0.17], [-0.235, 0.30], [-0.245, 0.42], [-0.205, 0.53], [-0.135, 0.625], [-0.105, 0.70], [-0.150, 0.725], [-0.215, 0.690], [-0.275, 0.655], [-0.335, 0.662], [-0.372, 0.715], [-0.366, 0.785], [-0.318, 0.860], [-0.258, 0.950], [-0.200, 1.040], [-0.135, 1.095], [-0.105, 1.185], [-0.070, 1.215], [-0.035, 1.125], [0.050, 1.095], [0.150, 1.005], [0.222, 0.865], [0.262, 0.70], [0.272, 0.52], [0.255, 0.34], [0.235, 0.17]];
  function knight() {
    const m = mesh(); lathe(m, foot(0.345).to(0.24, 0.19).to(0, 0.192));
    const line = [], n = HORSE.length;
    for (let i = 0; i < n; i++) { const [a, b, c, d] = [HORSE[(i + n - 1) % n], HORSE[i], HORSE[(i + 1) % n], HORSE[(i + 2) % n]]; if (i === n - 1) { line.push(b); continue; } for (let k = 0; k < 5; k++) { const t = k / 5; line.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t))); } }
    const reach = (x, y) => {                                                     // how deep inside the outline
      let best = 9, inside = false;
      for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
        const [ax, ay] = line[j], [bx, by] = line[i], dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
        best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
        if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
      }
      return inside ? best : -best;
    };
    const S = 0.006, X = -0.40, Y = 0.15, NX = 118, NY = 182, D = new Float32Array(NX * NY), H = new Float32Array(NX * NY), E = new Float32Array(NX * NY);
    const near = (x, y, a, b, r) => Math.max(0, 1 - Math.hypot(x - a, y - b) / r), mix = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
    const seg = (x, y, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - ax - dx * t, y - ay - dy * t); };
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const x = X + i * S, y = Y + j * S, k = j * NX + i, d = D[k] = reach(x, y);
      let h = mix(0.205, 0.120, (y - 0.2) / 0.62); h = mix(h, 0.082, (-0.12 - x) / 0.2 * (y > 0.6 ? 1 : 0)); if (y > 1.08) h = mix(h, 0.05, (y - 1.08) / 0.07);
      E[k] = mix(0.13, 0.085, (y - 0.5) / 0.4);
      h += 0.030 * Math.pow(near(x, y, -0.105, 0.845, 0.135), 0.7);                // cheek
      h += 0.020 * Math.pow(near(x, y, -0.196, 0.955, 0.042), 0.6) - 0.022 * near(x, y, -0.205, 0.915, 0.05);   // brow and eye
      h -= 0.030 * near(x, y, -0.326, 0.755, 0.030);                              // nostril
      h -= 0.024 * Math.max(0, 1 - seg(x, y, -0.372, 0.706, -0.262, 0.735) / 0.013);                          // mouth
      const back = seg(x, y, 0.03, 1.06, 0.16, 0.93) , mane = Math.min(back, seg(x, y, 0.16, 0.93, 0.228, 0.68), seg(x, y, 0.228, 0.68, 0.235, 0.34));
      if (y > 0.30 && x > -0.03) { const on = Math.max(0, 1 - mane / 0.105); h += on > 0 ? 0.012 - 0.022 * Math.pow(Math.abs(Math.sin((y * 1.0 - x * 0.75) * 34)), 6) : 0; }
      H[k] = h;
    }
    const grab = (A, x, y) => { const u = Math.max(0, Math.min(NX - 1.001, (x - X) / S)), v = Math.max(0, Math.min(NY - 1.001, (y - Y) / S)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * NX + i; return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + NX] * (1 - a) + A[k + NX + 1] * a) * b; };
    carve(m, (x, y, z) => { const d = grab(D, x, y), h = grab(H, x, y), e = grab(E, x, y), q = Math.max(0, 1 - d / e); return (Math.pow(Math.pow(q, 2.3) + Math.pow(Math.abs(z) / h, 2.3), 1 / 2.3) - 1) * 0.09; }, [-0.395, 0.165, -0.235], [0.295, 1.235, 0.235], 0.0135);
    return m;
  }

  /* ---------- shaders ---------- */

  const HEAD = `#version 300 es
    precision highp float; precision highp sampler2DShadow;
  `;
  const LIGHT = `
    uniform vec3 uEye, uSun; uniform vec2 uTurn; uniform highp sampler2DShadow uShade; uniform mat4 uSunVP; uniform float uOpen, uGlow;
    float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
      return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
    float fbm(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
    /** The room, as seen in a polished surface: a window up to the left, a softer lamp to the right. */
    vec3 room(vec3 d, float blur) {
      d.xz = vec2(d.x * uTurn.x - d.z * uTurn.y, d.x * uTurn.y + d.z * uTurn.x);
      vec3 c = mix(vec3(.030, .026, .024), vec3(.20, .21, .23), smoothstep(-.25, .95, d.y));
      float e = .03 + blur * .55; vec2 q = d.xy - vec2(-.48, .60), w = vec2(.20, .24);
      float win = smoothstep(e, -e, abs(q.x) - w.x) * smoothstep(e, -e, abs(q.y) - w.y) * smoothstep(-.35, .15, d.z + .25);
      win *= mix(smoothstep(.0, .022, abs(q.x)) * smoothstep(.0, .022, abs(q.y)), 1., smoothstep(.05, .3, blur));
      float lamp = smoothstep(e * 1.4, -e, length((d.xy - vec2(.74, .30)) * vec2(1., .8)) - .13) * smoothstep(-.6, .2, d.z);
      return c + vec3(1., .97, .90) * win * 2.6 / (1. + blur * 1.6) + vec3(1., .74, .48) * lamp * .95 / (1. + blur * 2.);
    }
    float shade(vec3 p, vec3 n) {
      if (uOpen > .5) return 1.;
      vec4 s = uSunVP * vec4(p + n * .035, 1.); vec3 c = s.xyz * .5 + .5; float t = 0., a = hash(floor(vec3(gl_FragCoord.xy, 1.))) * 6.283;
      for (int i = 0; i < 10; i++) { float k = float(i), r = sqrt((k + .5) / 10.) * .0052; float q = a + k * 2.39996; t += texture(uShade, vec3(c.xy + vec2(cos(q), sin(q)) * r, c.z - .0012)); }
      return t / 10.;
    }
    float ggx(float nh, float r) { float a = r * r, d = nh * nh * (a * a - 1.) + 1.; return a * a / (3.1416 * d * d); }
    vec3 tone(vec3 c) { c *= .92; c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
  `;

  const MAN_V = `${HEAD}
    layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; uniform mat4 uVP, uM; uniform float uMirror; out vec3 vP, vN, vO;
    void main() { vec4 w = uM * vec4(aP, 1.); vP = w.xyz; vN = mat3(uM) * aN; vO = aP; w.y *= uMirror; gl_Position = uVP * w; }`;
  const MAN_F = `${HEAD}
    in vec3 vP, vN, vO; out vec4 o; ${LIGHT}
    uniform int uKind; uniform vec3 uA, uB, uBounce; uniform float uRough, uMirror, uFade, uSeed, uWarm;
    void main() {
      if (uFade < 1. && hash(floor(vec3(gl_FragCoord.xy, 3.))) > uFade) discard;
      vec3 n = normalize(vN), v = normalize(uEye - vP), l = uSun; if (dot(n, v) < 0.) n = normalize(n - 1.02 * dot(n, v) * v);
      vec3 q = vO + uSeed, col = uA; float rough = uRough, metal = 0.;
      if (uKind == 0) {                                  // turned wood: rings around a trunk that isn't quite the axis
        vec3 g = vec3(q.x + .22, q.y * .16, q.z - .15); float ring = length(g.xz + .06 * vec2(noise(q * 2.3), noise(q * 2.3 + 9.))) * 17. + noise(vec3(q.x * 3., q.y * 1.3, q.z * 3.)) * 1.5;
        float r = fract(ring); r = smoothstep(0., .75, r) * smoothstep(1., .86, r);
        float pore = noise(vec3(q.x * 74., q.y * 6., q.z * 74.));
        col = mix(uA, uB, r * .62 + (pore - .5) * .30); rough += pore * .08;
      } else if (uKind == 1) {
        vec3 w = q * 2.1 + 1.6 * vec3(fbm(q * 2.4), fbm(q * 2.4 + 5.), fbm(q * 2.4 + 11.));
        float vein = pow(1. - abs(2. * fbm(w) - 1.), 11.), haze = fbm(q * 3.1 + 4.);
        col = mix(uA * (.86 + .26 * haze), uB, clamp(vein * .85, 0., 1.));
      } else if (uKind == 3) { metal = 1.; rough += .10 * noise(q * vec3(8., 70., 8.)) - .03; }
      float sun = shade(vP, n), nl = dot(n, l), nv = max(dot(n, v), .02); vec3 h = normalize(l + v), rd = reflect(-v, n);
      float wrap = uKind == 1 || uKind == 2 ? .18 : .06, dif = max(0., (nl + wrap) / (1. + wrap)) * mix(sun, 1., wrap * .5);
      float open = mix(.42, 1., smoothstep(-.02, .55, vP.y)) * mix(.72, 1., smoothstep(-1., .4, n.y));    // the board's own shadow, low down
      vec3 sky = mix(uBounce * .55 + .02, vec3(.40, .42, .46), n.y * .5 + .5) * open;
      vec3 f0 = mix(vec3(.045), uA, metal), F = f0 + (max(vec3(1. - rough), f0) - f0) * pow(1. - nv, 5.);
      vec3 lit = col * (1. - metal * .93) * (dif * vec3(1.42, 1.33, 1.18) + sky * .82);
      lit += room(rd, rough) * F * mix(.75, 1.25, metal) * mix(open, 1., .35);
      lit += F * ggx(max(dot(n, h), 0.), rough) * max(nl, 0.) * sun * .55;
      lit += vec3(.30, .36, .42) * pow(1. - nv, 3.5) * smoothstep(-.3, .7, n.y) * .20 * open;                                                // an edge of light, so dark men stay readable
      lit += uWarm * vec3(.10, .30, .26) * (.25 + pow(1. - nv, 2.));
      lit *= mix(.30, 1., smoothstep(.06, .52, nv));
    vec3 c = tone(lit);
      if (uMirror < 0.) { float k = uGlow * exp(-vP.y * 1.5); o = vec4(c * k, 1.); } else o = vec4(c, 1.);
    }`;

  const BOARD_F = `${HEAD}
    in vec3 vP, vN, vO; out vec4 o; ${LIGHT}
    uniform sampler2D uText; uniform sampler2D uMarks; uniform int uKind; uniform vec3 uA, uB, uFrame, uInk, uTable, uTint; uniform float uFlip, uRoom, uPulse;
    vec3 wood(vec3 c, vec2 p, float s) { p += s * vec2(3.7, 9.1); float w = noise(vec3(p * vec2(.6, 2.2), s)), r = sin((p.y * 13. + w * 7. + noise(vec3(p * vec2(1.2, 16.), s + 3.)) * 2.2)) * .5 + .5, pore = noise(vec3(p * vec2(5., 88.), s)); return c * (.74 + .36 * r * r + .24 * (pore - .5) + .22 * w); }
    vec3 stone(vec3 c, vec2 p, float s) { vec3 q = vec3(p * .85 + s * 4.3, s * 1.7), w = q + 1.3 * vec3(fbm(q * 1.7), fbm(q * 1.7 + 4.), 0.); float v = pow(1. - abs(2. * fbm(w * 1.4) - 1.), 9.); float lum = dot(c, vec3(.3, .6, .1)); return mix(c * (.80 + .42 * fbm(q * 3.)), lum > .4 ? vec3(.42, .40, .37) : vec3(.42, .50, .44), v * (lum > .4 ? .45 : .30)); }
    void main() {
      vec3 v = normalize(uEye - vP), n = normalize(vN), l = uSun, col; float rough = .22, gloss = 1., mark = 0.; vec3 add = vec3(0.);
      vec2 p = vP.xz; float far = length(p);
      if (uRoom > .5) {                                  // the table it stands on
        float g = noise(vec3(p * 46., 1.)) * .5 + noise(vec3(p * 9., 2.)) * .5; col = uTable * (.82 + .36 * g); rough = .62; gloss = .35;
        vec2 q = abs(p) - 4.4; float d = length(max(q, 0.)); col *= mix(.22, 1., smoothstep(0., 1.5, d));
      } else {
        vec2 a = abs(p); float edge = max(a.x, a.y);
        if (edge < 4. && n.y > .5) {
          vec2 c = floor(p + 4.), f = fract(p); float odd = mod(c.x + c.y, 2.), id = c.x + c.y * 8.; vec3 base = odd > .5 ? uB : uA;
          if (uKind == 0) col = wood(base, odd > .5 ? p : p.yx, id); else if (uKind == 1) col = stone(base, p, id); else col = base * (.95 + .1 * noise(vec3(p * 60., 0.)));
          vec2 e = min(f, 1. - f); float px = fwidth(p.x) + fwidth(p.y), seam = min(e.x, e.y); if (uKind != 2) col *= mix(.55, 1., smoothstep(.0, .010 + px * .5, seam));
          vec4 m = texelFetch(uMarks, ivec2(c), 0); vec2 u = f - .5; float r = length(u), aa = fwidth(r) + .002;
          vec3 go = vec3(.03, .36, .28), old = vec3(.78, .52, .10);
          if (m.r > .2 && m.r < .5) col = mix(col, old * (odd > .5 ? .62 : 1.), .46);
          else if (m.r > .5 && m.r < .9) col = mix(col, go * (odd > .5 ? .8 : 1.15), .62);
          else if (m.r > .9) { float k = 1. - smoothstep(.1, .72, r); col = mix(col, vec3(.78, .055, .03), k * .9); add += vec3(.35, .02, .01) * k; }
          if (m.b > .5) { float k = smoothstep(.36, .5, max(abs(u.x), abs(u.y))); col = mix(col, vec3(.95, .66, .12), .30 + .5 * k); add += vec3(.24, .15, .02) * (k + .3) * (.6 + .4 * uPulse); }
          if (m.a > .5) { float k = smoothstep(.445 - aa, .445, max(abs(u.x), abs(u.y))); col = mix(col, go, .35); add += vec3(.35, .75, .62) * k; }
          if (m.g > .2 && m.g < .8) { float k = 1. - smoothstep(.150 - aa, .150 + aa, r); col = mix(col, go * .9, k * .92); add += go * .12 * k; }
          else if (m.g > .8) { float k = (1. - smoothstep(.485 - aa, .485, r)) * smoothstep(.400 - aa, .400, r); col = mix(col, go * .9, k * .92); add += go * .16 * k; }
        } else {
          vec2 q = a.x > a.y ? p.yx : p; col = uKind == 1 ? stone(uFrame, p, 71.) : wood(uFrame, q, 71.);
          float t = abs(edge - 4.045); if (n.y > .5) { col = mix(uInk * .75, col, smoothstep(.008, .008 + fwidth(edge), t)); }
          vec2 w = (p * uFlip + 4.6) / 9.2; w.x = w.x * .5 + (uFlip < 0. ? .5 : 0.); if (n.y > .5) col = mix(col, uInk, texture(uText, w).r * .85);
        }
      }
      float sun = shade(vP, n), nl = max(dot(n, l), 0.), nv = max(dot(n, v), .02); vec3 h = normalize(l + v);
      float F = .045 + .72 * pow(1. - nv, 5.);
      vec3 lit = col * (nl * sun * vec3(1.42, 1.33, 1.18) + vec3(.25, .26, .285)) + room(reflect(-v, n), rough) * F * gloss * .8 + ggx(max(dot(n, h), 0.), rough + .12) * F * nl * sun * .35 * gloss + add;
      if (uRoom > .5) lit *= 1. - smoothstep(4.5, 17., far);
      o = vec4(tone(lit), 1.);
    }`;
  const FLAT_V = `${HEAD} layout(location=0) in vec3 aP; uniform mat4 uVP, uM; void main() { gl_Position = uVP * uM * vec4(aP, 1.); }`;
  const DARK_F = `${HEAD} out vec4 o; void main() { o = vec4(1.); }`;
  const SOFT_V = `${HEAD} layout(location=0) in vec3 aP; uniform mat4 uVP; uniform vec4 uAt; uniform vec2 uLong; out vec2 vU; void main() { vU = aP.xz; vec2 p = aP.xz * uAt.w; gl_Position = uVP * vec4(uAt.x + p.x, .004, uAt.z + p.y, 1.); }`;
  const SOFT_F = `${HEAD} in vec2 vU; uniform float uK; out vec4 o; void main() { float r = length(vU); o = vec4(vec3(1. - uK * pow(max(0., 1. - r), 1.6)), 1.); }`;

  /* ---------- small sums ---------- */

  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
  const lerp = (a, b, t) => a + (b - a) * t;
  const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const looking = (r, u, b, e) => new Float32Array([r[0], u[0], b[0], 0, r[1], u[1], b[1], 0, r[2], u[2], b[2], 0, -(r[0] * e[0] + r[1] * e[1] + r[2] * e[2]), -(u[0] * e[0] + u[1] * e[1] + u[2] * e[2]), -(b[0] * e[0] + b[1] * e[1] + b[2] * e[2]), 1]);

  const HIGH = [0, 0.92, 1.21, 1.37, 0.98, 1.50, 1.76];      // how tall each piece stands
  const SHADE = 1536;

  class Scene {
    constructor(canvas) {
      this.canvas = canvas; this.w = this.h = 1; this.dpr = 1; this.set = SETS.walnut;
      this.marks = new Uint8Array(256); this.fresh = true; this.view = { az: 0, el: 0.9, dist: 17, flat: 0, face: 0, rect: [0, 0, 1, 1], zoom: 1 }; this.pulse = 0;
      const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: true, stencil: true, powerPreference: 'high-performance' });
      if (!gl) { this.c = canvas.getContext('2d'); return; }
      this.shapes = [null, pawn(), knight(), bishop(), rook(), queen(), king()];
      this.build();
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
      canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.build(); this.fresh = true; if (this.onback) this.onback(); });
    }

    build() {
      const gl = this.gl;
      const make = (vs, fs) => {
        const p = gl.createProgram();
        for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
        gl.linkProgram(p); const u = {};
        for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
        return { p, u };
      };
      this.man = make(MAN_V, MAN_F); this.brd = make(MAN_V, BOARD_F); this.dark = make(FLAT_V, DARK_F); this.soft = make(SOFT_V, SOFT_F);
      const load = (m) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.p), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.i), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); return { v, n: m.i.length }; };
      this.men = this.shapes.map((s) => s && load(s));
      const face = (m, q, n) => { const b = m.p.length / 6; q.forEach((p) => m.p.push(...p, ...n)); m.i.push(b, b + 1, b + 2, b, b + 2, b + 3); };
      const slab = (out, top, low, bev) => { const m = mesh(), a = out - bev; face(m, [[-a, top, -a], [-a, top, a], [a, top, a], [a, top, -a]], [0, 1, 0]); for (let k = 0; k < 4; k++) { const c = [1, 0, -1, 0][k], s = [0, 1, 0, -1][k], P = (x, y, z) => [x * c - z * s, y, x * s + z * c]; face(m, [P(-a, top, a), P(-out, top - bev, out), P(out, top - bev, out), P(a, top, a)], [-s * 0.7, 0.7, c * 0.7]); face(m, [P(-out, top - bev, out), P(-out, low, out), P(out, low, out), P(out, top - bev, out)], [-s, 0, c]); } return m; };
      this.slab = load(slab(4.55, 0, -0.42, 0.05));
      const top = mesh(); face(top, [[-4.5, 0, -4.5], [-4.5, 0, 4.5], [4.5, 0, 4.5], [4.5, 0, -4.5]], [0, 1, 0]); this.top = load(top);
      const room = mesh(); face(room, [[-60, -0.42, -60], [-60, -0.42, 60], [60, -0.42, 60], [60, -0.42, -60]], [0, 1, 0]); this.floor = load(room);
      const blob = mesh(); face(blob, [[-1, 0, -1], [-1, 0, 1], [1, 0, 1], [1, 0, -1]], [0, 1, 0]); this.blob = load(blob);

      const tex = (filter) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
      this.shadeTex = tex(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADE, SHADE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      this.shadeFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadeFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadeTex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.markTex = tex(gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 8, 8, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.marks);

      // Letters and numbers round the frame, once for each side of the board.
      const S = 1024, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = S * 2; c.height = S;
      g.fillStyle = '#000'; g.fillRect(0, 0, S * 2, S); g.fillStyle = '#fff'; g.font = '600 31px Optima, Candara, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const at = (v) => (v + 4.6) / 9.2 * S;
      for (let side = 0; side < 2; side++) for (let i = 0; i < 8; i++) { g.fillText('abcdefgh'[side ? 7 - i : i], side * S + at(i - 3.5), at(4.29)); g.fillText(side ? i + 1 : 8 - i, side * S + at(-4.29), at(i - 3.5)); }
      this.textTex = tex(gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D);
    }

    resize(w, h, dpr) { this.w = w; this.h = h; this.dpr = dpr; const a = Math.round(w * dpr), b = Math.round(h * dpr); if (this.canvas.width !== a || this.canvas.height !== b) { this.canvas.width = a; this.canvas.height = b; } }
    wear(id) { this.set = SETS[id] || SETS.walnut; }

    /** Work out the camera so that the board fills `view.rect`, whatever the angle. */
    aim() {
      const { az, el, dist, flat, rect: [x, y, w, h], zoom } = this.view, ce = Math.cos(el), se = Math.sin(el), b = [Math.sin(az) * ce, se, Math.cos(az) * ce], r = [Math.cos(az), 0, -Math.sin(az)], u = cross(b, r);
      const eye = b.map((v) => v * dist), V = looking(r, u, b, eye); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      const see = (px, py, pz) => { const X = V[0] * px + V[4] * py + V[8] * pz + V[12], Y = V[1] * px + V[5] * py + V[9] * pz + V[13], Z = -(V[2] * px + V[6] * py + V[10] * pz + V[14]); return [X / Z, Y / Z]; };
      const tall = 1.15 * (1 - flat);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const [k, t] of [[4.56, -0.1], [3.85, tall]]) { const [a, c] = see(sx * k, t, sz * k); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, c); y1 = Math.max(y1, c); }
      const f = Math.min(w / (x1 - x0), h / (y1 - y0)) * zoom, ox = x + w / 2 - f * (x0 + x1) / 2, oy = y + h / 2 + f * (y0 + y1) / 2, W = this.w, H = this.h, n = Math.max(1, dist - 14), z = dist + 70;
      const P = new Float32Array([2 * f / W, 0, 0, 0, 0, 2 * f / H, 0, 0, 1 - 2 * ox / W, 2 * oy / H - 1, -(z + n) / (z - n), -1, 0, 0, -2 * z * n / (z - n), 0]);
      return (this.cam = { eye, r, u, b, V, f, ox, oy, VP: mul(P, V), see });
    }
    /** Where a point in the room lands on the screen, and back again onto the board. */
    toScreen(x, y, z) { const c = this.cam, [a, b] = c.see(x, y, z); return [c.ox + a * c.f, c.oy - b * c.f]; }
    toBoard(px, py, high = 0) { const c = this.cam, a = (px - c.ox) / c.f, b = -(py - c.oy) / c.f, d = [0, 1, 2].map((i) => c.r[i] * a + c.u[i] * b - c.b[i]), t = (high - c.eye[1]) / d[1]; return [c.eye[0] + d[0] * t, c.eye[2] + d[2] * t]; }

    /** Stand a piece in the room. When the view goes flat the pieces lie back, so each shows its profile. */
    place(m) {
      const { flat: k, face } = this.view, r = [Math.cos(face), 0, -Math.sin(face)], a = [-Math.sin(face), 0, -Math.cos(face)], th = k * Math.PI / 2, c = Math.cos(th), s = Math.sin(th);
      let X = r, Y = [a[0] * s, c, a[2] * s], Z = [-a[0] * c, s, -a[2] * c];
      const yaw = (m.t === 2 ? 0.42 : m.t === 3 ? 0.35 : 0) * (1 - k), cy = Math.cos(yaw), sy = Math.sin(yaw); [X, Z] = [X.map((v, i) => v * cy + Z[i] * sy), Z.map((v, i) => v * cy - X[i] * sy)];
      let lift = m.y || 0;
      if (m.fall) { const q = m.fall * 1.50 * (m.lean || 1), cq = Math.cos(q), sq = Math.sin(q); [X, Y] = [X.map((v, i) => v * cq - Y[i] * sq), Y.map((v, i) => v * cq + X[i] * sq)]; lift += Math.sin(m.fall * Math.PI / 2) * 0.33 * (1 - k); }
      const z = lerp(1.1, [0, 0.82, 0.76, 0.67, 0.73, 0.61, 0.525][m.t], k) * (m.size || 1), down = k * HIGH[m.t] * z * 0.5;
      const o = new Float32Array(16); for (let i = 0; i < 3; i++) { o[i] = X[i] * z; o[4 + i] = Y[i] * z; o[8 + i] = Z[i] * z; }
      o[12] = m.x - a[0] * down; o[13] = lift + k * 0.27; o[14] = m.z - a[2] * down; o[15] = 1; return o;
    }

    lights(prog) {
      const gl = this.gl, { u } = prog, a = this.view.face;
      gl.uniform3fv(u.uEye, this.cam.eye); gl.uniform3fv(u.uSun, this.sun); gl.uniform2f(u.uTurn, Math.cos(a), Math.sin(a)); gl.uniformMatrix4fv(u.uSunVP, false, this.sunVP); gl.uniform1i(u.uShade, 0); gl.uniform1f(u.uOpen, 0);
    }
    paintMan(m, M) {
      const gl = this.gl, u = this.man.u, k = this.set.men[m.c];
      gl.uniformMatrix4fv(u.uM, false, M); gl.uniform1i(u.uKind, k.kind); gl.uniform3fv(u.uA, k.a); gl.uniform3fv(u.uB, k.b); gl.uniform1f(u.uRough, k.rough); gl.uniform1f(u.uFade, m.fade === undefined ? 1 : m.fade); gl.uniform1f(u.uSeed, (m.seed || 0) * 1.7 + 3); gl.uniform1f(u.uWarm, m.warm || 0);
      gl.bindVertexArray(this.men[m.t].v); gl.drawElements(gl.TRIANGLES, this.men[m.t].n, gl.UNSIGNED_INT, 0);
    }

    draw(men) {
      if (this.c) { this.plain(men); return; }
      if (this.lost) return;
      const gl = this.gl, S = this.set, cam = this.aim(), face = this.view.face, k = this.view.flat;
      // The window stays over the player's left shoulder.
      const l = unit([-0.50 - 0.05 * k, 0.98 + k * 0.5, -0.12 - 0.12 * k]); this.sun = [l[0] * Math.cos(face) + l[2] * Math.sin(face), l[1], -l[0] * Math.sin(face) + l[2] * Math.cos(face)];
      const b = this.sun, r = unit(cross([0, 0, 1], b)), u = cross(b, r), R = 6.9, sv = looking(r, u, b, b.map((v) => v * 12));
      this.sunVP = mul(new Float32Array([1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -1 / 10, 0, 0, 0, -1.2, 1]), sv);
      const all = men.map((m) => ({ m, M: this.place(m), d: Math.hypot(m.x - cam.eye[0], m.z - cam.eye[2]) })).sort((a, c) => a.d - c.d);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST); gl.depthMask(true);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadeFb); gl.viewport(0, 0, SHADE, SHADE); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.dark.p); gl.uniformMatrix4fv(this.dark.u.uVP, false, this.sunVP); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
      for (const { m, M } of all) { if (m.fade !== undefined && m.fade < 0.5) continue; gl.uniformMatrix4fv(this.dark.u.uM, false, M); gl.bindVertexArray(this.men[m.t].v); gl.drawElements(gl.TRIANGLES, this.men[m.t].n, gl.UNSIGNED_INT, 0); }
      const one = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      gl.uniformMatrix4fv(this.dark.u.uM, false, one); gl.bindVertexArray(this.slab.v); gl.drawElements(gl.TRIANGLES, this.slab.n, gl.UNSIGNED_INT, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clearColor(0, 0, 0, 1); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.markTex);
      if (this.fresh) { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 8, 8, gl.RGBA, gl.UNSIGNED_BYTE, this.marks); this.fresh = false; }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.textTex); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.shadeTex);

      const q = this.brd.u; gl.useProgram(this.brd.p); this.lights(this.brd);
      gl.uniformMatrix4fv(q.uVP, false, cam.VP); gl.uniformMatrix4fv(q.uM, false, one); gl.uniform1f(q.uMirror, 1); gl.uniform1i(q.uText, 1); gl.uniform1i(q.uMarks, 2); gl.uniform1i(q.uKind, S.board); gl.uniform3fv(q.uA, S.light); gl.uniform3fv(q.uB, S.dark); gl.uniform3fv(q.uFrame, S.frame); gl.uniform3fv(q.uInk, S.ink); gl.uniform3fv(q.uTable, S.table); gl.uniform1f(q.uFlip, Math.cos(this.view.az) < 0 ? -1 : 1); gl.uniform1f(q.uPulse, this.pulse);
      gl.uniform1f(q.uRoom, 1); gl.bindVertexArray(this.floor.v); gl.drawElements(gl.TRIANGLES, this.floor.n, gl.UNSIGNED_INT, 0);
      gl.uniform1f(q.uRoom, 0); gl.bindVertexArray(this.slab.v); gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.ALWAYS, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE); gl.drawElements(gl.TRIANGLES, this.slab.n, gl.UNSIGNED_INT, 0);

      // Mark where the polished top is, then draw the men upside down inside it.
      const shine = (S.board === 2 ? 0.10 : S.board === 1 ? 0.34 : 0.24) * (1 - k);
      if (shine > 0.01) {
        gl.useProgram(this.dark.p); gl.uniformMatrix4fv(this.dark.u.uVP, false, cam.VP); gl.uniformMatrix4fv(this.dark.u.uM, false, one); gl.colorMask(false, false, false, false); gl.depthFunc(gl.LEQUAL); gl.stencilFunc(gl.ALWAYS, 1, 255); gl.bindVertexArray(this.top.v); gl.drawElements(gl.TRIANGLES, this.top.n, gl.UNSIGNED_INT, 0); gl.colorMask(true, true, true, true); gl.depthFunc(gl.LESS);
        gl.clear(gl.DEPTH_BUFFER_BIT); gl.stencilFunc(gl.EQUAL, 1, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        this.begin(cam.VP, -1, shine, S); gl.uniform3f(this.man.u.uEye, cam.eye[0], -cam.eye[1], cam.eye[2]);
        for (const { m, M } of all) this.paintMan(m, M);
        gl.clear(gl.DEPTH_BUFFER_BIT);
      }
      gl.disable(gl.STENCIL_TEST);

      gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR, gl.ZERO); gl.disable(gl.DEPTH_TEST); gl.useProgram(this.soft.p); gl.uniformMatrix4fv(this.soft.u.uVP, false, cam.VP); gl.bindVertexArray(this.blob.v);
      for (const { m } of all) { const y = m.y || 0; gl.uniform4f(this.soft.u.uAt, m.x, 0, m.z, 0.52 + y * 0.2); gl.uniform1f(this.soft.u.uK, 0.62 * (1 - k * 0.75) * (m.fade === undefined ? 1 : m.fade) / (1 + y * 4)); gl.drawElements(gl.TRIANGLES, this.blob.n, gl.UNSIGNED_INT, 0); }
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);

      this.begin(cam.VP, 1, 0, S);
      for (const { m, M } of all) this.paintMan(m, M);
    }
    begin(VP, mirror, glow, S) { const gl = this.gl, u = this.man.u; gl.useProgram(this.man.p); this.lights(this.man); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform1f(u.uMirror, mirror); gl.uniform1f(u.uGlow, glow); gl.uniform3f(u.uBounce, ...S.light.map((v, i) => (v + S.dark[i]) / 2)); }

    /** One piece on its own with a clear background, as a data URL: for captured men and the promotion choice. */
    portrait(t, c, size = 192) {
      const o = document.createElement('canvas'), g = o.getContext('2d'); o.width = o.height = size;
      if (!this.gl) { g.font = `${size * 0.86}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = c ? '#4a4340' : '#f3e6cc'; g.fillText('.♟♞♝♜♛♚'[t] + '\uFE0E', size / 2, size * 0.54); return o.toDataURL(); }
      const gl = this.gl, N = size * 2, keep = [this.view, this.w, this.h];
      const fb = gl.createFramebuffer(), col = gl.createTexture(), dep = gl.createRenderbuffer(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, col); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, N, N);
      gl.bindRenderbuffer(gl.RENDERBUFFER, dep); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, N, N); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, col, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dep);
      this.view = { az: 0, el: 0.16, dist: 14, flat: 0, face: 0, rect: [0, 0, 1, 1], zoom: 1 }; this.w = this.h = 1; this.aim(); this.sun = unit([-0.5, 0.75, 0.62]); this.sunVP = new Float32Array(16);
      // Frame just the piece.
      const tall = HIGH[t], [, y0] = this.cam.see(0, 0, 0.3), [, y1] = this.cam.see(0, tall + 0.03, -0.25), mid = (y0 + y1) / 2, f = 0.92 / Math.max(y1 - y0 + 0.004, 0.8 / 14), P = new Float32Array([2 * f, 0, 0, 0, 0, 2 * f, 0, 0, 0, 2 * f * mid, -1.35, -1, 0, 0, -11.7, 0]);
      gl.viewport(0, 0, N, N); gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.bindTexture(gl.TEXTURE_2D, this.shadeTex);
      this.begin(mul(P, this.cam.V), 1, 0, this.set); gl.uniform1f(this.man.u.uOpen, 1); const m = { t, c, x: 0, z: 0 }; this.paintMan(m, this.place(m));
      const px = new Uint8Array(N * N * 4), im = new ImageData(N, N); gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px); for (let y = 0; y < N; y++) im.data.set(px.subarray((N - 1 - y) * N * 4, (N - y) * N * 4), y * N * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(col); gl.deleteRenderbuffer(dep); [this.view, this.w, this.h] = keep;
      const big = document.createElement('canvas'); big.width = big.height = N; big.getContext('2d').putImageData(im, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, size, size); return o.toDataURL();
    }

    /** Without WebGL: a plain board from above, still playable. */
    plain(men) {
      this.view.el = Math.PI / 2 - 0.0001; this.view.flat = 1; this.view.dist = 40; this.aim(); const g = this.c, d = this.dpr; g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#14191a'; g.fillRect(0, 0, this.w, this.h);
      const a = this.toScreen(-0.5, 0, 0), b = this.toScreen(0.5, 0, 0), s = Math.abs(b[0] - a[0]); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${s * 0.86}px serif`;
      for (let i = 0; i < 64; i++) { const [x, y] = this.toScreen((i & 7) - 3.5, 0, (i >> 3) - 3.5), m = this.marks.subarray(i * 4, i * 4 + 4); g.fillStyle = m[0] > 220 ? '#c43b2a' : m[2] || m[0] > 60 && m[0] < 120 ? '#c79a3c' : m[0] ? '#4fa690' : ((i & 7) + (i >> 3)) % 2 ? this.set.chip[1] : this.set.chip[0]; g.fillRect(x - s / 2, y - s / 2, s + 0.5, s + 0.5); if (m[1]) { g.fillStyle = 'rgba(20,130,105,.8)'; g.beginPath(); g.arc(x, y, s * (m[1] > 200 ? 0.46 : 0.15), 0, 7); g.fill(); } }
      for (const m of men) { const [x, y] = this.toScreen(m.x, 0, m.z); g.globalAlpha = m.fade === undefined ? 1 : m.fade; g.lineWidth = 2.5; g.strokeStyle = m.c ? '#d8c9ae' : '#2a2320'; g.fillStyle = m.c ? '#1d1816' : '#fff6e2'; const ch = '.♟♞♝♜♛♚'[m.t] + '\uFE0E'; g.strokeText(ch, x, y); g.fillText(ch, x, y); } g.globalAlpha = 1;
    }
  }

  root.Graphics = { Scene, SETS, HIGH };
})(typeof self !== 'undefined' ? self : this);
