/* ===========================================================
   PINBALL — the picture.

   The engine paints the original 600 x 416 screen, table and
   score panel together, into its own memory. This draws that
   picture at the phone's full resolution, and can cut it into
   pieces: on a tall screen the panel's boxes move above the
   table. Nothing is redrawn or recoloured.

   "Smooth" softens the 256-colour dithering, then scales with
   an edge-following filter (after AMD's FSR 1), so outlines
   stay sharp. "Pixels" shows every original pixel as a square.
   =========================================================== */

const W = 600, H = 416;

const QUAD = `#version 300 es
in vec2 p; uniform vec4 uTo; out vec2 q;
void main(){ q = p; vec2 a = uTo.xy + p * uTo.zw; gl_Position = vec4(a.x * 2. - 1., 1. - a.y * 2., 0., 1.); }`;

/* Dithering is a checkerboard of two close colours. Where a pixel's
   four neighbours agree with each other but not quite with it, meet
   them half way. Lines, lamps and lettering don't match that test. */
const CALM = `#version 300 es
precision highp float; uniform sampler2D uT; out vec4 o;
vec3 g(ivec2 c){ return texelFetch(uT, clamp(c, ivec2(0), ivec2(${W - 1}, ${H - 1})), 0).bgr; }
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy); vec3 m = g(c), n = g(c + ivec2(0,-1)), s = g(c + ivec2(0,1)), e = g(c + ivec2(1,0)), w = g(c + ivec2(-1,0));
  vec3 a = (n + s + e + w) * .25, v = max(max(abs(n - a), abs(s - a)), max(abs(e - a), abs(w - a))), d = abs(m - a);
  float even = 1. - smoothstep(.05, .13, max(v.r, max(v.g, v.b))), near = 1. - smoothstep(.10, .24, max(d.r, max(d.g, d.b)));
  o = vec4(mix(m, a, .5 * even * near), 1.);
}`;

const SHOW = `#version 300 es
precision highp float; uniform sampler2D uT; uniform vec4 uFrom; uniform float uScale, uRaw, uDim; in vec2 q; out vec4 o;
ivec4 lim;
vec3 g(ivec2 c){ return texelFetch(uT, clamp(c, lim.xy, lim.zw), 0).rgb; }
float l(vec3 c){ return c.b * .5 + c.r * .5 + c.g; }
void look(inout vec2 dir, inout float len, float w, float a, float b, float c, float d, float e){
  float x = d - b, y = e - a, lx = clamp(abs(x) / max(max(abs(d - c), abs(c - b)), 1e-5), 0., 1.), ly = clamp(abs(y) / max(max(abs(e - c), abs(c - a)), 1e-5), 0., 1.);
  dir += vec2(x, y) * w; len += (lx * lx + ly * ly) * w;
}
void tap(inout vec3 sum, inout float all, vec2 at, vec2 dir, vec2 len, float lob, float clp, vec3 c){
  vec2 v = vec2(dot(at, dir), dot(at, vec2(-dir.y, dir.x))) * len; float d = min(dot(v, v), clp), b = .4 * d - 1., a = lob * d - 1.;
  b *= b; a *= a; b = 1.5625 * b - .5625; float w = b * a; sum += c * w; all += w;
}
void main(){
  lim = ivec4(uFrom.xy, uFrom.xy + uFrom.zw - 1.);
  vec2 at = uFrom.xy + q * uFrom.zw - .5, f0 = floor(at), p = at - f0; ivec2 i = ivec2(f0);
  if (uRaw > .5) { vec2 s = clamp((p - .5) * uScale + .5, 0., 1.); o = vec4(mix(mix(g(i), g(i + ivec2(1,0)), s.x), mix(g(i + ivec2(0,1)), g(i + 1), s.x), s.y) * uDim, 1.); return; }
  vec3 B = g(i + ivec2(0,-1)), C = g(i + ivec2(1,-1)), E = g(i + ivec2(-1,0)), F = g(i), G = g(i + ivec2(1,0)), Hh = g(i + ivec2(2,0)),
       I = g(i + ivec2(-1,1)), J = g(i + ivec2(0,1)), K = g(i + 1), L = g(i + ivec2(2,1)), N = g(i + ivec2(0,2)), O = g(i + ivec2(1,2));
  float b = l(B), c = l(C), e = l(E), f = l(F), gg = l(G), h = l(Hh), ii = l(I), j = l(J), k = l(K), ll = l(L), n = l(N), oo = l(O);
  vec2 dir = vec2(0.); float len = 0.;
  look(dir, len, (1. - p.x) * (1. - p.y), b, e, f, gg, j); look(dir, len, p.x * (1. - p.y), c, f, gg, h, k);
  look(dir, len, (1. - p.x) * p.y, f, ii, j, k, n); look(dir, len, p.x * p.y, gg, j, k, ll, oo);
  float r = dot(dir, dir); dir = r < 3e-5 ? vec2(1., 0.) : dir * inversesqrt(r);
  len *= .5; len *= len; float st = 1. / max(abs(dir.x), abs(dir.y)); vec2 l2 = vec2(1. + (st - 1.) * len, 1. - .5 * len); float lob = .5 - .29 * len, clp = 1. / lob;
  vec3 sum = vec3(0.); float all = 0.;
  tap(sum, all, vec2(0,-1) - p, dir, l2, lob, clp, B); tap(sum, all, vec2(1,-1) - p, dir, l2, lob, clp, C); tap(sum, all, vec2(-1,1) - p, dir, l2, lob, clp, I); tap(sum, all, vec2(0,1) - p, dir, l2, lob, clp, J);
  tap(sum, all, vec2(0,0) - p, dir, l2, lob, clp, F); tap(sum, all, vec2(-1,0) - p, dir, l2, lob, clp, E); tap(sum, all, vec2(1,1) - p, dir, l2, lob, clp, K); tap(sum, all, vec2(2,1) - p, dir, l2, lob, clp, L);
  tap(sum, all, vec2(2,0) - p, dir, l2, lob, clp, Hh); tap(sum, all, vec2(1,0) - p, dir, l2, lob, clp, G); tap(sum, all, vec2(1,2) - p, dir, l2, lob, clp, O); tap(sum, all, vec2(0,2) - p, dir, l2, lob, clp, N);
  o = vec4(clamp(sum / all, min(min(F, G), min(J, K)), max(max(F, G), max(J, K))) * uDim, 1.);
}`;

