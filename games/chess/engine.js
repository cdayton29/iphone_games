/* ===========================================================
   CHESS — the rules and the computer player. No DOM, so it runs
   in the page, in a worker and in Node.

   Squares outside this file are 0–63, from a8 (0) to h1 (63).
   Inside, the board is 16 wide (0x88), so off-board is one test.
   A move is one integer: from | to << 7 | promotion << 14 | flags << 17.
   =========================================================== */

(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Engine = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;            // add 8 for black
  const CAP = 1, EP = 2, CASTLE = 4, DOUBLE = 8;
  const LETTERS = '.PNBRQK..pnbrqk';
  const MATE = 30000, INF = 32000, DEEP = 64;

  const KNIGHT = [-33, -31, -18, -14, 14, 18, 31, 33], KING = [-17, -16, -15, -1, 1, 15, 16, 17];
  const DIAG = [-17, -15, 15, 17], LINE = [-16, -1, 1, 16];
  const STEPS = [null, null, KNIGHT, DIAG, LINE, KING, KING];

  const wide = (i) => ((i >> 3) << 4) | (i & 7), slim = (s) => (s + (s & 7)) >> 1;
  const name = (i) => 'abcdefgh'[i & 7] + (8 - (i >> 3));
  const square = (n) => (8 - +n[1]) * 8 + 'abcdefgh'.indexOf(n[0]);
  const from = (m) => slim(m & 127), to = (m) => slim((m >> 7) & 127), promo = (m) => (m >> 14) & 7;
  const isCapture = (m) => !!((m >> 17) & (CAP | EP)), isCastle = (m) => !!((m >> 17) & CASTLE), isPassing = (m) => !!((m >> 17) & EP);
  const uci = (m) => name(from(m)) + name(to(m)) + (promo(m) ? '.pnbrq'[promo(m)] : '');

  /* ---------- what a piece is worth, and where ---------- */

  const VALUE = [0, 100, 320, 335, 500, 980, 0];
  const MG = [0, 86, 332, 348, 480, 1010, 0], EG = [0, 104, 290, 308, 525, 950, 0], PHASE = [0, 0, 1, 1, 2, 4, 0];
  const T = {
    p: '0 0 0 0 0 0 0 0 50 50 50 50 50 50 50 50 10 10 20 30 30 20 10 10 5 5 10 25 25 10 5 5 0 0 0 20 20 0 0 0 5 -5 -10 0 0 -10 -5 5 5 10 10 -20 -20 10 10 5 0 0 0 0 0 0 0 0',
    n: '-50 -40 -30 -30 -30 -30 -40 -50 -40 -20 0 0 0 0 -20 -40 -30 0 10 15 15 10 0 -30 -30 5 15 20 20 15 5 -30 -30 0 15 20 20 15 0 -30 -30 5 10 15 15 10 5 -30 -40 -20 0 5 5 0 -20 -40 -50 -40 -30 -30 -30 -30 -40 -50',
    b: '-20 -10 -10 -10 -10 -10 -10 -20 -10 0 0 0 0 0 0 -10 -10 0 5 10 10 5 0 -10 -10 5 5 10 10 5 5 -10 -10 0 10 10 10 10 0 -10 -10 10 10 10 10 10 10 -10 -10 5 0 0 0 0 5 -10 -20 -10 -10 -10 -10 -10 -10 -20',
    r: '0 0 0 0 0 0 0 0 5 10 10 10 10 10 10 5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 -5 0 0 0 0 0 0 -5 0 0 0 5 5 0 0 0',
    q: '-20 -10 -10 -5 -5 -10 -10 -20 -10 0 0 0 0 0 0 -10 -10 0 5 5 5 5 0 -10 -5 0 5 5 5 5 0 -5 0 0 5 5 5 5 0 -5 -10 5 5 5 5 5 0 -10 -10 0 5 0 0 0 0 -10 -20 -10 -10 -5 -5 -10 -10 -20',
    k: '-30 -40 -40 -50 -50 -40 -40 -30 -30 -40 -40 -50 -50 -40 -40 -30 -30 -40 -40 -50 -50 -40 -40 -30 -30 -40 -40 -50 -50 -40 -40 -30 -20 -30 -30 -40 -40 -30 -30 -20 -10 -20 -20 -20 -20 -20 -20 -10 20 20 0 0 0 0 20 20 20 30 10 0 0 10 30 20',
    e: '-50 -40 -30 -20 -20 -30 -40 -50 -30 -20 -10 0 0 -10 -20 -30 -30 -10 20 30 30 20 -10 -30 -30 -10 30 40 40 30 -10 -30 -30 -10 30 40 40 30 -10 -30 -30 -10 20 30 30 20 -10 -30 -30 -30 0 0 0 0 -30 -30 -50 -30 -30 -30 -30 -30 -30 -50',
  };
  const nums = (s) => s.split(' ').map(Number);
  const PSM = new Int16Array(16 * 128), PSE = new Int16Array(16 * 128);
  [T.p, T.n, T.b, T.r, T.q, T.k].map(nums).forEach((t, k) => {
    const end = k === 5 ? nums(T.e) : t;
    for (let i = 0; i < 64; i++) {
      const w = wide(i), b = wide(i ^ 56), e = k === 0 ? [0, 95, 55, 28, 12, 4, 4, 0][i >> 3] : end[i];
      PSM[(k + 1) * 128 + w] = MG[k + 1] + t[i]; PSE[(k + 1) * 128 + w] = EG[k + 1] + e;
      PSM[(k + 9) * 128 + b] = -MG[k + 1] - t[i]; PSE[(k + 9) * 128 + b] = -EG[k + 1] - e;
    }
  });

  // Every (piece, square) has a fixed random number; a position's key is all of them combined.
  let seed = 20260117;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
  const ZL = new Int32Array(16 * 128).map(rnd), ZH = new Int32Array(16 * 128).map(rnd);
  const CL = new Int32Array(16).map(rnd), CH = new Int32Array(16).map(rnd), EL = new Int32Array(128).map(rnd), EH = new Int32Array(128).map(rnd);
  const SL = rnd(), SH = rnd();
  const RIGHTS = new Uint8Array(128).fill(15);
  RIGHTS[0x74] = 12; RIGHTS[0x77] = 14; RIGHTS[0x70] = 13; RIGHTS[0x04] = 3; RIGHTS[0x07] = 11; RIGHTS[0x00] = 7;

  /* ---------- positions ---------- */

  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const W = 11;                       // numbers kept per move, to take it back

  function parse(fen) {
    const [rows, side, castle, ep, half, full] = fen.split(' ');
    const p = { b: new Int8Array(128), side: side === 'b' ? 1 : 0, castle: 0, ep: -1, half: +half || 0, full: +full || 1, kings: [-1, -1], lo: 0, hi: 0, mg: 0, eg: 0, phase: 0, u: new Int32Array(W * 1600), n: 0 };
    let s = 0;
    for (const ch of rows) {
      if (ch === '/') s = (s & 0x70) + 16;
      else if (ch >= '1' && ch <= '8') s += +ch;
      else { const v = LETTERS.indexOf(ch); put(p, s, v); s++; }
      if ((s & 8) && ch !== '/') s = (s & 0x70) + 8;
    }
    for (const ch of castle || '-') p.castle |= { K: 1, Q: 2, k: 4, q: 8 }[ch] || 0;
    if (ep && ep !== '-') p.ep = wide(square(ep));
    p.lo ^= CL[p.castle]; p.hi ^= CH[p.castle];
    if (p.ep >= 0) { p.lo ^= EL[p.ep]; p.hi ^= EH[p.ep]; }
    if (p.side) { p.lo ^= SL; p.hi ^= SH; }
    return p;
  }

  function put(p, s, v) {
    const i = v * 128 + s;
    p.b[s] = v; p.lo ^= ZL[i]; p.hi ^= ZH[i]; p.mg += PSM[i]; p.eg += PSE[i]; p.phase += PHASE[v & 7];
    if ((v & 7) === K) p.kings[v >> 3] = s;
  }
  function lift(p, s) {
    const v = p.b[s], i = v * 128 + s;
    p.b[s] = 0; p.lo ^= ZL[i]; p.hi ^= ZH[i]; p.mg -= PSM[i]; p.eg -= PSE[i]; p.phase -= PHASE[v & 7];
    return v;
  }

  function fen(p) {
    let out = '';
    for (let r = 0; r < 8; r++) {
      let gap = 0;
      for (let f = 0; f < 8; f++) { const v = p.b[r * 16 + f]; if (!v) gap++; else { if (gap) out += gap; gap = 0; out += LETTERS[v]; } }
      if (gap) out += gap;
      if (r < 7) out += '/';
    }
    const c = (p.castle & 1 ? 'K' : '') + (p.castle & 2 ? 'Q' : '') + (p.castle & 4 ? 'k' : '') + (p.castle & 8 ? 'q' : '');
    return `${out} ${p.side ? 'b' : 'w'} ${c || '-'} ${p.ep >= 0 ? name(slim(p.ep)) : '-'} ${p.half} ${p.full}`;
  }

  /** Does side `by` attack square s? */
  function hit(p, s, by) {
    const b = p.b, c = by << 3;
    const d = by ? -16 : 16;
    if (!((s + d - 1) & 0x88) && b[s + d - 1] === (c | P)) return true;
    if (!((s + d + 1) & 0x88) && b[s + d + 1] === (c | P)) return true;
    for (let i = 0; i < 8; i++) {
      let t = s + KNIGHT[i]; if (!(t & 0x88) && b[t] === (c | N)) return true;
      t = s + KING[i]; if (!(t & 0x88) && b[t] === (c | K)) return true;
    }
    for (let i = 0; i < 4; i++) {
      let t = s + DIAG[i]; while (!(t & 0x88)) { const v = b[t]; if (v) { if (v === (c | B) || v === (c | Q)) return true; break; } t += DIAG[i]; }
      t = s + LINE[i]; while (!(t & 0x88)) { const v = b[t]; if (v) { if (v === (c | R) || v === (c | Q)) return true; break; } t += LINE[i]; }
    }
    return false;
  }
  const checked = (p) => hit(p, p.kings[p.side], p.side ^ 1);

  /** Every move that follows how pieces move; some may leave the king in check. */
  function pseudo(p, list, loud) {
    const b = p.b, me = p.side << 3;
    let n = 0;
    const add = (s, t, f) => { list[n++] = s | (t << 7) | (f << 17); };
    const pawn = (s, t, f) => {
      if (t < 16 || t >= 112) for (let k = Q; k >= N; k--) list[n++] = s | (t << 7) | (k << 14) | (f << 17);
      else add(s, t, f);
    };
    for (let s = 0; s < 120; s++) {
      if (s & 8) { s += 7; continue; }
      const v = b[s];
      if (!v || (v & 8) !== me) continue;
      const k = v & 7;
      if (k === P) {
        const d = me ? 16 : -16, t = s + d, last = me ? 0x60 : 0x10;
        if (!b[t]) {
          if (!loud || (s & 0x70) === last) pawn(s, t, 0);
          if (!loud && (s & 0x70) === (me ? 0x10 : 0x60) && !b[t + d]) add(s, t + d, DOUBLE);
        }
        for (const x of [t - 1, t + 1]) {
          if (x & 0x88) continue;
          if (b[x] && (b[x] & 8) !== me) pawn(s, x, CAP); else if (x === p.ep) add(s, x, EP);
        }
        continue;
      }
      const steps = STEPS[k], slide = k >= B && k <= Q;
      for (let i = 0; i < steps.length; i++) {
        let t = s + steps[i];
        while (!(t & 0x88)) {
          const x = b[t];
          if (x) { if ((x & 8) !== me) add(s, t, CAP); break; }
          if (!loud) add(s, t, 0);
          if (!slide) break;
          t += steps[i];
        }
      }
      if (k === K && !loud) {
        const home = me ? 0x04 : 0x74, c = me ? p.castle >> 2 : p.castle, foe = p.side ^ 1;
        if (s !== home || !(c & 3) || hit(p, s, foe)) continue;
        if ((c & 1) && !b[s + 1] && !b[s + 2] && b[s + 3] === (me | R) && !hit(p, s + 1, foe)) add(s, s + 2, CASTLE);
        if ((c & 2) && !b[s - 1] && !b[s - 2] && !b[s - 3] && b[s - 4] === (me | R) && !hit(p, s - 1, foe)) add(s, s - 2, CASTLE);
      }
    }
    return n;
  }

  /** Play a move. Returns false, with the move still played, if it leaves the king in check. */
  function make(p, m) {
    const s = m & 127, t = (m >> 7) & 127, up = (m >> 14) & 7, f = m >> 17, u = p.u, at = p.n * W, me = p.side;
    u[at] = m; u[at + 2] = p.castle; u[at + 3] = p.ep; u[at + 4] = p.half; u[at + 5] = p.lo; u[at + 6] = p.hi; u[at + 7] = p.mg; u[at + 8] = p.eg; u[at + 9] = p.phase;
    p.n++;
    let got = 0;
    if (f & CAP) got = lift(p, t); else if (f & EP) got = lift(p, t + (me ? -16 : 16));
    u[at + 1] = got;
    const v = lift(p, s);
    put(p, t, up ? up | (me << 3) : v);
    if (f & CASTLE) { if (t > s) put(p, t - 1, lift(p, t + 1)); else put(p, t + 1, lift(p, t - 2)); }
    p.half = got || (v & 7) === P ? 0 : p.half + 1;
    if (p.ep >= 0) { p.lo ^= EL[p.ep]; p.hi ^= EH[p.ep]; p.ep = -1; }
    if (f & DOUBLE) {                                         // only worth noting if a pawn can really take it
      const foe = (me ^ 1) << 3 | P, b = p.b;
      if ((!((t - 1) & 0x88) && b[t - 1] === foe) || (!((t + 1) & 0x88) && b[t + 1] === foe)) { p.ep = (s + t) >> 1; p.lo ^= EL[p.ep]; p.hi ^= EH[p.ep]; }
    }
    const c = p.castle & RIGHTS[s] & RIGHTS[t];
    if (c !== p.castle) { p.lo ^= CL[p.castle] ^ CL[c]; p.hi ^= CH[p.castle] ^ CH[c]; p.castle = c; }
    if (me) p.full++;
    p.side = me ^ 1; p.lo ^= SL; p.hi ^= SH;
    return !hit(p, p.kings[me], me ^ 1);
  }

  function unmake(p) {
    const u = p.u, at = --p.n * W, m = u[at], s = m & 127, t = (m >> 7) & 127, f = m >> 17, me = p.side ^ 1, b = p.b;
    const v = (m >> 14) & 7 ? P | (me << 3) : b[t];
    b[s] = v; b[t] = 0;
    if ((v & 7) === K) p.kings[me] = s;
    if (f & CAP) b[t] = u[at + 1]; else if (f & EP) b[t + (me ? -16 : 16)] = u[at + 1];
    if (f & CASTLE) { if (t > s) { b[t + 1] = b[t - 1]; b[t - 1] = 0; } else { b[t - 2] = b[t + 1]; b[t + 1] = 0; } }
    p.castle = u[at + 2]; p.ep = u[at + 3]; p.half = u[at + 4]; p.lo = u[at + 5]; p.hi = u[at + 6]; p.mg = u[at + 7]; p.eg = u[at + 8]; p.phase = u[at + 9];
    if (me) p.full--;
    p.side = me;
    return m;
  }

  function skip(p) {
    const u = p.u, at = p.n * W;
    u[at] = 0; u[at + 2] = p.castle; u[at + 3] = p.ep; u[at + 4] = p.half; u[at + 5] = p.lo; u[at + 6] = p.hi;
    p.n++; p.half = 0;
    if (p.ep >= 0) { p.lo ^= EL[p.ep]; p.hi ^= EH[p.ep]; p.ep = -1; }
    p.side ^= 1; p.lo ^= SL; p.hi ^= SH;
  }
  function unskip(p) { const u = p.u, at = --p.n * W; p.ep = u[at + 3]; p.half = u[at + 4]; p.lo = u[at + 5]; p.hi = u[at + 6]; p.side ^= 1; }

  function moves(p) {
    const list = [], n = pseudo(p, list), out = [];
    for (let i = 0; i < n; i++) { if (make(p, list[i])) out.push(list[i]); unmake(p); }
    return out;
  }

  /** How many times this exact position has stood on the board, counting now. */
  function seen(p) {
    let n = 1;
    for (let i = p.n - 2, k = 2; i >= 0 && k <= p.half; i -= 2, k += 2) if (p.u[i * W + 5] === p.lo && p.u[i * W + 6] === p.hi) n++;
    return n;
  }

  function bare(p) {
    if (p.phase > 2) return false;
    let minor = 0, shade = -1;
    for (let s = 0; s < 120; s++) {
      if (s & 8) { s += 7; continue; }
      const k = p.b[s] & 7;
      if (!k || k === K) continue;
      if (k === P || k === R || k === Q) return false;
      minor++;
      if (k === N) shade = 9;
      else { const c = ((s >> 4) + s) & 1; shade = shade === -1 || shade === c ? c : 9; }
    }
    return minor < 2 || shade < 9;
  }

  /** null while the game goes on, else { win: 0 | 1 | -1, why }. */
  function status(p) {
    if (!moves(p).length) return checked(p) ? { win: p.side ^ 1, why: 'checkmate' } : { win: -1, why: 'stalemate' };
    if (bare(p)) return { win: -1, why: 'too few pieces to mate' };
    if (seen(p) >= 3) return { win: -1, why: 'the same position three times' };
    if (p.half >= 100) return { win: -1, why: 'fifty moves without progress' };
    return null;
  }

  function san(p, m) {
    let s = '';
    const f = from(m), t = to(m), k = p.b[m & 127] & 7, all = moves(p);
    if (isCastle(m)) s = (t & 7) === 6 ? 'O-O' : 'O-O-O';
    else {
      if (k === P) { if (isCapture(m)) s = name(f)[0]; }
      else {
        s = LETTERS[k];
        const twins = all.filter((x) => x !== m && to(x) === t && p.b[x & 127] === p.b[m & 127]).map(from);
        if (twins.length) s += twins.every((x) => (x & 7) !== (f & 7)) ? name(f)[0] : twins.every((x) => (x >> 3) !== (f >> 3)) ? name(f)[1] : name(f);
      }
      s += (isCapture(m) ? 'x' : '') + name(t) + (promo(m) ? '=' + LETTERS[promo(m)] : '');
    }
    make(p, m);
    if (checked(p)) s += moves(p).length ? '+' : '#';
    unmake(p);
    return s;
  }
  const find = (p, u) => moves(p).find((m) => uci(m) === u) || 0;
  const read = (p, text) => { const t = text.replace(/[+#]/g, ''); return moves(p).find((m) => san(p, m).replace(/[+#]/g, '') === t) || 0; };

  /** Pieces by square 0–63: 0 for empty, 1–6 white, 9–14 black. */
  const board = (p) => Array.from({ length: 64 }, (_, i) => p.b[wide(i)]);

  /* ---------- judging a position ---------- */

  const files = new Int8Array(20), far = new Int8Array(20);
  const MOB = [0, 0, 4, 5, 2, 1], MID = [0, 0, 4, 6, 7, 13], PASS = [0, 5, 12, 25, 50, 90, 140, 0];

  /** In hundredths of a pawn, from the side to move. */
  function judge(p) {
    const b = p.b;
    let mg = p.mg, eg = p.eg, bw = 0, bb = 0, aw = 0, ab = 0;
    files.fill(0); far.fill(7, 0, 10); far.fill(0, 10, 20);
    for (let s = 16; s < 112; s++) {
      if (s & 8) { s += 7; continue; }
      const v = b[s];
      if (v === P) { const f = (s & 7) + 1; files[f]++; if ((s >> 4) > far[f] || far[f] === 7) far[f] = s >> 4; }
      else if (v === (P | 8)) { const f = (s & 7) + 11; files[f]++; if (!far[f] || (s >> 4) < far[f]) far[f] = s >> 4; }
    }
    // rank of the rearmost pawn on each file, for telling passed pawns
    for (let s = 0; s < 120; s++) {
      if (s & 8) { s += 7; continue; }
      const v = b[s];
      if (!v) continue;
      const k = v & 7, black = v >> 3, sign = black ? -1 : 1, f = (s & 7) + 1, r = s >> 4;
      if (k === P) {
        const own = black ? 10 : 0, foe = black ? 0 : 10;
        if (files[own + f] > 1) { mg -= sign * 6; eg -= sign * 12; }
        if (!files[own + f - 1] && !files[own + f + 1]) { mg -= sign * 11; eg -= sign * 13; }
        let free = true;
        for (let g = f - 1; g <= f + 1 && free; g++) if (files[foe + g]) {
          // an enemy pawn anywhere ahead on these files stops it being passed
          for (let x = r + (black ? 1 : -1); x > 0 && x < 7; x += black ? 1 : -1) if (g >= 1 && g <= 8 && b[x * 16 + g - 1] === (P | (black ? 0 : 8))) { free = false; break; }
        }
        if (free) { const q = PASS[black ? r : 7 - r]; mg += sign * (q >> 1); eg += sign * q; const n = s + (black ? 16 : -16); if (b[n]) eg -= sign * (q >> 2); }
      } else if (k === K) {
        const d = black ? 16 : -16, own = P | (black << 3);
        for (let g = -1; g <= 1; g++) {
          const a = s + d + g, c = a + d;
          if (!(a & 0x88) && b[a] === own) mg += sign * 11; else if (!(c & 0x88) && b[c] === own) mg += sign * 5;
          else if (f + g >= 1 && f + g <= 8 && !files[(black ? 10 : 0) + f + g]) mg -= sign * 13;
        }
      } else {
        if (k === B) { if (black) bb++; else bw++; }
        if (k === R) {
          if (!files[(black ? 10 : 0) + f]) { const o = files[(black ? 0 : 10) + f] ? 10 : 22; mg += sign * o; eg += sign * (o >> 1); }
          if (r === (black ? 6 : 1)) { mg += sign * 12; eg += sign * 20; }
        }
        const steps = STEPS[k], slide = k !== N, foe = p.kings[black ^ 1];
        let n = 0, near = 0;
        for (let i = 0; i < steps.length; i++) {
          let t = s + steps[i];
          while (!(t & 0x88)) {
            const df = Math.abs((t & 7) - (foe & 7)), dr = Math.abs((t >> 4) - (foe >> 4));
            if (df < 2 && dr < 2) near++;
            const x = b[t];
            if (x) { if ((x >> 3) !== black) n++; break; }
            n++;
            if (!slide) break;
            t += steps[i];
          }
        }
        const w = (n - MID[k]) * MOB[k];
        mg += sign * w; eg += sign * w;
        if (near) { const a = near * (k === Q ? 5 : k === R ? 3 : 2) + 3; if (black) ab += a; else aw += a; }
      }
    }
    if (bw > 1) { mg += 28; eg += 42; } if (bb > 1) { mg -= 28; eg -= 42; }
    mg += Math.min(aw * aw / 6, 260) - Math.min(ab * ab / 6, 260);
    // With little left on the board, drive the losing king to the edge.
    const ph = Math.min(p.phase, 24);
    if (ph < 8 && Math.abs(eg) > 300) {
      const win = eg > 0 ? 0 : 1, l = p.kings[win ^ 1], k = p.kings[win];
      const edge = Math.max(3 - (l & 7), (l & 7) - 4) + Math.max(3 - (l >> 4), (l >> 4) - 4);
      const gap = Math.abs((l & 7) - (k & 7)) + Math.abs((l >> 4) - (k >> 4));
      eg += (win ? -1 : 1) * (edge * 12 + (14 - gap) * 5);
    }
    const v = Math.trunc((mg * ph + eg * (24 - ph)) / 24 * (p.half > 60 ? (130 - p.half) / 70 : 1));
    return (p.side ? -v : v) + 10;
  }

  /* ---------- looking ahead ---------- */

  const BITS = 18, SIZE = 1 << BITS, MASK = SIZE - 1;
  let tt = null;                       // made on first use, so the page itself never pays for it
  const killers = new Int32Array(DEEP * 2 + 8), history = new Int32Array(16 * 128);
  const LISTS = Array.from({ length: DEEP + 40 }, () => new Int32Array(256)), RANK = Array.from({ length: DEEP + 40 }, () => new Int32Array(256));
  let nodes = 0, stop = 0, limit = 0, halted = false;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  function rank(p, list, n, ply, best) {
    const r = RANK[ply], b = p.b;
    for (let i = 0; i < n; i++) {
      const m = list[i], f = m >> 17;
      r[i] = m === best ? 1 << 30
        : f & (CAP | EP) ? (1 << 24) + VALUE[b[(m >> 7) & 127] & 7 || P] * 16 - VALUE[b[m & 127] & 7] + (((m >> 14) & 7) === Q ? 9000 : 0)
        : ((m >> 14) & 7) === Q ? (1 << 24) + 8000
        : m === killers[ply * 2] ? 1 << 23 : m === killers[ply * 2 + 1] ? (1 << 23) - 1
        : history[(b[m & 127] << 7) | ((m >> 7) & 127)];
    }
  }
  function pick(ply, list, n, i) {
    const r = RANK[ply];
    let k = i;
    for (let j = i + 1; j < n; j++) if (r[j] > r[k]) k = j;
    if (k !== i) { let x = r[i]; r[i] = r[k]; r[k] = x; x = list[i]; list[i] = list[k]; list[k] = x; }
    return list[i];
  }

  function tick() {
    if (++nodes >= limit || ((nodes & 1023) === 0 && now() > stop)) halted = true;
    return halted;
  }

  /** Follow captures until the position is quiet. */
  function settle(p, alpha, beta, ply) {
    if (tick()) return 0;
    const chk = ply < DEEP && checked(p);
    let best = -INF;
    if (!chk) {
      best = judge(p);
      if (best >= beta || ply >= DEEP + 30) return best;
      if (best > alpha) alpha = best;
    }
    const list = LISTS[ply], n = pseudo(p, list, !chk), calm = best;
    rank(p, list, n, ply, 0);
    let legal = 0;
    for (let i = 0; i < n; i++) {
      const m = pick(ply, list, n, i);
      if (!chk) {
        const got = VALUE[p.b[(m >> 7) & 127] & 7 || P], by = VALUE[p.b[m & 127] & 7];
        if (!((m >> 14) & 7)) {
          if (calm + got + 180 < alpha) continue;
          if (by > got + 60 && guarded(p, (m >> 7) & 127)) continue;
        }
      }
      if (!make(p, m)) { unmake(p); continue; }
      legal++;
      const v = -settle(p, -beta, -alpha, ply + 1);
      unmake(p);
      if (halted) return 0;
      if (v > best) { best = v; if (v > alpha) alpha = v; if (v >= beta) break; }
    }
    return chk && !legal ? -MATE + ply : best;
  }
  /** Is a square defended by an enemy pawn? Then a dearer piece shouldn't take there. */
  function guarded(p, s) {
    const c = (p.side ^ 1) << 3 | P, d = p.side ? 16 : -16;
    return (!((s + d - 1) & 0x88) && p.b[s + d - 1] === c) || (!((s + d + 1) & 0x88) && p.b[s + d + 1] === c);
  }

  function look(p, depth, alpha, beta, ply, canSkip) {
    if (tick()) return 0;
    if (p.half >= 100 || bare(p)) return 0;
    for (let i = p.n - 2, k = 2; i >= 0 && k <= p.half; i -= 2, k += 2) if (p.u[i * W + 5] === p.lo && p.u[i * W + 6] === p.hi) return 0;
    if (-MATE + ply > alpha) alpha = -MATE + ply;
    if (MATE - ply - 1 < beta) beta = MATE - ply - 1;
    if (alpha >= beta) return alpha;
    const chk = checked(p);
    if (chk) depth++;
    if (depth <= 0 || ply >= DEEP - 1) return settle(p, alpha, beta, ply);

    const slot = (p.lo & MASK) * 4, wideWindow = beta - alpha > 1;
    let best = 0;
    if (tt[slot] === p.hi && tt[slot + 3] === p.lo) {
      best = tt[slot + 1];
      const info = tt[slot + 2], d = info & 127, kind = (info >> 7) & 3;
      let v = info >> 9; if (v > MATE - 200) v -= ply; else if (v < -MATE + 200) v += ply;
      if (d >= depth && !wideWindow && (kind === 0 || (kind === 1 ? v >= beta : v <= alpha))) return v;
    }
    const still = chk ? -INF : judge(p);
    if (!chk && !wideWindow && depth <= 4 && still - 90 * depth >= beta && Math.abs(beta) < MATE - 200) return still;
    if (canSkip && !chk && !wideWindow && depth >= 3 && still >= beta && p.phase > 2) {
      skip(p);
      const v = -look(p, depth - 3 - (depth >> 2), -beta, -beta + 1, ply + 1, false);
      unskip(p);
      if (halted) return 0;
      if (v >= beta) return v > MATE - 200 ? beta : v;
    }
    const list = LISTS[ply], n = pseudo(p, list), was = alpha;
    rank(p, list, n, ply, best);
    let top = -INF, legal = 0; best = 0;
    for (let i = 0; i < n; i++) {
      const m = pick(ply, list, n, i), quiet = !((m >> 17) & (CAP | EP)) && !((m >> 14) & 7), who = (p.b[m & 127] << 7) | ((m >> 7) & 127);
      if (!make(p, m)) { unmake(p); continue; }
      legal++;
      let v;
      if (legal === 1) v = -look(p, depth - 1, -beta, -alpha, ply + 1, true);
      else {
        const gives = quiet && depth >= 3 && legal > 3 && !chk && !checked(p);
        const less = gives ? 1 + (legal > 8 ? 1 : 0) + (depth > 6 && legal > 14 ? 1 : 0) : 0;
        if (gives && depth <= 3 && legal > 14 && still + 120 * depth < alpha && top > -MATE + 200) { unmake(p); continue; }
        v = -look(p, depth - 1 - less, -alpha - 1, -alpha, ply + 1, true);
        if (v > alpha && less && !halted) v = -look(p, depth - 1, -alpha - 1, -alpha, ply + 1, true);
        if (v > alpha && v < beta && !halted) v = -look(p, depth - 1, -beta, -alpha, ply + 1, true);
      }
      unmake(p);
      if (halted) return 0;
      if (v > top) {
        top = v; best = m;
        if (v > alpha) alpha = v;
        if (v >= beta) {
          if (quiet) {
            if (killers[ply * 2] !== m) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = m; }
            history[who] += depth * depth; if (history[who] > 1 << 20) for (let k = 0; k < history.length; k++) history[k] >>= 1;
          }
          break;
        }
      }
    }
    if (!legal) return chk ? -MATE + ply : 0;
    let v = top; if (v > MATE - 200) v += ply; else if (v < -MATE + 200) v -= ply;
    tt[slot] = p.hi; tt[slot + 3] = p.lo; tt[slot + 1] = best;
    tt[slot + 2] = (v << 9) | ((top >= beta ? 1 : top <= was ? 2 : 0) << 7) | Math.min(depth, 127);
    return top;
  }

  function ready(ms, most) { if (!tt) tt = new Int32Array(SIZE * 4); nodes = 0; halted = false; stop = now() + (ms || 1e9); limit = most || 1e12; killers.fill(0); for (let i = 0; i < history.length; i++) history[i] >>= 3; }

  /** The best move found in the time given: { move, score, depth, line }. */
  function search(p, { ms = 1000, depth = 40, nodes: most = 0 } = {}) {
    ready(ms, most);
    const list = moves(p), began = now(), base = p.n;
    let out = { move: list[0] || 0, score: 0, depth: 0, line: list[0] ? [list[0]] : [] };
    if (!list.length) return out;
    let last = 0;
    for (let d = 1; d <= depth; d++) {
      let lo = -INF, hi = INF, w = 30;
      if (d > 4 && Math.abs(last) < MATE - 200) { lo = last - w; hi = last + w; }
      let best = 0, top = -INF;
      for (;;) {
        let a = lo; top = -INF; best = 0;
        for (let i = 0; i < list.length; i++) {
          make(p, list[i]);
          let v;
          if (!i) v = -look(p, d - 1, -hi, -a, 1, true);
          else { v = -look(p, d - 1, -a - 1, -a, 1, true); if (v > a && !halted) v = -look(p, d - 1, -hi, -a, 1, true); }
          unmake(p);
          if (halted) break;
          if (v > top) { top = v; best = list[i]; if (v > a) a = v; if (v >= hi) break; }
        }
        if (halted) break;
        if (top <= lo) { lo = w > 400 ? -INF : lo - w; w *= 3; } else if (top >= hi) { hi = w > 400 ? INF : hi + w; w *= 3; } else break;
      }
      // An unfinished pass still counts if it got past the old favourite, which is tried first.
      if (halted) { if (best && top > lo && top < hi && best !== out.move) out = { ...out, move: best, score: top, line: [best] }; break; }
      last = top;
      list.splice(list.indexOf(best), 1); list.unshift(best);
      out = { move: best, score: top, depth: d, line: follow(p, best, d) };
      if (Math.abs(top) > MATE - 200 && d >= MATE - Math.abs(top)) break;
      if (list.length === 1 && d > 5) break;
      if (now() - began > ms * 0.6) break;
    }
    while (p.n > base) unmake(p);
    out.nodes = nodes;
    return out;
  }

  /** The line the search expects, read back out of its memory. */
  function follow(p, first, most) {
    const line = [first], base = p.n;
    make(p, first);
    while (line.length < most) {
      const slot = (p.lo & MASK) * 4;
      if (tt[slot] !== p.hi || tt[slot + 3] !== p.lo || !moves(p).includes(tt[slot + 1]) || seen(p) > 1) break;
      line.push(tt[slot + 1]); make(p, tt[slot + 1]);
    }
    while (p.n > base) unmake(p);
    return line;
  }

  /* ---------- a player at each level ---------- */

  // Weak levels look less far, misjudge by a random amount, and sometimes just miss things.
  const LEVELS = [null,
    { depth: 1, blur: 170, slip: 0.30 }, { depth: 1, blur: 90, slip: 0.12 }, { depth: 2, blur: 60, slip: 0.05 }, { depth: 3, blur: 40, slip: 0.015 },
    { depth: 4, blur: 22, slip: 0 }, { ms: 260, most: 60000 }, { ms: 900 }, { ms: 2600 }];

  function choose(p, level, ms) {
    const L = LEVELS[level] || LEVELS[4];
    if (L.ms) return search(p, { ms: Math.min(L.ms, ms || 1e9), nodes: L.most }).move;
    const list = moves(p);
    if (Math.random() < L.slip) return list[Math.random() * list.length | 0];
    ready(3000, 0);
    let best = list[0], top = -Infinity;
    for (const m of list) {
      make(p, m);
      const v = -look(p, L.depth - 1, -INF, INF, 1, true) + (Math.random() + Math.random() - 1) * 1.6 * L.blur;
      unmake(p);
      if (halted) break;
      if (v > top) { top = v; best = m; }
    }
    return best;
  }

  /* ---------- forced mates, for the puzzles ---------- */

  /** Can the side to move force mate in n? Tries everything, so a yes or no is certain. */
  function mates(p, n) {
    const list = moves(p);
    const loud = [], calm = [];
    for (const m of list) { make(p, m); (checked(p) ? loud : calm).push(m); unmake(p); }
    for (const m of n > 1 ? loud.concat(calm) : loud) if (forces(p, m, n)) return m;
    return 0;
  }
  /** Does this move force mate within n moves, counting itself? */
  function forces(p, m, n) {
    make(p, m);
    const back = moves(p);
    let yes = back.length ? n > 1 && !bare(p) : checked(p);
    for (let i = 0; yes && i < back.length; i++) { make(p, back[i]); if (!mates(p, n - 1)) yes = false; unmake(p); }
    unmake(p);
    return yes;
  }
  /** The reply that holds out longest. */
  function resist(p, n) {
    const back = moves(p);
    for (let k = 1; k < n; k++) {
      const hard = back.filter((m) => { make(p, m); const quick = mates(p, k); unmake(p); return !quick; });
      if (!hard.length) break;
      back.splice(0, back.length, ...hard);
    }
    return back[0] || 0;
  }

  return { START, LEVELS: LEVELS.length - 1, MATE, VALUE, parse, fen, moves, make, unmake, status, checked, seen, san, find, read, board, judge, search, choose, mates, forces, resist,
    from, to, promo, isCapture, isCastle, isPassing, uci, name, square };
});
