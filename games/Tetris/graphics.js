/* ===========================================================
   CASCADE — everything you see, except the text and buttons.

   One canvas fills the window. A waterfall is worked out per pixel
   into a small texture; the pieces are then drawn as cast glass that
   bends that water, so the light in them never quite sits still.
   Glow, trails and splashes go in the same pass.

   No image files. Where WebGL 2 is missing, plain 2D takes over.
   =========================================================== */

(function (root) {
  'use strict';

  // I aqua, O amber, T violet, S green, Z red, J blue, L orange
  const COLOURS = ['#8FA3A8', '#2FCDE6', '#FFC233', '#A85CF0', '#4CCB5F', '#F2454F', '#3B72F6', '#FF7F2A'];
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const RGB = COLOURS.map(rgb);

  // The falls, one look for each level: deep water, lit water, and the sun behind it.
  const FALLS = [
    ['#04161C', '#0E5A66', '#FFD58A'], ['#06170F', '#1C6245', '#E9F29A'], ['#0A1230', '#2B4E9C', '#A9D8FF'],
    ['#1D0D12', '#8A3A36', '#FFC27A'], ['#10101F', '#4A4378', '#FFB3A1'], ['#081A20', '#3C7480', '#F4F7EC'],
    ['#1C1206', '#8A5A1E', '#FFE39A'], ['#0D0A18', '#5B2D63', '#FF9FB0'], ['#03141F', '#0F6A8C', '#B8FFE8'], ['#150A08', '#6E2A1A', '#FFB05C'],
  ].map((p) => p.map(rgb));

  const VERT = `#version 300 es
    layout(location=0) in vec2 at; layout(location=1) in vec2 uv; layout(location=2) in vec3 col; layout(location=3) in vec4 fx;
    uniform vec2 uCss; out vec2 vUv; out vec3 vCol; flat out vec4 vFx;
    void main() { vUv = uv; vCol = col; vFx = fx; gl_Position = vec4(at / uCss * vec2(2., -2.) + vec2(-1., 1.), 0., 1.); }`;

  const FULL = `#version 300 es
    layout(location=0) in vec2 at; out vec2 vUv;
    void main() { vUv = vec2(at.x * .5 + .5, .5 - at.y * .5); gl_Position = vec4(at, 0., 1.); }`;

  const WATER = `#version 300 es
    precision highp float; in vec2 vUv; out vec4 o;
    uniform float uT, uAspect, uPulse, uDanger; uniform vec3 uDeep, uLit, uSun;
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
    void main() {
      vec2 p = vec2((vUv.x - .5) * uAspect, vUv.y);
      float bend = noise(vec2(p.x * 3., p.y * 1.4 - uT * .12)) - .5;
      float x = p.x + bend * .10;
      // Three sheets of falling water, near ones quicker and finer.
      float a = noise(vec2(x * 9., p.y * .9 - uT * .42));
      float b = noise(vec2(x * 24. + 7., p.y * 1.5 - uT * .80));
      float c = noise(vec2(x * 58. + 3., p.y * 2.6 - uT * 1.35));
      float w = a * .55 + b * .30 + c * .15;
      float threads = pow(b * .5 + c * .5, 4.) * 1.7;
      vec2 s = p - vec2(.06, -.08);
      float sun = exp(-dot(s, s) * 3.2), ray = exp(-abs(s.x + bend * .2) * 3.4) * exp(-p.y * 1.5);
      vec3 col = mix(uDeep, uLit, smoothstep(.25, .85, w) * (.35 + .75 * exp(-p.y * 1.1)));
      col += uSun * (sun * .42 * (.55 + .8 * w) + ray * threads * .55);
      col += uLit * threads * .35;
      float mist = smoothstep(.72, 1.08, p.y + .10 * noise(vec2(p.x * 4. + uT * .10, p.y * 5. - uT * .07)));
      col = mix(col, uLit * .8 + uSun * .10, mist * .38);
      float ring = exp(-pow((p.y - (1. - uPulse) * 1.5) * 7., 2.)) * uPulse;
      col += uSun * ring * .5;
      col = mix(col, vec3(.45, .05, .05) * (.35 + w), uDanger * .45);
      o = vec4(col, 1.);
    }`;

  const POOL = `#version 300 es
    precision highp float; in vec2 vUv; out vec4 o;
    uniform sampler2D uBg; uniform vec2 uRes; uniform vec4 uWell; uniform float uCell, uDim, uDanger; uniform vec3 uSun;
    void main() {
      vec2 px = vUv * uRes; vec3 c = texture(uBg, vec2(vUv.x, 1. - vUv.y)).rgb * uDim;
      if (uWell.z > 0.) {
        vec2 h = uWell.zw * .5, q = abs(px - uWell.xy - h) - h; float r = uCell * .30;
        vec2 k = q + r - uCell * .16; float d = min(max(k.x, k.y), 0.) + length(max(k, 0.)) - r;   // rounded, just outside the cells
        float in_ = clamp(.5 - d, 0., 1.);
        c *= 1. - .35 * (1. - in_) * exp(-max(d, 0.) / (uCell * .9));
        vec2 g = (px - uWell.xy) / uCell, f = abs(fract(g + .5) - .5) * uCell;
        float dot_ = 1. - smoothstep(uCell * .035, uCell * .035 + 1., length(f));
        float lane = mod(floor(g.x), 2.) * .012;
        vec3 floor_ = c * .20 + vec3(.010, .014, .018) + lane + dot_ * .10;
        floor_ *= .75 + .25 * smoothstep(0., uCell * 1.2, -d);
        c = mix(c, floor_, in_);
        float line = exp(-pow((d + .5) / max(1., uCell * .045), 2.));
        c += line * mix(mix(uSun, vec3(1.), .4) * (.55 - .35 * (px.y - uWell.y) / uWell.w), vec3(1.3, .25, .18), uDanger);
        c += vec3(.8, .08, .05) * uDanger * in_ * exp(d / (uCell * .8)) * .5;
      }
      o = vec4(c, 1.);
    }`;

  const GLASS = `#version 300 es
    precision highp float; in vec2 vUv; in vec3 vCol; flat in vec4 vFx; out vec4 o;
    uniform sampler2D uBg; uniform vec2 uRes; uniform float uT;
    const float GAP = .032, R = .20;
    float shape(vec2 p, int m) {     // how far outside the moulded piece this point is, in cells
      bool e = p.x > 0., s = p.y > 0.; vec2 q = abs(p); float h = .5 - GAP;
      bool jx = (m & (e ? 2 : 8)) != 0, jy = (m & (s ? 4 : 1)) != 0, jd = (m & (e ? (s ? 32 : 16) : (s ? 64 : 128))) != 0;
      if (!jx && !jy) { vec2 a = q - (h - R); return min(max(a.x, a.y), 0.) + length(max(a, 0.)) - R; }
      if (!jx) return q.x - h;
      if (!jy) return q.y - h;
      if (jd) return -h;
      vec2 v = h - q; return v.x < 0. && v.y < 0. ? min(-v.x, -v.y) : -length(max(v, 0.));
    }
    void main() {
      float kind = vFx.x, alpha = vFx.z, flash = vFx.w;
      if (kind > 4.5) {                                                                                                  // a smoked panel, sized in pixels
        vec2 q = abs(vUv) - vec2(vFx.y, flash) + 14.; float d = min(max(q.x, q.y), 0.) + length(max(q, 0.)) - 14.;
        o = vec4(vec3(.012, .055, .07) * .55, .62) * clamp(.5 - d, 0., 1.); return;
      }
      if (kind > 1.5) {
        if (kind < 2.5) { float g = max(0., 1. - length(vUv)); o = vec4(vCol * g * g * alpha, 0.); }                    // glow
        else if (kind < 3.5) { vec2 q = abs(vUv); float d = max(q.x + q.y * .55, q.y); float a = 1. - smoothstep(.8, 1., d);   // splinter of glass
          vec3 c = vCol * (.55 + .7 * step(vUv.x, vUv.y * .5)) + smoothstep(.5, .9, d) * .5; o = vec4(c * a * alpha, a * alpha * .6); }
        else { float a = (1. - abs(vUv.x)) * vUv.y * vUv.y; o = vec4(mix(vCol, vec3(1.), .35) * a * alpha, 0.); }          // trail
        return;
      }
      int m = int(vFx.y + .5); float px = fwidth(vUv.x);
      float d = shape(vUv, m), a = clamp(.5 - d / px, 0., 1.);
      if (a <= 0.) discard;
      if (kind > .5) {                                                                                                   // where it will land
        float rim = 1. - smoothstep(.05, .05 + px * 1.5, -d);
        o = vec4(mix(vCol, vec3(1.), .25) * (rim * .85 + .13), rim * .7 + .10) * a * alpha; return;
      }
      vec2 eps = vec2(.012, 0.);
      vec2 g = vec2(shape(vUv + eps.xy, m) - shape(vUv - eps.xy, m), shape(vUv + eps.yx, m) - shape(vUv - eps.yx, m)) / .024;
      float t = clamp(1. + d / .20, 0., 1.), edge = t * t;
      vec3 n = normalize(vec3(g * edge * 1.5, 1.));
      vec2 scr = gl_FragCoord.xy / uRes;
      vec2 bend = vec2(n.x, -n.y) * .085 + vec2(vUv.x, -vUv.y) * .018;
      vec3 back = texture(uBg, scr + bend).rgb;
      float shine = dot(back, vec3(.35, .5, .15));
      back = mix(vec3(shine), back, .45);                                      // take the water's light more than its colour
      vec2 q = abs(vUv); float dimple = 1. - smoothstep(.0, .55, length(vUv));
      float seam = smoothstep(.44, .5, max(q.x, q.y)) * (1. - edge);
      float lit = dot(n, normalize(vec3(-.42, -.72, .62)));
      float leave = max(0., dot(n.xy, normalize(vec2(.45, .85))));            // light gathered on the far edge
      vec3 c = vCol * (.20 + .52 * lit + dimple * .16 - seam * .16) + vCol * back * 1.55;
      c += (vCol * .9 + .20) * leave * 1.25;
      float top = max(c.r, max(c.g, c.b));                                      // bright glass rolls off, keeping its hue, instead of clipping
      c *= mix(1., (1. - exp(-top * 1.9)) / max(top, .001), smoothstep(.55, 1.1, top));
      float gloss = smoothstep(.82, .97, dot(n, normalize(vec3(-.40, -.62, .66))));
      c += gloss * vec3(1., .98, .94) * .62;
      c *= 1. - .35 * smoothstep(-.035, 0., d);
      c = mix(c, vec3(1., .99, .95) * 1.15, clamp(flash, 0., 1.));
      if (flash < 0.) c = mix(c, vec3(dot(c, vec3(.3, .5, .2))) * .38, -flash);                                             // the light going out
      o = vec4(c, 1.) * a * alpha;
    }`;

  class Scene {
    constructor(canvas) {
      this.canvas = canvas;
      this.bits = [];             // splinters in flight
      this.data = new Float32Array(11 * 6 * 512);
      this.n = 0;
      this.w = this.h = 1; this.dpr = 1;
      this.look = FALLS[0].map((c) => c.slice());
      this.pulse = 0;
      const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
      if (!gl) { this.c = canvas.getContext('2d'); return; }
      this.build();
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
      canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.build(); this.resize(this.w, this.h, this.dpr); });
    }

    build() {
      const gl = this.gl;
      const make = (vs, fs) => {
        const p = gl.createProgram();
        for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
          const s = gl.createShader(type);
          gl.shaderSource(s, src); gl.compileShader(s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
          gl.attachShader(p, s);
        }
        gl.linkProgram(p);
        const u = {};
        for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
        return { p, u };
      };
      this.water = make(FULL, WATER); this.pool = make(FULL, POOL); this.glass = make(VERT, GLASS);
      this.quad = gl.createVertexArray(); gl.bindVertexArray(this.quad);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      this.mesh = gl.createVertexArray(); gl.bindVertexArray(this.mesh);
      this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      [[2, 0], [2, 8], [3, 16], [4, 28]].forEach(([size, off], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 44, off); });
      this.tex = gl.createTexture(); this.fbo = gl.createFramebuffer();
    }

    resize(w, h, dpr) {
      this.w = w; this.h = h; this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
      this.bits.length = 0;
      const gl = this.gl;
      if (!gl) return;
      this.tw = Math.max(64, Math.round(w * 0.75)); this.th = Math.max(64, Math.round(h * 0.75));
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.tw, this.th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    /* ---------- filling a frame ---------- */

    put(cx, cy, hw, hh, u, v0, v1, col, kind, mask, alpha, fx, rot) {
      if ((this.n + 6) * 11 > this.data.length) { const d = new Float32Array(this.data.length * 2); d.set(this.data); this.data = d; }
      const cos = rot ? Math.cos(rot) : 1, sin = rot ? Math.sin(rot) : 0, d = this.data;
      let i = this.n * 11;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]]) {
        const x = sx * hw, y = sy * hh;
        d[i++] = cx + x * cos - y * sin; d[i++] = cy + x * sin + y * cos;
        d[i++] = sx * u; d[i++] = sy < 0 ? v0 : v1;
        d[i++] = col[0]; d[i++] = col[1]; d[i++] = col[2];
        d[i++] = kind; d[i++] = mask; d[i++] = alpha; d[i++] = fx;
      }
      this.n += 6;
    }

    /** One cell of glass. x, y is its top left corner; mask has the four corner bits too (16 NE, 32 SE, 64 SW, 128 NW). */
    cell(x, y, s, k, mask, alpha = 1, flash = 0, landing = false) {
      const col = RGB[k];
      if (!this.gl) { this.flat(x, y, s, COLOURS[k], mask, alpha, flash, landing); return; }
      this.put(x + s / 2, y + s / 2, s / 2, s / 2, 0.5, -0.5, 0.5, col, landing ? 1 : 0, mask, alpha, flash);
    }
    glow(x, y, r, k, alpha) { if (this.gl) this.put(x, y, r, r, 1, -1, 1, RGB[k], 2, 0, alpha, 0); }
    trail(x, y0, y1, w, k, alpha) { if (this.gl) this.put(x + w / 2, (y0 + y1) / 2, w / 2, (y1 - y0) / 2, 1, 0, 1, RGB[k], 4, 0, alpha, 0); }

    panel(b) {
      if (this.gl) this.put(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, b.w / 2, -b.h / 2, b.h / 2, RGB[0], 5, b.w / 2, 1, b.h / 2);
      else { this.c.fillStyle = 'rgba(3,16,20,.6)'; this.c.fillRect(b.x, b.y, b.w, b.h); }
    }

    /** Break a cell into splinters. */
    burst(x, y, s, k, count, force = 1) {
      for (let i = 0; i < count && this.bits.length < 420; i++) {
        const a = Math.random() * 6.283, v = (0.3 + Math.random()) * s * 7 * force;
        this.bits.push({ x: x + Math.random() * s, y: y + Math.random() * s, vx: Math.cos(a) * v, vy: Math.sin(a) * v - s * 5 * force, r: Math.random() * 6, vr: (Math.random() - 0.5) * 14, s: s * (0.07 + Math.random() * 0.15), k, t: 0, life: 0.55 + Math.random() * 0.6 });
      }
    }
    fly(dt) {
      for (let i = this.bits.length - 1; i >= 0; i--) {
        const b = this.bits[i];
        b.t += dt;
        if (b.t > b.life) { this.bits[i] = this.bits[this.bits.length - 1]; this.bits.pop(); continue; }
        b.vy += this.h * 1.5 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt;
        const a = Math.min(1, (1 - b.t / b.life) * 2.2);
        if (this.gl) { this.put(b.x, b.y, b.s, b.s * 1.5, 1, -1, 1, RGB[b.k], 3, 0, a, 0, b.r); this.glow(b.x, b.y, b.s * 5, b.k, a * 0.16); } else { this.c.globalAlpha = a; this.c.fillStyle = COLOURS[b.k]; this.c.fillRect(b.x, b.y, b.s, b.s); this.c.globalAlpha = 1; }
      }
    }

    /* ---------- drawing it ---------- */

    /** Start: o = {level, dt, dim, danger, well: {x, y, w, h, cell} or null, time} */
    begin(o) {
      this.n = 0;
      const to = FALLS[(o.level - 1) % FALLS.length], f = 1 - Math.exp(-o.dt * 1.6);
      this.look.forEach((c, i) => c.forEach((v, j) => { c[j] = v + (to[i][j] - v) * f; }));
      this.pulse = Math.max(0, this.pulse - o.dt * 0.8);
      this.o = o;
      if (this.gl) return;
      const c = this.c, css = (v) => `rgb(${v.map((q) => Math.round(q * 255))})`;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const g = c.createLinearGradient(0, 0, 0, this.h);
      g.addColorStop(0, css(this.look[1])); g.addColorStop(1, css(this.look[0]));
      c.fillStyle = g; c.fillRect(0, 0, this.w, this.h);
      if (o.well) { c.fillStyle = 'rgba(0,0,0,.72)'; c.fillRect(o.well.x - 4, o.well.y - 4, o.well.w + 8, o.well.h + 8); }
    }

    end() {
      const { gl, o } = this;
      if (!gl || this.lost) return;
      const { u } = this.water, W = this.canvas.width, H = this.canvas.height, D = this.dpr;
      gl.disable(gl.BLEND);
      gl.bindVertexArray(this.quad);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.viewport(0, 0, this.tw, this.th);
      gl.useProgram(this.water.p);
      gl.uniform1f(u.uT, o.time); gl.uniform1f(u.uAspect, Math.min(1.6, this.w / this.h)); gl.uniform1f(u.uPulse, this.pulse); gl.uniform1f(u.uDanger, o.danger);
      gl.uniform3fv(u.uDeep, this.look[0]); gl.uniform3fv(u.uLit, this.look[1]); gl.uniform3fv(u.uSun, this.look[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      const q = this.pool.u, w = o.well;
      gl.useProgram(this.pool.p);
      gl.uniform2f(q.uRes, W, H); gl.uniform1f(q.uDim, o.dim); gl.uniform1f(q.uDanger, o.danger); gl.uniform3fv(q.uSun, this.look[2]);
      if (w) { gl.uniform4f(q.uWell, w.x * D, w.y * D, w.w * D, w.h * D); gl.uniform1f(q.uCell, w.cell * D); } else gl.uniform4f(q.uWell, 0, 0, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (!this.n) return;
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.glass.p); gl.bindVertexArray(this.mesh);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.n * 11), gl.DYNAMIC_DRAW);
      const e = this.glass.u;
      gl.uniform2f(e.uRes, W, H);
      // Vertices are in CSS pixels, so the vertex shader needs that size; the fragment shader wants device pixels.
      gl.uniform2f(e.uCss, this.w, this.h);
      gl.drawArrays(gl.TRIANGLES, 0, this.n);
    }

    flat(x, y, s, col, m, alpha, flash, landing) {
      const c = this.c, g = s * 0.04;
      const l = m & 8 ? 0 : g, t = m & 1 ? 0 : g, r = m & 2 ? 0 : g, b = m & 4 ? 0 : g;
      c.globalAlpha = alpha * (landing ? 0.28 : 1);
      c.fillStyle = flash > 0.3 ? '#fff' : flash < -0.3 ? '#444' : col;
      c.fillRect(x + l, y + t, s - l - r, s - t - b);
      if (!landing && !(m & 1)) { c.fillStyle = 'rgba(255,255,255,.45)'; c.fillRect(x + l, y + t, s - l - r, s * 0.1); }
      c.globalAlpha = 1;
    }
  }

  root.Graphics = { Scene, COLOURS, FALLS: FALLS.length };
})(typeof self !== 'undefined' ? self : this);
