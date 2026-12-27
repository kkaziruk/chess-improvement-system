// Rescue: positions that were winning and got away. Take over and finish them against Stockfish.
let LOST = [];
{
  const eng = new Engine(),
    DAY = 864e5,
    KIND = { piece: 'Extra piece', ending: 'Ending', pawns: 'Extra pawns', attack: 'Activity' };
  let P = null,
    c = null,
    S = 'idle',
    sel = null,
    last = null,
    left = 0,
    tick = 0,
    t0 = 0,
    n = 0,
    cp = 0,
    best = null,
    worst = null,
    calm = 0,
    run = 0,
    arrows = [],
    end = null,
    view = null;
  const T = (id) => TRIED[id] || {},
    key = (x) => ({
      id: x[0],
      ply: x[1],
      k: x[2],
      fen: x[3],
      w0: x[4],
      w1: x[5],
      cp: x[6],
      g: BY[x[0]],
    });
  const secs = (l) => [180, 90, 45, 30][Math.min(3, l)],
    mmss = (s) =>
      s < 10 && s > 0 ? s.toFixed(1) : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function next() {
    const now = Date.now(),
      L = LOST.map(key),
      d = L.filter((p) => T(p.id).due && T(p.id).due <= now).sort((a, b) => T(a.id).due - T(b.id).due);
    if (d[0]) return d[0];
    const k = P?.k,
      f = L.filter((p) => !T(p.id).tries);
    return (
      f.find((p) => p.k === k) ||
      f[0] ||
      L.filter((p) => !T(p.id).wins)[0] ||
      L.sort((a, b) => (T(a.id).due || 0) - (T(b.id).due || 0))[0]
    );
  }
  function arr(fen) {
    const b = new Int8Array(64);
    let r = 7,
      f = 0;
    for (const x of fen.split(' ')[0]) {
      if (x === '/') {
        r--;
        f = 0;
      } else if (+x) f += +x;
      else {
        const i = 'pnbrqk'.indexOf(x.toLowerCase());
        b[r * 8 + f++] = i + 1 + (x === x.toLowerCase() ? 6 : 0);
      }
    }
    return b;
  }
  function put1(p) {
    P = p;
    c = new Chess(p.fen);
    S = 'idle';
    sel = null;
    last = null;
    arrows = [];
    end = null;
    cp = p.cp;
    left = secs(T(p.id).lvl || 0);
    draw();
  }
  const grip = () => {
    const w = Math.round(winp(cp)),
      G = $('ag-grip'),
      x = Math.max(0, Math.min(100, (w - 50) * 2.1));
    G.querySelector('i').style.width = x + '%';
    G.classList.toggle('weak', x < 35);
    G.setAttribute('aria-valuenow', Math.round(x));
  };
  const clock = () => {
    const s = S === 'mine' ? left - (performance.now() - t0) / 1000 : left;
    $('ag-clock').textContent = mmss(Math.max(0, s));
    $('ag-clock').classList.toggle('low', s < 15 && S !== 'idle');
    if (S === 'mine' && s <= 0) {
      left = 0;
      finish('flag');
    }
  };
  function draw() {
    const flip = P.ply % 2 === 0,
      mv = S === 'mine' ? c.moves({ verbose: true }) : [];
    board($('ag-board'), view ? arr(view.fen) : arr(c.fen()), {
      flip,
      last: view ? null : last,
      sel,
      dots: sel != null ? new Set(mv.filter((m) => m.from === sqn(sel)).map((m) => sqi(m.to))) : null,
      arrows: view ? view.arrows : arrows,
    });
    $('ag-turn').textContent =
      S === 'mine'
        ? 'Your move'
        : S === 'theirs'
          ? 'Stockfish is thinking'
          : S === 'load'
            ? 'Waking Stockfish up'
            : S === 'done'
              ? 'Finished'
              : `You are ${flip ? 'Black' : 'White'}`;
    $('ag-turn').classList.toggle('mine', S === 'mine');
    clock();
    grip();
    panel();
  }
  // What happened in the real game. It never names the move that would have won.
  const who = (p) => p.g.by(p.ply - 1);
  function facts() {
    const g = P.g,
      i = P.ply - 1,
      k = Math.ceil((g.n - P.ply) / 2);
    return [
      `${who(P)} was ${i % 2 ? 'Black' : 'White'}, with winning chances of ${P.w0}%.`,
      `Then came ${numbered(i, g.san[i])}, and they fell to ${P.w1}%.`,
      `${g.res === 1 ? 'The game was drawn' : `${g.wins} won`}${k > 1 ? ` ${k} moves later` : ' soon after'}.`,
    ].join(' ');
  }
  const versus = () => P.g.title,
    where = () => P.g.where;
  let shown = '';
  function panel() {
    const id =
      S +
      P.id +
      (end?.t || '') +
      Object.values(TRIED)
        .map((v) => v.id + v.wins + v.tries)
        .join();
    if (id === shown) return;
    shown = id;
    const A = $('ag-side'),
      g = P.g;
    if (S === 'mine' || S === 'theirs' || S === 'load')
      return A.replaceChildren(
        el('h2', { textContent: versus() }),
        el('p', { className: 'sub', textContent: where() + '.' }),
        el('p', { textContent: facts() }),
        el(
          'div',
          { className: 'btns' },
          el('button', { textContent: 'Give up', onclick: () => finish('quit') }),
        ),
      );
    if (S === 'done') {
      const i = P.ply - 1;
      return A.replaceChildren(
        el('p', {
          className: 'big',
          textContent: end.won
            ? `Won in ${n} moves`
            : end.t === 'flag'
              ? 'Out of time'
              : end.t === 'quit'
                ? 'Stopped'
                : end.t === 'draw'
                  ? 'Drawn'
                  : worst
                    ? `Lost at ${worst.san}`
                    : 'The win is gone',
        }),
        el('p', { className: 'idea', textContent: end.say }),
        el('p', {
          className: 'sub',
          textContent: `In the real game ${who(P)} played ${numbered(i, g.san[i])} here. ${end.won ? `This comes back in ${end.days} days with ${mmss(secs(T(P.id).lvl || 0))} on the clock.` : 'This comes back in 2 days.'}`,
        }),
        el(
          'div',
          { className: 'btns' },
          ...(end.won
            ? [
                el('button', {
                  className: 'main',
                  textContent: 'Next one',
                  onclick() {
                    put1(next());
                    start();
                  },
                }),
              ]
            : [
                el('button', {
                  className: 'main',
                  textContent: 'Try again',
                  onclick() {
                    put1(P);
                    start();
                  },
                }),
                el('button', {
                  textContent: 'Next one',
                  onclick() {
                    put1(next());
                    start();
                  },
                }),
              ]),
          el('button', { textContent: 'The real game', onclick: () => openGame(P.id, P.ply) }),
          el('button', {
            textContent: 'Shelf',
            onclick() {
              put1(P);
            },
          }),
        ),
      );
    }
    const all = LOST.map(key),
      won = all.filter((p) => T(p.id).wins).length;
    A.replaceChildren(
      el('h2', { textContent: 'Rescue a won game' }),
      el('p', {
        textContent: `${MINE ? `${LOST.length} games of mine` : 'World Championship games'} where a winning position slipped. Take over and finish it against Stockfish.`,
      }),
      el(
        'div',
        { className: 'btns' },
        el('button', { className: 'main', textContent: 'Take over', onclick: start }),
      ),
      el(
        'p',
        { className: 'idea' },
        el('b', { textContent: `${MINE ? where() : `${versus()}, ${g.year}, game ${g.round}`}. ` }),
        facts(),
      ),
      el(
        'div',
        {},
        ...Object.entries(KIND)
          .filter(([k]) => all.some((p) => p.k === k))
          .map(([k, t]) =>
            el(
              'div',
              { className: 'shelf' },
              el('span', { textContent: t }),
              el(
                'div',
                {},
                ...all
                  .filter((p) => p.k === k)
                  .map((p, i) =>
                    el('button', {
                      className: T(p.id).wins ? 'won' : T(p.id).tries ? 'miss' : '',
                      'aria-label': `${t} ${i + 1}, ${MINE ? p.g.title : `${who(p)}, ${p.g.year}, game ${p.g.round}`}, ${T(p.id).wins ? 'won' : T(p.id).tries ? 'not won yet' : 'not tried'}`,
                      'aria-pressed': p.id === P.id,
                      textContent: MINE ? i + 1 : p.g.year,
                      title: p.g.pair,
                      onclick: () => put1(p),
                    }),
                  ),
              ),
            ),
          ),
      ),
      el('p', {
        className: 'sub',
        textContent: `${won} of ${all.length} won. You get ${mmss(left)} on this one.`,
      }),
    );
  }
  async function start() {
    const r = ++run;
    view = null;
    end = null;
    worst = null;
    n = 0;
    calm = 0;
    best = null;
    S = 'load';
    draw();
    try {
      await eng.start();
    } catch {
      if (r !== run) return;
      S = 'idle';
      draw();
      $('ag-side').prepend(
        el('p', {
          className: 'idea',
          role: 'alert',
          textContent: 'Stockfish could not start in this browser, so this cannot be played here.',
        }),
      );
      return;
    }
    if (r !== run) return;
    mine();
  }
  function mine() {
    S = 'mine';
    t0 = performance.now();
    clearInterval(tick);
    tick = setInterval(clock, 100);
    best = null;
    const r = run,
      f = c.fen();
    eng.search(f, { ms: 600, depth: 17 }).then(
      (x) => {
        if (r === run && c.fen() === f && x[0]) best = { cp: x[0].cp, pv: x[0].pv, fen: f };
      },
      () => {},
    );
    draw();
  }
  async function play(f, t, p) {
    if (S !== 'mine') return;
    const r = run,
      before = c.fen(),
      was = cp,
      m = c.move({ from: sqn(f), to: sqn(t), promotion: 'q' });
    if (!m) return;
    left -= (performance.now() - t0) / 1000;
    if (left <= 0) {
      left = 0;
      return finish('flag');
    }
    if ((T(P.id).lvl || 0) < 2) left += 2;
    S = 'theirs';
    sel = null;
    last = [f, t];
    n++;
    draw();
    if (c.in_checkmate()) return finish('mate');
    if (c.game_over()) return finish('draw');
    let x;
    try {
      x = (await eng.search(c.fen(), { ms: 500, depth: 16 }))[0];
    } catch {
      x = null;
    }
    if (r !== run) return;
    if (!x) return broke();
    const v = -x.cp,
      drop = winp(was) - winp(v);
    if (drop > 4 && (!worst || drop > worst.drop))
      worst = { drop, fen: before, f, t, san: m.san, reply: x.pv[0], best: null, left };
    if (worst?.fen === before) {
      let b = best?.fen === before ? best : null;
      if (!b)
        b = await eng.search(before, { ms: 500, depth: 16 }).then(
          (y) => y[0],
          () => null,
        );
      if (r !== run) return;
      worst.best = b?.pv[0];
    }
    cp = v;
    const q = c.move({ from: x.pv[0].slice(0, 2), to: x.pv[0].slice(2, 4), promotion: x.pv[0][4] || 'q' });
    if (q) last = [sqi(q.from), sqi(q.to)];
    if (winp(cp) < 60) return finish('slip');
    if (c.in_checkmate()) return finish('slip');
    if (c.game_over()) return finish('draw');
    calm = cp >= Math.max(1000, P.cp + 200) ? calm + 1 : 0;
    if ((n >= 4 && calm >= 2) || (n >= 15 && cp >= 450)) return finish('resign');
    mine();
  }
  function broke() {
    S = 'idle';
    clearInterval(tick);
    draw();
    $('ag-side').prepend(
      el('p', {
        className: 'idea',
        role: 'alert',
        textContent: 'Stockfish stopped answering. This try does not count; take over again.',
      }),
    );
  }
  const NM = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  function lesson(t) {
    if (t === 'mate') return 'Mate. That is how it should have ended.';
    if (t === 'resign')
      return `Stockfish resigned after ${n} of your moves. ${worst && worst.drop > 9 ? 'You had one wobble on the way, and recovered.' : 'Your advantage never dropped.'}`;
    if (t === 'quit' || t === 'flag')
      return `Your winning chances were ${Math.round(winp(cp))}% when ${t === 'quit' ? 'you stopped' : 'your time ran out'}${n ? `, after ${n} ${n === 1 ? 'move' : 'moves'}` : ''}.`;
    if (!worst)
      return t === 'draw'
        ? 'It ended in a draw.'
        : `No single move lost it. Your chances went from ${P.w0}% to ${Math.round(winp(cp))}% over ${n} moves.`;
    const g = new Chess(worst.fen);
    let b = '';
    if (worst.best) {
      const m = g.move({ from: worst.best.slice(0, 2), to: worst.best.slice(2, 4), promotion: 'q' });
      if (m) {
        b = m.san;
        g.undo();
      }
    }
    g.move({ from: sqn(worst.f), to: sqn(worst.t), promotion: 'q' });
    const y = g.move({ from: worst.reply.slice(0, 2), to: worst.reply.slice(2, 4), promotion: 'q' }),
      same = b === worst.san;
    view = {
      fen: worst.fen,
      arrows: [
        ...(b && !same ? [[sqi(worst.best), sqi(worst.best.slice(2)), GOOD]] : []),
        [worst.f, worst.t, RED],
      ],
    };
    const how = !y
      ? ''
      : y.captured
        ? ` It let them take your ${NM[y.captured]} with ${y.san}.`
        : /[+#]/.test(y.san)
          ? ` It ran into the check ${y.san}.`
          : ` The answer was a quiet move, ${y.san}.`;
    return `${worst.san} is where it went wrong.${how}${b && !same ? ` ${b} kept the win.` : ''}`;
  }
  function finish(t) {
    clearInterval(tick);
    run++;
    const won = t === 'mate' || t === 'resign',
      o = T(P.id),
      again = o.last === 'miss' && Date.now() - (o.at || 0) < 36e5;
    let lvl = o.lvl || 0;
    if (won) lvl = again ? Math.max(1, lvl) : lvl + 1;
    const days = won ? [2, 5, 12, 30][Math.min(3, lvl - 1)] : 2;
    end = { t, won, days, say: lesson(t) };
    if (t !== 'quit' || n) {
      const v = {
        type: 'rescue',
        id: P.id,
        lvl,
        wins: (o.wins || 0) + (won ? 1 : 0),
        tries: (o.tries || 0) + 1,
        last: won ? 'win' : 'miss',
        due: Date.now() + days * DAY,
        at: Date.now(),
      };
      TRIED[P.id] = v;
      store.set('lib-rescue', JSON.stringify(TRIED));
    }
    S = 'done';
    sel = null;
    draw();
  }
  drive($('ag-board'), {
    moves: () => (S === 'mine' ? c.moves({ verbose: true }) : []),
    sel: (v) => (v === undefined ? sel : ((sel = v), draw())),
    go: play,
  });
  addEventListener('saved', () => {
    if (P && S === 'idle') draw();
  });
  VIEWS.again = {
    title: 'Play again',
    show(id) {
      const asked = id && P?.id !== id && LOST.find((x) => x[0] === id);
      if (asked) put1(key(asked));
      else if (!P) put1(next());
      else {
        shown = '';
        draw();
      }
    },
    hide() {
      if (S === 'mine' || S === 'theirs' || S === 'load') {
        run++;
        clearInterval(tick);
        put1(P);
      }
    },
    peek: () => ({ S, cp, left, n, fen: c.fen(), best, end, worst, id: P.id }),
  };
}
