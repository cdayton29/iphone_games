/* ===========================================================
   ARCADE — the hall
   Draws a row of cabinets, one for each game, in WebGL 2.
   hub.js says where the player is standing; this only draws.
   =========================================================== */

import { cabinet, topper, rail, gumball, linear, MAT, SPACING, SCREEN, TOP, WALL, STRIDE } from './models.js';
import * as Light from './light.js';

export { SPACING };
const MOST = 24;                                   // cabinets the shader can light at once
const EYE = 4.7;                                   // how far back the player stands

const VERT = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aT; layout(location=3) in float aK; layout(location=4) in vec4 aC; layout(location=5) in vec3 aL;
uniform mat4 uVP, uM; uniform float uFlip;
out vec3 vP, vN, vL, vO; out vec2 vT; out vec4 vC; flat out int vK;
void main() { vec4 p = uM * vec4(aP, 1.); vP = p.xyz; vO = aP; vN = mat3(uM) * aN; vT = aT; vC = aC; vL = aL * aL * vec3(1.6256, .2601, .3686); vK = int(aK + .5); p.y *= uFlip; gl_Position = uVP * p; }`;

const FRAG = `#version 300 es
precision highp float; precision highp int;
in vec3 vP, vN, vL, vO; in vec2 vT; in vec4 vC; flat in int vK; out vec4 o;
uniform vec3 uEye, uBody, uTrim, uA, uB; uniform float uTime, uDay, uFlip, uCount, uHere, uGlow, uFrame, uFrames, uSwitch, uAlpha, uStill; uniform vec2 uRes;
uniform vec3 uSign[${MOST}], uShow[${MOST}]; uniform sampler2D uScreen, uMarquee, uDecal, uFloor, uWall, uMirror, uNoise;
const float SP = ${SPACING.toFixed(4)}; const vec3 SC = vec3(${SCREEN.y.toFixed(4)}, ${SCREEN.z.toFixed(4)}, ${SCREEN.tilt.toFixed(4)});
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec4 N(vec2 p) { return texture(uNoise, p); }
float lamp(float i) { return uStill > .5 ? .8 : .42 + .75 * smoothstep(.25, 1., cos((i - uTime * 5.) * 1.5708)); }
// the room, as a shiny thing sees it: a dark hall, a line of lamps, a soft white panel, the floor
vec3 env(vec3 r, float rough) {
  vec3 up = mix(vec3(.050, .055, .10), vec3(.66, .68, .70), uDay), low = mix(vec3(.030, .028, .040), vec3(.36, .33, .30), uDay);
  vec3 c = mix(low, up, smoothstep(-.35 - rough * .4, .35 + rough * .4, r.y));
  float w = .030 + rough * .55, e = (r.y - .50 - .10 * r.z) / w; c += mix(vec3(1., .66, .34) * 1.5, vec3(1., .86, .66) * .7, uDay) * exp(-e * e) * .030 / w * smoothstep(-.6, .2, r.z + .4) * 1.6;
  float k = .10 + rough * .5; vec2 q = smoothstep(vec2(.16 + k, .20 + k), vec2(.16 - k * .6, .20 - k * .6), abs(vec2(r.x + .46, r.y - .28))); c += mix(vec3(.62, .74, 1.) * 1.1, vec3(1.5), uDay) * q.x * q.y * smoothstep(.2, .6, r.z) / (1. + rough * 3.);
  return c;
}
vec3 frame(vec2 uv, float lod) {
  uv.x = clamp(uv.x, .006, .994); float f = uFrame; return textureLod(uScreen, vec2((f + uv.x) / uFrames, 1. - uv.y), lod).rgb;
}
vec3 glass(vec2 uv, float lod) { vec3 c = frame(uv, lod); return pow(c, vec3(2.2)); }
// what a ray from p along r sees of this cabinet's own screen and sign
vec3 own(vec3 p, vec3 r, float rough) {
  float c = cos(SC.z), s = sin(SC.z); vec3 n = vec3(0., s, c), o = vec3(0., SC.x, SC.y); float d = dot(r, n); vec3 sum = vec3(0.);
  if (d < -.02) { float t = dot(o - p, n) / d; vec3 q = p + r * t - o; vec2 uv = vec2(q.x, dot(q, vec3(0., c, -s))) / vec2(${SCREEN.w.toFixed(3)}, ${SCREEN.h.toFixed(3)}) + .5; float b = .02 + rough * .5 * min(t, 1.); vec2 e = smoothstep(vec2(-b), vec2(b), uv) * smoothstep(vec2(1. + b), vec2(1. - b), uv); if (t > 0.) sum += glass(clamp(uv, 0., 1.), 1.5 + log2(1. + rough * 60. * t)) * e.x * e.y * 1.5 * uGlow; }
  return sum;
}
float hash1(float x) { return fract(sin(x * 91.7) * 4375.5); }
float ggx(float nh, float a) { a *= a; float d = nh * nh * (a - 1.) + 1.; return a / (3.1416 * d * d); }
void main() {
  vec3 v = normalize(uEye - vP), n = normalize(vN); if (dot(n, v) < 0. && dot(n, v) > -.3) n = normalize(n - v * dot(n, v) * 1.02);
  vec3 c = vC.rgb * vC.rgb, add = vec3(0.); float rough = clamp(vC.a, .03, 1.), metal = 0., f0 = .045, occ = 1.; vec3 p = vO;
  vec3 room = mix(vec3(.175, .195, .36), vec3(1.02, .98, .92), uDay), warm = mix(vec3(1., .62, .30), vec3(1., .84, .62) * .7, uDay);
  bool cab = vK < 20; vec3 L;

  if (vK >= 30) {                                   // floor and wall, lit by the nearest three cabinets
    vec3 at = vP; float mid = floor(at.x / SP + .5), fl = vK == 30 ? 1. : 0.; vec2 q = fl > .5 ? vec2(0., (at.z - ${(WALL + 0.004).toFixed(4)}) / 3.) : vec2(0., at.y / 3.2); float ao = 1.; vec3 sum = vec3(0.);
    for (int k = -1; k <= 1; k++) { float i = mid + float(k); if (i < 0. || i > uCount - 1.) continue; q.x = (at.x - i * SP + 1.6) / 3.2; if (q.x < 0. || q.x > 1.) continue; vec3 t = fl > .5 ? texture(uFloor, q).rgb : texture(uWall, q).rgb; t *= t * vec3(1.6256, .2601, .3686); float edge = smoothstep(1., .82, q.y); int j = int(i); ao *= mix(1., min(1., t.r), edge); sum += (uSign[j] * t.g + uShow[j] * t.b) * edge; }
    if (fl > .5) {
      vec2 g = at.xz / .46 + vec2(.5, .2); vec2 id = floor(g), f = abs(fract(g) - .5); float odd = mod(id.x + id.y, 2.), px = fwidth(g.x) + fwidth(g.y) * .5; vec4 a = N(at.xz * .8 + id * .37), b = N(at.xz * 5.3), d = N(at.zx * 11.);
      vec3 dark = mix(vec3(.012, .026, .050), vec3(.030, .075, .100), uDay), pale = vec3(.50, .43, .32); vec3 t = mix(dark, pale, odd); vec4 ch = N(at.xz * 1.15 + id * .21); float chips = smoothstep(.80, .90, ch.a), cream = smoothstep(.13, .05, ch.a); t = mix(t, odd > .5 ? vec3(.26, .12, .06) : vec3(.10, .24, .28), chips * .55); t = mix(t, odd > .5 ? vec3(.68, .62, .50) : vec3(.42, .38, .30), cream * .45); t *= .82 + .36 * a.b;
      float gr = smoothstep(.488 - px * .5, .497, max(f.x, f.y)); t = mix(t, vec3(.010), gr * .75); c = t; rough = .10 + .16 * a.a + gr * .3;
      L = room * ao * mix(.85, 1., uDay) + sum * 3.2 + warm * .10 * ao / (1. + pow(at.z - .3, 2.));
      float nv = max(dot(n, v), .02), F = .045 + .955 * pow(1. - nv, 5.); vec2 su = gl_FragCoord.xy / uRes; su += (a.rg - .5) * .006 + (d.rg - .5) * .0016; float far = smoothstep(.0, 2.4, at.z); vec3 m = textureLod(uMirror, su, 1.2 + rough * 6. + far * .8).rgb * .55 + textureLod(uMirror, su, 3.4 + far).rgb * .45; add += m * min(1., F * 2.4 + mix(.30, .16, uDay)) * (1. - gr * .7);
      float fade = smoothstep(5.2, 2.0, at.z); o = vec4((c * L + add) * mix(.25, 1., fade), 1.); return;
    }
    // the wall: paint, with three stripes swooping along it above the machines
    float y = at.y, wave = 2.38 + .055 * sin(at.x * 1.15) + .03 * sin(at.x * .53 + 1.), s = (y - wave) / .062, e = fwidth(s) + .01; vec3 base = mix(vec3(.040, .085, .135), vec3(.70, .56, .36), uDay);
    vec4 a = N(at.xy * .31), b = N(at.xy * 2.1); base *= mix(.86, .95, uDay) + mix(.28, .10, uDay) * a.b;
    vec3 s0 = vec3(.80, .16, .045), s1 = vec3(.88, .42, .06), s2 = vec3(.80, .68, .42); c = base; c = mix(c, s2, smoothstep(-e, e, s) * smoothstep(1. + e, 1. - e, s)); c = mix(c, s1, smoothstep(1.25 - e, 1.25 + e, s) * smoothstep(2.25 + e, 2.25 - e, s)); c = mix(c, s0, smoothstep(2.5 - e, 2.5 + e, s) * smoothstep(3.5 + e, 3.5 - e, s));
    float t = at.x / .1767, i0 = floor(t); float near = 0.; for (float k = -1.; k <= 2.; k++) { float dx = (t - i0 - k) * .1767, dy = y - 2.20; near += lamp(i0 + k) * .010 / (dx * dx + dy * dy + .010); } float below = y < 2.20 ? 1. : .8;
    L = room * ao * (.42 + .30 * smoothstep(0., 2.6, y)) + sum * 3.2 + warm * (near * below * .85 + mix(.30, .10, uDay) * exp(-abs(y - 2.20) * 1.9)); vec3 r = reflect(-v, n); add += env(r, .55) * .02;
    c *= 1. + (b.b - .5) * .03; o = vec4(c * L + add, 1.); return;
  }

  vec3 sign = vec3(0.), show = vec3(0.); if (cab) { int j = int(uHere); sign = uSign[j]; show = uShow[j]; }
  vec4 grain = N(p.zy * 7. + p.x * 3.);
  if (vK == 0) {                                     // the side: paint and a sweep of stripes
    vec2 q = vT; float d = length(q - vec2(1.20, 2.30)), e = fwidth(d) + .001; c = uBody; float s = (d - 1.02) / .085; float es = e / .085; c = mix(c, uB, smoothstep(-es, es, s) * smoothstep(1. + es, 1. - es, s)); c = mix(c, uA, smoothstep(1.3 - es, 1.3 + es, s) * smoothstep(3.1 + es, 3.1 - es, s)); c = mix(c, uB * .8, smoothstep(3.4 - es, 3.4 + es, s) * smoothstep(3.75 + es, 3.75 - es, s)); rough = .30; }
  else if (vK == 1) { c = uTrim; rough = .28; }
  else if (vK == 2) { c = vec3(.013) * (.8 + .4 * grain.b); rough = max(rough, .34); n = normalize(n + (N(p.xy * 9. + p.z * 5.).rgb - .5) * .05); }
  else if (vK == 9) {                                // the front, with the stripes carried round it
    c = uBody; float y = vT.y, e = fwidth(y) + .0005; c = mix(c, uA, smoothstep(.640 - e, .640 + e, y) * smoothstep(.705 + e, .705 - e, y)); c = mix(c, uB, smoothstep(.612 - e, .612 + e, y) * smoothstep(.628 + e, .628 - e, y)); rough = .32; }
  else if (vK == 5) {                                // control panel art: the same sweep, under varnish
    vec2 q = vec2(vT.x, (vT.y - .905) / .095 * .35); float d = length(q - vec2(-.62, -.42)), e = fwidth(d) + .0005; float s = fract(d / .115), es = e / .115; vec3 a = mix(uBody * .55, uA, smoothstep(-es, es, s) * smoothstep(.42 + es, .42 - es, s)); a = mix(a, uB, smoothstep(.50 - es, .50 + es, s) * smoothstep(.60 + es, .60 - es, s)); c = mix(vec3(.010), a, smoothstep(.325, .322, abs(vT.x)) * .95); rough = .16; }
  else if (vK == 6) { c = vec3(.72, .72, .74); metal = 1.; }
  else if (vK == 7) { c = uA; f0 = .06; } else if (vK == 8) { c = uB; f0 = .06; }
  else if (vK == 10) { c = vec3(.4, .05, .01); add += vec3(1., .20, .03) * (1.1 + .25 * sin(uTime * 2.)) * mix(1., .7, uDay) * uGlow; }
  else if (vK == 11) { vec2 g = p.xz / .013; g.x += mod(floor(g.y), 2.) * .5; float d = length(fract(g) - .5), e = fwidth(g.x) + fwidth(g.y); c = mix(vec3(.020), vec3(.001), smoothstep(.34 + e, .34 - e, d) * smoothstep(2., .6, e)); }
  else if (vK == 4) {                                // the sign
    vec2 uv = vec2(vT.x, 1. - vT.y); vec3 a = pow(texture(uMarquee, uv, -.5).rgb, vec3(2.2)); float tube = .78 + .34 * exp(-pow((vT.y - .5) * 2.6, 2.)); tube *= .80 + .20 * smoothstep(0., .10, vT.x) * smoothstep(1., .90, vT.x); add += a * tube * mix(1.25, 1.30, uDay) * uGlow; c = a * .2; rough = .12; }
  else if (vK == 3) {                                // the screen
    vec2 uv = vT; float roll = uSwitch; uv.x += (h2(vec2(floor(uv.y * 40.), floor(uTime * 30.))) - .5) * .10 * roll; uv.y = fract(uv.y + roll * roll * .35);
    float px = fwidth(vT.y) * 512.; vec3 a = pow(texture(uScreen, vec2((uFrame + clamp(uv.x, .006, .994)) / uFrames, 1. - uv.y), -.4).rgb, vec3(2.2)); float line = sin(vT.y * 256. * 3.14159 * 2.) * .5 + .5; a *= mix(1., .72 + .50 * line, smoothstep(1.4, .5, px)); vec2 q = vT * 2. - 1.; a *= 1. - .30 * dot(q * q, q * q) * .5; vec2 m = smoothstep(vec2(1.), vec2(.975, .982), abs(q)); a *= m.x * m.y; a *= 1. + roll * .8;
    if (uStill < .5) a *= .97 + .05 * smoothstep(.12, 0., abs(fract(vT.y + uTime * .13) - .5)); add += a * mix(1.05, 1.45, uDay) * uGlow + vec3(.004, .005, .008); c = vec3(.004); rough = .05; f0 = .05; }
  else if (vK == 21 || vK == 22 || vK == 23 || vK == 24 || vK == 20) {
    if (vK == 21) metal = 1.;
    if (vK == 22 && vT.x > -.5) { vec4 t = texture(uDecal, vT); c = mix(c, pow(t.rgb / max(t.a, .01), vec3(2.2)), t.a); }
    if (vK == 23) add += c * .85 * uGlow * (.55 + .45 * pow(1. - max(dot(n, v), 0.), 2.));
  }
  if (vK == 10 && vT.y > .5) { float b = lamp(vT.x); add = mix(vec3(1., .56, .22), vec3(1., .78, .50), uDay) * b * (1.6 + 1.6 * max(dot(n, v), 0.)); o = vec4(add, 1.); return; }

  vec3 R = reflect(-v, n); float nv = max(dot(n, v), .03);
  if (cab) { occ = vL.r; L = room * vL.r * 1.25 + (sign * vL.g + show * vL.b) * 4.2; }
  else { float y = vP.y; occ = clamp(.55 + .45 * n.y + .35 * n.z, .12, 1.) * smoothstep(-.05, .30, n.y * .3 + .35 + .5); L = room * occ * mix(.95, .75, uDay); }
  // a warm spotlight for whatever stands on top, and a cool one from the left for shape
  vec3 k1 = normalize(vec3(.35, .62, .75)), k2 = normalize(vec3(-.80, .25, .45)); float top = smoothstep(1.95, 2.12, vP.y); float hi = cab ? .34 : mix(.5, 1., top); vec3 w1 = vec3(1., .82, .62) * mix(1.05, .95, uDay) * hi * (cab ? smoothstep(.15, .5, vL.r) : 1.), w2 = vec3(.42, .60, 1.) * mix(.55, .25, uDay) * hi * (cab ? vL.r : 1.);
  L += w1 * max(dot(n, k1), 0.) + w2 * max(dot(n, k2), 0.);
  rough = clamp(rough + min(.5, length(fwidth(n)) * .55), .04, 1.);
  vec3 F0 = mix(vec3(f0), c, metal), F = F0 + (max(vec3(1. - rough), F0) - F0) * pow(1. - nv, 5.);
  vec3 spec = env(R, rough) * mix(.25, 1., clamp(occ * 1.15, 0., 1.)); if (cab && vK != 0 && vK != 3 && vK != 4) spec += own(vec3(p.x, p.y, p.z), R, rough);
  if (vK == 3) { spec *= .55; }
  vec3 h1v = normalize(v + k1), h2v = normalize(v + k2); float a = max(rough * rough, .004); add += (w1 * ggx(max(dot(n, h1v), 0.), a) * max(dot(n, k1), 0.) + w2 * ggx(max(dot(n, h2v), 0.), a) * max(dot(n, k2), 0.)) * F * .25;
  vec3 col = c * (1. - metal) * L + spec * F + add;
  if (vK == 24) { float f = .04 + .9 * pow(1. - nv, 4.); o = vec4(env(R, .03) * f * 2.2 + w1 * ggx(max(dot(n, h1v), 0.), .004) * .02, f * .35 + .03); return; }
  o = vec4(min(col, vec3(24.)), 1.);
}`;

const QUAD = `#version 300 es
out vec2 u; void main() { u = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; gl_Position = vec4(u * 2. - 1., 0., 1.); }`;
const DOWN = `#version 300 es
precision highp float; in vec2 u; out vec4 o; uniform sampler2D uT; uniform vec2 uS; uniform float uFirst;
vec3 g(vec2 d) { vec3 c = min(texture(uT, u + d * uS).rgb, vec3(12.)); if (uFirst > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.75, 2.6, l); } return c; }
void main() { o = vec4((g(vec2(0.)) * 4. + g(vec2(-1, -1)) + g(vec2(1, -1)) + g(vec2(-1, 1)) + g(vec2(1, 1))) / 8., 1.); }`;
const UP = `#version 300 es
precision highp float; in vec2 u; out vec4 o; uniform sampler2D uT; uniform vec2 uS;
vec3 g(float x, float y) { return texture(uT, u + vec2(x, y) * uS).rgb; }
void main() { o = vec4((g(-2., 0.) + g(2., 0.) + g(0., -2.) + g(0., 2.) + (g(-1., 1.) + g(1., 1.) + g(-1., -1.) + g(1., -1.)) * 2.) / 12., 1.); }`;
const GRADE = `#version 300 es
precision highp float; in vec2 u; out vec4 o; uniform sampler2D uT, uG; uniform float uDay, uDim, uSeed; uniform vec2 uC;
vec3 film(vec3 x) { return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main() {
  vec3 c = texture(uT, u).rgb + texture(uG, u).rgb * mix(.20, .10, uDay);
  vec2 q = (u - uC) * vec2(.95, .62); c *= mix(1. - .75 * smoothstep(.10, .85, length(q)), 1. - .28 * smoothstep(.2, .9, length(q)), uDay); c *= uDim;
  c = pow(film(c * mix(1.10, .78, uDay)), vec3(1. / 2.2)); c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, 1.08);
  o = vec4(c + (fract(sin(dot(gl_FragCoord.xy + uSeed, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 160., 1.);
}`;

const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const mul = (a, b) => { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[i * 4 + j] += b[i * 4 + k] * a[k * 4 + j]; return o; };
const shade = (hex, k) => linear(hex).map((x) => Math.min(1, x * k));
const hexOf = (h, d) => (/^#[0-9a-f]{6}$/i.test(h || '') ? h : d);

export class Hall {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no WebGL 2');
    this.cabs = []; this.lost = false; this.pics = new Map();
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.build(); this.load(this.games); if (this.size) this.layout(...this.size); this.onready?.(); });
    this.build();
  }

  program(v, f) {
    const gl = this.gl, p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }

  mesh(v, light) {
    const gl = this.gl, n = v.length / STRIDE, a = gl.createVertexArray(), S = 28, B = new ArrayBuffer(n * S), f = new Float32Array(B), i8 = new Int8Array(B), u8 = new Uint8Array(B);
    for (let i = 0; i < n; i++) {
      const s = i * STRIDE, q = i * S; f[q / 4] = v[s]; f[q / 4 + 1] = v[s + 1]; f[q / 4 + 2] = v[s + 2]; for (let k = 0; k < 3; k++) i8[q + 12 + k] = Math.round(v[s + 3 + k] * 127); i8[q + 15] = v[s + 8];
      u8.set([0, 1, 2].map((k) => Math.round(Math.sqrt(v[s + 9 + k]) * 255)), q + 16); u8[q + 19] = Math.round(v[s + 12] * 255); for (let k = 0; k < 3; k++) u8[q + 20 + k] = light ? light[i * 3 + k] : 255;
    }
    const uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { uv[i * 2] = v[i * STRIDE + 6]; uv[i * 2 + 1] = v[i * STRIDE + 7]; }
    gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, B, gl.STATIC_DRAW);
    const at = (i, c, t, norm, o) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, c, t, norm, S, o); };
    at(0, 3, gl.FLOAT, false, 0); at(1, 3, gl.BYTE, true, 12); at(3, 1, gl.BYTE, false, 15); at(4, 4, gl.UNSIGNED_BYTE, true, 16); at(5, 3, gl.UNSIGNED_BYTE, true, 20);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    return { a, n };
  }

  texture(src, w, h, mip = true, wrap = this.gl.CLAMP_TO_EDGE) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    if (w) { gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, src.length === w * h * 3 ? gl.RGB8 : gl.RGBA8, w, h, 0, src.length === w * h * 3 ? gl.RGB : gl.RGBA, gl.UNSIGNED_BYTE, src); } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    const x = this.sharp; if (mip && x) gl.texParameterf(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return t;
  }

  build() {
    const gl = this.gl; this.half = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear'); this.sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    this.main = this.program(VERT, FRAG); this.down = this.program(QUAD, DOWN); this.up = this.program(QUAD, UP); this.grade = this.program(QUAD, GRADE); this.none = gl.createVertexArray();
    this.cab = this.mesh(this.shape ||= cabinet(), bytes(Light.cabinet)); this.tops = {}; const g = gumball(); this.gum = this.mesh(g.solid); this.gumGlass = this.mesh(g.glass);
    this.tFloor = this.texture(bytes(Light.floor), 64, 64, false); this.tWall = this.texture(bytes(Light.wall), 64, 64, false);
    // soft noise: slopes in red and green, height in blue, fine grain in alpha
    const S = 128, H = new Float32Array(S * S); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let o = 4, k = 1; o <= 64; o *= 2, k *= 0.55) { const G = Float32Array.from({ length: o * o }, rnd); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const X = x / S * o, Y = y / S * o, i = X | 0, j = Y | 0, e = (t) => t * t * (3 - 2 * t), u = e(X - i), v = e(Y - j), q = (a, b) => G[(b % o) * o + a % o]; H[y * S + x] += k * ((q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v - 0.5); } }
    const P = new Uint8Array(S * S * 4); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const h = (a, b) => H[((b + S) % S) * S + (a + S) % S]; P.set([128 + (h(x + 1, y) - h(x - 1, y)) * 420, 128 + (h(x, y + 1) - h(x, y - 1)) * 420, 128 + h(x, y) * 190, rnd() * 255].map((c) => Math.max(0, Math.min(255, c))), (y * S + x) * 4); }
    this.tNoise = this.texture(P, S, S, true, gl.REPEAT); this.tDecal = this.texture(this.decals());
    this.blank = this.texture(new Uint8Array([10, 12, 20, 255]), 1, 1, false); this.targets = null; this.railMesh = null;
  }

  /** Card faces, dice numbers and the eight, on one sheet of 4 by 4. */
  decals() {
    const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), at = (i, j, f) => { g.save(); g.translate(i * 256 + 128, j * 256 + 128); f(); g.restore(); }; g.textAlign = 'center'; g.textBaseline = 'middle';
    const say = (t, size, col, y = 0, w = 800, face = 'Futura, "Avenir Next", "Trebuchet MS", sans-serif') => { g.fillStyle = col; g.font = `${w} ${size}px ${face}`; g.fillText(t, 0, y); };
    [['A', '♠', '#15161c'], ['K', '♥', '#c3272b'], ['Q', '♣', '#15161c']].forEach(([r, s, col], i) => at(i, 0, () => { g.scale(1, 0.66); say(s + '\uFE0E', 170, col, 22, 400, 'Georgia, serif'); g.translate(-88, -92); say(r, 62, col, 0, 700, 'Georgia, serif'); say(s + '\uFE0E', 44, col, 50, 400, 'Georgia, serif'); }));
    at(3, 0, () => { g.fillStyle = '#f4efe2'; g.beginPath(); g.arc(0, 0, 76, 0, 7); g.fill(); say('8', 118, '#0b0c10', 6, 700); });
    ['7', '2', '5', '9', '3', '1', '6', '4'].forEach((t, i) => at(i % 4, 1 + (i / 4 | 0), () => say(t, 170, '#173b30', 8, 700)));
    at(0, 3, () => say('8', 170, '#173b30', 8, 700)); [['2', 150], ['0', 150], ['48', 150]].forEach(([t, z], i) => at(1 + i, 3, () => say(t, z, '#fffaf0', 6, 700)));
    return c;
  }

  /** One lit sign: the game's name in its own lettering, over rays of its own colours. */
  sign(game) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 380; const g = c.getContext('2d'), k = game.cabinet, a = game.accent, W = c.width, H = c.height;
    const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, k.sign[0]); grad.addColorStop(1, k.sign[1]); g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.save(); g.translate(W / 2, H * 1.5); g.globalAlpha = 0.16; g.fillStyle = k.ink; for (let i = -9; i < 9; i++) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, W, -Math.PI / 2 + i * 0.16, -Math.PI / 2 + i * 0.16 + 0.08); g.fill(); } g.restore();
    g.fillStyle = k.edge; g.fillRect(0, 0, W, 16); g.fillRect(0, H - 16, W, 16);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; let size = 250; const face = (n) => { g.font = `${k.style ? k.style + ' ' : ''}${k.weight || 800} ${n}px ${k.font}`; };
    face(size); const w = g.measureText(game.title).width; size = Math.min(size, size * (W - 120) / w); face(size); const m = g.measureText(game.title), y = H / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    g.shadowColor = 'transparent'; g.lineWidth = size * 0.13; g.strokeStyle = k.edge; g.strokeText(game.title, 0 + W / 2, y + size * 0.045); g.fillStyle = k.ink; g.fillText(game.title, W / 2, y);
    const s = document.createElement('canvas'); s.width = s.height = 1; const q = s.getContext('2d', { willReadFrequently: true }); q.imageSmoothingQuality = 'high'; let im = c; for (let z = 256; z >= 1; z /= 4) { const d = document.createElement('canvas'); d.width = d.height = z; const e = d.getContext('2d'); e.imageSmoothingQuality = 'high'; e.drawImage(im, 0, 0, z, z); im = d; } q.drawImage(im, 0, 0); const p = q.getImageData(0, 0, 1, 1).data;
    return { t: this.texture(c), glow: [0, 1, 2].map((i) => Math.pow(p[i] / 255, 2.2) * 1.9) };
  }

  load(games) {
    this.games = games.slice(0, MOST); const gl = this.gl;
    this.cabs = this.games.map((game, i) => {
      const k = game.cabinet, name = k.topper; this.tops[name] ||= this.mesh(topper(name)); const sign = this.sign(game);
      const cab = { game, i, body: linear(hexOf(k.body, '#1B2138')), trim: linear(hexOf(k.trim, game.accent)), a: linear(game.accent), b: linear(hexOf(k.second, '#F2E8D0')), sign, top: this.tops[name], frames: 1, screen: this.blank, glow: [[0.02, 0.03, 0.05]], wake: 0 };
      if (game.screen) this.picture(game.screen).then((im) => {
        if (this.lost || !this.cabs.includes(cab) || !im) return; const n = Math.max(1, Math.round(im.naturalWidth / im.naturalHeight / 0.75)), c = document.createElement('canvas'); c.width = n; c.height = 1; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; const s = document.createElement('canvas'); s.width = n * 24; s.height = 32; const e = s.getContext('2d'); e.imageSmoothingQuality = 'high'; e.drawImage(im, 0, 0, s.width, 32); const px = e.getImageData(0, 0, s.width, 32).data;
        cab.glow = Array.from({ length: n }, (_, f) => { const t = [0, 0, 0]; for (let y = 0; y < 32; y++) for (let x = 0; x < 24; x++) for (let q = 0; q < 3; q++) t[q] += Math.pow(px[(y * s.width + f * 24 + x) * 4 + q] / 255, 2.2) / 768; return t.map((v) => v * 1.9 + 0.012); }); cab.frames = n; cab.screen = this.texture(im); cab.ready = true; this.onready?.();
      });
      return cab;
    });
    const end = (games.length - 1) * SPACING; this.ends = [-0.86, end + 0.86]; this.railMesh = this.mesh(rail(-3.4, end + 3.4)); this.uSign = new Float32Array(MOST * 3); this.uShow = new Float32Array(MOST * 3);
    const v = [], put = (P, n, kind) => { for (const i of [0, 1, 2, 0, 2, 3]) v.push(...P[i], ...n, 0, 0, kind, 1, 1, 1, 0.5); }, a = -5, b = end + 5; put([[a, 0, WALL], [b, 0, WALL], [b, 0, 6], [a, 0, 6]], [0, 1, 0], 30); put([[a, 0, WALL], [b, 0, WALL], [b, 5.5, WALL], [a, 5.5, WALL]], [0, 0, 1], 31); this.shell = this.mesh(new Float32Array(v)); gl.bindVertexArray(null);
  }

  picture(url) { if (!this.pics.has(url)) this.pics.set(url, new Promise((r) => { const im = new Image(); im.decoding = 'async'; im.onload = () => (im.decode ? im.decode().then(() => r(im), () => r(im)) : r(im)); im.onerror = () => { this.pics.delete(url); r(null); }; im.src = url; })); return this.pics.get(url); }

  /** w, h in points; `rect` is the clear part of the screen the cabinet should fill. */
  layout(w, h, dpr, rect) {
    this.size = [w, h, dpr, rect]; const gl = this.gl, W = Math.round(w * dpr), H = Math.round(h * dpr); this.w = w; this.h = h; this.rect = rect;
    this.scale = Math.min(rect.h / 2.72, rect.w / 0.92); this.reach = Math.ceil(w / 2 / this.scale / SPACING + 1.3);
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    if (this.targets && this.targets.W === W && this.targets.H === H || this.lost) return;
    this.free(); const all = [], fmt = this.half ? gl.RGBA16F : gl.RGBA8, type = this.half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const target = (a, b, mip) => { const t = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, t); const L = mip ? Math.min(7, Math.floor(Math.log2(Math.max(a, b))) + 1) : 1; gl.texStorage2D(gl.TEXTURE_2D, L, fmt, a, b); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); all.push(() => { gl.deleteTexture(t); gl.deleteFramebuffer(f); }); return { t, f, w: a, h: b }; };
    const deep = (f, a, b, n) => { const d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); if (n) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, a, b); else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, a, b); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); all.push(() => gl.deleteRenderbuffer(d)); };
    const T = this.targets = { W, H, all }; T.scene = target(W, H); T.mirror = target(W >> 1, H >> 1, true); deep(T.mirror.f, W >> 1, H >> 1);
    const can = gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES), n = can && can.length ? Math.min(4, can[0]) : 0; T.ms = gl.createFramebuffer(); all.push(() => gl.deleteFramebuffer(T.ms)); const c = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, fmt, W, H); gl.bindFramebuffer(gl.FRAMEBUFFER, T.ms); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c); all.push(() => gl.deleteRenderbuffer(c)); deep(T.ms, W, H, n);
    T.glow = []; let a = W >> 1, b = H >> 1; for (let i = 0; i < 6 && Math.min(a, b) > 8; i++, a >>= 1, b >>= 1) T.glow.push(target(a, b)); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Give the memory back while a game is running. */
  free() { if (this.targets) for (const f of this.targets.all) f(); this.targets = null; }
  sleep() { if (this.lost) return; this.free(); this.canvas.width = this.canvas.height = 1; }

  /** Which cabinet is under a point, given where the player stands. */
  pick(x, y, pos) { return Math.round(pos + (x - this.rect.x - this.rect.w / 2) / (this.scale * SPACING)); }

  /** s: { pos, zoom 0..1, t, day 0..1, dim, still, lean } */
  draw(s) {
    const gl = this.gl, T = this.targets; if (this.lost || !T || !this.cabs.length) return; const { W, H } = T, n = this.cabs.length;
    // where the eye is, and how the picture is shifted to put the cabinet in its space
    const e = s.zoom, c = Math.cos(SCREEN.tilt), sn = Math.sin(SCREEN.tilt), f0 = this.scale * EYE, near = f0 * SCREEN.h * 0.94 / Math.max(this.h, this.w * SCREEN.h / SCREEN.w), mix = (a, b) => a + (b - a) * e;
    const x = s.pos * SPACING, eye = [x + mix(s.lean || 0, 0), mix(1.50, SCREEN.y + sn * near), mix(EYE + 0.02, SCREEN.z + c * near)], pitch = mix(0.045, SCREEN.tilt), yaw = mix(-(s.lean || 0) / EYE, 0);
    const cx = mix(this.rect.x + this.rect.w / 2, this.w / 2), look = 1.50 - Math.tan(0.045) * EYE, cy = mix(this.rect.y + this.rect.h * 0.5 + (look - 1.205) * -this.scale, this.h / 2);
    const fx = 2 * f0 / this.w, fy = 2 * f0 / this.h, ox = 2 * cx / this.w - 1, oy = 1 - 2 * cy / this.h, zn = 0.05, zf = 30, cp = Math.cos(pitch), sp = Math.sin(pitch), ca = Math.cos(yaw), sa = Math.sin(yaw);
    const P = [fx, 0, 0, 0, 0, fy, 0, 0, -ox, -oy, -(zf + zn) / (zf - zn), -1, 0, 0, -2 * zf * zn / (zf - zn), 0], rx = [ca, 0, -sa], up = [-sa * sp * -1 * 0, cp, sp * -1], fw = [sa * cp, sp, ca * cp]; up[0] = -sa * sp; up[2] = -ca * sp; const d = (a) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]), V = [rx[0], up[0], fw[0], 0, rx[1], up[1], fw[1], 0, rx[2], up[2], fw[2], 0, d(rx), d(up), d(fw), 1], VP = mul(P, V);
    this.toScreen = (px, py, pz) => { const q = [0, 1, 3].map((i) => VP[i] * px + VP[4 + i] * py + VP[8 + i] * pz + VP[12 + i]); return [(q[0] / q[2] + 1) / 2 * this.w, (1 - q[1] / q[2]) / 2 * this.h]; };
    const { p, u } = this.main, M = new Float32Array(16); gl.useProgram(p); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
    const first = Math.max(0, Math.floor(s.pos) - this.reach), last = Math.min(n - 1, Math.ceil(s.pos) + this.reach);
    for (const k of this.cabs) { const cyc = s.still ? 0 : (s.t + k.i * 1.7) / 4.5, near2 = Math.max(0, 1 - Math.abs(s.pos - k.i)); k.f = Math.floor(cyc) % k.frames; const a = cyc % 1; k.sw = s.still || k.frames < 2 ? 0 : Math.max(0, 1 - a * 4.5 / 0.22) + Math.max(0, 1 - (1 - a) * 4.5 / 0.10); k.wake += (k.ready || !k.game.screen ? 1 - k.wake : -k.wake) * (s.still ? 1 : 0.08); k.on = k.wake * (0.62 + 0.38 * near2); this.uSign.set(k.sign.glow.map((v) => v * (0.62 + 0.38 * near2) * (1 - s.day * 0.35)), k.i * 3); this.uShow.set(k.glow[k.f].map((v) => v * k.on * (1 - s.day * 0.35)), k.i * 3); }
    gl.uniform1f(u.uTime, s.t % 1000); gl.uniform1f(u.uDay, s.day); gl.uniform1f(u.uCount, n); gl.uniform1f(u.uStill, s.still ? 1 : 0); gl.uniform3fv(u.uSign, this.uSign); gl.uniform3fv(u.uShow, this.uShow); gl.uniformMatrix4fv(u.uVP, false, VP);
    const tex = (i, name, t) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[name], i); }; tex(2, 'uDecal', this.tDecal); tex(3, 'uFloor', this.tFloor); tex(4, 'uWall', this.tWall); tex(6, 'uNoise', this.tNoise);
    const put = (m, px = 0, py = 0, pz = 0, a = 0) => { const q = Math.cos(a), r = Math.sin(a); M.set([q, 0, -r, 0, 0, 1, 0, 0, r, 0, q, 0, px, py, pz, 1]); gl.uniformMatrix4fv(u.uM, false, M); gl.bindVertexArray(m.a); gl.drawArrays(gl.TRIANGLES, 0, m.n); };
    const scene = (flip) => {
      gl.uniform1f(u.uFlip, flip); gl.uniform3f(u.uEye, eye[0], eye[1] * flip, eye[2]); gl.frontFace(flip < 0 ? gl.CW : gl.CCW); gl.uniform1f(u.uGlow, 1);
      for (let i = first; i <= last; i++) {
        const k = this.cabs[i]; gl.uniform3fv(u.uBody, k.body); gl.uniform3fv(u.uTrim, k.trim); gl.uniform3fv(u.uA, k.a); gl.uniform3fv(u.uB, k.b); gl.uniform1f(u.uHere, i); gl.uniform1f(u.uFrame, k.f); gl.uniform1f(u.uFrames, k.frames); gl.uniform1f(u.uSwitch, k.sw); gl.uniform1f(u.uGlow, k.on); tex(0, 'uScreen', k.screen); tex(1, 'uMarquee', k.sign.t); put(this.cab, i * SPACING);
        gl.uniform1f(u.uGlow, 0.9); const w = Math.max(0, 1 - Math.abs(s.pos - i)); put(k.top, i * SPACING, TOP, -0.02, s.still ? 0 : Math.sin(s.t * 0.9 + i) * (0.12 + 0.30 * w) - (s.pos - i) * 0.35);
      }
      gl.uniform1f(u.uGlow, 1); for (const q of this.ends) if (Math.abs(q - x) < (this.reach + 1) * SPACING) put(this.gum, q, 0, 0.06); put(this.railMesh);
    };
    // the reflection in the floor, blurred by its own smaller copies
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.mirror.f); gl.viewport(0, 0, T.mirror.w, T.mirror.h); const k0 = s.day; gl.clearColor(0.010 + 0.30 * k0, 0.018 + 0.26 * k0, 0.034 + 0.20 * k0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); tex(5, 'uMirror', this.blank);
    if (e < 0.6) { scene(-1); gl.bindTexture(gl.TEXTURE_2D, T.mirror.t); gl.generateMipmap(gl.TEXTURE_2D); } tex(5, 'uMirror', T.mirror.t);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.ms); gl.viewport(0, 0, W, H); gl.uniform2f(u.uRes, W, H); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); scene(1); gl.disable(gl.CULL_FACE); put(this.shell);
    gl.enable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); for (const q of this.ends) if (Math.abs(q - x) < (this.reach + 1) * SPACING) put(this.gumGlass, q, 0, 0.06); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST); gl.frontFace(gl.CCW);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.scene.f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer?.(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    // glow, then colour
    gl.bindVertexArray(this.none); const pass = (g, to, from, more) => { gl.useProgram(g.p); gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, to ? to.w : W, to ? to.h : H); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, from.t); gl.uniform1i(g.u.uT, 0); if (g.u.uS) gl.uniform2f(g.u.uS, 1 / from.w, 1 / from.h); more?.(g.u); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    T.glow.forEach((t, i) => pass(this.down, t, i ? T.glow[i - 1] : T.scene, (q) => gl.uniform1f(q.uFirst, i ? 0 : 1))); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = T.glow.length - 1; i > 0; i--) pass(this.up, T.glow[i - 1], T.glow[i]); gl.disable(gl.BLEND);
    pass(this.grade, null, T.scene, (q) => { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T.glow[0].t); gl.uniform1i(q.uG, 1); gl.uniform1f(q.uDay, s.day); gl.uniform1f(q.uDim, s.dim ?? 1); gl.uniform1f(q.uSeed, s.still ? 0 : s.t * 60 % 97); gl.uniform2f(q.uC, cx / this.w, 1 - cy / this.h); });
  }
}
