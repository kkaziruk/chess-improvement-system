// One game, move by move: board, winning chances, notes.
{
  let g = null,
    p = 0,
    timer = 0,
    tab = 'game',
    flip = false,
    back = 'map';
  const say = (i) => numbered(i, g.san[i]),
    // the player's name in the middle of a sentence
    mid = (i) => g.by(i).replace('The ', 'the ');
  // Move labels: one letter per half-move for each checked game, from labels.json. They are our own reading, not Chess.com's.
  const LB = {
      '!': ['Brilliant', '!!'],
      G: ['Great', '!'],
      B: ['Best', '✓'],
      E: ['Excellent'],
      g: ['Good'],
      k: ['Book'],
      f: ['Only legal move'],
      i: ['Inaccuracy', '?!'],
      m: ['Mistake', '?'],
      x: ['Miss', '×'],
      b: ['Blunder', '??'],
    },
    CL = { '!': 'br', G: 'gr', B: 'be', i: 'in', m: 'mi', x: 'ms', b: 'bl' },
    SHOWN = '!Gimxb';
  let labels = null;
  const label = (i) => labels?.[g.id]?.[i] || null,
    mark = (k) => el('i', { className: 'mk mk-' + CL[k], textContent: LB[k][1], title: LB[k][0] });
  function tally() {
    const T = $('g-tally');
    T.hidden = !labels?.[g.id];
    if (T.hidden) return;
    const c = {};
    [...labels[g.id]].forEach((k, i) => {
      c[k] ??= [0, 0];
      c[k][i % 2]++;
    });
    T.replaceChildren(
      el('span'),
      el('b', { textContent: g.names[0] }),
      el('b', { textContent: g.names[1] }),
      ...[...SHOWN].flatMap((k) => [
        el('span', {}, mark(k), LB[k][0]),
        el('span', { textContent: c[k]?.[0] || 0 }),
        el('span', { textContent: c[k]?.[1] || 0 }),
      ]),
    );
    for (const m of document.querySelectorAll('#g-turns .tn')) {
      const i = +m.dataset.i,
        k = label(i);
      if ('imxb'.includes(k)) m.textContent = `${LB[k][0]} by ${mid(i)}`;
    }
    for (const m of $('g-list').children) {
      const k = label(+m.dataset.p - 1);
      m.querySelector('.mk')?.remove();
      if (k && '!Gmxb'.includes(k)) m.append(mark(k));
    }
  }
  function turns() {
    const o = [];
    if (!g.checked) return o;
    for (let i = 8; i < g.n; i++) {
      const d = g.ev(i + 1) - g.ev(i);
      if (Math.abs(d) >= 18 && (i % 2 === 0) === d < 0) o.push([i, d]);
    }
    return o
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
      .slice(0, 3)
      .sort((a, b) => a[0] - b[0]);
  }
  function draw() {
    const i = p - 1,
      b = g.at(p),
      arrows = [];
    let t = '';
    const lb = i >= 0 ? label(i) : null;
    if (i >= 0 && g.checked) {
      const a = g.chance(p - 1, i),
        z = g.chance(p, i),
        be = g.best(i),
        bad = lb ? 'mxb'.includes(lb) : a - z >= 10,
        fix = bad && be && (be[0] !== g.from(i) || be[1] !== g.to(i)) && nameMove(g, i, be[0], be[1]);
      if (fix) arrows.push([be[0], be[1], GOOD]);
      t = bad
        ? `${g.by(i)}’s chances went from ${a}% to ${z}%.${fix ? ` Better was ${fix}.` : ''}`
        : `White’s winning chances: ${g.ev(p)}%.`;
    } else if (!g.checked) t = 'The engine has not checked this game yet.';
    else t = 'Use the arrow keys, or press Play.';
    board($('g-board'), b, { flip, last: i >= 0 ? [g.from(i), g.to(i)] : null, arrows });
    $('g-at').textContent = i < 0 ? 'Start' : say(i);
    $('g-say').replaceChildren(
      ...(lb
        ? [
            el('b', {
              className: 'lab ' + (CL[lb] ? 'lb-' + CL[lb] : ''),
              textContent: `${g.by(i)}: ${LB[lb][0].toLowerCase()}. `,
            }),
          ]
        : []),
      t,
    );
    {
      const B = $('g-board');
      B._mk?.remove();
      B._mk = null;
      if (CL[lb]) {
        const s = g.to(i),
          c = flip ? 7 - (s & 7) : s & 7,
          r = flip ? s >> 3 : 7 - (s >> 3);
        B.append(
          (B._mk = el('i', {
            className: 'mk mk-' + CL[lb] + ' on-bd',
            textContent: LB[lb][1],
            'aria-hidden': 'true',
            style: `left:${Math.min(96.5, (c + 1) * 12.5 - 1)}%;top:${Math.max(3.5, r * 12.5 + 1)}%`,
          })),
        );
      }
    }
    $('g-prev').disabled = !p;
    $('g-next').disabled = p >= g.n;
    $('g-top').replaceChildren(el('b', { textContent: g.full[flip ? 0 : 1] }));
    $('g-bot').replaceChildren(el('b', { textContent: g.full[flip ? 1 : 0] }));
    const cur = $('g-cur');
    if (cur) {
      cur.setAttribute('x1', p);
      cur.setAttribute('x2', p);
    }
    for (const m of $('g-list').querySelectorAll('button')) {
      const on = +m.dataset.p === p;
      m.classList.toggle('at', on);
      if (on && tab === 'moves') m.scrollIntoView({ block: 'nearest' });
    }
  }
  const go = (q) => {
      p = Math.max(0, Math.min(g.n, q));
      draw();
    },
    stop = () => {
      clearInterval(timer);
      timer = 0;
      $('g-play').textContent = 'Play';
    };
  // Drawn from White's side: the light part grows when White is better and sinks when Black is.
  function graph() {
    const S = $('g-graph');
    S.hidden = !g.checked;
    if (!g.checked) return;
    const n = g.n,
      y = (i) => 100 - g.ev(i);
    let d = 'M0 ' + y(0);
    for (let i = 1; i <= n; i++) d += `L${i} ${y(i)}`;
    S.innerHTML = `<svg viewBox="0 0 ${n} 100" preserveAspectRatio="none" role="img" aria-label="Winning chances through the game: high when White is better, low when Black is"><path d="${d}L${n} 100L0 100Z" fill="var(--l)"/><line x1="0" x2="${n}" y1="50" y2="50" stroke="var(--soft)" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/><line id="g-cur" x1="0" x2="0" y1="0" y2="100" style="stroke:var(--arrow)" stroke-width="3" vector-effect="non-scaling-stroke"/></svg>`;
    const at = (e) => {
      const r = S.getBoundingClientRect();
      stop();
      go(Math.round(((e.clientX - r.left) / r.width) * n));
    };
    S.onpointerdown = (e) => {
      S.setPointerCapture(e.pointerId);
      at(e);
    };
    S.onpointermove = (e) => {
      if (e.buttons) at(e);
    };
  }
  const star = () => {
    const on = !!SAVED[g?.id]?.star;
    $('g-star').setAttribute('aria-pressed', on);
    $('g-star').textContent = on ? '★ Saved' : '☆ Save';
  };
  const tabs = (t) => {
    tab = t;
    for (const k of ['game', 'moves', 'notes']) {
      $('gt-' + k).setAttribute('aria-pressed', k === t);
      $('gp-' + k).hidden = k !== t;
    }
    draw();
  };
  for (const k of ['game', 'moves', 'notes']) $('gt-' + k).onclick = () => tabs(k);
  $('g-prev').onclick = () => {
    stop();
    go(p - 1);
  };
  $('g-next').onclick = () => {
    stop();
    go(p + 1);
  };
  $('g-flip').onclick = () => {
    flip = !flip;
    draw();
  };
  $('g-play').onclick = () => {
    if (timer) return stop();
    if (p >= g.n) p = 0;
    $('g-play').textContent = 'Pause';
    timer = setInterval(() => {
      if (p >= g.n || $('view-game').hidden) return stop();
      go(p + 1);
    }, 850);
    go(p + 1);
  };
  $('g-star').onclick = () => save(g.id, { star: !SAVED[g.id]?.star });
  $('g-rel').onclick = () => {
    const x = g;
    location.hash = 'map';
    setTimeout(() => VIEWS.map.relatives(x), 60);
  };
  $('g-exp').onclick = () => {
    VIEWS.explorer.goto(g, Math.min(p || 16, 40));
    location.hash = 'explorer';
  };
  $('g-back').onclick = () => {
    location.hash = back;
  };
  let nt;
  const keepNote = () => {
    const v = $('g-note').value;
    if (v === (SAVED[g.id]?.note || '')) return;
    save(g.id, { note: v });
    $('g-nstate').textContent = 'Saved in this browser.';
  };
  $('g-note').oninput = () => {
    clearTimeout(nt);
    nt = setTimeout(keepNote, 900);
  };
  $('g-note').onblur = () => {
    clearTimeout(nt);
    keepNote();
  };
  addEventListener('saved', () => {
    if (!g) return;
    star();
  });
  VIEWS.game = {
    title: 'Game',
    open(id, q, from) {
      const x = BY[id];
      if (!x) return false;
      if (from) back = from;
      if (g !== x) {
        stop();
        g = x;
        flip = !g.white;
        p = 0;
        tab = 'game';
        graph();
        $('g-title').textContent = MINE ? g.name : g.title;
        $('g-open').textContent = MINE ? '' : g.name;
        $('g-sub').textContent = `${g.where}. ${g.verdict}.`;
        const T = turns();
        $('g-turns').replaceChildren(
          ...T.map(([i, d]) =>
            el(
              'button',
              {
                className: 'gr',
                onclick() {
                  stop();
                  go(i + 1);
                },
              },
              el('b', { className: 'tm', textContent: say(i) }),
              el('span', {
                className: 'tn',
                'data-i': i,
                textContent: `Mistake by ${mid(i)}`,
              }),
              el('span', { className: 'mono', textContent: `${g.chance(i, i)}% → ${g.chance(i + 1, i)}%` }),
            ),
          ),
        );
        $('g-th').hidden = !T.length;
        $('g-list').replaceChildren(
          ...g.san.map((s, i) =>
            el('button', {
              className: 'san',
              'data-p': i + 1,
              textContent: (i % 2 ? '' : i / 2 + 1 + '. ') + s,
              onclick() {
                stop();
                go(i + 1);
              },
            }),
          ),
        );
        for (const [k, m] of [...$('g-list').children].entries()) m.dataset.p = k + 1;
        $('g-note').value = SAVED[g.id]?.note ?? '';
        $('g-nstate').textContent = '';
        star();
      }
      tally();
      if (!labels)
        grab(DATA + 'labels.json')
          .then((r) => {
            labels = r;
            tally();
            draw();
          })
          .catch((e) => {
            console.warn(e);
          });
      tabs(tab);
      if (q != null) go(q);
      else draw();
      return true;
    },
    hide() {
      stop();
    },
    key(e) {
      const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (k) {
        stop();
        go(p + k);
        return true;
      }
      if (e.key === 'Home') {
        go(0);
        return true;
      }
      if (e.key === 'End') {
        go(g.n);
        return true;
      }
    },
  };
}
