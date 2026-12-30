/* ===========================================================
   BREAK — everything you see on the table.

   paintTable()  walnut, cloth, cushions and pockets, painted once
                 per size on an ordinary 2D canvas.
   Balls         real spheres, lit per pixel on the GPU, so the
                 numbers roll and the lamps slide over the gloss.
   paintCue()    the stick.

   No image files: all of it is drawn from numbers.
   =========================================================== */

(function (root) {
  'use strict';

  const { W, H, R, POCKETS, CUSHIONS } = root.Engine;
  const RAIL = 46;           // cushion and wood, outside the cloth
  const WOOD = 17;           // where the wood starts
  const BW = W + RAIL * 2, BH = H + RAIL * 2;
  const LAMPS = [W * 0.2, W * 0.5, W * 0.8];

  const COLOURS = [
    '#F4EFE2', '#F2B705', '#1649B8', '#D3221F', '#5A2A91', '#F0701A', '#0B7A46', '#86201F', '#141416',
    '#F2B705', '#1649B8', '#D3221F', '#5A2A91', '#F0701A', '#0B7A46', '#86201F',
  ];
  const CLOTHS = { green: '#0C7350', blue: '#1B6FA3', wine: '#8A2036', slate: '#4A5560' };

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const mix = (hex, to, t) => { const a = rgb(hex), b = rgb(to); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join()})`; };

  // Same grain every time it is painted.
  function dice(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

  let weave = null;
  function clothTile() {
    if (weave) return weave;
    weave = document.createElement('canvas');
    weave.width = weave.height = 192;
    const c = weave.getContext('2d'), px = c.createImageData(192, 192), r = dice(11);
    for (let i = 0; i < px.data.length; i += 4) {
      const v = r() < 0.5 ? 0 : 255;
      px.data[i] = px.data[i + 1] = px.data[i + 2] = v;
      px.data[i + 3] = r() * 20;
    }
    c.putImageData(px, 0, 0);
    return weave;
  }

  const trace = (c, pts) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };

  /* ----------------------------------------------------------
     The table. c is already set up in table units, with one
     table unit covering `scale` real pixels.
     ---------------------------------------------------------- */

  function paintTable(c, cloth, scale) {
    const base = CLOTHS[cloth] || CLOTHS.green;
    const r = dice(5);
    c.save();

    // cloth, brighter under each lamp
    c.fillStyle = mix(base, '#000000', 0.3);
    c.fillRect(-24, -30, W + 48, H + 60);
    for (const x of LAMPS) {
      const g = c.createRadialGradient(x, H / 2, 20, x, H / 2, 330);
      g.addColorStop(0, mix(base, '#FFFFFF', 0.2).replace('rgb', 'rgba').replace(')', ',.75)'));
      g.addColorStop(0.5, mix(base, '#FFFFFF', 0.04).replace('rgb', 'rgba').replace(')', ',.5)'));
      g.addColorStop(1, mix(base, '#000000', 0.1).replace('rgb', 'rgba').replace(')', ',0)'));
      c.fillStyle = g;
      c.fillRect(-24, -30, W + 48, H + 60);
    }
    c.save();
    c.scale(1 / scale, 1 / scale);
    c.fillStyle = c.createPattern(clothTile(), 'repeat');
    c.fillRect(-30 * scale, -34 * scale, (W + 60) * scale, (H + 68) * scale);
    c.restore();

    // head string and spots
    c.strokeStyle = 'rgba(255,255,255,.13)';
    c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(W * 0.25, 0); c.lineTo(W * 0.25, H); c.stroke();
    c.fillStyle = 'rgba(255,255,255,.3)';
    for (const x of [W * 0.25, W * 0.72]) { c.beginPath(); c.arc(x, H / 2, 3, 0, 7); c.fill(); }

    // cushions: shadow on the cloth first, then the rubber
    c.save();
    c.shadowColor = 'rgba(0,0,0,.6)';
    c.shadowBlur = 12 * scale;
    c.fillStyle = '#000';
    for (const p of CUSHIONS) { trace(c, p); c.fill(); }
    c.restore();
    for (const p of CUSHIONS) {
      const [, a, b] = p;
      const flat = a[1] === b[1];
      const g = flat ? c.createLinearGradient(0, a[1], 0, a[1] ? H + WOOD : -WOOD) : c.createLinearGradient(a[0], 0, a[0] ? W + WOOD : -WOOD, 0);
      g.addColorStop(0, mix(base, '#000000', 0.42));
      g.addColorStop(0.1, mix(base, '#FFFFFF', 0.3));
      g.addColorStop(0.34, mix(base, '#FFFFFF', 0.1));
      g.addColorStop(1, mix(base, '#000000', 0.34));
      c.fillStyle = g;
      trace(c, p); c.fill();
    }

    // walnut, four mitred lengths
    const o = RAIL, i = WOOD;
    const rails = [
      [[-o, -o], [W + o, -o], [W + i, -i], [-i, -i]], [[-o, H + o], [W + o, H + o], [W + i, H + i], [-i, H + i]],
      [[-o, -o], [-o, H + o], [-i, H + i], [-i, -i]], [[W + o, -o], [W + o, H + o], [W + i, H + i], [W + i, -i]],
    ];
    c.save();
    c.beginPath();
    c.roundRect(-o, -o, BW, BH, 26);
    c.clip();
    rails.forEach((p, k) => {
      const flat = k < 2, out = k % 2;
      c.save();
      trace(c, p); c.clip();
      const from = flat ? (out ? H + o : -o) : out ? W + o : -o, to = flat ? (out ? H + i : -i) : out ? W + i : -i;
      const g = flat ? c.createLinearGradient(0, from, 0, to) : c.createLinearGradient(from, 0, to, 0);
      [[0, '#2A150B'], [0.12, '#7B4A28'], [0.3, '#5E3419'], [0.75, '#4A2712'], [0.93, '#6E4021'], [1, '#1D0E07']].forEach(([t, col]) => g.addColorStop(t, col));
      c.fillStyle = g;
      c.fillRect(-o, -o, BW, BH);
      for (let n = 0; n < 90; n++) {
        const at = from + (to - from) * r(), len = 80 + r() * 420, s = -o + r() * (flat ? BW : BH), bend = (r() - 0.5) * 5;
        c.strokeStyle = r() < 0.6 ? `rgba(20,8,2,${0.1 + r() * 0.25})` : `rgba(224,160,100,${0.05 + r() * 0.12})`;
        c.lineWidth = 0.4 + r() * 1.1;
        c.beginPath();
        if (flat) { c.moveTo(s, at); c.quadraticCurveTo(s + len / 2, at + bend, s + len, at); } else { c.moveTo(at, s); c.quadraticCurveTo(at + bend, s + len / 2, at, s + len); }
        c.stroke();
      }
      c.restore();
    });
    c.restore();
    c.strokeStyle = 'rgba(10,4,0,.55)'; c.lineWidth = 1;
    for (const [x, y, sx, sy] of [[-o, -o, 1, 1], [W + o, -o, -1, 1], [-o, H + o, 1, -1], [W + o, H + o, -1, -1]]) { c.beginPath(); c.moveTo(x, y); c.lineTo(x + sx * (o - i), y + sy * (o - i)); c.stroke(); }

    // mother-of-pearl sights
    const sights = [];
    for (let k = 1; k < 8; k++) if (k !== 4) sights.push([W * k / 8, -32], [W * k / 8, H + 32]);
    for (let k = 1; k < 4; k++) sights.push([-32, H * k / 4], [W + 32, H * k / 4]);
    for (const [x, y] of sights) {
      c.save();
      c.translate(x, y); c.rotate(Math.PI / 4);
      const g = c.createLinearGradient(-4, -4, 4, 4);
      g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.5, '#CFE0DC'); g.addColorStop(1, '#F1DCE4');
      c.fillStyle = 'rgba(0,0,0,.5)'; c.fillRect(-4.6, -4.6, 9.2, 9.2);
      c.fillStyle = g; c.fillRect(-3.8, -3.8, 7.6, 7.6);
      c.restore();
    }

    // pockets: leather collar on the outside, then the drop
    for (const P of POCKETS) {
      const away = Math.atan2(P.y - H / 2, P.side ? 0 : P.x - W / 2 > 0 ? H / 2 : -H / 2);
      const half = P.side ? 1.75 : 2.3;
      c.lineCap = 'butt';
      [[9, '#0C0807', 4.5], [6.4, '#33241C', 4.2], [1.2, 'rgba(214,170,120,.5)', 6.6], [1.2, 'rgba(0,0,0,.8)', 1]].forEach(([w, col, off]) => {
        c.lineWidth = w; c.strokeStyle = col;
        c.beginPath(); c.arc(P.x, P.y, P.r + off, away - half, away + half); c.stroke();
      });
      const g = c.createRadialGradient(P.x + (W / 2 - P.x) * 0.012, P.y + (H / 2 - P.y) * 0.03, P.r * 0.2, P.x, P.y, P.r);
      g.addColorStop(0, '#000'); g.addColorStop(0.8, '#040303'); g.addColorStop(1, '#15100D');
      c.fillStyle = g;
      c.beginPath(); c.arc(P.x, P.y, P.r, 0, 7); c.fill();
    }
    c.restore();
  }

  /* ----------------------------------------------------------
     The balls
     ---------------------------------------------------------- */

  const VERT = `
    attribute vec2 q; uniform vec2 uAt, uSize; uniform vec4 uM; uniform vec2 uT; uniform float uRad, uExt; varying vec2 uv;
    void main() {
      uv = q * uExt;
      vec2 w = uAt + uv * uRad;
      vec2 p = vec2(uM.x * w.x + uM.z * w.y, uM.y * w.x + uM.w * w.y) + uT;
      gl_Position = vec4(p.x / uSize.x * 2. - 1., 1. - p.y / uSize.y * 2., 0., 1.);
    }`;

  const FRAG = `
    precision highp float;
    varying vec2 uv;
    uniform vec2 uAt; uniform float uRad, uPx, uId, uFade, uShadow; uniform vec3 uCol, uCloth, uA, uB, uC; uniform sampler2D uNum;
    const float HI = 270.;     // lamp height as the gloss sees it
    const float SH = 470.;     // and as the shadows do
    vec3 lin(vec3 c) { return c * c; }
    void main() {
      float r = length(uv);
      if (uShadow > .5) {
        float s = .42 * (1. - smoothstep(.55, 1.2, r));
        for (int i = 0; i < 3; i++) {
          vec2 off = (uAt - vec2(${LAMPS[1].toFixed(1)} + (float(i) - 1.) * ${(LAMPS[1] - LAMPS[0]).toFixed(1)}, ${(H / 2).toFixed(1)})) / SH * 1.1;
          s += .2 * (1. - smoothstep(.6, 1.45, length(uv - off)));
        }
        gl_FragColor = vec4(0., 0., 0., min(s, .85) * uFade);
        return;
      }
      float a = 1. - smoothstep(1. - uPx * 1.4, 1., r);
      if (a <= 0.) discard;
      vec3 n = vec3(uv, sqrt(max(0., 1. - r * r)));
      vec3 p = vec3(dot(n, uA), dot(n, uB), dot(n, uC));
      vec3 ivory = vec3(.95, .92, .83), c = uCol;
      if (uId < .5) {
        vec3 k = abs(p);
        c = mix(uCol, vec3(.78, .1, .08), smoothstep(.978 - uPx * .25, .978 + uPx * .25, max(k.x, max(k.y, k.z))));
      } else {
        if (uId > 8.5) c = mix(ivory, uCol, 1. - smoothstep(.55 - uPx, .55 + uPx, abs(p.y)));
        float d = length(p.xy);
        float disc = 1. - smoothstep(.5 - uPx, .5 + uPx, d);
        if (disc > 0.) {
          vec2 t = vec2(p.z < 0. ? -p.x : p.x, p.y) / .5 * .5 + .5;
          float cell = floor(uId + .5);
          vec2 at = (vec2(mod(cell, 4.), floor(cell / 4.)) + clamp(t, .02, .98)) / 4.;
          c = mix(c, ivory * mix(.06, 1., texture2D(uNum, at).r), disc);
        }
      }
      c = lin(c);
      vec3 P = vec3(uAt + uv * uRad, uRad * (1. + n.z));
      vec3 f = vec3(2. * n.z * n.xy, 2. * n.z * n.z - 1.);
      float dif = 0., spec = 0.;
      for (int i = 0; i < 3; i++) {
        vec3 L = vec3(${LAMPS[1].toFixed(1)} + (float(i) - 1.) * ${(LAMPS[1] - LAMPS[0]).toFixed(1)}, ${(H / 2).toFixed(1)}, HI);
        dif += max(0., dot(n, normalize(L - P)) * .82 + .18);
        if (f.z > .02) {
          vec2 h = abs(P.xy + f.xy * (HI - P.z) / f.z - L.xy);
          float soft = .12 + 3. * uPx;
          float near = 1. - smoothstep(110., 210., abs(uAt.x - L.x));   // far lamps only clutter a small ball
          spec += near * (1. - smoothstep(1. - soft, 1. + soft, length(h / vec2(105., 72.))));
        }
      }
      float rim = pow(1. - n.z, 4.);
      vec3 cloth = lin(uCloth);
      vec3 lit = c * (dif * .42 + .05 + cloth * .55 * (1. - n.z)) * mix(.42, 1., smoothstep(0., .55, n.z));
      lit += spec * vec3(1., .96, .88) * .8;
      lit += (.03 + .4 * rim) * (f.z < 0. ? cloth * .7 : vec3(.05, .055, .06));
      vec3 o = sqrt(lit / (1. + lit * .18)) * uFade;
      gl_FragColor = vec4(o * a, a);
    }`;

  function numbers() {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 512, 512);
    x.fillStyle = '#000'; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let i = 1; i < 16; i++) {
      const cx = (i % 4) * 128 + 64, cy = Math.floor(i / 4) * 128 + 64;
      x.font = `800 ${i > 9 ? 74 : 92}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      x.fillText(i, cx, cy + 5, 96);
      if (i === 6 || i === 9) x.fillRect(cx - 22, cy + 42, 44, 7);
    }
    return c;
  }

  class Balls {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = this.gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true });
      if (!gl) { this.flat = canvas.getContext('2d'); return; }
      this.start();
      canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
      canvas.addEventListener('webglcontextrestored', () => { this.start(); if (this.onrestore) this.onrestore(); });
    }

    start() {
      const gl = this.gl;
      const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); return s; };
      const p = gl.createProgram();
      gl.attachShader(p, make(gl.VERTEX_SHADER, VERT));
      gl.attachShader(p, make(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(p); gl.useProgram(p);
      this.u = {};
      for (const n of ['uAt', 'uSize', 'uM', 'uT', 'uRad', 'uExt', 'uPx', 'uId', 'uFade', 'uShadow', 'uCol', 'uCloth', 'uA', 'uB', 'uC']) this.u[n] = gl.getUniformLocation(p, n);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const q = gl.getAttribLocation(p, 'q');
      gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 2, gl.FLOAT, false, 0, 0);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, numbers());
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    /** m: [a, b, c, d, e, f] as in canvas setTransform. balls: { id, x, y, m, fade, size } */
    draw(balls, m, cloth) {
      const { gl, u, canvas } = this;
      const [a, b, c, d, e, f] = m;
      if (!gl) { this.drawFlat(balls, m); return; }
      if (gl.isContextLost()) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(u.uSize, canvas.width, canvas.height);
      gl.uniform4f(u.uM, a, b, c, d); gl.uniform2f(u.uT, e, f);
      gl.uniform3fv(u.uCloth, rgb(CLOTHS[cloth] || CLOTHS.green).map((v) => v / 255));
      const px = 1 / (Math.hypot(a, b) * R);
      for (const pass of [1, 0]) for (const k of balls) {
        if (pass && k.shadow === false) continue;
        const s = R * (k.size || 1);
        gl.uniform1f(u.uShadow, pass);
        gl.uniform1f(u.uExt, pass ? 3.4 : 1.02);
        gl.uniform1f(u.uRad, s);
        gl.uniform1f(u.uPx, Math.min(0.2, px / (k.size || 1)));
        gl.uniform1f(u.uFade, k.fade === undefined ? 1 : k.fade);
        gl.uniform2f(u.uAt, k.x, k.y);
        gl.uniform1f(u.uId, k.id);
        gl.uniform3fv(u.uCol, rgb(COLOURS[k.id]).map((v) => v / 255));
        gl.uniform3f(u.uA, k.m[0], k.m[1], k.m[2]); gl.uniform3f(u.uB, k.m[3], k.m[4], k.m[5]); gl.uniform3f(u.uC, k.m[6], k.m[7], k.m[8]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    }

    /** No WebGL: plain shaded discs, still perfectly playable. */
    drawFlat(balls, m) {
      const c = this.flat;
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.canvas.width, this.canvas.height);
      const turn = Math.atan2(m[1], m[0]);
      c.setTransform(...m);
      for (const k of balls) {
        const s = R * (k.size || 1);
        c.save(); c.translate(k.x, k.y); c.rotate(-turn); c.globalAlpha = k.fade === undefined ? 1 : k.fade;
        c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.arc(1.5, 3, s, 0, 7); c.fill();
        c.beginPath(); c.arc(0, 0, s, 0, 7); c.clip();
        c.fillStyle = k.id > 8 ? COLOURS[0] : COLOURS[k.id]; c.fillRect(-s, -s, 2 * s, 2 * s);
        if (k.id > 8) { c.fillStyle = COLOURS[k.id]; c.fillRect(-s, -s * 0.55, 2 * s, s * 1.1); }
        if (k.id) { c.fillStyle = COLOURS[0]; c.beginPath(); c.arc(0, 0, s * 0.5, 0, 7); c.fill(); c.fillStyle = '#111'; c.font = `700 ${s * 0.75}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(k.id, 0, 0.6); }
        const g = c.createRadialGradient(-s * 0.3, -s * 0.4, 0, 0, 0, s);
        g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(0.4, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.5)');
        c.fillStyle = g; c.fillRect(-s, -s, 2 * s, 2 * s);
        c.restore();
      }
    }
  }

  /** Which way up a ball starts: number towards the player, leaning by (ax, ay). */
  function pose(ax = 0, ay = 0, spin = 0) {
    const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay), cz = Math.cos(spin), sz = Math.sin(spin);
    const go = ([x, y, z]) => { [x, y] = [x * cz - y * sz, x * sz + y * cz]; [y, z] = [y * cx - z * sx, y * sx + z * cx]; [x, z] = [x * cy + z * sy, z * cy - x * sy]; return [x, y, z]; };
    return [...go([1, 0, 0]), ...go([0, 1, 0]), ...go([0, 0, 1])];
  }

  /** Little pictures of every ball, for the score line. */
  function sprites(size) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const b = new Balls(canvas), s = size / 2 / R * 0.98, out = [];
    for (let id = 0; id < 16; id++) {
      b.draw([{ id, x: W / 2, y: H - 20, m: pose(-0.1, -0.1), shadow: false }], [s, 0, 0, s, size / 2 - W / 2 * s, size / 2 - (H - 20) * s], 'slate');
      out.push(canvas.toDataURL());
    }
    if (b.gl) { const x = b.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
    return out;
  }

  /* ----------------------------------------------------------
     The cue
     ---------------------------------------------------------- */

  function paintCue(c, x, y, angle, gap, scale) {
    const L = 620;
    c.save();
    c.translate(x, y); c.rotate(angle + Math.PI);
    const shape = (from, to) => { const w = (t) => 2.7 + 4.6 * (t / L); trace(c, [[gap + from, -w(from)], [gap + to, -w(to)], [gap + to, w(to)], [gap + from, w(from)]]); };
    c.save();
    c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = 7 * scale; c.shadowOffsetX = 3 * scale; c.shadowOffsetY = 7 * scale;
    c.fillStyle = '#000'; shape(0, L); c.fill();
    c.restore();
    const paint = (from, to, lo, mid, hi) => { const k = c.createLinearGradient(0, -6, 0, 6); k.addColorStop(0, lo); k.addColorStop(0.35, hi); k.addColorStop(0.6, mid); k.addColorStop(1, lo); c.fillStyle = k; shape(from, to); c.fill(); };
    paint(0, 5, '#1F4E73', '#3B86B8', '#7DB9DD');
    paint(5, 17, '#A89F8C', '#EFE8D6', '#FFFFFF');
    paint(17, 330, '#8E6636', '#D9AE6E', '#F6DBA6');
    paint(330, 336, '#7A5A17', '#D9AE3F', '#FFF0B8');
    paint(336, L, '#120806', '#3A1A12', '#7B4430');
    c.fillStyle = '#E3C187';
    for (const s of [-1, 1]) { trace(c, [[gap + 336, s * 0.6], [gap + 336, s * 4.4], [gap + 440, s * 3]]); c.fill(); }
    paint(470, 474, '#7A5A17', '#D9AE3F', '#FFF0B8');
    paint(560, 564, '#7A5A17', '#D9AE3F', '#FFF0B8');
    c.restore();
  }

  root.Graphics = { RAIL, BW, BH, CLOTHS, COLOURS, paintTable, paintCue, Balls, pose, sprites };
})(self);
