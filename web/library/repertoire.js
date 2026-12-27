// The repertoire: opening lines as a tree, with your own notes, arrows and variations on top of the starting lines.
// openings.json holds the starting lines, taken from the World Championship games. Everything you add is kept in this
// browser, one entry per position:
//   {k:'pos', ch, path, note, marks, keep, hide, main, at}   path = the moves from move one, in SAN
//   {k:'ch', ch, name, side, start, hide, at}                an opening you added
{
  let CH = null,
    ch = null,
    T = null,
    line = [],
    sel = null,
    moves = [],
    tab = 'pos',
    drawing = false,
    drag = null,
    writing = false,
    engOn = false,
    eng = null,
    engNo = 0,
    hover = null,
    failed = false;
  const V = $('view-repertoire');
  const B = $('rp-board'),
    S = $('rp-side'),
    pathOf = (n = line.length) =>
      line
        .slice(0, n)
        .map((m) => m.san)
        .join(' ');
  const hash = (s) => {
    let a = 2166136261,
      b = 5381;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 16777619);
      b = Math.imul(b, 33) ^ c;
    }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  };
  const idOf = (c, p) => `rep-${c}-${hash(p)}`,
    docAt = (p) => REP[idOf(ch.id, p)] || null,
    REP = read('lib-repertoire');
  function put1(id, base, patch) {
    REP[id] = { ...base, ...REP[id], ...patch, at: Date.now() };
    store.set('lib-repertoire', JSON.stringify(REP));
  }
  const putPos = (p, patch) => put1(idOf(ch.id, p), { k: 'pos', ch: ch.id, path: p }, patch);

  const chapters = () => [
    ...(CH || []),
    ...Object.values(REP)
      .filter((d) => d.k === 'ch' && !d.hide)
      .sort((a, b) => (a.made || 0) - (b.made || 0))
      .map((d) => ({
        id: d.ch,
        name: d.name,
        side: d.side,
        start: d.start || '',
        lines: [],
        pos: {},
        own: true,
      })),
  ];
  // The tree of one opening: starting lines, plus kept lines, minus removed ones.
  function build() {
    const root = { path: '', san: '', kids: [], up: null },
      all = new Map([['', root]]);
    const add = (p) => {
      let n = root,
        q = '';
      for (const s of p.split(' ')) {
        if (!s) continue;
        q = q ? q + ' ' + s : s;
        let k = all.get(q);
        if (!k) {
          k = { path: q, san: s, kids: [], up: n };
          n.kids.push(k);
          all.set(q, k);
        }
        n = k;
      }
    };
    add(ch.start);
    ch.lines.forEach(add);
    const mine = Object.values(REP).filter((d) => d.k === 'pos' && d.ch === ch.id);
    mine
      .filter((d) => d.keep)
      .sort((a, b) => a.keep - b.keep)
      .forEach((d) => add(d.path));
    for (const d of mine)
      if (d.hide) {
        const n = all.get(d.path);
        if (n?.up) n.up.kids = n.up.kids.filter((k) => k !== n);
      }
    const live = new Map(),
      walk = (n) => {
        live.set(n.path, n);
        const m = (k) => REP[idOf(ch.id, k.path)]?.main || 0;
        n.kids.sort((a, b) => m(b) - m(a));
        n.kids.forEach(walk);
      };
    walk(root);
    T = live;
  }
  const seed = (p) => ch.pos[p] || {},
    cp = (e) => {
      if (e != null && Math.abs(e) < 0.05) e = 0;
      return e == null
        ? ''
        : Math.abs(e) >= 50
          ? e > 0
            ? 'mate'
            : '−mate'
          : (e > 0 ? '+' : e < 0 ? '−' : '') + Math.abs(e).toFixed(1);
    };
  const numbers = (p, i) => `${Math.floor(i / 2) + 1}${i % 2 ? '...' : '.'}${p}`;

  const load = (p) => {
    line = [];
    const c = new Chess();
    for (const s of p.split(' ')) {
      if (!s) continue;
      const m = c.move(s);
      if (!m) break;
      line.push(mv(m));
    }
    sel = null;
  };
  const mv = (m) => ({
    f: sqi(m.from),
    t: sqi(m.to),
    p: m.promotion ? { n: 2, b: 3, r: 4, q: 5 }[m.promotion] : 0,
    san: m.san,
  });
  const chess = () => {
      const c = new Chess();
      for (const m of line) c.move(m.san);
      return c;
    },
    pos = () => {
      const b = START.slice();
      for (const m of line) put(b, m.f, m.t, m.p);
      return b;
    };
  function play(f, t, p = 0) {
    const c = chess(),
      m = c.move({ from: sqn(f), to: sqn(t), promotion: ' nbrq'[p - 1] || 'q' });
    if (!m) return false;
    flush();
    line.push(mv(m));
    sel = null;
    hover = null;
    writing = false;
    tab = 'pos';
    draw();
    return true;
  }
  const jump = (p) => {
      flush();
      load(p);
      writing = false;
      hover = null;
      tab = 'pos';
      draw();
    },
    back = () => {
      if (line.length) {
        flush();
        line.pop();
        sel = null;
        hover = null;
        writing = false;
        draw();
      }
    };
  const on = () => {
    const n = T.get(pathOf());
    if (n?.kids.length) {
      const c = chess().move(n.kids[0].san);
      play(sqi(c.from), sqi(c.to), mv(c).p);
    }
  };
  const side = (d) => {
    const n = T.get(pathOf());
    if (!n?.up) return;
    const k = n.up.kids,
      i = k.indexOf(n);
    if (k.length > 1) jump(k[(i + d + k.length) % k.length].path);
  };

  const gamesAt = (b, black) => VIEWS.explorer.find(b, black).sort((x, y) => y[0].i - x[0].i);
  const marks = () => {
    const d = docAt(pathOf());
    return (d?.marks || []).map((s) => {
      const [f, t] = s.split('-');
      return [sqi(f), sqi(t), ARROW];
    });
  };
  function toggleMark(f, t) {
    const p = pathOf(),
      k = sqn(f) + '-' + sqn(t),
      m = docAt(p)?.marks || [];
    putPos(p, { marks: m.includes(k) ? m.filter((x) => x !== k) : [...m, k] });
  }
  function paint() {
    const last = line.at(-1),
      dots = sel != null ? new Set(moves.filter((m) => m.from === sqn(sel)).map((m) => sqi(m.to))) : null,
      a = marks();
    if (drag) a.push([...drag, ARROW]);
    if (hover) a.push([...hover, GOOD]);
    board(B, pos(), { flip: ch?.side === 'b', last: last && [last.f, last.t], sel, dots, arrows: a });
    $('rp-clear').hidden = !marks().length;
  }

  // Notes save while you type; leaving the position saves what is left.
  let nt = 0,
    noteFor = null;
  const flush = () => {
    clearTimeout(nt);
    const t = $('rp-note');
    if (!t || !noteFor) return;
    const { c, p } = noteFor,
      v = t.value;
    noteFor = null;
    if (v !== (REP[idOf(c, p)]?.note || '')) put1(idOf(c, p), { k: 'pos', ch: c, path: p }, { note: v });
  };
  function noteBox() {
    const p = pathOf(),
      t = el('textarea', {
        id: 'rp-note',
        value: docAt(p)?.note || '',
        'aria-label': 'Your note on this position',
        placeholder: 'Your own words about this position',
      }),
      st = el('p', { className: 'sub', id: 'rp-state', role: 'status' });
    noteFor = { c: ch.id, p };
    t.oninput = () => {
      noteFor = { c: ch.id, p };
      clearTimeout(nt);
      nt = setTimeout(() => {
        put1(idOf(noteFor.c, p), { k: 'pos', ch: noteFor.c, path: p }, { note: t.value });
        st.textContent = 'Saved in this browser.';
      }, 700);
    };
    return [
      t,
      st,
      el(
        'div',
        { className: 'rp-act' },
        el('button', {
          textContent: 'Done',
          onclick() {
            flush();
            writing = false;
            draw();
          },
        }),
      ),
    ];
  }

  let toastT = 0;
  function toast(text, undo) {
    const t = $('rp-toast');
    clearTimeout(toastT);
    t.hidden = false;
    t.replaceChildren(
      el('span', { textContent: text }),
      el('button', {
        textContent: 'Undo',
        onclick() {
          t.hidden = true;
          undo();
        },
      }),
    );
    toastT = setTimeout(() => (t.hidden = true), 8000);
  }

  function keepLine() {
    const p = pathOf();
    let q = '';
    for (const m of line) {
      q = q ? q + ' ' + m.san : m.san;
      if (docAt(q)?.hide) putPos(q, { hide: false });
    }
    putPos(p, { keep: Date.now(), hide: false });
    draw();
  }
  function removeHere() {
    const p = pathOf(),
      n = T.get(p);
    flush();
    putPos(p, { hide: true });
    const up = n.up.path;
    load(up);
    writing = false;
    draw();
    toast(`${numbers(n.san, p.split(' ').length - 1)} removed`, () => {
      putPos(p, { hide: false });
      jump(p);
    });
  }

  const colour = (c) => (c.side === 'w' ? 'White' : 'Black');
  function home() {
    V.scrollTop = 0;
    ch = null;
    line = [];
    sel = null;
    moves = [];
    S.replaceChildren();
    const known = chapters(),
      col2 = (s, h) =>
        el(
          'div',
          {},
          el('h3', { textContent: h }),
          ...known
            .filter((c) => c.side === s)
            .map((c) =>
              el(
                'button',
                {
                  className: 'op',
                  onclick: () => open(c.id),
                  onpointerenter() {
                    show(c);
                  },
                  onfocus() {
                    show(c);
                  },
                },
                c.name,
                el('span', { textContent: shown(c) }),
              ),
            ),
        );
    const show = (c) => {
      ch = c;
      load(c.start);
      paint();
      $('rp-turn').textContent = c.name;
    };
    S.append(
      el('h2', { textContent: 'Repertoire' }),
      el('p', {
        className: 'sum',
        textContent:
          'Eight openings to start from, with the lines most played in World Championship games. Play through one, then add your own moves, notes and arrows. They are saved in this browser.',
      }),
      el('div', { className: 'rp-pick' }, col2('w', 'White'), col2('b', 'Black')),
      el(
        'div',
        { className: 'rp-act', style: 'margin-top:22px' },
        el('button', { textContent: 'New opening', onclick: form }),
      ),
    );
    tools(false);
    if (known.length) show(known[0]);
    else board(B, START.slice());
  }
  function shown(c) {
    const g = c.start
      ? ((ch = c), load(c.start), gamesAt(pos(), line.length % 2 === 1).map((x) => x[0]))
      : [];
    return g.length
      ? `${g.length} game${g.length === 1 ? '' : 's'}`
      : c.start
        ? moveText(c.start)
        : 'From move one';
  }
  const moveText = (p) =>
    p
      .split(' ')
      .filter(Boolean)
      .map((s, i) => (i % 2 ? '' : i / 2 + 1 + '.') + s)
      .join(' ');
  const tools = (v) => {
    for (const i of ['rp-back', 'rp-fwd', 'rp-start', 'rp-engine', 'rp-draw']) $(i).hidden = !v;
    if (!v) $('rp-clear').hidden = true;
  };
  function open(id, p) {
    ch = chapters().find((c) => c.id === id);
    if (!ch) return home();
    store.set('rep-open', id);
    tab = 'pos';
    writing = false;
    load(p ?? ch.start);
    draw();
    V.scrollTop = 0;
  }

  function form() {
    flush();
    S.replaceChildren();
    let s = 'w';
    const name = el('input', { id: 'rp-name', type: 'text', maxLength: 60, autocomplete: 'off' }),
      txt = el('textarea', { id: 'rp-pgn', rows: 5, placeholder: '1.e4 c5 2.Nf3 d6 (2...Nc6 3.d4) 3.d4' }),
      err = el('p', { className: 'sub', role: 'alert' }),
      bs = ['w', 'b'].map((v) =>
        el('button', {
          type: 'button',
          textContent: v === 'w' ? 'White' : 'Black',
          'aria-pressed': v === s,
          onclick() {
            s = v;
            bs.forEach((b, i) => b.setAttribute('aria-pressed', 'wb'[i] === v));
          },
        }),
      );
    const f = el(
      'form',
      { className: 'rp-form' },
      el('label', {}, 'Name', name),
      el('div', { className: 'tabs', role: 'group', 'aria-label': 'Your side' }, ...bs),
      el('label', {}, 'Moves, or a PGN with variations and comments (optional)', txt),
      err,
      el(
        'div',
        { className: 'rp-act', style: 'margin:0' },
        el('button', { className: 'main', textContent: 'Create' }),
        el('button', { type: 'button', textContent: 'Cancel', onclick: home }),
      ),
    );
    f.onsubmit = (e) => {
      e.preventDefault();
      const n = name.value.trim();
      if (!n) {
        err.textContent = 'Give the opening a name.';
        name.focus();
        return;
      }
      let r;
      try {
        r = parse(txt.value);
      } catch (x) {
        err.textContent = x.message;
        return;
      }
      const id = 'own' + Date.now().toString(36);
      let k = Date.now(),
        start = '';
      if (r.lines.length) {
        const a = r.lines.map((l) => l.split(' '));
        let i = 0;
        while (a.every((l) => l[i] != null && l[i] === a[0][i])) i++;
        start = a[0].slice(0, r.lines.length > 1 ? i : Math.min(i, 2)).join(' ');
      }
      put1('repch-' + id, { k: 'ch', ch: id }, { name: n, side: s, start, made: k });
      ch = { id };
      for (const l of r.lines) put1(idOf(id, l), { k: 'pos', ch: id, path: l }, { keep: k++ });
      for (const [p, c] of r.notes) put1(idOf(id, p), { k: 'pos', ch: id, path: p }, { note: c });
      open(id);
    };
    S.append(el('h2', { textContent: 'New opening' }), f);
    tools(false);
    name.focus();
  }
  // Reads moves with (variations) and {comments}. Returns every line as SAN from move one.
  function parse(t) {
    t = t.replace(/^\s*\[[^\]]*\]\s*$/gm, ' ').replace(/;[^\n]*/g, ' ');
    const K = t.match(/\{[^}]*\}|\(|\)|[^\s(){}]+/g) || [],
      lines = [],
      notes = new Map();
    let c = new Chess(),
      p = [];
    const st = [];
    const end = () => {
      const l = p.join(' ');
      if (l && !lines.includes(l)) lines.push(l);
    };
    const at = (l) => {
      const g = new Chess();
      l.forEach((m) => g.move(m));
      return g;
    };
    for (const k of K) {
      if (k[0] === '{') {
        const s = k
          .slice(1, -1)
          .replace(/\[%[^\]]*\]/g, '')
          .trim();
        if (s && p.length) notes.set(p.join(' '), ((notes.get(p.join(' ')) || '') + ' ' + s).trim());
      } else if (k === '(') {
        st.push(p.slice());
        p = p.slice(0, -1);
        c = at(p);
      } else if (k === ')') {
        end();
        if (!st.length) throw new Error('There is a closing bracket without an opening one.');
        p = st.pop();
        c = at(p);
      } else {
        const s = k.replace(/^\d+\.*/, '').replace(/[!?]+$/, '');
        if (!s || s[0] === '$' || /^(1-0|0-1|1\/2-1\/2|\*|\.+|-0|-1|\/2-1\/2)$/.test(s)) continue;
        const m = playMove(c, s);
        if (!m)
          throw new Error(
            `I couldn't read "${k}" after ${p.length ? numbers(p.at(-1), p.length - 1) : 'the start'}.`,
          );
        p.push(m.san);
      }
    }
    if (st.length) throw new Error('A bracket is never closed.');
    end();
    return {
      lines: lines.filter((l) => !lines.some((o) => o !== l && o.startsWith(l + ' '))),
      notes: [...notes],
    };
  }

  function draw() {
    if (!ch) return home();
    build();
    const c = chess();
    moves = c.moves({ verbose: true });
    tools(true);
    const p = pathOf(),
      n = T.get(p),
      me = (line.length % 2 === 0) === (ch.side === 'w'),
      tu = $('rp-turn');
    tu.textContent = c.game_over() ? 'The game is over here' : me ? 'Your move' : 'Their move';
    tu.classList.toggle('mine', me);
    $('rp-back').disabled = !line.length;
    $('rp-fwd').disabled = !n?.kids.length;
    $('rp-start').disabled = p === ch.start;
    $('rp-draw').setAttribute('aria-pressed', drawing);
    $('rp-engine').setAttribute('aria-pressed', engOn);
    paint();
    const G2 = gamesAt(pos(), line.length % 2 === 1),
      tb = (k, t) =>
        el('button', {
          textContent: t,
          'aria-pressed': tab === k,
          onclick() {
            flush();
            tab = k;
            writing = false;
            draw();
          },
        });
    const old = S.querySelector('.rp-tree')?.scrollTop;
    S.replaceChildren(
      el(
        'div',
        { className: 'rp-top' },
        el('button', {
          textContent: '‹ ' + ch.name,
          'aria-label': 'All openings',
          onclick() {
            flush();
            store.set('rep-open', null);
            home();
          },
        }),
      ),
      el(
        'div',
        { className: 'tabs', role: 'group', 'aria-label': 'Repertoire' },
        tb('pos', 'Position'),
        tb('all', 'All lines'),
        tb('games', `Games${G2.length ? ' ' + G2.length : ''}`),
      ),
    );
    if (tab === 'all') return lines();
    if (tab === 'games') return games(G2);
    position(p, n, G2, me);
  }
  function position(p, n, G2, me) {
    const L = el('div', { id: 'rp-line' });
    let q = '';
    line.forEach((m, i) => {
      q = q ? q + ' ' + m.san : m.san;
      const to = q;
      L.append(
        el('button', {
          className: 'san' + (i === line.length - 1 ? ' at' : '') + (T.has(q) ? '' : ' off'),
          textContent: (i % 2 ? '' : i / 2 + 1 + '.') + m.san,
          onclick: () => jump(to),
        }),
      );
    });
    const s = seed(p),
      d = docAt(p),
      last = line.length - 1;
    S.append(L);
    S.append(
      el('h2', { textContent: s.t || (last >= 0 ? numbers(line[last].san, last) : 'The starting position') }),
    );
    if (s.n) S.append(el('p', { className: 'rp-note', textContent: s.n }));
    if (engOn)
      S.append(
        el(
          'div',
          { className: 'rp-eng', id: 'rp-eng', 'aria-live': 'polite' },
          el('p', { className: 'sub', textContent: 'Stockfish is thinking' }),
        ),
      );
    if (!n) {
      const w = line.length;
      let k = w;
      while (k && !T.has(pathOf(k))) k--;
      S.append(
        el(
          'div',
          { className: 'rp-off' },
          el('p', {
            textContent: `${w - k === 1 ? 'This move is' : `These ${w - k} moves are`} not in your repertoire.`,
          }),
          el(
            'div',
            { className: 'rp-act', style: 'margin:0' },
            el('button', { className: 'main', textContent: 'Keep this line', onclick: keepLine }),
            el('button', { textContent: 'Back to your lines', onclick: () => jump(pathOf(k)) }),
          ),
        ),
      );
    }
    if (n?.kids.length) {
      const b = pos();
      S.append(
        el(
          'div',
          { className: 'rp-mv rp-mvh' },
          el('span', { textContent: me ? 'You' : 'They' }),
          el('span'),
          el('span', { textContent: 'Games' }),
          el('span', { className: 'e', textContent: 'Engine' }),
        ),
        ...n.kids.map((k) => {
          const m = mv(chess().move(k.san)),
            x = b.slice();
          put(x, m.f, m.t, m.p);
          const g = gamesAt(x, line.length % 2 === 0).map((z) => z[0]),
            z = seed(k.path);
          return el(
            'button',
            {
              className: 'rp-mv',
              onclick: () => play(m.f, m.t, m.p),
              onpointerenter(e) {
                if (e.pointerType === 'mouse') {
                  hover = [m.f, m.t];
                  paint();
                }
              },
              onpointerleave() {
                if (hover) {
                  hover = null;
                  paint();
                }
              },
            },
            el('b', { textContent: k.san }),
            el('span', { className: 'w', textContent: z.t || title(k) }),
            el('span', {
              className: 'y mono',
              title: 'Games, and White’s score',
              textContent: g.length ? `${g.length}, ${pc(score(g))}` : '',
            }),
            el('span', { className: 'mono e', title: 'Stockfish: plus favours White', textContent: cp(z.e) }),
          );
        }),
      );
    }
    if (writing) S.append(...noteBox());
    else if (d?.note) S.append(el('p', { className: 'rp-mine', textContent: d.note }));
    const A = el('div', { className: 'rp-act' });
    if (!writing)
      A.append(
        el('button', {
          textContent: d?.note ? 'Edit your note' : 'Add a note',
          onclick() {
            writing = true;
            draw();
            $('rp-note').focus();
          },
        }),
      );
    if (n?.up && p.length > ch.start.length) {
      if (n.up.kids[0] !== n)
        A.append(
          el('button', {
            className: 'q',
            textContent: 'Make this the first choice',
            onclick() {
              putPos(p, { main: Date.now() });
              draw();
            },
          }),
        );
      A.append(el('button', { className: 'q', textContent: 'Remove', onclick: removeHere }));
    }
    S.append(A);
    if (engOn) think();
  }
  // A quiet move takes the name of the first idea it leads to, when there is only one way on.
  const title = (k) => {
    while (k && k.kids.length === 1) {
      k = k.kids[0];
      if (seed(k.path).t) return seed(k.path).t;
    }
    return '';
  };
  function lines() {
    const box = el('div', { className: 'rp-tree' }),
      root = T.get(ch.start) || T.get(''),
      here = pathOf();
    const btn = (n, h) => {
      const i = n.path.split(' ').length - 1;
      return el('button', {
        className:
          (h ? 'h ' : '') + (n.path === here ? 'at ' : '') + (REP[idOf(ch.id, n.path)]?.note ? 'nt' : ''),
        textContent: (i % 2 && !h ? '' : numbers('', i)) + n.san,
        onclick: () => jump(n.path),
      });
    };
    const run = (n, host) => {
      while (n.kids.length === 1) {
        n = n.kids[0];
        host.append(btn(n));
      }
      for (const k of n.kids) {
        const b = el('div', { className: 'br' }, btn(k, true));
        const t = seed(k.path).t;
        if (t) b.append(el('span', { className: 'tt', textContent: t }));
        run(k, b);
        host.append(b);
      }
    };
    if (root.path) box.append(btn(root, true));
    run(root, box);
    S.append(box);
    if (ch.own)
      S.append(
        el(
          'div',
          { className: 'rp-act' },
          el('button', {
            className: 'q',
            textContent: 'Delete this opening',
            onclick() {
              const id = ch.id,
                nm = ch.name;
              put1('repch-' + id, { k: 'ch', ch: id }, { hide: true });
              store.set('rep-open', null);
              home();
              toast(nm + ' deleted', () => {
                put1('repch-' + id, { k: 'ch', ch: id }, { hide: false });
                open(id);
              });
            },
          }),
        ),
      );
    box.querySelector('.at')?.scrollIntoView({ block: 'nearest' });
  }
  function games(a) {
    if (!a.length) {
      S.append(
        el('p', { className: 'sum', textContent: 'No World Championship game reached this position.' }),
      );
      return;
    }
    const g = a.map((x) => x[0]);
    S.append(
      el(
        'p',
        { className: 'sum' },
        el('b', { textContent: `${g.length} game${g.length === 1 ? '' : 's'}` }),
        ` from this position. White scores ${pc(score(g))}.`,
      ),
    );
    const all = [...a],
      box = el('div', { className: 'grs' }),
      put = (k) =>
        box.append(
          ...all.slice(k, k + 20).map(([x, p]) => {
            const r = row(x, `${x.verdict}${x.san[p] ? ', ' + numbers(x.san[p], p) : ''}`);
            r.onclick = () => openGame(x.id, p);
            return r;
          }),
        );
    put(0);
    S.append(box);
    if (all.length > 20) {
      let k = 20;
      const b = el('button', {
        className: 'q',
        textContent: 'More games',
        onclick() {
          put(k);
          k += 20;
          if (k >= all.length) b.remove();
        },
      });
      S.append(b);
    }
  }

  async function think() {
    const no = ++engNo,
      c = chess(),
      fen = c.fen(),
      box = $('rp-eng');
    if (c.game_over()) {
      box.replaceChildren();
      return;
    }
    await new Promise((r) => setTimeout(r, 250));
    if (no !== engNo) return;
    try {
      eng ??= new Engine();
      const w = c.turn() === 'w' ? 1 : -1;
      for (const ms of [500, 2500]) {
        const r = await eng.search(fen, { ms, depth: 26, multipv: 3 });
        if (no !== engNo || !$('rp-eng')) return;
        $('rp-eng').replaceChildren(
          ...r
            .map((x) => {
              const s = pvSan(fen, x.pv, 8);
              if (!s.length) return null;
              const v = x.cp * w;
              return el(
                'button',
                {
                  title: 'Play this move',
                  onclick() {
                    const m = chess().move(s[0]);
                    play(sqi(m.from), sqi(m.to), mv(m).p);
                  },
                },
                el('b', {
                  className: 'mono',
                  textContent:
                    Math.abs(v) > 9000 ? `${v > 0 ? '' : '−'}M${10000 - Math.abs(v)}` : cp(v / 100),
                }),
                el('span', {
                  textContent: s
                    .map((m, i) => {
                      const k = line.length + i;
                      return (
                        (k % 2 === 0 ? k / 2 + 1 + '.' : i === 0 ? Math.floor(k / 2) + 1 + '...' : '') + m
                      );
                    })
                    .join(' '),
                }),
              );
            })
            .filter(Boolean),
        );
      }
    } catch (e) {
      console.warn(e);
      if (no === engNo && $('rp-eng'))
        $('rp-eng').replaceChildren(
          el('p', { className: 'sub', textContent: 'Stockfish could not start here.' }),
        );
    }
  }

  drive(B, {
    moves: () => (ch && S.querySelector('.rp-top') ? moves : []),
    sel: (v) => (v === undefined ? sel : ((sel = v), (hover = null), paint())),
    go: play,
    draw: () => drawing,
    mark(f, t, done) {
      if (!S.querySelector('.rp-top')) return;
      drag = done || t == null ? null : [f, t];
      if (done && t != null) toggleMark(f, t);
      paint();
    },
  });
  $('rp-back').onclick = back;
  $('rp-fwd').onclick = on;
  $('rp-start').onclick = () => jump(ch.start);
  $('rp-draw').onclick = () => {
    drawing = !drawing;
    sel = null;
    $('rp-draw').setAttribute('aria-pressed', drawing);
    paint();
  };
  $('rp-clear').onclick = () => {
    const p = pathOf(),
      m = docAt(p)?.marks || [];
    putPos(p, { marks: [] });
    paint();
    toast('Arrows cleared', () => {
      putPos(p, { marks: m });
      paint();
    });
  };
  $('rp-engine').onclick = () => {
    flush();
    engOn = !engOn;
    engNo++;
    tab = 'pos';
    draw();
  };
  addEventListener('pagehide', () => flush());
  VIEWS.repertoire = {
    async show() {
      if (!CH && !failed)
        try {
          CH = (await grab('library/openings.json')).chapters;
        } catch (e) {
          console.warn(e);
          failed = true;
          S.replaceChildren(
            el('p', {
              className: 'sum',
              textContent: 'The lines could not be loaded. Reload the page to try again.',
            }),
          );
          return;
        }
      if ($('view-repertoire').hidden) return;
      if (ch && S.querySelector('.rp-top')) return draw();
      const id = store.get('rep-open');
      id && chapters().some((c) => c.id === id) ? open(id) : home();
    },
    hide() {
      flush();
      engNo++;
      $('rp-toast').hidden = true;
    },
    key(e) {
      if (!ch || !S.querySelector('.rp-top')) return false;
      const f = {
        ArrowLeft: back,
        ArrowRight: on,
        ArrowUp: () => side(-1),
        ArrowDown: () => side(1),
        Home: () => jump(ch.start),
      }[e.key];
      if (f) {
        f();
        return true;
      }
    },
  };
}
