/* ===========================================================
   SUDOKU — generator, grader and teacher. No DOM in here.
   Loaded by the page (script.js) and by Node for testing.

   Cells are 0–80, left to right, top to bottom. A set of digits is
   a bitmask: digit d is bit d-1.

   A puzzle's level is the hardest technique it needs, not its clue
   count, and every puzzle can be finished by the techniques below.
   None ever needs a guess.
   =========================================================== */

(function (root) {
  'use strict';

  const ROW = (i) => (i / 9) | 0;
  const COL = (i) => i % 9;
  const BOX = (i) => ((i / 27) | 0) * 3 + (((i % 9) / 3) | 0);
  const BIT = (d) => 1 << (d - 1);
  const ALL = 511;

  const COUNT = new Uint8Array(512);
  for (let m = 1; m < 512; m++) COUNT[m] = COUNT[m >> 1] + (m & 1);
  const digits = (m) => { const out = []; for (let d = 1; d <= 9; d++) if (m & BIT(d)) out.push(d); return out; };
  const only = (m) => 32 - Math.clz32(m);

  /* units 0–8 are rows, 9–17 columns, 18–26 boxes */
  const UNITS = Array.from({ length: 27 }, () => []);
  for (let i = 0; i < 81; i++) {
    UNITS[ROW(i)].push(i);
    UNITS[9 + COL(i)].push(i);
    UNITS[18 + BOX(i)].push(i);
  }
  const PEERS = Array.from({ length: 81 }, (_, i) =>
    [...new Set([...UNITS[ROW(i)], ...UNITS[9 + COL(i)], ...UNITS[18 + BOX(i)]])].filter((p) => p !== i));
  const sees = (a, b) => a !== b && (ROW(a) === ROW(b) || COL(a) === COL(b) || BOX(a) === BOX(b));

  const BOX_NAMES = ['top-left', 'top-middle', 'top-right', 'middle-left', 'centre', 'middle-right', 'bottom-left', 'bottom-middle', 'bottom-right'];
  const unitName = (u) => (u < 9 ? `row ${u + 1}` : u < 18 ? `column ${u - 8}` : `the ${BOX_NAMES[u - 18]} box`);
  const list = (a) => (a.length < 2 ? String(a[0]) : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

  /* ---------- basics ---------- */

  /** What could go in each empty cell, from the numbers on the board alone. */
  function candidates(v) {
    const c = new Array(81).fill(0);
    for (let i = 0; i < 81; i++) {
      if (v[i]) continue;
      let m = ALL;
      for (const p of PEERS[i]) if (v[p]) m &= ~BIT(v[p]);
      c[i] = m;
    }
    return c;
  }

  /** Counts solutions, stopping at the limit. */
  function count(v, limit) {
    const g = v.slice();
    const rows = new Int32Array(9);
    const cols = new Int32Array(9);
    const boxes = new Int32Array(9);
    for (let i = 0; i < 81; i++) {
      if (!g[i]) continue;
      const b = BIT(g[i]);
      if ((rows[ROW(i)] | cols[COL(i)] | boxes[BOX(i)]) & b) return 0;
      rows[ROW(i)] |= b; cols[COL(i)] |= b; boxes[BOX(i)] |= b;
    }
    let found = 0;
    (function go() {
      let at = -1;
      let free = 0;
      let least = 10;
      for (let i = 0; i < 81; i++) {
        if (g[i]) continue;
        const m = ALL & ~(rows[ROW(i)] | cols[COL(i)] | boxes[BOX(i)]);
        if (COUNT[m] < least) { least = COUNT[m]; at = i; free = m; if (least < 2) break; }
      }
      if (at < 0) { found++; return; }
      for (; free && found < limit; free &= free - 1) {
        const b = free & -free;
        g[at] = 1;
        rows[ROW(at)] |= b; cols[COL(at)] |= b; boxes[BOX(at)] |= b;
        go();
        g[at] = 0;
        rows[ROW(at)] &= ~b; cols[COL(at)] &= ~b; boxes[BOX(at)] &= ~b;
      }
    })();
    return found;
  }

  /* ---------- the teacher ----------
     Each technique looks at the board and returns one step, or null:
       name, tier           what it is called, how hard it is (1–4)
       place: [cell, d]     a number that must go there, or
       drop: [[cell, mask]] notes that can be crossed out
       key                  the cells that make the argument
       area                 the rows, columns or boxes to look at
       mask                 the digits involved
       look, why            a nudge, then the full explanation */

  const eliminate = (c, cells, mask) => cells.filter((i) => c[i] & mask).map((i) => [i, c[i] & mask]);

  function hiddenSingle(v, c, from, to) {
    for (let u = from; u < to; u++) {
      for (let d = 1; d <= 9; d++) {
        const spots = UNITS[u].filter((i) => c[i] & BIT(d));
        if (spots.length !== 1) continue;
        const i = spots[0];
        // The numbers that rule out every other empty cell here.
        const key = new Set();
        for (const j of UNITS[u]) {
          if (j === i || v[j]) continue;
          const block = PEERS[j].find((p) => v[p] === d);
          if (block !== undefined) key.add(block);
        }
        return {
          name: 'Only place left', tier: 1, place: [i, d], key: [...key], area: [u], mask: BIT(d),
          look: `Where can ${d} go in ${unitName(u)}?`,
          why: `Every other empty cell in ${unitName(u)} is ruled out for ${d}, so it has to go here.`,
        };
      }
    }
    return null;
  }

  function nakedSingle(v, c) {
    for (let i = 0; i < 81; i++) {
      if (COUNT[c[i]] !== 1) continue;
      const d = only(c[i]);
      const seen = new Set();
      const key = PEERS[i].filter((p) => v[p] && !seen.has(v[p]) && seen.add(v[p]));
      return {
        name: 'Only number left', tier: 2, place: [i, d], key, area: [ROW(i), 9 + COL(i), 18 + BOX(i)], mask: BIT(d),
        look: `One cell in ${unitName(ROW(i))} has a single number left.`,
        why: COUNT[candidates(v)[i]] === 1
          ? `Its row, column and box rule out everything except ${d}.`
          : `With the notes crossed out so far, ${d} is all that’s left here.`,
      };
    }
    return null;
  }

  function lockedCandidates(v, c, boxFirst) {
    for (let u = boxFirst ? 18 : 0; u < (boxFirst ? 27 : 18); u++) {
      for (let d = 1; d <= 9; d++) {
        const spots = UNITS[u].filter((i) => c[i] & BIT(d));
        if (spots.length < 2 || spots.length > 3) continue;
        const others = boxFirst
          ? [spots.every((i) => ROW(i) === ROW(spots[0])) ? ROW(spots[0]) : -1, spots.every((i) => COL(i) === COL(spots[0])) ? 9 + COL(spots[0]) : -1]
          : [spots.every((i) => BOX(i) === BOX(spots[0])) ? 18 + BOX(spots[0]) : -1];
        for (const w of others) {
          if (w < 0) continue;
          const drop = eliminate(c, UNITS[w].filter((i) => !UNITS[u].includes(i)), BIT(d));
          if (!drop.length) continue;
          return {
            name: boxFirst ? 'Pointing' : 'Claiming', tier: 3, drop, key: spots, area: [u, w], mask: BIT(d),
            look: `Look at where ${d} can go in ${unitName(u)}.`,
            why: `In ${unitName(u)}, ${d} can only go in cells that also sit in ${unitName(w)}. One of them must be the ${d}, so it can’t be anywhere else in ${unitName(w)}.`,
          };
        }
      }
    }
    return null;
  }

  function* combos(items, n, start = 0, held = []) {
    if (held.length === n) { yield held; return; }
    for (let k = start; k <= items.length - (n - held.length); k++) yield* combos(items, n, k + 1, [...held, items[k]]);
  }

  const SIZES = { 2: 'pair', 3: 'triple', 4: 'quad' };
  const WORDS = { 2: 'two', 3: 'three', 4: 'four' };

  function nakedSubset(v, c, n) {
    for (let u = 26; u >= 0; u--) {
      const open = UNITS[u].filter((i) => COUNT[c[i]] > 1 && COUNT[c[i]] <= n);
      if (open.length < n) continue;
      for (const set of combos(open, n)) {
        const mask = set.reduce((m, i) => m | c[i], 0);
        if (COUNT[mask] !== n) continue;
        const cells = new Set();
        const area = [];
        for (const w of [ROW(set[0]), 9 + COL(set[0]), 18 + BOX(set[0])]) {
          if (!set.every((i) => UNITS[w].includes(i))) continue;
          area.push(w);
          UNITS[w].forEach((i) => { if (!set.includes(i)) cells.add(i); });
        }
        const drop = eliminate(c, [...cells], mask);
        if (!drop.length) continue;
        return {
          name: `Naked ${SIZES[n]}`, tier: n === 4 ? 4 : 3, drop, key: set, area, mask,
          look: `Find ${WORDS[n]} cells in ${unitName(u)} that share the same ${WORDS[n]} numbers.`,
          why: `These ${WORDS[n]} cells can only hold ${list(digits(mask))}. They use those numbers up between them, so no other cell they share a line or box with can have them.`,
        };
      }
    }
    return null;
  }

  function hiddenSubset(v, c, n) {
    for (let u = 26; u >= 0; u--) {
      const spots = {};
      const ds = [];
      for (let d = 1; d <= 9; d++) {
        spots[d] = UNITS[u].filter((i) => c[i] & BIT(d));
        if (spots[d].length > 1 && spots[d].length <= n) ds.push(d);
      }
      if (ds.length < n) continue;
      for (const set of combos(ds, n)) {
        const cells = [...new Set(set.flatMap((d) => spots[d]))];
        if (cells.length !== n) continue;
        const mask = set.reduce((m, d) => m | BIT(d), 0);
        const drop = eliminate(c, cells, ALL & ~mask);
        if (!drop.length) continue;
        return {
          name: `Hidden ${SIZES[n]}`, tier: n > 2 ? 4 : 3, drop, key: cells, area: [u], mask,
          look: `In ${unitName(u)}, see where ${list(set)} can go.`,
          why: `In ${unitName(u)}, ${list(set)} fit only in these ${WORDS[n]} cells. The cells are taken by those numbers, so everything else in them can go.`,
        };
      }
    }
    return null;
  }

  function fish(v, c, n) {
    for (const byRow of [true, false]) {
      const base = byRow ? 0 : 9;
      const cover = byRow ? 9 : 0;
      const across = byRow ? COL : ROW;
      for (let d = 1; d <= 9; d++) {
        const lines = [];
        for (let k = 0; k < 9; k++) {
          const spots = UNITS[base + k].filter((i) => c[i] & BIT(d));
          if (spots.length > 1 && spots.length <= n) lines.push([base + k, spots]);
        }
        if (lines.length < n) continue;
        for (const set of combos(lines, n)) {
          const key = set.flatMap(([, s]) => s);
          const over = [...new Set(key.map(across))];
          if (over.length !== n) continue;
          const drop = eliminate(c, over.flatMap((k) => UNITS[cover + k]).filter((i) => !key.includes(i)), BIT(d));
          if (!drop.length) continue;
          const a = list(set.map(([u]) => (u % 9) + 1).sort());
          const b = list(over.map((k) => k + 1).sort());
          const [near, far] = byRow ? ['rows', 'columns'] : ['columns', 'rows'];
          return {
            name: n === 2 ? 'X-wing' : 'Swordfish', tier: 4, drop, key,
            area: [...set.map(([u]) => u), ...over.map((k) => cover + k)], mask: BIT(d),
            look: `Follow the ${d}s in ${near} ${a}.`,
            why: `In ${near} ${a}, ${d} can only go in ${far} ${b}. However those fall, they fill ${d} in ${n === 2 ? 'both' : 'all three'} ${far}, so ${d} can’t be anywhere else in them.`,
          };
        }
      }
    }
    return null;
  }

  function skyscraper(v, c) {
    for (const byRow of [true, false]) {
      const base = byRow ? 0 : 9;
      const across = byRow ? COL : ROW;
      for (let d = 1; d <= 9; d++) {
        const lines = [];
        for (let k = 0; k < 9; k++) {
          const spots = UNITS[base + k].filter((i) => c[i] & BIT(d));
          if (spots.length === 2) lines.push([base + k, spots]);
        }
        for (const [[u1, s1], [u2, s2]] of combos(lines, 2)) {
          for (const x of [0, 1]) for (const y of [0, 1]) {
            if (across(s1[x]) !== across(s2[y])) continue;
            const a = s1[1 - x];
            const b = s2[1 - y];
            const drop = eliminate(c, PEERS[a].filter((i) => sees(i, b) && ![...s1, ...s2].includes(i)), BIT(d));
            if (!drop.length) continue;
            return {
              name: 'Skyscraper', tier: 4, drop, key: [...s1, ...s2], area: [u1, u2], mask: BIT(d),
              look: `Compare ${unitName(u1)} and ${unitName(u2)} for ${d}.`,
              why: `${d} has two places in ${unitName(u1)} and two in ${unitName(u2)}, and one pair lines up. They can’t both be ${d}, so at least one of the other two is. Any cell that sees both of those can’t be ${d}.`,
            };
          }
        }
      }
    }
    return null;
  }

  function wing(v, c, size) {
    for (let p = 0; p < 81; p++) {
      if (COUNT[c[p]] !== size) continue;
      const arms = PEERS[p].filter((i) => COUNT[c[i]] === 2);
      for (const [a, b] of combos(arms, 2)) {
        const shared = c[a] & c[b];
        if (COUNT[shared] !== 1) continue;
        const all = c[p] | c[a] | c[b];
        if (COUNT[all] !== 3 || c[a] === c[b]) continue;
        if (size === 2 ? c[p] !== (all & ~shared) : c[p] !== all) continue;
        const z = only(shared);
        const drop = eliminate(c, PEERS[a].filter((i) => i !== p && sees(i, b) && (size === 2 || sees(i, p))), shared);
        if (!drop.length) continue;
        return {
          name: size === 2 ? 'XY-wing' : 'XYZ-wing', tier: 4, drop, key: [p, a, b], area: [], mask: all,
          look: `Three cells near ${unitName(ROW(p))} share just ${list(digits(all))}.`,
          why: `Whatever goes in the cell that sees the other two, one of these three has to be ${z}. Any cell that sees ${size === 2 ? 'both ends' : 'all three'} can’t be ${z}.`,
        };
      }
    }
    return null;
  }

  const TECHNIQUES = [
    (v, c) => hiddenSingle(v, c, 18, 27),
    (v, c) => hiddenSingle(v, c, 0, 18),
    nakedSingle,
    (v, c) => lockedCandidates(v, c, true),
    (v, c) => lockedCandidates(v, c, false),
    (v, c) => nakedSubset(v, c, 2),
    (v, c) => hiddenSubset(v, c, 2),
    (v, c) => nakedSubset(v, c, 3),
    (v, c) => fish(v, c, 2),
    skyscraper,
    (v, c) => wing(v, c, 2),
    (v, c) => hiddenSubset(v, c, 3),
    (v, c) => nakedSubset(v, c, 4),
    (v, c) => fish(v, c, 3),
    (v, c) => wing(v, c, 3),
  ];

  /** The simplest next step for these numbers and notes. */
  function step(v, c) {
    for (const t of TECHNIQUES) {
      const s = t(v, c);
      if (s) return s;
    }
    return null;
  }

  function play(v, c, s) {
    if (s.place) {
      const [i, d] = s.place;
      v[i] = d;
      c[i] = 0;
      for (const p of PEERS[i]) c[p] &= ~BIT(d);
    } else for (const [i, m] of s.drop) c[i] &= ~m;
  }

  /** Solve as a person would. Gives up, solved: false, past any tier over the limit. */
  function grade(puzzle, limit = 4) {
    const v = puzzle.slice();
    const c = candidates(v);
    let left = v.filter((x) => !x).length;
    let tier = 0;
    let hard = 0;
    while (left) {
      const s = step(v, c);
      if (!s || s.tier > limit) return { solved: false, tier: s ? s.tier : 5, hard };
      if (s.tier > 2) hard++;
      tier = Math.max(tier, s.tier);
      play(v, c, s);
      if (s.place) left--;
    }
    return { solved: true, tier, hard, solution: v };
  }

  /* ---------- the setter ---------- */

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

  function shuffle(a, next) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function fullGrid(next) {
    const g = new Array(81).fill(0);
    (function fill() {
      const c = candidates(g);
      let at = -1;
      for (let i = 0; i < 81; i++) if (!g[i] && (at < 0 || COUNT[c[i]] < COUNT[c[at]])) at = i;
      if (at < 0) return true;
      for (const d of shuffle(digits(c[at]), next)) {
        g[at] = d;
        if (fill()) return true;
      }
      g[at] = 0;
      return false;
    })();
    return g;
  }

  /** Take clues away in mirrored pairs while one solution remains. */
  function carve(full, target, next) {
    const p = full.slice();
    let clues = 81;
    for (const i of shuffle(Array.from({ length: 41 }, (_, k) => k), next)) {
      const pair = i === 40 ? [40] : [i, 80 - i];
      if (clues - pair.length < target) continue;
      pair.forEach((k) => { p[k] = 0; });
      if (count(p, 2) === 1) clues -= pair.length;
      else pair.forEach((k) => { p[k] = full[k]; });
    }
    return p;
  }

  /* clues: how few to aim for. hard: how many steps must go beyond singles. */
  const LEVELS = {
    1: { name: 'Gentle', clues: 38, hard: 0 },
    2: { name: 'Steady', clues: 30, hard: 0 },
    3: { name: 'Tricky', clues: 24, hard: 2 },
    4: { name: 'Severe', clues: 22, hard: 4 },
  };

  /** The first puzzle in this seed's sequence that needs exactly this level. */
  function generate(seed, level) {
    const next = rng(seed);
    for (let tries = 1; ; tries++) {
      const full = fullGrid(next);
      const puzzle = carve(full, LEVELS[level].clues, next);
      const g = grade(puzzle, level);
      if (g.solved && g.tier === level && g.hard >= LEVELS[level].hard) return { puzzle, solution: full, tries };
    }
  }

  const api = {
    ROW, COL, BOX, BIT, COUNT, UNITS, PEERS, LEVELS, digits, candidates, count, step, play, grade, generate,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Engine = api;
})(typeof self !== 'undefined' ? self : this);
