// One moment a day from a World Championship game. Pieces of both sides move freely and arrows can be drawn; nothing counts until a move is committed. Every legal move was scored beforehand (day.json), so any answer gets a reply.
let DAYS = [];
{
  const B = $('dy-board'),
    now0 = () => {
      const d = new Date();
      return Math.max(
        0,
        Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 11, 27)) / 864e5),
      );
    };
  let day0 = 0,
    off = 0,
    x = null,
    g = null,
    S = 'ask',
    c = null,
    sel = null,
    last = null,
    arrows = [],
    k = 0,
    timer = 0,
    miss = null,
    also = null,
    run = 0,
    line = [],
    drawing = false,
    marks = {},
    ghost = null;
  const black = () => x.ply % 2 === 0;
  const key = () => 'lib-day-' + (day0 - off),
    sq = (u) => [sqi(u), sqi(u.slice(2))],
    mv = (c, u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || 'q' });
  const arr = (c) => {
    const b = new Int8Array(64);
    for (let i = 0; i < 64; i++) {
      const p = c.get(sqn(i));
      if (p) b[i] = 'pnbrqk'.indexOf(p.type) + 1 + (p.color === 'b' ? 6 : 0);
    }
    return b;
  };
  const stop = () => {
    clearInterval(timer);
    timer = 0;
  };
  const chance = (w) =>
    w >= 99
      ? 'wins by force'
      : w <= 2
        ? 'loses'
        : w === 50
          ? 'only draws'
          : `leaves your winning chances at ${w}%`;
  function pick(o) {
    run++;
    stop();
    off = o;
    x = DAYS[(day0 - off) % DAYS.length];
    g = BY[x.id];
    reset();
    if (store.get(key())) {
      S = 'done';
      at(x.line.length);
    } else draw();
  }
  function reset(fresh = true) {
    S = 'ask';
    if (fresh) {
      line = [];
      marks = {};
      ghost = null;
    }
    c = new Chess(x.fen);
    sel = null;
    miss = null;
    also = null;
    arrows = [];
    k = 0;
    last = x.ply > 1 ? [g.from(x.ply - 2), g.to(x.ply - 2)] : null;
  }
  function at(n) {
    k = Math.max(0, Math.min(x.line.length, n));
    c = new Chess(x.fen);
    last = x.ply > 1 ? [g.from(x.ply - 2), g.to(x.ply - 2)] : null;
    for (let i = 0; i < k; i++) {
      mv(c, x.line[i]);
      last = sq(x.line[i]);
    }
    arrows = [];
    draw();
  }
  function reveal(from) {
    S = 'done';
    line = [];
    marks = {};
    ghost = null;
    drawing = false;
    store.set(key(), '1');
    const r = ++run;
    at(from);
    if (still.matches) return at(x.line.length);
    timer = setInterval(() => {
      if (r !== run || k >= x.line.length) return stop();
      at(k + 1);
    }, 900);
  }
  // Trying things out: play any legal move for either side, step back and forth, branch off.
  function tryout(f, t) {
    const m = c.moves({ verbose: true }).find((m) => m.from === sqn(f) && m.to === sqn(t));
    if (!m) return;
    const u = m.from + m.to + (m.promotion ? 'q' : '');
    sel = null;
    if (line[k] !== u) line = [...line.slice(0, k), u];
    walk(k + 1);
  }
  function walk(n) {
    k = Math.max(0, Math.min(line.length, n));
    c = new Chess(x.fen);
    last = x.ply > 1 ? [g.from(x.ply - 2), g.to(x.ply - 2)] : null;
    for (let i = 0; i < k; i++) {
      mv(c, line[i]);
      last = sq(line[i]);
    }
    sel = null;
    ghost = null;
    draw();
  }
  const here = () => (S === 'ask' ? line.slice(0, k) : x.line.slice(0, k)).join();
  function mark(f, t, done) {
    ghost = null;
    if (t == null) return draw();
    if (!done) {
      ghost = [f, t, ARROW];
      return draw();
    }
    const h = here(),
      l = (marks[h] ||= []),
      i = l.findIndex((a) => a[0] === f && a[1] === t);
    i < 0 ? l.push([f, t, ARROW]) : l.splice(i, 1);
    if (!l.length) delete marks[h];
    draw();
  }
  function commit() {
    const u = line[0],
      [f, t] = sq(u);
    c = new Chess(x.fen);
    k = 0;
    ghost = null;
    answer(f, t);
  }
  function answer(f, t) {
    const m = c.moves({ verbose: true }).find((m) => m.from === sqn(f) && m.to === sqn(t));
    if (!m) return;
    const u = m.from + m.to + (m.promotion ? 'q' : ''),
      [w, rep] = x.moves[u],
      top = Math.max(...Object.values(x.moves).map((v) => v[0]));
    sel = null;
    if (u === x.line[0]) return reveal(1);
    if (top - w <= 8) {
      also = `${m.san} works too. This is the engine’s first choice.`;
      return reveal(0);
    }
    mv(c, u);
    last = [f, t];
    const d = new Chess(c.fen()),
      y = rep ? mv(d, rep) : null;
    arrows = y ? [[...sq(rep), RED]] : [];
    miss = c.in_stalemate()
      ? `${m.san} is stalemate.`
      : `${m.san} ${chance(w)}${y ? `, because of ${y.san}` : ''}. ${top >= 99 ? 'You have a forced win here.' : top === 50 ? 'There is still a draw here.' : `The best move gives you ${top}%.`}`;
    S = 'miss';
    draw();
  }
  function draw() {
    board(B, arr(c), {
      flip: black(),
      last,
      sel,
      dots:
        sel != null
          ? new Set(
              c
                .moves({ verbose: true })
                .filter((m) => m.from === sqn(sel))
                .map((m) => sqi(m.to)),
            )
          : null,
      arrows: [...arrows, ...(S === 'miss' ? [] : marks[here()] || []), ...(ghost ? [ghost] : [])],
    });
    $('dy-who').textContent = g.full[black() ? 0 : 1];
    $('dy-you').textContent = `You are ${g.full[black() ? 1 : 0]}`;
    $('dy-tools').hidden = S === 'miss';
    $('dy-prev').disabled = !k;
    $('dy-next').disabled = k >= (S === 'ask' ? line : x.line).length;
    $('dy-draw').setAttribute('aria-pressed', drawing);
    $('dy-clear').hidden = !Object.keys(marks).length;
    const A = $('dy-side'),
      d = new Date(Date.UTC(2026, 11, 27) + (day0 - off) * 864e5),
      name =
        off === 0
          ? 'Today'
          : off === 1
            ? 'Yesterday'
            : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }),
      oldest = Math.min(day0, DAYS.length - 1);
    const nav = oldest
      ? el(
          'span',
          { className: 'dy-nav' },
          el('button', {
            textContent: 'Earlier',
            'aria-label': 'Earlier day',
            disabled: off >= oldest,
            onclick: () => pick(off + 1),
          }),
          el('button', {
            textContent: 'Later',
            'aria-label': 'Later day',
            disabled: !off,
            onclick: () => pick(off - 1),
          }),
        )
      : null;
    A.replaceChildren(
      el(
        'div',
        { className: 'dy-top' },
        el('span', {
          textContent: `${name}. ${g.event}, game ${g.round}, move ${Math.ceil(x.ply / 2)}`,
        }),
        nav,
      ),
      ...(S === 'done'
        ? [
            el('h2', { textContent: x.head }),
            also && el('p', { textContent: also }),
            el('p', { textContent: x.lesson }),
            el('p', { className: 'sub', textContent: x.real }),
            el(
              'div',
              { className: 'btns' },
              el('button', {
                className: 'main',
                textContent: 'Open the game',
                onclick: () => openGame(x.id, x.ply - 1),
              }),
              el('button', {
                textContent: 'Try it again',
                onclick() {
                  run++;
                  stop();
                  reset();
                  draw();
                },
              }),
            ),
          ]
        : [
            el('h2', { textContent: x.before }),
            miss && el('p', { className: 'idea', textContent: miss }),
            S === 'ask' && line.length ? trail() : null,
            el(
              'div',
              { className: 'btns' },
              miss &&
                el('button', {
                  className: 'main',
                  textContent: 'Take it back',
                  onclick() {
                    reset(false);
                    draw();
                  },
                }),
              S === 'ask' && line.length
                ? el('button', { className: 'main', textContent: `Commit to ${first()}`, onclick: commit })
                : null,
              S === 'ask' && line.length
                ? el('button', {
                    textContent: 'Start over',
                    onclick() {
                      line = [];
                      walk(0);
                    },
                  })
                : null,
              el('button', {
                textContent: 'Show me',
                onclick: () => {
                  reset();
                  reveal(0);
                },
              }),
            ),
          ]
      ).filter(Boolean),
    );
  }
  const first = () => {
    const d = new Chess(x.fen);
    return mv(d, line[0]).san;
  };
  function trail() {
    const d = new Chess(x.fen),
      n = x.ply - 1;
    return el(
      'div',
      { className: 'dy-line' },
      ...line.map((u, i) => {
        const q = n + i,
          s = mv(d, u).san;
        return el('button', {
          className: k === i + 1 ? 'at' : '',
          textContent: (q % 2 === 0 ? `${q / 2 + 1}. ` : i ? '' : `${(q + 1) / 2}... `) + s,
          onclick: () => walk(i + 1),
        });
      }),
    );
  }
  drive(B, {
    moves: () => (S === 'ask' ? c.moves({ verbose: true }) : []),
    sel: (v) => (v === undefined ? sel : ((sel = v), draw())),
    go: tryout,
    mark: (f, t, d) => {
      if (S !== 'miss') mark(f, t, d);
    },
    draw: () => drawing,
  });
  $('dy-draw').onclick = () => {
    drawing = !drawing;
    sel = null;
    draw();
  };
  $('dy-clear').onclick = () => {
    marks = {};
    draw();
  };
  const step = (d) => {
    run++;
    stop();
    S === 'ask' ? walk(k + d) : S === 'done' && at(k + d);
  };
  $('dy-prev').onclick = () => step(-1);
  $('dy-next').onclick = () => step(1);
  VIEWS.today = {
    title: 'Today',
    show() {
      const n = now0();
      if (!x || n !== day0) {
        day0 = n;
        pick(0);
      } else draw();
    },
    hide() {
      run++;
      stop();
      if (S === 'done') at(x.line.length);
    },
    key(e) {
      if (S !== 'miss' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        step(e.key === 'ArrowRight' ? 1 : -1);
        return true;
      }
    },
    peek: () => ({ S, k, off, id: x.id, line: x.line, fen: c.fen(), miss, trail: line, marks }),
    pick,
  };
}
