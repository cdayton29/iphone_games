/* ===========================================================
   SUDOKU — board, touch and everything around the logic.
   engine.js makes the puzzles and explains the steps.

   Every change goes through commit(), which remembers what each
   touched cell held before. Undo is unlimited and is saved.
   =========================================================== */

(function () {
  'use strict';

  const E = window.Engine;
  const { ROW, COL, BIT, COUNT, UNITS, PEERS, LEVELS } = E;
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const embedded = window.parent !== window;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const CELLS = Array.from({ length: 81 }, (_, i) => i);
  const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const ABOUT = {
    1: 'Plenty of clues, no notes needed',
    2: 'Fewer clues, one number at a time',
    3: 'Needs notes: pairs and pointing',
    4: 'Needs wings, skyscrapers and the like',
  };

  /* ----------------------------------------------------------
     1. Storage
     ---------------------------------------------------------- */

  const KEYS = { game: 'sudoku.game', opts: 'sudoku.options', stats: 'sudoku.stats' };
  function read(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }
  function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full or blocked: play on */ } }

  const opts = Object.assign({ flag: true, tidy: true, cross: true, clock: true, sound: true }, read(KEYS.opts));

  const blank = () => ({ won: 0, best: 0, total: 0 });
  const newStats = () => ({ 1: blank(), 2: blank(), 3: blank(), 4: blank(), clean: 0, daily: { last: '', streak: 0, best: 0, won: 0 } });
  let stats = Object.assign(newStats(), read(KEYS.stats));

  /* ----------------------------------------------------------
     2. The puzzle in play
     ---------------------------------------------------------- */

  // { puzzle, solution, level, v, n, full, past, time, hints, slips, daily, won, replay }
  //   v  numbers on the board      n     notes, a bitmask per cell
  //   full  every empty cell's notes are complete, so hints may rely on them
  let game = null;

  let picked = new Set();   // selected cells
  let cursor = -1;          // the last one touched, for the keyboard
  let armed = 0;            // a number locked in, waiting for cells
  let noting = false;
  let tip = null;           // the hint on show: { step, c, open }

  const save = () => write(KEYS.game, game);

  function load() {
    const g = read(KEYS.game);
    try {
      if (g.v.length !== 81 || g.n.length !== 81 || g.solution.length !== 81 || !LEVELS[g.level] || !Array.isArray(g.past)) return false;
      if (g.puzzle.some((d, i) => d && (d !== g.solution[i] || g.v[i] !== d))) return false;
      game = g;
      return true;
    } catch { return false; }
  }

  function begin(next) {
    game = Object.assign({
      v: next.puzzle.slice(), n: new Array(81).fill(0), full: false, past: [],
      time: 0, hints: 0, slips: 0, daily: '', won: false, replay: false,
    }, next);
    picked = new Set();
    cursor = -1;
    armed = 0;
    noting = false;
    closeTip();
    hideToast();
    save();
    draw();
    if (!calm.matches) {
      CELLS.forEach((i) => cells[i].num.animate(
        [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }],
        { duration: 240, delay: (ROW(i) + COL(i)) * 22, easing: 'ease-out', fill: 'backwards' }
      ));
    }
  }

  const freshSeed = () => Array.from(crypto.getRandomValues(new Uint32Array(3))).join('-');

  function startLevel(level) {
    const { puzzle, solution } = E.generate(freshSeed(), level);
    begin({ puzzle, solution, level });
  }

  const dayOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = () => dayOf(new Date());
  const dayBefore = (day) => { const d = new Date(day + 'T12:00'); d.setDate(d.getDate() - 1); return dayOf(d); };
  const dailyLevel = (day) => [3, 1, 2, 2, 3, 3, 4][new Date(day + 'T12:00').getDay()];   // gentle Monday, severe Saturday
  const dailyStreak = () => ([today(), dayBefore(today())].includes(stats.daily.last) ? stats.daily.streak : 0);

  function startDaily() {
    const daily = today();
    const level = dailyLevel(daily);
    const { puzzle, solution } = E.generate('daily-' + daily, level);
    begin({ puzzle, solution, level, daily, replay: stats.daily.last === daily });
  }

  function restart() {
    const { puzzle, solution, level, daily, replay, won } = game;
    begin({ puzzle, solution, level, daily, replay: replay || won });
  }

  /* ---------- changing the board ---------- */

  /** edits: cell → [number, notes] */
  function commit(edits, full = game.full) {
    const was = [];
    for (const [i, [v, n]] of edits) {
      if (game.v[i] === v && game.n[i] === n) continue;
      was.push([i, game.v[i], game.n[i]]);
      game.v[i] = v;
      game.n[i] = n;
    }
    if (!was.length && full === game.full) return false;
    game.past.push({ was, full: game.full });
    game.full = full;
    save();
    draw();
    return true;
  }

  function undo() {
    if (game.won || !game.past.length) return;
    closeTip();
    const { was, full } = game.past.pop();
    for (const [i, v, n] of was) { game.v[i] = v; game.n[i] = n; }
    game.full = full;
    if (was.length && was.length < 30) select([was[0][0]]);
    sound.tick();
    save();
    draw();
  }

  const fixed = (i) => game.puzzle[i] !== 0;

  /** Edits for writing d (or 0) into cell i, with the notes around it kept true. */
  function writing(i, d) {
    const old = game.v[i];
    const edits = new Map([[i, [d, 0]]]);
    const after = game.v.slice();
    after[i] = d;
    if (game.full) {
      const c = E.candidates(after);
      if (!d) edits.set(i, [0, c[i]]);
      // Taking a number back makes it possible again nearby.
      if (old) for (const p of PEERS[i]) if (!game.v[p] && c[p] & BIT(old)) edits.set(p, [0, game.n[p] | BIT(old)]);
    }
    if (d && opts.tidy) {
      for (const p of PEERS[i]) {
        const n = edits.has(p) ? edits.get(p)[1] : game.n[p];
        if (n & BIT(d)) edits.set(p, [0, n & ~BIT(d)]);
      }
    }
    return edits;
  }

  function put(i, d) {
    if (fixed(i)) { refuse(i); return; }
    if (game.v[i] === d) { commit(writing(i, 0)); sound.tick(); return; }
    const right = d === game.solution[i];
    if (!right) game.slips++;
    commit(writing(i, d));
    pop(i);
    if (!right && opts.flag) sound.no();
    else sound.put(d);
    if (game.v.every((v, k) => v === game.solution[k])) { win(i); return; }
    if (right || !opts.flag) celebrate(i, d);
    if (game.v.every(Boolean)) toast('The board is full, but something isn’t right. Hint can find it.', 5000);
  }

  function note(list, d) {
    const open = list.filter((i) => !game.v[i]);
    if (!open.length) { list.forEach(refuse); return; }
    const every = open.every((i) => game.n[i] & BIT(d));
    commit(new Map(open.map((i) => [i, [0, every ? game.n[i] & ~BIT(d) : game.n[i] | BIT(d)]])));
    sound.tick();
  }

  function press(d) {
    if (game.won) return;
    closeTip();
    if (!picked.size) { armed = armed === d ? 0 : d; sound.tick(); draw(); return; }
    if (noting || picked.size > 1) note([...picked], d);
    else put([...picked][0], d);
  }

  function erase() {
    if (game.won) return;
    closeTip();
    const list = [...picked].filter((i) => !fixed(i) && (game.v[i] || game.n[i]));
    if (!list.length) { if (!picked.size) toast('Select a cell to erase.', 1800); return; }
    if (list.length === 1 && game.v[list[0]]) commit(writing(list[0], 0));
    else {
      // Clearing notes by hand means they are no longer a complete record.
      const edits = new Map(list.map((i) => [i, [0, 0]]));
      commit(edits, false);
    }
    sound.tick();
  }

  function fillNotes() {
    if (game.won) return;
    closeTip();
    if (game.full) { toast('Every empty cell already has its notes.', 2000); return; }
    commit(filled(), true);
    sound.tick();
  }
  function filled() {
    const c = E.candidates(game.v);
    return new Map(CELLS.filter((i) => !game.v[i]).map((i) => [i, [0, c[i]]]));
  }

  /* ----------------------------------------------------------
     3. Drawing
     ---------------------------------------------------------- */

  const cells = [];
  const keys = [];

  function build() {
    const boxes = Array.from({ length: 9 }, () => {
      const box = document.createElement('div');
      box.className = 'box';
      box.setAttribute('role', 'presentation');
      $('board').append(box);
      return box;
    });
    for (const i of CELLS) {
      const el = document.createElement('div');
      el.className = 'cell';
      el.dataset.i = i;
      el.setAttribute('role', 'gridcell');
      el.tabIndex = i ? -1 : 0;
      el.innerHTML = '<b></b><i aria-hidden="true">' + '<span></span>'.repeat(9) + '</i>';
      boxes[E.BOX(i)].append(el);
      cells.push({ el, num: el.firstChild, notes: el.lastChild, marks: [...el.lastChild.children] });
    }
    for (const d of DIGITS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = `${d}<small></small>`;
      b.addEventListener('click', () => press(d));
      $('keys').append(b);
      keys.push(b);
    }
    const e = document.createElement('button');
    e.type = 'button';
    e.className = 'erase';
    e.setAttribute('aria-label', 'Erase');
    e.innerHTML = '<svg viewBox="0 0 24 24"><path d="M9 5h11.500v14H9l-6-7zM11.500 9.500l5 5M16.500 9.500l-5 5"/></svg>';
    e.addEventListener('click', erase);
    $('keys').append(e);
  }

  function measure() {
    const s = $('stage');
    const cs = getComputedStyle(s);
    const wide = matchMedia('(orientation: landscape) and (max-height: 560px)').matches;
    // Sideways, the board's column is as wide as the board, so height decides.
    const w = wide ? Infinity : s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 12;
    const h = s.clientHeight - 8;
    root.style.setProperty('--cell', Math.max(24, Math.min(74, Math.floor((Math.min(w, h) - 14) / 9))) + 'px');
  }

  const clock = (sec) => (sec < 3600 ? '' : Math.floor(sec / 3600) + ':')
    + `${sec < 3600 ? Math.floor(sec / 60) : String(Math.floor(sec / 60) % 60).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  function draw() {
    const { v, n } = game;
    const one = picked.size === 1 ? [...picked][0] : -1;
    const like = tip ? 0 : armed || (one >= 0 ? v[one] : 0);
    const near = !tip && opts.cross && one >= 0 ? new Set(PEERS[one]) : null;

    const area = new Set();
    const key = new Set();
    const goal = new Set();
    const gone = new Map();
    if (tip) {
      tip.step.area.forEach((u) => UNITS[u].forEach((i) => area.add(i)));
      if (tip.open) {
        tip.step.key.forEach((i) => key.add(i));
        if (tip.step.place) goal.add(tip.step.place[0]);
        (tip.step.drop || []).forEach(([i, m]) => gone.set(i, m));
      }
    }

    for (const i of CELLS) {
      const { el, num, marks } = cells[i];
      const clash = v[i] && PEERS[i].some((p) => v[p] === v[i]);
      const bad = !fixed(i) && v[i] && (clash || (opts.flag && v[i] !== game.solution[i]));
      const cls = ['cell'];
      if (fixed(i)) cls.push('given');
      if (near && near.has(i)) cls.push('cross');
      if (like && v[i] === like && !picked.has(i)) cls.push('twin');
      if (bad) cls.push('bad');
      if (!tip && picked.has(i)) cls.push('sel');
      if (area.has(i)) cls.push('area');
      if (key.has(i)) cls.push('key');
      if (goal.has(i)) cls.push('goal');
      el.className = cls.join(' ');

      const shown = goal.has(i) ? tip.step.place[1] : v[i];
      num.textContent = shown || '';
      // While a hint explains itself, its cells show their notes even if the player has none.
      const lend = tip && tip.open && tip.step.drop && !v[i] && (key.has(i) || gone.has(i));
      const m = v[i] || goal.has(i) ? 0 : lend ? tip.c[i] : n[i];
      for (const d of DIGITS) {
        const on = m & BIT(d);
        const s = marks[d - 1];
        s.textContent = on ? d : '';
        s.className = !on ? ''
          : gone.has(i) && gone.get(i) & BIT(d) ? 'gone'
            : lend && tip.step.mask & BIT(d) ? 'held'
              : like === d ? 'like' : '';
      }
      const state = v[i] ? `${v[i]}${fixed(i) ? ', given' : ''}${bad ? ', wrong' : ''}`
        : n[i] ? 'notes ' + E.digits(n[i]).join(' ') : 'empty';
      el.setAttribute('aria-label', `Row ${ROW(i) + 1}, column ${COL(i) + 1}, ${state}`);
      el.setAttribute('aria-selected', picked.has(i));
    }

    for (const d of DIGITS) {
      const left = 9 - v.filter((x) => x === d).length;
      const b = keys[d - 1];
      b.lastChild.textContent = left > 0 ? left : '';
      b.classList.toggle('done', left <= 0);
      b.classList.toggle('armed', armed === d);
      b.setAttribute('aria-label', `${d}, ${Math.max(0, left)} left`);
    }

    $('r-level').textContent = (game.daily ? 'Daily · ' : '') + LEVELS[game.level].name;
    $('r-time').textContent = clock(game.time);
    $('b-undo').disabled = game.won || !game.past.length;
    $('b-hint').disabled = $('b-fill').disabled = $('b-notes').disabled = $('keys').lastChild.disabled = game.won;
    $('b-notes').setAttribute('aria-pressed', noting);
  }

  /* ---------- small motions ---------- */

  function pop(i) {
    if (calm.matches) return;
    cells[i].num.animate([{ transform: 'scale(.55)' }, { transform: 'scale(1.12)', offset: 0.6 }, { transform: 'none' }], { duration: 190, easing: 'ease-out' });
  }
  function refuse(i) {
    sound.no();
    if (calm.matches) return;
    cells[i].num.animate([0, -4, 4, -2, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 220 });
  }
  /** A ripple of colour outward from one cell. */
  function ripple(list, from, pace) {
    if (calm.matches) return;
    const glow = getComputedStyle(root).getPropertyValue('--sel').trim();
    for (const i of list) {
      const far = Math.hypot(ROW(i) - ROW(from), COL(i) - COL(from));
      cells[i].el.animate([{ backgroundColor: glow, offset: 0.35 }], { duration: 480, delay: far * pace, easing: 'ease-out' });
      cells[i].num.animate([{ transform: 'scale(1.18)', offset: 0.35 }], { duration: 480, delay: far * pace, easing: 'ease-out' });
    }
  }
  /** Mark a finished row, column, box or number. */
  function celebrate(i, d) {
    const whole = [ROW(i), 9 + COL(i), 18 + E.BOX(i)].filter((u) => UNITS[u].every((k) => game.v[k] === game.solution[k]));
    const list = new Set(whole.flatMap((u) => UNITS[u]));
    if (CELLS.every((k) => (game.v[k] === d) === (game.solution[k] === d))) {
      CELLS.filter((k) => game.v[k] === d).forEach((k) => list.add(k));
      if (armed === d) { armed = 0; draw(); }
    }
    if (!list.size) return;
    ripple([...list], i, 45);
    sound.line();
  }

  let toastTimer = 0;
  function toast(text, ms) {
    clearTimeout(toastTimer);
    $('toast').textContent = text;
    $('toast').classList.add('show');
    toastTimer = setTimeout(hideToast, ms);
  }
  function hideToast() { clearTimeout(toastTimer); $('toast').classList.remove('show'); }

  /* ----------------------------------------------------------
     4. Sound — synthesised, so there are no files to cache
     ---------------------------------------------------------- */

  let audio = null;
  function wakeAudio() {
    if (!opts.sound) return;
    if (!audio) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      // Mix with whatever the player is listening to, and obey the mute switch.
      try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* older iOS */ }
      audio = new Ctx();
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
  }
  function tone(freq, delay, len, vol, type = 'triangle') {
    if (!audio || !opts.sound || audio.state !== 'running') return;
    const t = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + len);
    osc.connect(amp).connect(audio.destination);
    osc.start(t);
    osc.stop(t + len + 0.05);
  }
  const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19];
  const pitch = (n) => 330 * 2 ** (n / 12);
  const sound = {
    tick: () => tone(900, 0, 0.04, 0.05, 'sine'),
    put: (d) => tone(pitch(SCALE[d - 1]), 0, 0.22, 0.1),
    no: () => tone(150, 0, 0.16, 0.14),
    line: () => [7, 12, 16].forEach((n, k) => tone(pitch(n), 0.08 + k * 0.07, 0.3, 0.08)),
    win: () => [0, 4, 7, 12, 16, 19, 24].forEach((n, k) => tone(pitch(n), k * 0.09, 0.4, 0.11)),
  };

  /* ----------------------------------------------------------
     5. Hints: a nudge first, then the reasoning, then the move
     ---------------------------------------------------------- */

  function hint() {
    if (game.won) return;
    hideToast();
    const { v, n, solution } = game;

    const wrong = CELLS.filter((i) => v[i] && v[i] !== solution[i]);
    if (wrong.length) {
      showTip({
        name: wrong.length === 1 ? 'One number is wrong' : `${wrong.length} numbers are wrong`,
        area: [], key: wrong, why: 'Clear what’s marked before going on, or the rest won’t work out.',
        go: 'Clear', act: () => {
          const edits = new Map();
          // One at a time, so the notes around each come back correctly.
          for (const i of wrong) for (const [k, e] of writing(i, 0)) if (!edits.has(k) || k === i) edits.set(k, e);
          commit(edits, false);
        },
      }, null, true);
      return;
    }

    if (game.full) {
      const short = CELLS.filter((i) => !v[i] && !(n[i] & BIT(solution[i])));
      if (short.length) {
        showTip({
          name: 'A note is missing', area: [], key: short,
          why: `The notes in ${short.length === 1 ? 'this cell' : 'these cells'} leave out the number that belongs there.`,
          go: 'Put it back', act: () => commit(new Map(short.map((i) => [i, [0, n[i] | BIT(solution[i])]]))),
        }, null, true);
        return;
      }
    }

    const c = E.candidates(v);
    if (game.full) for (const i of CELLS) c[i] &= n[i];
    let step = E.step(v, c);
    if (!step) {   // every puzzle yields to the engine, so this is only a safety net
      const i = CELLS.find((k) => !v[k]);
      step = { name: 'This one', place: [i, solution[i]], key: [], area: [], mask: 0, look: 'Here is a number.', why: `${solution[i]} goes here.` };
    }
    showTip({
      ...step,
      go: step.place ? `Place the ${step.place[1]}` : 'Cross out',
      act: () => {
        if (step.place) {
          const [i, d] = step.place;
          select([i]);
          commit(writing(i, d));
          pop(i);
          sound.put(d);
          if (game.v.every((x, k) => x === solution[k])) win(i);
          else celebrate(i, d);
          return;
        }
        // Crossing out needs notes to cross out of, so write them all in first.
        const edits = game.full ? new Map() : filled();
        for (const [i, m] of step.drop) edits.set(i, [0, (edits.has(i) ? edits.get(i)[1] : n[i]) & ~m]);
        commit(edits, true);
        sound.tick();
      },
    }, c, false);
  }

  function showTip(step, c, open) {
    tip = { step, c, open };
    armed = 0;
    if (!open) game.hints++;
    $('c-title').textContent = step.name;
    $('c-text').textContent = open ? step.why : step.look;
    $('c-go').textContent = open ? step.go : 'Show me';
    $('coach').hidden = false;
    save();
    draw();
  }

  function closeTip() {
    if (!tip) return;
    tip = null;
    $('coach').hidden = true;
    if (game) draw();
  }

  $('c-close').addEventListener('click', closeTip);
  $('c-go').addEventListener('click', () => {
    if (!tip) return;
    if (tip.open) {
      const { act } = tip.step;
      closeTip();
      act();
      return;
    }
    tip.open = true;
    $('c-text').textContent = tip.step.why;
    $('c-go').textContent = tip.step.go;
    draw();
  });

  /* ----------------------------------------------------------
     6. Touch and keys
     ---------------------------------------------------------- */

  function select(list) {
    picked = new Set(list);
    cursor = list.length ? list[list.length - 1] : -1;
  }

  let stroke = null;   // { id, start, was, moved }
  const cellAt = (x, y) => {
    const el = document.elementFromPoint(x, y);
    const hit = el && el.closest('.cell');
    return hit ? +hit.dataset.i : -1;
  };

  $('board').addEventListener('pointerdown', (e) => {
    if (stroke || game.won || e.button > 0) return;
    const i = cellAt(e.clientX, e.clientY);
    if (i < 0) return;
    e.preventDefault();
    const hadTip = !!tip;
    closeTip();
    if (armed) {
      // A locked number goes straight in; tapping a filled cell unlocks it instead.
      if (!game.v[i] || game.v[i] === armed) {
        if (fixed(i)) return;
        if (noting) note([i], armed); else put(i, armed);
        return;
      }
      armed = 0;
    }
    stroke = { id: e.pointerId, start: i, was: !hadTip && picked.size === 1 && picked.has(i), moved: false };
    $('board').setPointerCapture(e.pointerId);
    select([i]);
    draw();
  });

  $('board').addEventListener('pointermove', (e) => {
    if (!stroke || e.pointerId !== stroke.id) return;
    const i = cellAt(e.clientX, e.clientY);
    if (i < 0 || picked.has(i)) return;
    stroke.moved = true;
    picked.add(i);
    cursor = i;
    draw();
  });

  function lift(e) {
    if (!stroke || e.pointerId !== stroke.id) return;
    const { was, moved } = stroke;
    stroke = null;
    if (was && !moved) { select([]); draw(); }   // tapping the selected cell lets it go
  }
  $('board').addEventListener('pointerup', lift);
  $('board').addEventListener('pointercancel', lift);

  // iOS only lets sound start from a finished tap.
  document.addEventListener('pointerup', wakeAudio);

  document.addEventListener('keydown', (e) => {
    if (document.querySelector('dialog[open]') || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey && k !== 'z') return;
    const move = { arrowleft: -1, arrowright: 1, arrowup: -9, arrowdown: 9 }[k];
    if (move && !game.won) {
      e.preventDefault();
      closeTip();
      const from = cursor < 0 ? 40 : cursor;
      const row = ROW(from);
      const to = cursor < 0 ? 40
        : Math.abs(move) === 1 ? row * 9 + ((COL(from) + move + 9) % 9) : (from + move + 81) % 81;
      if (e.shiftKey) { picked.add(to); cursor = to; } else select([to]);
      cells[to].el.focus({ preventScroll: true });
      draw();
    } else if (k >= '1' && k <= '9') press(+k);
    else if (k === 'backspace' || k === 'delete' || k === '0') erase();
    else if (k === 'n') toggleNotes();
    else if (k === 'z' || k === 'u') undo();
    else if (k === 'h') hint();
    else if (k === 'escape') { closeTip(); armed = 0; select([]); draw(); }
  });
  $('board').addEventListener('focusin', (e) => {
    const hit = e.target.closest('.cell');
    if (!hit) return;
    cells.forEach((c) => { c.el.tabIndex = -1; });
    hit.tabIndex = 0;
    if (cursor < 0 && !stroke && hit.matches(':focus-visible')) { select([+hit.dataset.i]); draw(); }
  });

  function toggleNotes() {
    if (game.won) return;
    closeTip();
    noting = !noting;
    sound.tick();
    draw();
  }

  $('b-undo').addEventListener('click', undo);
  $('b-notes').addEventListener('click', toggleNotes);
  $('b-fill').addEventListener('click', fillNotes);
  $('b-hint').addEventListener('click', hint);

  /* ----------------------------------------------------------
     7. Winning
     ---------------------------------------------------------- */

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  function win(from) {
    game.won = true;
    armed = 0;
    noting = false;
    select([]);
    const news = [];
    const clean = !game.hints && !game.slips;
    if (!game.replay) {
      const s = stats[game.level];
      if (!game.hints && (!s.best || game.time < s.best)) {
        if (s.best) news.push(`Your fastest ${LEVELS[game.level].name} yet.`);
        s.best = game.time;
      }
      s.won++;
      s.total += game.time;
      if (clean) { stats.clean++; news.push('No hints and no mistakes.'); }
      if (game.daily) {
        const d = stats.daily;
        d.streak = d.last === dayBefore(game.daily) ? d.streak + 1 : 1;
        d.last = game.daily;
        d.best = Math.max(d.best, d.streak);
        d.won++;
        news.push(`${plural(d.streak, 'day')} in a row.`);
      }
      write(KEYS.stats, stats);
    }
    save();
    draw();
    figures('w-figures', [['Level', LEVELS[game.level].name], ['Time', clock(game.time)], ['Hints', game.hints], ['Mistakes', game.slips]]);
    $('w-note').textContent = news.join(' ');
    $('w-note').hidden = !news.length;
    $('w-next').firstChild.textContent = `Another ${LEVELS[game.level].name}`;
    sound.win();
    ripple(CELLS, from, 70);
    const mine = game;
    setTimeout(() => { if (game === mine) open('d-win'); }, calm.matches ? 200 : 1300);
  }

  /* ----------------------------------------------------------
     8. Sheets
     ---------------------------------------------------------- */

  function open(id) {
    if (document.querySelector('dialog[open]')) return;
    $(id).showModal();
  }
  document.querySelectorAll('dialog').forEach((d) => {
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) { d.close(); return; }
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();   // a tap on the backdrop lands on the dialog itself
      if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) d.close();
    });
  });

  function figures(id, list) {
    $(id).textContent = '';
    for (const [name, value] of list) {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = name;
      dd.textContent = value;
      row.append(dt, dd);
      $(id).append(row);
    }
  }

  // New puzzle
  for (const level of [1, 2, 3, 4]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = `<span><b>${LEVELS[level].name}</b><small>${ABOUT[level]}</small></span><em></em>`;
    b.addEventListener('click', () => { $('d-new').close(); startLevel(level); });
    $('levels').append(b);
  }
  function openNew() {
    const day = today();
    const streak = dailyStreak();
    $('n-daily-note').textContent = stats.daily.last === day ? `Solved · ${plural(streak, 'day')} in a row`
      : LEVELS[dailyLevel(day)].name + (streak ? ` · ${plural(streak, 'day')} so far` : '');
    [...$('levels').children].forEach((b, k) => { b.lastChild.textContent = stats[k + 1].best ? `Best ${clock(stats[k + 1].best)}` : ''; });
    $('n-again').hidden = !game.past.length;
    open('d-new');
  }
  $('b-new').addEventListener('click', openNew);
  $('n-daily').addEventListener('click', () => { $('d-new').close(); startDaily(); });
  $('n-again').addEventListener('click', () => { $('d-new').close(); restart(); });
  $('w-next').addEventListener('click', () => { const { level } = game; $('d-win').close(); startLevel(level); });
  $('w-other').addEventListener('click', () => { $('d-win').close(); openNew(); });

  // Pause
  $('b-pause').addEventListener('click', () => {
    if (game.won) return;
    closeTip();
    const left = game.v.filter((x) => !x).length;
    $('p-note').textContent = `${LEVELS[game.level].name}, ${clock(game.time)} so far, ${plural(left, 'cell')} to go.`;
    root.dataset.paused = '';
    open('d-pause');
  });
  $('d-pause').addEventListener('close', () => { delete root.dataset.paused; });

  // Stats
  function showStats() {
    $('s-levels').textContent = '';
    for (const level of [1, 2, 3, 4]) {
      const s = stats[level];
      const row = $('s-levels').insertRow();
      const th = document.createElement('th');
      th.scope = 'row';
      th.textContent = LEVELS[level].name;
      row.append(th);
      for (const x of [s.won, s.best ? clock(s.best) : '–', s.won ? clock(Math.round(s.total / s.won)) : '–']) row.insertCell().textContent = x;
    }
    figures('s-more', [['Daily solved', stats.daily.won], ['Daily streak', dailyStreak()], ['Best streak', stats.daily.best], ['Without help', stats.clean]]);
  }
  const resetBtn = $('s-reset');
  const calmReset = () => { resetBtn.textContent = 'Reset stats'; delete resetBtn.dataset.sure; };
  $('b-stats').addEventListener('click', () => { calmReset(); showStats(); open('d-stats'); });
  resetBtn.addEventListener('click', () => {
    if (!resetBtn.dataset.sure) {
      resetBtn.dataset.sure = '1';
      resetBtn.textContent = 'Tap again to erase every stat';
      return;
    }
    stats = newStats();
    write(KEYS.stats, stats);
    calmReset();
    showStats();
  });

  // Options
  const applyOpts = () => root.toggleAttribute('data-noclock', !opts.clock);
  $('b-opts').addEventListener('click', () => {
    document.querySelectorAll('[data-opt]').forEach((el) => { el.checked = opts[el.dataset.opt]; });
    open('d-opts');
  });
  document.querySelectorAll('[data-opt]').forEach((el) => el.addEventListener('change', () => {
    opts[el.dataset.opt] = el.checked;
    write(KEYS.opts, opts);
    applyOpts();
    draw();
  }));

  /* ----------------------------------------------------------
     9. Living inside the arcade, or on its own
     ---------------------------------------------------------- */

  const light = matchMedia('(prefers-color-scheme: light)');
  let told = new URLSearchParams(location.search).get('theme');
  function applyTheme() {
    root.dataset.theme = told || (light.matches ? 'light' : 'dark');
    document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--bg').trim();
  }
  light.addEventListener('change', applyTheme);
  addEventListener('message', (e) => {
    if (e.source === window.parent && e.data && e.data.type === 'theme') {
      told = e.data.theme === 'light' ? 'light' : 'dark';
      applyTheme();
    }
  });

  ['gesturestart', 'contextmenu', 'dblclick'].forEach((type) => {
    document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
  });
  document.addEventListener('touchmove', (e) => {
    if (!e.target.closest('dialog, #coach p')) e.preventDefault();
  }, { passive: false });

  // The clock runs from the first entry, and only while the board is in view.
  setInterval(() => {
    if (!game || game.won || !(game.past.length || game.time) || document.hidden || document.querySelector('dialog[open]')) return;
    game.time++;
    $('r-time').textContent = clock(game.time);
    if (game.time % 5 === 0) save();
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.hidden && game) save(); });
  addEventListener('pagehide', () => { if (game) save(); });
  new ResizeObserver(measure).observe($('stage'));

  // On its own home-screen icon the game caches itself. Inside the arcade, the
  // arcade's worker already does.
  if (!embedded && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  /* ----------------------------------------------------------
     10. Start
     ---------------------------------------------------------- */

  applyTheme();
  applyOpts();
  build();
  measure();
  if (load()) draw(); else startLevel(1);
  window.__booted = true;
})();
