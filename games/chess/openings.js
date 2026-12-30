/* ===========================================================
   CHESS — opening names, and the moves the computer knows by heart.
   Longer lines carry their own names; shorter ones name the start.
   =========================================================== */

(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./engine.js'));
  else root.Openings = make(root.Engine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';

  const LINES = `
King's Pawn: e4
King's Pawn Game: e4 e5
King's Knight Opening: e4 e5 Nf3
Italian Game: e4 e5 Nf3 Nc6 Bc4
Giuoco Piano: e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O
Evans Gambit: e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4
Two Knights Defence: e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O
Two Knights, Knight Attack: e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6
Ruy Lopez: e4 e5 Nf3 Nc6 Bb5
Ruy Lopez, Closed: e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3
Ruy Lopez, Exchange: e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6 d4
Ruy Lopez, Berlin: e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5
Scotch Game: e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5
Four Knights Game: e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O d3 d6
Petrov Defence: e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Nc6 O-O Be7
Philidor Defence: e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7
Vienna Game: e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7
King's Gambit: e4 e5 f4
King's Gambit Accepted: e4 e5 f4 exf4 Nf3 d6 d4 g5 h4 g4
King's Gambit Declined: e4 e5 f4 Bc5 Nf3 d6 c3 Nf6
Bishop's Opening: e4 e5 Bc4 Nf6 d3 c6 Nf3 d5
Danish Gambit: e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2 d5
Sicilian Defence: e4 c5
Sicilian, Najdorf: e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6
Sicilian, Dragon: e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6
Sicilian, Scheveningen: e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 e6 Be2 Be7 O-O O-O
Sicilian, Sveshnikov: e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6 Bg5 a6 Na3 b5
Sicilian, Taimanov: e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7 Be3 a6
Sicilian, Closed: e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6
Sicilian, Alapin: e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6
French Defence: e4 e6
French, Winawer: e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7
French, Classical: e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7
French, Advance: e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6
French, Tarrasch: e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5 c3 Nc6
French, Exchange: e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6
Caro-Kann Defence: e4 c6
Caro-Kann, Classical: e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6
Caro-Kann, Advance: e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 Nd7
Caro-Kann, Exchange: e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6
Scandinavian Defence: e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6
Pirc Defence: e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O
Modern Defence: e4 g6 d4 Bg7 Nc3 d6
Alekhine Defence: e4 Nf6 e5 Nd5 d4 d6 Nf3 Bg4
Queen's Pawn: d4
Queen's Pawn Game: d4 d5
Queen's Gambit: d4 d5 c4
Queen's Gambit Accepted: d4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6
Queen's Gambit Declined: d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6
Queen's Gambit, Exchange: d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 c6 e3 Be7
Slav Defence: d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6
Semi-Slav Defence: d4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3 dxc4 Bxc4 b5
London System: d4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6
London System: d4 Nf6 Bf4 e6 e3 c5 Nf3
Catalan Opening: d4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4
Indian Defence: d4 Nf6
King's Indian Defence: d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6
Grünfeld Defence: d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Nf3 c5
Nimzo-Indian Defence: d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O
Queen's Indian Defence: d4 Nf6 c4 e6 Nf3 b6 g3 Ba6 b3 Bb4+ Bd2 Be7
Bogo-Indian Defence: d4 Nf6 c4 e6 Nf3 Bb4+ Bd2 Qe7
Benoni Defence: d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6
Benko Gambit: d4 Nf6 c4 c5 d5 b5 cxb5 a6
Budapest Gambit: d4 Nf6 c4 e5 dxe5 Ng4
Trompowsky Attack: d4 Nf6 Bg5 e6 e4 h6
Dutch Defence: d4 f5 g3 Nf6 Bg2 e6 Nf3 Be7
English Opening: c4
English, Symmetrical: c4 c5 Nf3 Nf6 Nc3 Nc6
English, Reversed Sicilian: c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5
Réti Opening: Nf3
Réti Opening: Nf3 d5 c4 e6 g3 Nf6 Bg2 Be7
King's Indian Attack: Nf3 d5 g3 Nf6 Bg2 c6 O-O
Bird's Opening: f4 d5 Nf3 Nf6
Larsen's Opening: b3 e5 Bb2 Nc6`.trim().split('\n').map((l) => { const i = l.indexOf(': '); return { name: l.slice(0, i), text: l.slice(i + 2).split(' ') }; });

  let ready = false;
  function learn() {
    if (ready) return;
    ready = true;
    for (const l of LINES) {
      const p = E.parse(E.START);
      l.moves = l.text.map((t) => { const m = E.read(p, t); if (!m) throw new Error(l.name + ' ' + t); E.make(p, m); return E.uci(m); });
      l.key = l.moves.join(' ');
    }
  }

  /** What the game so far is called: the longest named line it has gone through. */
  function called(moves) {
    learn();
    const key = moves.join(' ') + ' ';
    let best = null;
    for (const l of LINES) if (key.startsWith(l.key + ' ') && (!best || l.key.length > best.key.length)) best = l;
    // A game that has gone far enough down one line to be that line and no other keeps its name.
    for (let k = moves.length; k > 4; k--) {
      const part = moves.slice(0, k).join(' ') + ' ', on = LINES.filter((l) => (l.key + ' ').startsWith(part));
      if (on.length) { if (on.every((l) => l.name === on[0].name)) return on[0].name; break; }
    }
    return best ? best.name : '';
  }

  /** A known reply, or ''. */
  function next(moves) {
    learn();
    const key = moves.length ? moves.join(' ') + ' ' : '', fit = LINES.filter((l) => l.moves.length > moves.length && l.key.startsWith(key));
    return fit.length ? fit[Math.random() * fit.length | 0].moves[moves.length] : '';
  }

  /** Everything the page asks of the computer: a move to play, a hint, or a verdict on a position. */
  function answer({ kind, fen, moves, level, ms }) {
    const p = E.parse(fen || E.START);
    for (const u of moves) E.make(p, E.find(p, u));
    if (kind === 'play') {
      // Beginners don't know openings; the rest know more of them the stronger they are.
      if (!fen && level > 2 && moves.length < level * 3) { const u = next(moves); if (u) return { move: u, known: true }; }
      return { move: E.uci(E.choose(p, level, ms)) };
    }
    const end = E.status(p);
    if (end) return { move: '', score: end.win < 0 ? 0 : -E.MATE, end: true };
    const r = E.search(p, { ms });
    return { move: E.uci(r.move), san: E.san(p, r.move), score: r.score, depth: r.depth };
  }

  return { LINES, called, next, learn, answer };
});