export class Screen {
  constructor(canvas) {
    this.canvas = canvas; this.smooth = true; this.pieces = [];
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.gl = null; });
    canvas.addEventListener('webglcontextrestored', () => this.build());
    this.build();
  }

  build() {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This device can’t draw the table (no WebGL 2).');
    const make = (fs) => {
      const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, QUAD], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
      gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); const u = {}; for (const n of ['uTo', 'uT', 'uFrom', 'uScale', 'uRaw', 'uDim']) u[n] = gl.getUniformLocation(p, n); return { p, u };
    };
    const tex = (src) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); return t; };
    this.calm = make(CALM); this.show = make(SHOW); this.raw = tex(); this.soft = tex();
    this.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.soft, 0);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.gl = gl;
  }

  size(w, h, dpr) { this.w = w; this.h = h; const a = Math.round(w * dpr), b = Math.round(h * dpr); if (this.canvas.width !== a || this.canvas.height !== b) { this.canvas.width = a; this.canvas.height = b; } this.dpr = dpr; }

  /** memory: the engine's bytes; at: where its picture starts; nudge: [x, y] in original pixels. */
  draw(memory, at, nudge) {
    const gl = this.gl; if (!gl || !at) return;
    gl.bindTexture(gl.TEXTURE_2D, this.raw); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, memory, at);
    // the calm pass also puts the engine's blue-green-red bytes in the usual order; Pixels only wants that part
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, W, H);
    if (this.smooth) { gl.useProgram(this.calm.p); gl.uniform4f(this.calm.u.uTo, 0, 0, 1, 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    else { gl.useProgram(this.swap ??= this.plain(), this.swap); gl.uniform4f(gl.getUniformLocation(this.swap, 'uTo'), 0, 0, 1, 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const { p, u } = this.show; gl.useProgram(p); gl.bindTexture(gl.TEXTURE_2D, this.soft); gl.uniform1f(u.uRaw, this.smooth ? 0 : 1);
    for (const q of this.pieces) {
      const s = q.w / q.from[2], dx = q.shakes ? nudge[0] * s : 0, dy = q.shakes ? nudge[1] * s : 0;
      gl.uniform4f(u.uFrom, ...q.from); gl.uniform4f(u.uTo, (q.x + dx) / this.w, (q.y + dy) / this.h, q.w / this.w, q.h / this.h); gl.uniform1f(u.uScale, s * this.dpr); gl.uniform1f(u.uDim, q.dim ?? 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  plain() {
    const gl = this.gl, p = gl.createProgram(), fs = CALM.replace(/vec3 a = [\s\S]*?o = vec4\(mix.*?\);/, 'o = vec4(m, 1.);');
    for (const [t, s] of [[gl.VERTEX_SHADER, QUAD], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); }
    gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); return p;
  }
}
