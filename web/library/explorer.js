// The explorer: the opening tree of all the games. The bar for accuracy can be raised.
// In my own games the side you look from is the colour I had.
{
  let line = [],
    side = 'w',
    cut = 74,
    idx = null,
    sel = null,
    cur = [],
    open = null,
    moves = [],
    more = false;
  const pos = () => {
    const b = START.slice();
    for (const m of line) put(b, m.f, m.t, m.p);
    return b;
  };
  const okay = (g) => (cut < 75 || g.quality >= cut) && (!MINE || g.white === (side === 'w'));
  function index() {
    idx = new Map();
    for (const g of G) {
      const b = START.slice();
      let seen = new Set();
      const add = (p) => {
        const k = keyOf(b, p % 2 === 1);
        if (seen.has(k)) return;
        seen.add(k);
        let a = idx.get(k);
        if (!a) idx.set(k, (a = []));
        a.push(g.i * 128 + p);
      };
      add(0);
      for (let i = 0; i < Math.min(g.n, 60); i++) {
        put(b, g.from(i), g.to(i), g.promo(i));
        add(i + 1);
      }
    }
  }
  function here() {
    const a = idx.get(keyOf(pos(), line.length % 2 === 1)) || [];
    return a.map((x) => [G[x >> 7], x & 127]).filter(([g]) => okay(g));
  }
  const mine = (a) => (side === 'b' ? 1 - score(a) : score(a));
  const chess = () => {
    const c = new Chess();
    for (const m of line) c.move({ from: sqn(m.f), to: sqn(m.t), promotion: ' nbrq'[m.p - 1] || 'q' });
    return c;
  };
  function play(f, t, p = 0) {
    const c = chess(),
      m = c.move({ from: sqn(f), to: sqn(t), promotion: ' nbrq'[p - 1] || 'q' });
    if (!m) return false;
    line.push({ f, t, p: m.promotion ? { n: 2, b: 3, r: 4, q: 5 }[m.promotion] : 0, san: m.san });
    sel = null;
    more = false;
    draw();
    return true;
  }
  function draw() {
    if (!idx) index();
    const b = pos(),
      last = line.at(-1),
      c = chess();
    moves = c.moves({ verbose: true });
    cur = here();
    const T = new Map();
    for (const [g, p] of cur) {
      if (p >= g.n) continue;
      const k = g.from(p) * 4096 + g.to(p) * 8 + g.promo(p);
      let r = T.get(k);
      if (!r)
        T.set(
          k,
          (r = { f: g.from(p), t: g.to(p), p: g.promo(p), san: g.san[p].replace(/[+#]/, ''), a: [], ev: [] }),
        );
      r.a.push(g);
      if (g.checked) r.ev.push(g.ev(p + 1));
    }
    const R = [...T.values()].sort((x, y) => y.a.length - x.a.length),
      flip = side === 'b';
    const dots = sel != null ? new Set(moves.filter((m) => m.from === sqn(sel)).map((m) => sqi(m.to))) : null;
    board($('ex-board'), b, {
      flip,
      last: last && [last.f, last.t],
      sel,
      dots,
      arrows: open ? [[open.f, open.t, GOOD]] : [],
    });
    $('ex-turn').textContent = c.game_over()
      ? 'The game is over here'
      : line.length % 2
        ? 'Black to move'
        : 'White to move';
    const nm = new Map();
    for (const [g] of cur) nm.set(g.name, (nm.get(g.name) || 0) + 1);
    const fm = new Map();
    for (const [g] of cur) fm.set(g.fam, (fm.get(g.fam) || 0) + 1);
    const top = [...nm].sort((a, b) => b[1] - a[1])[0],
      tf = [...fm].sort((a, b) => b[1] - a[1])[0],
      tot = cur.length;
    $('ex-name').textContent = !line.length
      ? 'The starting position'
      : !tot
        ? 'New ground'
        : tot < 2 || top[1] / tot > 0.6
          ? top[0]
          : tf[1] / tot > 0.6
            ? tf[0]
            : 'Many openings';
    const C = [0, 0, 0];
    cur.forEach(([g]) => C[g.out]++);
    $('ex-sum').replaceChildren(
      ...(tot
        ? [
            el('b', { textContent: `${tot.toLocaleString()} game${tot === 1 ? '' : 's'}` }),
            `, ${MINE ? 'Zack' : flip ? 'Black' : 'White'} scores ${pc(mine(cur.map((x) => x[0])))}`,
          ]
        : [
            cut >= 75
              ? 'No game of this quality reached this position. Lower the bar below, or step back.'
              : `No ${MINE ? `game of mine as ${flip ? 'Black' : 'White'}` : 'World Championship game'} had this position. Step back to return to the games.`,
          ]),
    );
    $('ex-moves').replaceChildren(
      ...R.slice(0, more ? 14 : 5).map((r) => {
        const w = [0, 0, 0];
        r.a.forEach((g) => w[g.out]++);
        const e = r.ev.length
            ? Math.min(98, Math.max(2, r.ev.sort((a, b) => a - b)[r.ev.length >> 1]))
            : null,
          cp = e == null ? null : -Math.log(100 / e - 1) / 0.368208;
        return el(
          'button',
          {
            className: 'mv',
            onclick: () => {
              open = null;
              play(r.f, r.t, r.p);
            },
            onpointerenter(e) {
              if (e.pointerType === 'mouse') {
                open = r;
                arrow();
              }
            },
            onpointerleave() {
              if (open) {
                open = null;
                arrow();
              }
            },
          },
          el('b', { textContent: r.san }),
          el('span', { className: 'mono n', textContent: r.a.length }),
          bar(w[2], w[1], w[0]),
          el('span', {
            className: 'mono s',
            title: MINE ? 'My score' : 'Score of the side at the bottom',
            textContent: pc(mine(r.a)),
          }),
          el('span', {
            className: 'mono e',
            title: "Engine's view: plus favours White",
            textContent: cp == null ? '' : (cp >= 0 ? '+' : '−') + Math.abs(cp).toFixed(1),
          }),
        );
      }),
    );
    $('ex-head').hidden = !R.length;
    $('ex-more').hidden = more || R.length <= 5;
    $('ex-line').replaceChildren(
      ...line.map((m, i) =>
        el('button', {
          className: 'san' + (i === line.length - 1 ? ' at' : ''),
          textContent: (i % 2 ? '' : i / 2 + 1 + '. ') + m.san,
          onclick() {
            line = line.slice(0, i + 1);
            draw();
          },
        }),
      ),
    );
    $('ex-line').scrollLeft = 1e5;
    const L = cur.map((x) => x[0]).sort((x, y) => y.quality - x.quality || x.i - y.i);
    $('ex-games').replaceChildren(
      ...L.slice(0, tot <= 12 ? 12 : 5).map((g) => {
        const r = row(g),
          p = cur.find((x) => x[0] === g)[1];
        r.onclick = () => openGame(g.id, p);
        return r;
      }),
    );
    $('ex-games-h').textContent =
      tot > 12 ? `Best played of the ${tot.toLocaleString()} games` : 'Games that got here';
    $('ex-gbox').hidden = !tot;
    $('ex-back').disabled = $('ex-reset').disabled = !line.length;
    $('ex-fwd').disabled = !R.length;
    $('ex-fwd').onclick = () => {
      open = null;
      play(R[0].f, R[0].t, R[0].p);
    };
    const n = G.filter(okay).length;
    $('ex-cut-t').textContent =
      cut < 75
        ? `Every game counts: ${n.toLocaleString()}`
        : `Both players at ${cut}% or better: ${n.toLocaleString()} games`;
  }
  const arrow = () =>
    board($('ex-board'), pos(), {
      flip: side === 'b',
      last: line.length ? [line.at(-1).f, line.at(-1).t] : null,
      arrows: open ? [[open.f, open.t, GOOD]] : [],
    });
  drive($('ex-board'), {
    moves: () => moves,
    sel: (v) => (v === undefined ? sel : ((sel = v), (open = null), draw())),
    go: play,
  });
  $('ex-more').onclick = () => {
    more = true;
    draw();
  };
  const back = () => {
    if (line.length) {
      line.pop();
      sel = null;
      draw();
    }
  };
  $('ex-back').onclick = back;
  $('ex-reset').onclick = () => {
    line = [];
    sel = null;
    draw();
  };
  for (const b of $('ex-side').children)
    b.onclick = () => {
      side = b.dataset.v;
      for (const c of $('ex-side').children) c.setAttribute('aria-pressed', c === b);
      sel = null;
      draw();
    };
  $('ex-cut').oninput = (e) => {
    cut = +e.target.value;
    draw();
  };
  VIEWS.explorer = {
    title: 'Explorer',
    show() {
      draw();
    },
    key(e) {
      if (e.key === 'ArrowLeft') {
        back();
        return true;
      }
      if (e.key === 'ArrowRight') {
        if (!$('ex-fwd').disabled) $('ex-fwd').click();
        return true;
      }
    },
    // every game that reached a position, as [game, half-move]
    find(b, black) {
      if (!idx) index();
      return (idx.get(keyOf(b, black)) || []).map((x) => [G[x >> 7], x & 127]);
    },
    goto(g, p) {
      side = g.white ? 'w' : 'b';
      for (const c of $('ex-side').children) c.setAttribute('aria-pressed', c.dataset.v === side);
      line = [];
      for (let i = 0; i < p; i++) line.push({ f: g.from(i), t: g.to(i), p: g.promo(i), san: g.san[i] });
      sel = null;
    },
  };
}
