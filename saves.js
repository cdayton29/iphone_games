/* ===========================================================
   ARCADE — what each game has saved
   Games keep their own saves; this only reads them, to say
   "Game in progress" or show a best score. A game that isn't
   listed here simply shows its subtitle.
   =========================================================== */

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const num = (n) => Math.floor(n).toLocaleString('en-US');
const some = (n, one, many = one + 's') => (n > 0 ? `${num(n)} ${n === 1 ? one : many}` : '');
const total = (list) => list.reduce((a, n) => a + (Number(n) || 0), 0);
const most = (o) => Math.max(0, ...Object.values(o || {}).map(Number).filter(Number.isFinite));

/** Each returns [is a game waiting?, a few words about the best so far]. */
const GAMES = {
  solitaire() { const g = read('solitaire.game'), s = read('solitaire.stats') || {}; return [g && !g.won && g.moves?.length > 0, some(total([s[1]?.won, s[3]?.won]), 'win')]; },
  sudoku() { const g = read('sudoku.game'), s = read('sudoku.stats') || {}; return [g && !g.won && g.v?.some((d, i) => d && !g.puzzle[i]), some(total([1, 2, 3, 4].map((l) => s[l]?.won)), 'puzzle') && some(total([1, 2, 3, 4].map((l) => s[l]?.won)), 'puzzle') + ' solved']; },
  2048() { const g = read('g2048.save.v1'), b = Number(read('g2048.best.v1')) || 0; return [g && !g.over && g.score > 0, b && `Best ${num(b)}`]; },
  '8ball'() { const g = read('break8.save'), s = read('break8.stats') || {}; return [g && g.v === 2 && g.winner === null, some(total(['easy', 'medium', 'hard'].map((l) => s[l]?.[0])), 'win')]; },
  chess() { const g = read('chess.game'), s = read('chess.stats') || {}; return [g?.moves?.length > 0, some(total([s.before?.[0], ...Object.values(s.ai || {}).map((r) => r?.[0])]), 'win')]; },
  cascade() { const g = read('cascade.save'), b = read('cascade.bests') || {}; const top = Math.max(b.marathon || 0, Number(read('cascade.best.v1')) || 0); return [!!g && !g.over, top && `Best ${num(top)}`]; },
  pinball() { const s = read('pinball.scores') || []; return [false, s[0]?.score > 0 && `Best ${num(s[0].score)}`]; },
  crumple() { const s = read('crumple.stats') || {}, b = most(s.best); return [false, b && `Best streak ${num(b)}`]; },
};

export function status(id) {
  let waiting = false, best = '';
  try { if (Object.hasOwn(GAMES, id)) [waiting, best] = GAMES[id](); } catch { /* a save from the future: say nothing */ }
  return { waiting: !!waiting, best: best || '' };
}
