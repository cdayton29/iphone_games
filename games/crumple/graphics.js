/* ===========================================================
   CRUMPLE — drawing. The light in each room was traced ahead of
   time (light/*.webp); this adds what moves: reflections in the
   floor, shadows, shine, glow and the grade.
   =========================================================== */

(function (root) {
  'use strict';

  const R = root.Rooms, SHADE = 1024, MAX = 48, BLOBS = 14;

  /* ---------- small sums ---------- */

  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
  const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const looking = (r, u, b, e) => new Float32Array([r[0], u[0], b[0], 0, r[1], u[1], b[1], 0, r[2], u[2], b[2], 0, -(r[0] * e[0] + r[1] * e[1] + r[2] * e[2]), -(u[0] * e[0] + u[1] * e[1] + u[2] * e[2]), -(b[0] * e[0] + b[1] * e[1] + b[2] * e[2]), 1]);
  const ONE = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  /** Place a thing: position, turn about y, then tip about x and z. */
  function place(x, y, z, ry = 0, rx = 0, rz = 0, s = 1) { const a = Math.cos(ry), b = Math.sin(ry), c = Math.cos(rx), d = Math.sin(rx), e = Math.cos(rz), f = Math.sin(rz); return new Float32Array([(a * e + b * d * f) * s, c * f * s, (-b * e + a * d * f) * s, 0, (-a * f + b * d * e) * s, c * e * s, (b * f + a * d * e) * s, 0, b * c * s, -d * s, a * c * s, 0, x, y, z, 1]); }
  /** The same from a quaternion, for anything that tumbles. */
  function tumble(p, q, s = 1) { const [x, y, z, w] = q; return new Float32Array([(1 - 2 * (y * y + z * z)) * s, 2 * (x * y + z * w) * s, 2 * (x * z - y * w) * s, 0, 2 * (x * y - z * w) * s, (1 - 2 * (x * x + z * z)) * s, 2 * (y * z + x * w) * s, 0, 2 * (x * z + y * w) * s, 2 * (y * z - x * w) * s, (1 - 2 * (x * x + y * y)) * s, 0, p[0], p[1], p[2], 1]); }

  /* ---------- shaders ---------- */

  const HEAD = `#version 300 es
    precision highp float; precision highp int; precision highp sampler2DShadow;
  `;
  const MAIN_V = `${HEAD}
    layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aT; layout(location=3) in vec2 aL; layout(location=4) in float aM;
    uniform mat4 uVP, uM; uniform float uMirror; uniform vec4 uA[${MAX}], uB[${MAX}];
    out vec3 vP, vN, vO; out vec2 vT, vL; flat out vec4 vA, vB;
    void main() { vec4 w = uM * vec4(aP, 1.); vP = w.xyz; vN = mat3(uM) * aN; vO = aP; vT = aT; vL = aL; int m = int(aM + .5); vA = uA[m]; vB = uB[m]; w.y *= uMirror; gl_Position = uVP * w; }`;
  const MAIN_F = `${HEAD}
    in vec3 vP, vN, vO; in vec2 vT, vL; flat in vec4 vA, vB; out vec4 o;
    uniform sampler2D uLight, uPics, uNoise, uRefl; uniform samplerCube uEnv; uniform sampler2DShadow uShade;
    uniform mat4 uSunVP; uniform vec3 uEye, uKey, uAmb[6], uEnvAt; uniform vec2 uSize; uniform float uMax, uDyn, uMirror, uTime, uShineOn, uShadeK, uGain, uFade; uniform vec4 uBlob[${BLOBS}]; uniform int uBlobs;
    vec3 enc(vec3 c) { return sqrt(max(c, 0.) / (1. + max(c, 0.))); }
    vec3 dec(vec3 e) { e *= e; return e / max(1. - e, .004); }
    vec4 N(vec2 p) { return texture(uNoise, p); }
    float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
    float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    vec3 env(vec3 d, float rough) {                 // the room as a box, so reflections sit where they should
      vec3 a = (vec3(3.1, 2.8, 1.4) - vP) / d, b = (vec3(-3.1, 0., -6.1) - vP) / d, m = max(a, b); float t = min(min(m.x, m.y), m.z); vec3 q = vP + d * t - uEnvAt; return dec(textureLod(uEnv, q, sqrt(rough) * 5.6).rgb); }
    /** City lights going by a carriage window. */
    vec3 passing(vec3 p) {
      float s = p.x > 0. ? 1. : 2., z = p.z; vec3 c = mix(vec3(.10, .055, .10), vec3(.012, .018, .05), smoothstep(.9, 1.9, p.y));
      for (int i = 0; i < 3; i++) { float k = float(i), far = 3. - k, x = z * far * .55 + uTime * (1.2 + k * k * 1.8) + s * 31. + k * 17., w = .5 + k * .25, id = floor(x / w), f = fract(x / w), h = .75 + h1(id + k * 9.) * (.85 - k * .22) - k * .05; if (p.y < h) { c = vec3(.012, .014, .026) * (1. + k * .3); vec2 g = vec2(f * w * 16. / (1. + k * .4), p.y * 26. / (1. + k * .5)), gi = floor(g), gf = fract(g); float on = step(.60 + k * .06, h2(gi + id * 7. + k * 3.)); c += on * step(.22, gf.x) * step(.25, gf.y) * mix(vec3(1., .62, .26), vec3(.55, .75, 1.), step(.85, h2(gi.yx + id))) * (.45 + k * .35); } }
      float x = z * .5 + uTime * 9. + s * 5., id = floor(x / 7.), f = (fract(x / 7.) - .5) * 7.; c += vec3(1., .72, .38) * 5. * smoothstep(.40, .0, length(vec2(f * .5, (p.y - 1.52) * 2.6))) * step(.25, h1(id)); return c; }
    float ggx(float nh, float r) { float a = r * r, d = nh * nh * (a * a - 1.) + 1.; return a * a / (3.1416 * d * d + 1e-5); }
    void main() {
      if (uFade < 1. && h2(floor(gl_FragCoord.xy)) > uFade) discard;
      vec3 n = normalize(vN), v = normalize(uEye - vP), c = vA.rgb, p = uDyn > .5 ? vO : vP; float rough = vA.a, metal = vB.y, emit = vB.z, sc = vB.w, dist = length(uEye - vP), cavity = 1.; int k = int(vB.x + .5);
      float away = dot(n, v); if (away < 0.) n = away > -.35 ? normalize(n - v * away * 1.02) : -n;
      vec3 an = abs(uDyn > .5 ? n : n); vec2 q = an.y > .7 ? p.xz : an.x > an.z ? p.zy : p.xy; vec3 tx = an.y > .7 ? vec3(1,0,0) : an.x > an.z ? vec3(0,0,1) : vec3(1,0,0), ty = an.y > .7 ? vec3(0,0,1) : vec3(0,1,0); vec2 bump = vec2(0.);
      float floorish = step(.98, n.y) * step(vP.y, .004) * (1. - uDyn);
      if (k == 1) { vec4 a = N(q * vec2(.35, 3.1)), b = N(q * vec2(1.1, 19.)); c *= .70 + .52 * a.b + .30 * (b.a - .5); rough += (b.a - .5) * .12; }
      else if (k == 2) {                              // floorboards, staggered
        float w = .145, row = floor(p.x / w), z = p.z + h1(row) * 3.; float id = floor(z / 1.35), t = h2(vec2(row, id)); vec2 f = vec2(fract(p.x / w) * w, fract(z / 1.35) * 1.35); vec4 a = N(vec2(p.z * .30 + t * 5., p.x * 2.8 + t * 3.)), b = N(vec2(p.z * .9 + t, p.x * 17.));
        c *= (.74 + .38 * a.b + .26 * (b.a - .5)) * (.80 + .36 * t); float e = min(min(f.x, w - f.x), min(f.y, 1.35 - f.y)), px = fwidth(p.x) + fwidth(p.z) * .3; c *= mix(.34, 1., smoothstep(0., .0022 + px * .7, e)); rough += (b.a - .5) * .16 + (t - .5) * .05; bump = (a.rg - .5) * .016 + (vec2(t, h1(t)) - .5) * .010; }
      else if (k == 3) {                              // lino squares, or the ribbed floor of the train
        if (sc < .5) { vec4 a = N(p.xz * .4); c *= .82 + .36 * a.b; float s = abs(fract(p.x * 22.) - .5), on = step(abs(p.x), .50) , px = fwidth(p.x * 22.); c *= mix(1., mix(.62, 1.10, smoothstep(.16 - px, .16 + px, s)), on * (1. - smoothstep(.3, 1.2, px))); float e = abs(abs(p.x) - .53); c = mix(vec3(.62, .38, .045), c, smoothstep(.018, .021 + fwidth(p.x), e)); rough += .10 * on + (a.a - .5) * .1; bump = (a.rg - .5) * .02; }
        else { vec2 g = p.xz / .40, id = floor(g), f = abs(fract(g) - .5); float odd = mod(id.x + id.y, 2.), px = fwidth(g.x) + fwidth(g.y); vec4 a = N(p.xz * .7 + id * .37), b = N(p.xz * 3.1); c = mix(c, vec3(.075, .20, .185), odd); c *= .84 + .30 * a.b + .16 * (b.a - .5); c *= mix(.62, 1., smoothstep(.5, .5 - .006 - px * .6, max(f.x, f.y))); rough += (a.b - .5) * .14; bump = (h2(id) - .5) * vec2(.010, .008) + (a.rg - .5) * .010; } }
      else if (k == 4) { vec4 a = N(q * 5.); float w = sin(q.x * 900.) * sin(q.y * 900.), fine = smoothstep(2.4, .5, dist); c *= .86 + .26 * a.b + .14 * w * fine; bump = (a.rg - .5) * .22; }
      else if (k == 5) { vec4 a = N(q * vec2(.8, 14.)); rough += (a.a - .5) * .22; c *= .90 + .2 * a.a; bump = (a.rg - .5) * vec2(.03, .10); }
      else if (k == 6) { vec2 g = q / vec2(.215, .072); float row = floor(g.y); g.x += mod(row, 2.) * .5; vec2 id = floor(g), f = fract(g); float t = h2(id), px = fwidth(g.y); vec4 a = N(q * 3.); float mor = smoothstep(.0, .10 + px, min(min(f.x, 1. - f.x) * 3., min(f.y, 1. - f.y))); c = mix(vec3(.17, .155, .145), c * (.58 + .75 * t) * (.75 + .5 * a.a), mor); rough = mix(.95, rough, mor); bump = (a.rg - .5) * .3; }
      else if (k == 7) { vec4 a = texture(uPics, vT); c = a.rgb * a.rgb * (emit > 0. ? a.rgb * .35 + .65 : vec3(1.)); if (emit > 0.) { o = vec4(enc(c * emit * uGain), 1.); return; } }
      else if (k == 8) { vec4 a = N(q * .5), b = N(q * 4.); c *= .92 + .14 * a.b; bump = (b.rg - .5) * .10; }
      else if (k == 9) { float mid = abs(vT.x - .5); c *= mix(.62, 1.12, smoothstep(.0, .07, mid)) * (.72 + .5 * vT.y); }
      else if (k == 10) { vec4 a = N(p.xz * .16 + .3), b = N(p.xz * 2.6), g2 = N(p.xz * .52); float pud = smoothstep(.50, .60, a.b * .72 + g2.b * .30); vec2 g = abs(fract(p.xz / .60) - .5); float seam = smoothstep(.5, .488, max(g.x, g.y)); c *= (.66 + .62 * b.a) * mix(1., .42, pud) * mix(.45, 1., max(seam, pud)); rough = mix(.36 + .2 * (b.a - .5), .025, pud); bump = mix((b.rg - .5) * .16, vec2(sin(p.x * 60. + uTime * 2.), cos(p.z * 54. - uTime * 1.7)) * .0016, pud); }
      else if (k == 11) { o = vec4(enc(passing(vP) * uGain), 1.); return; }
      else if (k == 12) { vec2 g = abs(fract(p.xz / .6 + .5) - .5); float e = max(g.x, g.y); vec4 a = N(p.xz * 3.); c *= .86 + .2 * a.a; c *= mix(.70, 1., smoothstep(.5, .478, e)); c = mix(c, vec3(.80, .79, .76), smoothstep(.480, .484, e)); }
      else if (k == 13) { vec4 a = N((uDyn > .5 ? vT * 1.1 : q * 4.)); c *= .93 + .10 * a.b; bump = (a.rg - .5) * (uDyn > .5 ? .34 : .06); if (sc > 1.5) { float l = abs(fract(vT.y * 5.5) - .5) , px = fwidth(vT.y * 5.5); c = mix(c, vec3(.36, .52, .74), (1. - smoothstep(.035, .035 + px * 1.3, l)) * .55 * smoothstep(1.2, .3, px)); } }
      if (emit > 0. && k != 7) { o = vec4(enc(c * emit * uGain), 1.); return; }
      n = normalize(n + tx * bump.x + ty * bump.y);
      vec3 E; float L;
      if (uDyn > .5) { vec3 s = n * n; E = (n.x > 0. ? uAmb[0] : uAmb[1]) * s.x + (n.y > 0. ? uAmb[2] : uAmb[3]) * s.y + (n.z > 0. ? uAmb[4] : uAmb[5]) * s.z; E *= uGain; E *= mix(.45, 1., smoothstep(-.02, .22, vP.y)); L = dot(E, vec3(.3, .6, .1)); }
      else {
        vec3 e = texture(uLight, vL).rgb; E = e * e * uMax * uGain; L = dot(E, vec3(.3, .6, .1));
        if (uShadeK > 0.) {                           // shadows of the things that move, strongest where the light is
          vec4 s4 = uSunVP * vec4(vP + n * .012, 1.); vec3 sc3 = s4.xyz * .5 + .5; if (all(lessThan(abs(sc3.xy - .5), vec2(.495)))) { float t = 0., a = h2(gl_FragCoord.xy) * 6.283; for (int i = 0; i < 8; i++) { float r = sqrt((float(i) + .5) / 8.) * .0060, q2 = a + float(i) * 2.39996; t += texture(uShade, vec3(sc3.xy + vec2(cos(q2), sin(q2)) * r, sc3.z - .0015)); } E *= mix(1., mix(1. - uShadeK, 1., t / 8.), clamp(.35 + L * .9, 0., 1.)); } }
      }
      float ao = 1.; for (int i = 0; i < ${BLOBS}; i++) { if (i >= uBlobs) break; vec3 d = uBlob[i].xyz - vP; float l2 = dot(d, d), r = uBlob[i].w; if (l2 > r * r * 26. || l2 < r * r * .9 * uDyn * 1.2) continue; float l = sqrt(l2); ao *= 1. - .92 * clamp(max(0., dot(n, d) / l + .12) * r * r / l2, 0., .92); }
      E *= ao;
      float nv = max(dot(n, v), .03); if (floorish < .5) rough += min(.75, length(fwidth(normalize(vN))) * 1.1); rough = clamp(rough, .02, 1.); vec3 f0 = mix(vec3(.042), c, metal), F = f0 + (max(vec3(1. - rough), f0) - f0) * pow(1. - nv, 5.);
      vec3 lit = c * (1. - metal) * E, r = reflect(-v, n), spec;
      if (floorish > .5 && uShineOn > .5) { vec2 uv = gl_FragCoord.xy / uSize + (n.xz) * vec2(.55, .9) / (1. + dist * .15); spec = dec(textureLod(uRefl, uv, rough * 7.5 * mix(.55, 1., clamp(dist * .2, 0., 1.))).rgb); F = f0 + (1. - f0) * pow(1. - nv, 4.) * mix(1., .55, rough); F *= mix(1.35, .7, smoothstep(.1, .5, rough)); }
      else { spec = env(r, rough) * uGain; float so = clamp(pow(nv + ao, 2.) - 1. + ao, 0., 1.); spec *= mix(clamp(L * 2.2 + .12, 0., 1.), 1., metal * .95) * mix(1., so, .7); }
      lit += spec * F * mix(1., .55, smoothstep(.45, .95, rough) * (1. - metal));
      if (uDyn > .5) { vec3 h = normalize(uKey + v); lit += F * ggx(max(dot(n, h), 0.), max(rough, .12)) * max(dot(n, uKey), 0.) * min(L * 1.6, 2.5) * .8; }
      o = vec4(enc(lit), 1.);
    }`;
  const DARK_V = `${HEAD} layout(location=0) in vec3 aP; uniform mat4 uVP, uM; void main() { gl_Position = uVP * uM * vec4(aP, 1.); }`;
  const DARK_F = `${HEAD} out vec4 o; void main() { o = vec4(1.); }`;
  const AIR_V = `${HEAD} layout(location=0) in vec3 aP; layout(location=1) in vec4 aC; uniform mat4 uVP; out vec4 vC; void main() { vC = aC; gl_Position = uVP * vec4(aP, 1.); }`;
  const AIR_F = `${HEAD} in vec4 vC; out vec4 o; void main() { float e = 1. - abs(vC.w * 2. - 1.); o = vec4(vC.rgb * smoothstep(0., .8, e), 1.); }`;
  const QUAD_V = `${HEAD} out vec2 vU; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; vU = p; gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
  const SOFT_F = `${HEAD} in vec2 vU; out vec4 o; uniform sampler2D uTex; uniform vec2 uStep; uniform float uPick; vec3 dec(vec3 e) { e *= e; return e / max(1. - e, .004); } vec3 enc(vec3 c) { return sqrt(max(c, 0.) / (1. + max(c, 0.))); }
    void main() { vec3 s = vec3(0.); if (uPick > .5) { for (int i = 0; i < 4; i++) { vec3 c = dec(texture(uTex, vU + (vec2(i & 1, i >> 1) - .5) * uStep * 2.).rgb); float l = max(c.r, max(c.g, c.b)); s += min(c, 9.) * smoothstep(.85, 2.4, l) * .25; } } else { float w[5]; w[0] = .227; w[1] = .195; w[2] = .122; w[3] = .054; w[4] = .016; s = dec(texture(uTex, vU).rgb) * w[0]; for (int i = 1; i < 5; i++) s += (dec(texture(uTex, vU + uStep * float(i)).rgb) + dec(texture(uTex, vU - uStep * float(i)).rgb)) * w[i]; } o = vec4(enc(s), 1.); }`;
  const LAST_F = `${HEAD} in vec2 vU; out vec4 o; uniform sampler2D uTex, uGlow, uWide; uniform vec3 uTint; uniform float uExp, uTime, uDim, uGlowK; vec3 dec(vec3 e) { e *= e; return e / max(1. - e, .004); }
    void main() { vec3 c = dec(texture(uTex, vU).rgb) + (dec(texture(uGlow, vU).rgb) * .45 + dec(texture(uWide, vU).rgb) * .55) * uGlowK; vec2 q = vU - vec2(.5, .47); c *= uExp * (1. - dot(q, q) * .85) * uDim * uTint;
      c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); c = pow(clamp(c, 0., 1.), vec3(1. / 2.2)); float l = dot(c, vec3(.3, .6, .1)); c = mix(vec3(l), c, 1.10); c = mix(c, c * c * (3. - 2. * c), .16); c += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .016; o = vec4(c, 1.); }`;

  /* ---------- the look of each room ---------- */

  const LOOK = {
    office: { exp: 1.55, tint: [1.03, 1.0, 0.95], key: [0.36, 0.62, -0.75], shade: 0.62, glow: 0.5 },
    classroom: { exp: 1.10, tint: [1.0, 1.0, 0.98], key: [-0.8, 0.86, -0.3], shade: 0.60, glow: 0.35 },
    rooftop: { exp: 2.35, tint: [0.97, 0.98, 1.06], key: [0.25, 0.9, -0.5], shade: 0.5, glow: 0.7 },
    train: { exp: 1.75, tint: [1.01, 1.0, 0.97], key: [0.12, 1, 0.1], shade: 0.5, glow: 0.45 },
  };

  class Scene {
    constructor(canvas) {
      this.canvas = canvas; this.w = this.h = this.dpr = 1; this.cache = {}; this.room = null;
      const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
      if (!gl) return;
      this.build();
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
      canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.cache = {}; this.W = 0; this.build(); this.resize(this.w, this.h, this.dpr); if (this.onback) this.onback(); });
    }

    build() {
      const gl = this.gl;
      const make = (vs, fs) => {
        const p = gl.createProgram(); for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
        gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[name] = gl.getUniformLocation(p, name); } return { p, u };
      };
      this.main = make(MAIN_V, MAIN_F); this.dark = make(DARK_V, DARK_F); this.air = make(AIR_V, AIR_F); this.soft = make(QUAD_V, SOFT_F); this.last = make(QUAD_V, LAST_F); this.none = gl.createVertexArray();
      this.airV = gl.createVertexArray(); this.airB = gl.createBuffer(); gl.bindVertexArray(this.airV); gl.bindBuffer(gl.ARRAY_BUFFER, this.airB); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12); gl.bindVertexArray(null);
      // one tile of noise: two slopes, soft clouds, fine grain
      const S = 256, h = new Float32Array(S * S), g = new Float32Array(S * S), r = R.random(77), px = new Uint8Array(S * S * 4);
      for (const [n, a] of [[4, 0.5], [8, 0.28], [16, 0.15], [32, 0.09]]) { const v = Array.from({ length: n * n }, r), at = (x, y) => v[(y % n) * n + x % n]; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S * n, w = y / S * n, i = u | 0, j = w | 0, s = (t) => t * t * (3 - 2 * t), p = s(u - i), q = s(w - j); h[y * S + x] += a * ((at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q); } }
      for (let i = 0; i < S * S; i++) g[i] = r(); const f = g.map((_, i) => { const x = i % S, y = i / S | 0; let s = 0; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) s += g[((y + b + S) % S) * S + (x + a + S) % S]; return s / 9 * 0.5 + g[i] * 0.5; });
      for (let i = 0; i < S * S; i++) { const x = i % S, y = i / S | 0, k = (a, b) => h[((y + b + S) % S) * S + (x + a + S) % S] * 9 + f[((y + b + S) % S) * S + (x + a + S) % S] * 0.6; px[i * 4] = 127.5 + Math.max(-1, Math.min(1, k(1, 0) - k(-1, 0))) * 127; px[i * 4 + 1] = 127.5 + Math.max(-1, Math.min(1, k(0, 1) - k(0, -1))) * 127; px[i * 4 + 2] = h[i] / 1.02 * 255; px[i * 4 + 3] = f[i] * 255; }
      this.noise = this.tex(gl.REPEAT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); this.keen();
      this.shadeTex = this.tex(gl.CLAMP_TO_EDGE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADE, SHADE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      this.shadeFb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadeFb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadeTex, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.black = gl.createTexture(); gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.black); for (let i = 0; i < 6; i++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([40, 40, 40, 255])); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      this.balls = [R.crumpled(3, 5), R.crumpled(11, 4), R.crumpled(23, 4), R.crumpled(31, 4)].map((m) => this.load(m)); this.things = {}; for (const [k, t] of Object.entries(R.THINGS)) if (k !== 'paper') this.things[k] = this.load(t.make());
      this.strap = this.load(R.strap());
    }
    tex(wrap, filter) { const gl = this.gl, t = gl.createTexture(); filter = filter || gl.LINEAR; gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; }
    keen() { const gl = this.gl, e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
    load(b) {
      const gl = this.gl, v = gl.createVertexArray(), V = b.verts || new Float32Array(b.v), I = b.index || new Uint32Array([...b.i, ...b.floor]); gl.bindVertexArray(v); const bufs = [gl.createBuffer(), gl.createBuffer()]; gl.bindBuffer(gl.ARRAY_BUFFER, bufs[0]); gl.bufferData(gl.ARRAY_BUFFER, V, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW);
      [[3, 0], [3, 3], [2, 6], [2, 8], [1, 10]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, R.STRIDE * 4, o * 4); }); gl.bindVertexArray(null);
      const A = new Float32Array(MAX * 4), B = new Float32Array(MAX * 4); b.mats.forEach((m, i) => { A.set([...m.c, m.rough], i * 4); B.set([m.kind, m.metal, m.emit, m.scale], i * 4); });
      return { v, bufs, n: I.length, body: b.body || I.length, A, B, pics: b.pics.length ? this.paint(b.pics) : null };
    }
    drop(m) { if (!m) return; const gl = this.gl; gl.deleteVertexArray(m.v); m.bufs.forEach((b) => gl.deleteBuffer(b)); if (m.pics) gl.deleteTexture(m.pics); }
    paint(pics) {
      const gl = this.gl, c = document.createElement('canvas'), g = c.getContext('2d'), high = Math.max(...pics.map((p) => p.y + p.h)) + 4; c.width = 2048; c.height = Math.min(2048, high);
      for (const p of pics) { g.save(); g.beginPath(); g.rect(p.x - 2, p.y - 2, p.w + 4, p.h + 4); g.clip(); g.translate(p.x, p.y); p.draw(g, p.w, p.h); g.restore(); }
      const t = this.tex(gl.CLAMP_TO_EDGE); gl.texStorage2D(gl.TEXTURE_2D, 6, gl.RGBA8, 2048, 2048); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); this.keen(); c.width = c.height = 1; return t;
    }

    /** Walk into a room. Resolves once its light has arrived. */
    async enter(id) {
      if (this.room && this.room.id === id) return this.room;
      if (!this.gl) { this.room = { id }; return this.room; }
      const def = R.ROOMS[id], light = root.Light[id], img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('light/' + id + '.webp is missing')); i.src = 'light/' + id + '.webp'; }), gl = this.gl;
      if (this.asked && this.asked !== id) return this.room; const old = this.room, r = { id, def, look: LOOK[id], max: light.max };
      const b = R.make(id); r.solids = b.solids; r.straps = b.straps || []; r.mesh = this.load(b); r.floorN = r.mesh.n - r.mesh.body;
      r.light = this.tex(gl.CLAMP_TO_EDGE); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
      const s = atob(light.probes); r.probes = Float32Array.from(s, (c) => (c.charCodeAt(0) / 255) ** 2 * light.max);
      r.bin = this.load(R.bin(def.bin)); r.fan = this.load(R.fan(def.fan.tall, def.fan.c)); r.blades = this.load(R.blades(def.fan.b)); const who = def.who.body(); r.who = { body: this.load(who.body), head: this.load(who.head), brow: this.load(who.brow) };
      this.room = r; if (old) { [old.mesh, old.bin, old.fan, old.blades, old.who.body, old.who.head, old.who.brow].forEach((m) => this.drop(m)); gl.deleteTexture(old.light); gl.deleteTexture(old.cube); }
      // what shiny things see: the room from its middle, in six directions
      const N = 128; r.cube = gl.createTexture(); gl.bindTexture(gl.TEXTURE_CUBE_MAP, r.cube); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 8, gl.RGBA8, N, N); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const fb = gl.createFramebuffer(), dep = gl.createRenderbuffer(), eye = [0, 1.15, -2.7]; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.bindRenderbuffer(gl.RENDERBUFFER, dep); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, N, N); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dep); gl.viewport(0, 0, N, N); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      const P = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1.004, -1, 0, 0, -0.1, 0]);
      [[[1, 0, 0], [0, -1, 0]], [[-1, 0, 0], [0, -1, 0]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, -1]], [[0, 0, 1], [0, -1, 0]], [[0, 0, -1], [0, -1, 0]]].forEach(([d, up], i) => { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, r.cube, 0); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); const b2 = d.map((x) => -x), rt = cross(up, b2); this.begin(mul(P, looking(rt, up, b2, eye)), eye, { cube: this.black, plain: true, time: 0, gain: 1 }); this.still(); });
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, r.cube); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(dep); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return r;
    }

    resize(w, h, dpr) {
      this.w = w; this.h = h; this.dpr = dpr; const gl = this.gl, a = Math.max(2, Math.round(w * dpr)), b = Math.max(2, Math.round(h * dpr)); if (this.canvas.width !== a || this.canvas.height !== b) { this.canvas.width = a; this.canvas.height = b; } if (!gl || (this.W === a && this.H === b)) return; this.W = a; this.H = b;
      for (const t of this.targets || []) { gl.deleteFramebuffer(t.fb); if (t.t) gl.deleteTexture(t.t); (t.rb || []).forEach((x) => gl.deleteRenderbuffer(x)); }
      const target = (W, H, { depth, ms, mips } = {}) => { const fb = gl.createFramebuffer(), o = { fb, W, H, rb: [] }; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); const rb = (f, at) => { const x = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, x); if (ms) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ms, f, W, H); else gl.renderbufferStorage(gl.RENDERBUFFER, f, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, x); o.rb.push(x); }; if (ms) rb(gl.RGBA8, gl.COLOR_ATTACHMENT0); else { o.t = this.tex(gl.CLAMP_TO_EDGE); gl.texStorage2D(gl.TEXTURE_2D, mips || 1, gl.RGBA8, W, H); if (mips) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, o.t, 0); } if (depth) rb(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT); return o; };
      const ms = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), q = (n) => [Math.max(2, Math.ceil(a / n)), Math.max(2, Math.ceil(b / n))]; this.big = target(a, b, { depth: true, ms }); this.flat = target(a, b); const m = q(2); this.mirror = target(...m, { depth: true, mips: Math.min(6, Math.floor(Math.log2(Math.min(...m))) + 1) }); this.g1 = target(...q(4)); this.g2 = target(...q(4)); this.g3 = target(...q(12)); this.g4 = target(...q(12)); this.targets = [this.big, this.flat, this.mirror, this.g1, this.g2, this.g3, this.g4]; gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    aim(c) { const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), b = [sy * cp, sp, cy * cp], cr = Math.cos(c.roll || 0), sr = Math.sin(c.roll || 0), r0 = [cy, 0, -sy], u0 = cross(b, r0), r = r0.map((v, i) => v * cr + u0[i] * sr), u = u0.map((v, i) => v * cr - r0[i] * sr), f = 1 / Math.tan(c.fov / 2), n = 0.06, z = 40; const P = new Float32Array([f * this.h / this.w, 0, 0, 0, 0, f, 0, 0, c.sx || 0, c.sy || 0, -(z + n) / (z - n), -1, 0, 0, -2 * z * n / (z - n), 0]); this.VP = mul(P, looking(r, u, b, c.eye)); this.eye = c.eye; return this.VP; }
    toScreen(x, y, z) { const m = this.VP, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * this.w / 2, (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * this.h / 2, w]; }

    /** Small pictures of the things you can throw, taken on the desk. */
    portraits(names) {
      const out = {}, low = { paper: 0.052, cup: 0.062, banana: 0.053, plane: 0.032 }; if (!this.room || !this.room.mesh || this.lost) return out; this.resize(240, 150, 1);
      for (const thing of names) { const wide = thing === 'plane' ? 1.25 : thing === 'cup' ? 1.3 : 1.05; this.draw({ t: 1, cam: { eye: [0, 1.0 + (wide - 1) * 0.3, -0.58 + 0.34 * wide], yaw: 0, pitch: 0.42, fov: 0.50 }, bins: [{ x: 0, z: -3 }], balls: [{ thing, k: 0, p: [0, 0.80 + low[thing], -0.58], q: [0, 0.36, 0, 0.933], live: true }], fans: false, who: false, spinL: 0, spinR: 0 }); out[thing] = this.canvas.toDataURL('image/jpeg', 0.88); }
      return out;
    }

    begin(VP, eye, o) {
      const gl = this.gl, u = this.main.u, r = this.room; gl.useProgram(this.main.p); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform1f(u.uMirror, o.mirror || 1); gl.uniform3fv(u.uEye, eye); gl.uniform3fv(u.uKey, unit(r.look.key)); gl.uniform3f(u.uEnvAt, 0, 1.15, -2.7); gl.uniform1f(u.uMax, r.max); gl.uniform1f(u.uTime, o.time); gl.uniform1f(u.uGain, o.gain); gl.uniform1f(u.uFade, 1); gl.uniform2f(u.uSize, this.W || 1, this.H || 1); gl.uniform1f(u.uShineOn, o.plain ? 0 : 1); gl.uniform1f(u.uShadeK, o.plain ? 0 : r.look.shade); gl.uniform1i(u.uBlobs, o.blobs ? o.blobs.length / 4 : 0); if (o.blobs && o.blobs.length) gl.uniform4fv(u.uBlob, o.blobs); if (this.sunVP) gl.uniformMatrix4fv(u.uSunVP, false, this.sunVP);
      const bind = (i, t, s, k) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(k || gl.TEXTURE_2D, t); gl.uniform1i(s, i); }; bind(0, r.light, u.uLight); bind(2, this.noise, u.uNoise); bind(3, o.plain ? this.noise : this.mirror.t, u.uRefl); bind(4, o.cube, u.uEnv, gl.TEXTURE_CUBE_MAP); bind(5, this.shadeTex, u.uShade); gl.uniform1i(u.uPics, 1); this.pics(r.mesh.pics);
    }
    pics(t) { const gl = this.gl; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t || this.noise); }
    still(noFloor) { const gl = this.gl, u = this.main.u, m = this.room.mesh; gl.uniform1f(u.uDyn, 0); gl.uniformMatrix4fv(u.uM, false, ONE); gl.uniform4fv(u.uA, m.A); gl.uniform4fv(u.uB, m.B); this.pics(m.pics); gl.bindVertexArray(m.v); gl.drawElements(gl.TRIANGLES, noFloor ? m.body : m.n, gl.UNSIGNED_INT, 0); }
    /** The light falling on a point from six sides, read off the grid that came with the room. */
    probe(x, y, z) {
      const p = this.room.probes, o = new Float32Array(18), a = (v, lo, hi, n) => Math.max(0, Math.min(n - 1.001, (v - lo) / (hi - lo) * (n - 1))), u = a(x, -1.4, 1.4, 5), v = a(y, 0.08, 2.0, 5), w = a(z, -0.4, -5.8, 9), i = u | 0, j = v | 0, k = w | 0;
      for (let c = 0; c < 8; c++) { const f = ((c & 1) ? u - i : 1 - u + i) * ((c & 2) ? v - j : 1 - v + j) * ((c & 4) ? w - k : 1 - w + k), q = (((k + (c >> 2)) * 5 + j + (c >> 1 & 1)) * 5 + i + (c & 1)) * 18; for (let e = 0; e < 18; e++) o[e] += p[q + e] * f; } return o;
    }

    /** Everything that isn't nailed down, as a list of meshes with where they stand. */
    actors(s) {
      const r = this.room, d = r.def, out = [], add = (mesh, M, at, fade = 1) => out.push({ mesh, M, at, fade });
      for (const b of s.bins) add(r.bin, place(b.x, b.y || 0, b.z, 0.4, b.rx || 0, b.rz || 0), [b.x, 0.25 + (b.y || 0), b.z]);
      const f = d.fan; if (s.fans !== false) for (const k of [-1, 1]) { const [x, y, z] = [f.at[0] * k, f.at[1], f.at[2]], face = k * -(Math.PI / 2 - 0.42), at = [x, y + f.tall, z]; add(r.fan, place(x, y, z, face), at); const ry = face, bl = place(x, y + f.tall, z, ry, 0, k < 0 ? s.spinL : s.spinR); add(r.blades, bl, at); }
      const w = d.who, h = s.who || {}; if (w && s.who !== false) { const [x, y, z] = w.at, lean = h.lean || 0, B = place(x, y, z, w.ry, lean, 0), at = [x, y + (w.cat ? 0.2 : 0.95), z]; add(r.who.body, B, at); const up = w.cat ? 0.27 : 1.03, H = mul(B, place(0, up + (h.hop || 0), w.cat ? 0.02 : 0, h.yaw || 0, h.nod || 0, h.tilt || 0)); add(r.who.head, H, at); add(r.who.brow, w.cat ? mul(B, place(0, 0.27, 0, 0, 0, 0)) : mul(H, place(0, (h.brow || 0) * 0.016, (h.brow || 0) * -0.002, 0, 0, 0)), at); }
      for (const p of r.straps) add(this.strap, place(p[0], p[1], p[2], Math.PI / 2, 0, 0).map((v) => v), p), out[out.length - 1].M = mul(place(...p, 0, 0, (s.sway || 0) + Math.sin(s.t * 2.1 + p[2] * 1.7) * 0.035), place(0, 0, 0, Math.PI / 2));
      for (const b of s.balls) { const m = b.thing === 'paper' || !this.things[b.thing] ? this.balls[b.k || 0] : this.things[b.thing]; add(m, tumble(b.p, b.q, b.s === undefined ? 1 : b.s), b.p, b.fade); }
      return out;
    }

    draw(s) {
      const gl = this.gl, r = this.room; if (!gl || this.lost || !r || !r.mesh || !this.big) return;
      const VP = this.aim(s.cam), eye = this.eye, u = this.main.u, all = this.actors(s), gain = s.gain || 1; for (const a of all) a.amb = this.probe(...a.at);
      const near = s.balls.filter((b) => b.s === undefined || b.s > 0.3).sort((a, b) => (b.live ? 1 : 0) - (a.live ? 1 : 0)).slice(0, BLOBS - 3), blobs = new Float32Array([...s.bins.slice(0, 1).flatMap((b) => [b.x, 0.12 + (b.y || 0), b.z, 0.135, b.x, 0.28 + (b.y || 0), b.z, 0.155]), ...near.flatMap((b) => [...b.p, 0.05])]);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);

      // shadows
      const k = unit(r.look.key), rt = unit(cross([0, 0, 1], k)), up = cross(k, rt), c = [0, 0.3, -2.6]; this.sunVP = mul(new Float32Array([1 / 2.6, 0, 0, 0, 0, 1 / 3.4, 0, 0, 0, 0, -1 / 6, 0, 0, 0, 0, 1]), looking(rt, up, k, c));
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadeFb); gl.viewport(0, 0, SHADE, SHADE); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(this.dark.p); gl.uniformMatrix4fv(this.dark.u.uVP, false, this.sunVP); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
      for (const a of all) { if (a.fade < 0.5) continue; gl.uniformMatrix4fv(this.dark.u.uM, false, a.M); gl.bindVertexArray(a.mesh.v); gl.drawElements(gl.TRIANGLES, a.mesh.n, gl.UNSIGNED_INT, 0); } gl.disable(gl.POLYGON_OFFSET_FILL);

      const moving = () => { gl.uniform1f(u.uDyn, 1); for (const a of all) { gl.uniformMatrix4fv(u.uM, false, a.M); gl.uniform4fv(u.uA, a.mesh.A); gl.uniform4fv(u.uB, a.mesh.B); gl.uniform3fv(u.uAmb, a.amb); gl.uniform1f(u.uFade, a.fade === undefined ? 1 : a.fade); if (a.mesh.pics) this.pics(a.mesh.pics); gl.bindVertexArray(a.mesh.v); gl.drawElements(gl.TRIANGLES, a.mesh.n, gl.UNSIGNED_INT, 0); } gl.uniform1f(u.uFade, 1); };
      // the room upside down, for the floor to show
      const M = this.mirror; gl.bindFramebuffer(gl.FRAMEBUFFER, M.fb); gl.viewport(0, 0, M.W, M.H); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); this.begin(VP, [eye[0], -eye[1], eye[2]], { mirror: -1, plain: true, cube: r.cube, time: s.t, gain }); this.still(true); moving(); gl.bindTexture(gl.TEXTURE_2D, M.t); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, M.t); gl.generateMipmap(gl.TEXTURE_2D);

      const G = this.big; gl.bindFramebuffer(gl.FRAMEBUFFER, G.fb); gl.viewport(0, 0, G.W, G.H); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); this.begin(VP, eye, { cube: r.cube, time: s.t, gain, blobs }); moving(); this.still();
      if (s.air && s.air.length) { gl.useProgram(this.air.p); gl.uniformMatrix4fv(this.air.u.uVP, false, VP); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(this.airV); gl.bindBuffer(gl.ARRAY_BUFFER, this.airB); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(s.air), gl.DYNAMIC_DRAW); gl.drawArrays(gl.TRIANGLES, 0, s.air.length / 7); gl.disable(gl.BLEND); gl.depthMask(true); }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, G.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.flat.fb); gl.blitFramebuffer(0, 0, G.W, G.H, 0, 0, G.W, G.H, gl.COLOR_BUFFER_BIT, gl.NEAREST); if (gl.invalidateFramebuffer) gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);

      gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.none); gl.activeTexture(gl.TEXTURE0); gl.useProgram(this.soft.p); gl.uniform1i(this.soft.u.uTex, 0); const pass = (from, to, x, y, pick) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb); gl.viewport(0, 0, to.W, to.H); gl.bindTexture(gl.TEXTURE_2D, from.t); gl.uniform2f(this.soft.u.uStep, x, y); gl.uniform1f(this.soft.u.uPick, pick ? 1 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      const { flat: F, g1, g2, g3, g4 } = this; pass(F, g2, 1 / F.W, 1 / F.H, true); pass(g2, g1, 1.2 / g1.W, 0); pass(g1, g2, 0, 1.2 / g1.H); pass(g2, g4, 1 / g1.W, 1 / g1.H); pass(g4, g3, 1.6 / g3.W, 0); pass(g3, g4, 0, 1.6 / g3.H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.W, this.H); gl.useProgram(this.last.p); const l = this.last.u; [[F, l.uTex], [g2, l.uGlow], [g4, l.uWide]].forEach(([t, n], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.uniform1i(n, i); }); gl.uniform3fv(l.uTint, r.look.tint); gl.uniform1f(l.uExp, r.look.exp); gl.uniform1f(l.uTime, s.t); gl.uniform1f(l.uDim, s.dim === undefined ? 1 : s.dim); gl.uniform1f(l.uGlowK, r.look.glow); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
    }
  }

  root.Graphics = { Scene, LOOK, place, tumble, mul };
})(typeof self !== 'undefined' ? self : this);
