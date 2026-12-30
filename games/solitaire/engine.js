/* ===========================================================
   SOLITAIRE — rules and solver. No DOM in here.
   Loaded by the page (script.js), by the background worker
   (worker.js), and by Node for testing.

   Cards are integers 0–51:  suit * 13 + rank
     suit  0 hearts · 1 diamonds · 2 clubs · 3 spades
     rank  0 ace … 12 king

   State:
     talon  stock and waste as one list, in the order cards are drawn
     pos    how many of them are on the waste; talon[pos-1] is its top
     f      cards on each foundation, indexed by suit
     t      seven columns, last card on top
     down   how many cards at the base of each column are face down
     draw   1 or 3
     passes times the waste has been turned over

   Moves:
     { k: 'd' }                     draw, or turn the waste over
     { k: 'm', a, i, n, b, j }      n cards from pile a[i] to pile b[j]
                                    a: 'w' 'f' 't'   b: 'f' 't'
   =========================================================== */

(function (root) {
  'use strict';

  const suit = (c) => (c / 13) | 0;
  const rank = (c) => c % 13;
  const red = (c) => c < 26;
  const stacks = (c, on) => rank(on) === rank(c) + 1 && red(on) !== red(c);

  /* ---------- dealing ---------- */

  /** Small seeded generator, so one seed gives one deal on every device. */
  function rng(text) {
    let h = 1779033703 ^ text.length;
    for (let i = 0; i < text.length; i++) {
      h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function () {
      h = (h + 0x6d2b79f5) | 0;
      let x = Math.imul(h ^ (h >>> 15), 1 | h);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(seed) {
    const next = rng(seed);
    const deck = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 51; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  function deal(deck, draw) {
    const t = [[], [], [], [], [], [], []];
    let n = 0;
    for (let row = 0; row < 7; row++) {
      for (let col = row; col < 7; col++) t[col].push(deck[n++]);
    }
    return {
      talon: deck.slice(n), pos: 0, f: [0, 0, 0, 0],
      t, down: [0, 1, 2, 3, 4, 5, 6], draw, passes: 0,
    };
  }

  const clone = (s) => ({
    talon: s.talon.slice(), pos: s.pos, f: s.f.slice(),
    t: s.t.map((c) => c.slice()), down: s.down.slice(), draw: s.draw, passes: s.passes,
  });

  /** Exactly identifies a position as the player sees it. */
  const keyOf = (s) => `${s.draw}|${s.pos}|${s.talon}|${s.f}|${s.t.join('/')}|${s.down}`;

  /* ---------- rules ---------- */

  const isWon = (s) => s.f[0] + s.f[1] + s.f[2] + s.f[3] === 52;

  /** The cards a player could pick up from pile a[i], n deep. Null if not allowed. */
  function pick(s, a, i, n) {
    if (a === 'w') return n === 1 && s.pos > 0 ? [s.talon[s.pos - 1]] : null;
    if (a === 'f') return n === 1 && s.f[i] > 0 ? [i * 13 + s.f[i] - 1] : null;
    const col = s.t[i];
    return n > 0 && n <= col.length - s.down[i] ? col.slice(col.length - n) : null;
  }

  function fits(s, cards, b, j) {
    if (b === 'f') return cards.length === 1 && suit(cards[0]) === j && s.f[j] === rank(cards[0]);
    const col = s.t[j];
    return col.length ? stacks(cards[0], col[col.length - 1]) : rank(cards[0]) === 12;
  }

  function legal(s, m) {
    if (m.k === 'd') return s.talon.length > 0;
    if (m.a === m.b && m.i === m.j) return false;
    if (m.a === 'f' && m.b === 'f') return false;
    const cards = pick(s, m.a, m.i, m.n);
    return !!cards && fits(s, cards, m.b, m.j);
  }

  /** Plays a legal move in place. Returns the score change and what happened. */
  function apply(s, m) {
    if (m.k === 'd') {
      if (s.pos >= s.talon.length) {
        s.pos = 0;
        s.passes++;
        // Classic scoring: turning the waste over costs points, sooner in draw one.
        const cost = s.draw === 1 ? 100 : s.passes > 3 ? 20 : 0;
        return { score: -cost, recycled: true };
      }
      const drawn = Math.min(s.draw, s.talon.length - s.pos);
      s.pos += drawn;
      return { score: 0, drawn };
    }

    let cards;
    let score = 0;
    let flipped = -1;

    if (m.a === 'w') {
      cards = s.talon.splice(--s.pos, 1);
      if (m.b === 't') score += 5;
    } else if (m.a === 'f') {
      cards = [m.i * 13 + --s.f[m.i]];
      score -= 15;
    } else {
      const col = s.t[m.i];
      cards = col.splice(col.length - m.n);
      if (col.length && s.down[m.i] === col.length) {
        s.down[m.i]--;
        flipped = col[col.length - 1];
        score += 5;
      }
    }

    if (m.b === 'f') { s.f[m.j]++; score += 10; }
    else s.t[m.j].push(...cards);

    return { score, flipped };
  }

  /* ---------- the talon ---------- */

  /** Every waste-top the player can reach by drawing: [index, draws needed]. */
  function reachable(s) {
    const n = s.talon.length;
    const out = [];
    const seen = new Set();
    let pos = s.pos;
    let draws = 0;
    let turns = 0;
    if (pos > 0) { out.push([pos - 1, 0]); seen.add(pos); }
    while (n && turns < 2) {
      draws++;
      if (pos >= n) { pos = 0; turns++; continue; }
      pos = Math.min(pos + s.draw, n);
      if (!seen.has(pos)) { seen.add(pos); out.push([pos - 1, draws]); }
    }
    return out;
  }

  /* ---------- tapping, stalemate, auto-finish ---------- */

  /** Where a tapped card should go: up if it can, then the most useful column. */
  function bestTarget(s, a, i, n) {
    const cards = pick(s, a, i, n);
    if (!cards) return null;
    if (a !== 'f' && fits(s, cards, 'f', suit(cards[0]))) return { k: 'm', a, i, n, b: 'f', j: suit(cards[0]) };
    let empty = null;
    for (let j = 0; j < 7; j++) {
      const m = { k: 'm', a, i, n, b: 't', j };
      if (!legal(s, m)) continue;
      if (s.t[j].length) return m;
      // A king already at the base of a column gains nothing by moving.
      if (!empty && !(a === 't' && s.t[i].length === n)) empty = m;
    }
    return empty;
  }

  /** Cheap hint that the game may be over. Not proof: a rare win needs a card
      back from a foundation, so the page asks the solver before saying so. */
  function hasObviousMove(s) {
    const spots = reachable(s).map(([k]) => s.talon[k]);
    for (const c of spots) {
      if (fits(s, [c], 'f', suit(c))) return true;
      for (let j = 0; j < 7; j++) if (fits(s, [c], 't', j)) return true;
    }
    for (let i = 0; i < 7; i++) {
      const col = s.t[i];
      for (let n = 1; n <= col.length - s.down[i]; n++) {
        const m = bestTarget(s, 't', i, n);
        if (!m) continue;
        if (m.b === 'f' || n === col.length - s.down[i]) return true;
        // Splitting a run helps only if it frees a card for the foundation.
        const under = col[col.length - n - 1];
        if (fits(s, [under], 'f', suit(under))) return true;
      }
    }
    return false;
  }

  /** With every card face up, the moves that finish the game. Null if not ready. */
  function finish(s0) {
    if (isWon(s0) || s0.down.some((d) => d > 0)) return null;
    const s = clone(s0);
    const path = [];
    let idle = 0;
    while (!isWon(s)) {
      let m = null;
      for (let i = 0; i < 7 && !m; i++) {
        const col = s.t[i];
        const c = col[col.length - 1];
        if (col.length && s.f[suit(c)] === rank(c)) m = { k: 'm', a: 't', i, n: 1, b: 'f', j: suit(c) };
      }
      if (!m && s.pos) {
        const c = s.talon[s.pos - 1];
        if (s.f[suit(c)] === rank(c)) m = { k: 'm', a: 'w', i: 0, n: 1, b: 'f', j: suit(c) };
      }
      if (m) idle = 0;
      else {
        if (!s.talon.length || ++idle > 2 * s.talon.length + 4) return null;
        m = { k: 'd' };
      }
      apply(s, m);
      path.push(m);
    }
    return path;
  }

  /* ---------- solver ----------
     Best-first search that sees every card. Each step is a real move, with
     the draws that lead to a talon card folded into it. Skipped moves are only
     ever duplicates of ones kept, so running out of positions is a proof that
     the game cannot be won. */

  function solverKey(s) {
    let k = String.fromCharCode(s.f[0] + 1, s.f[1] + 1, s.f[2] + 1, s.f[3] + 1);
    // Draw one can reach the whole talon from anywhere, so position is moot.
    if (s.draw === 3) k += String.fromCharCode(s.pos >= s.talon.length || s.pos % 3 === 0 ? 1 : s.pos + 2);
    k += String.fromCharCode(...s.talon) + '~';
    const cols = [];
    for (let i = 0; i < 7; i++) {
      if (s.t[i].length) cols.push(String.fromCharCode(s.down[i] + 60, ...s.t[i]));
    }
    return k + cols.sort().join('~');
  }

  function cost(s) {
    let c = 0;
    for (let i = 0; i < 7; i++) {
      const col = s.t[i];
      const d = s.down[i];
      c += d * 6;
      if (!col.length) { c -= 2; continue; }
      // Low cards buried under higher ones of their own suit are trouble.
      for (let y = 0; y < d; y++) {
        for (let z = y + 1; z < col.length; z++) {
          if (suit(col[z]) === suit(col[y]) && rank(col[z]) > rank(col[y])) { c += 2; break; }
        }
      }
    }
    const lo = Math.min(...s.f);
    for (let i = 0; i < 4; i++) c -= s.f[i] * 3 - Math.max(0, s.f[i] - lo - 3);
    return c + s.talon.length * 2;
  }

  function expand(s) {
    const out = [];

    // A card nothing could still need to sit on can go up at once.
    const safe = (c) => {
      const other = red(c) ? [2, 3] : [0, 1];
      return s.f[other[0]] >= rank(c) && s.f[other[1]] >= rank(c);
    };
    for (let i = 0; i < 7; i++) {
      const col = s.t[i];
      if (!col.length) continue;
      const c = col[col.length - 1];
      if (s.f[suit(c)] === rank(c)) {
        const m = { k: 'm', a: 't', i, n: 1, b: 'f', j: suit(c) };
        if (safe(c)) return [[m, 0]];
        out.push([m, 0]);
      }
    }

    const spots = reachable(s);
    const firstEmpty = s.t.findIndex((col) => !col.length);

    for (const [k, draws] of spots) {
      const c = s.talon[k];
      if (s.f[suit(c)] === rank(c)) {
        const m = { k: 'm', a: 'w', i: 0, n: 1, b: 'f', j: suit(c) };
        if (s.draw === 1 && safe(c)) return [[m, draws]];
        out.push([m, draws]);
      }
      for (let j = 0; j < 7; j++) {
        if (!s.t[j].length && j !== firstEmpty) continue;
        if (fits(s, [c], 't', j)) out.push([{ k: 'm', a: 'w', i: 0, n: 1, b: 't', j }, draws]);
      }
    }

    for (let i = 0; i < 7; i++) {
      const col = s.t[i];
      for (let n = 1; n <= col.length - s.down[i]; n++) {
        const head = col[col.length - n];
        for (let j = 0; j < 7; j++) {
          if (i === j) continue;
          if (!s.t[j].length && (j !== firstEmpty || n === col.length)) continue;
          if (fits(s, [head], 't', j)) out.push([{ k: 'm', a: 't', i, n, b: 't', j }, 0]);
        }
      }
    }

    for (let i = 0; i < 4; i++) {
      if (s.f[i] < 2) continue;
      const c = i * 13 + s.f[i] - 1;
      for (let j = 0; j < 7; j++) {
        if (!s.t[j].length && j !== firstEmpty) continue;
        if (fits(s, [c], 't', j)) out.push([{ k: 'm', a: 'f', i, n: 1, b: 't', j }, 0]);
      }
    }
    return out;
  }

  /**
   * Returns { result: 'won', path } · { result: 'lost' } (proven) · { result: 'unknown' }.
   * The limit counts positions, not time, so every device reaches the same answer.
   */
  function solve(start, limit) {
    const buckets = [];
    const BASE = 200;
    const SHIFT = 1;   // weight on path length, so hints do not wander
    let low = 1e9;
    const push = (node) => {
      const b = Math.max(0, BASE + cost(node.s) + (node.len >> SHIFT));
      (buckets[b] = buckets[b] || []).push(node);
      if (b < low) low = b;
    };

    const seen = new Set([solverKey(start)]);
    push({ s: clone(start), up: null, move: null, draws: 0, len: 0 });

    let visited = 0;
    for (;;) {
      while (low < buckets.length && !(buckets[low] && buckets[low].length)) low++;
      if (low >= buckets.length) return { result: 'lost', visited };
      const node = buckets[low].pop();

      if (isWon(node.s)) {
        const path = [];
        for (let n = node; n.up; n = n.up) {
          path.push(n.move);
          for (let d = 0; d < n.draws; d++) path.push({ k: 'd' });
        }
        return { result: 'won', path: path.reverse(), visited };
      }
      if (++visited > limit) return { result: 'unknown', visited };

      for (const [move, draws] of expand(node.s)) {
        const s = clone(node.s);
        for (let d = 0; d < draws; d++) apply(s, { k: 'd' });
        apply(s, move);
        const key = solverKey(s);
        if (seen.has(key)) continue;
        seen.add(key);
        push({ s, up: node, move, draws, len: node.len + draws + 1 });
      }
    }
  }

  const DEAL_LIMIT = 10000;

  /** The first deal in this seed's sequence that the solver can win. */
  function winnable(seed, draw) {
    for (let n = 0; ; n++) {
      const deck = shuffled(`${seed}#${n}`);
      const r = solve(deal(deck, draw), DEAL_LIMIT);
      if (r.result === 'won') return { deck, path: r.path, tries: n + 1 };
    }
  }

  const api = {
    suit, rank, red, shuffled, deal, clone, keyOf, isWon, pick, fits, legal, apply,
    reachable, bestTarget, hasObviousMove, finish, solve, winnable,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Engine = api;
})(typeof self !== 'undefined' ? self : this);
