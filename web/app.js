{
  const $ = (i) => document.getElementById(i),
    el = (t, p = {}, ...k) => {
      const e = Object.assign(document.createElement(t), p);
      e.append(...k.filter((x) => x != null));
      return e;
    };
  const eng = new Engine();
  let POS = [],
    pi = 0,
    sample = null,
    col = null,
    dict = null,
    savedWhere = '',
    saved = {},
    notes = {},
    S = null,
    mode = 'move',
    busy = 0;
  const caps = { sample: runtime.model().then((x) => (sample = x)) };
  // where a position comes from: a classic game, or one of the player's own
  const sourceName = ({ source: s }) =>
    s.kind === 'own'
      ? s.opening.replace(/\s*\.{2,}.*$/, '')
      : `${s.white} v ${s.black}, ${s.event} ${s.year}`;
  const playedNote = (p) =>
    p.source.kind === 'own'
      ? `You played ${p.played.san}` +
        (p.source.time_spent != null ? ` after ${Math.round(p.source.time_spent)} seconds` : '') +
        `. The game was a ${p.source.result} on ${p.source.date}, ${sourceName(p)}.`
      : `${p.played.san} was played in ${sourceName(p)} (${p.source.result}).`;
  const P = () => POS[pi],
    me = () => P().side[0],
    draftKey = (id) => 'pb-draft-' + id;
  const store = {
    get(k) {
      try {
        return JSON.parse(localStorage.getItem(k));
      } catch {
        return null;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch {}
    },
    del(k) {
      try {
        localStorage.removeItem(k);
      } catch {}
    },
  };
  const fresh = () => ({
    lines: [[]],
    cur: 0,
    ply: 0,
    arrows: {},
    text: '',
    reply: '',
    ms: 0,
    phase: 'plan',
    view: null,
    out: null,
    att: null,
    tried: [],
    tab: 'summary',
  });
  const today = () => {
    const d = new Date();
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  };

  const prompts = makePrompts({ position: P, state: () => S, past: () => past() });

  // ---------- board ----------
  const gameAt = (moves, n, fen = P().fen) => {
    const g = new Chess(fen);
    for (const m of moves.slice(0, n)) if (!playMove(g, m)) break;
    return g;
  };
  // what the board shows: an evidence line, the play-out game, or the player's own line
  const shown = () =>
    S.view
      ? { moves: S.view.moves, ply: S.view.ply }
      : S.phase === 'talk' && S.tk
        ? S.tk
        : S.out
          ? { moves: S.out.moves, ply: S.out.ply }
          : { moves: S.lines[S.cur], ply: S.ply };
  const key = () => {
    const s = shown();
    return s.moves.slice(0, s.ply).join(' ');
  };
  let sel = null;
  function sqEl(f, r, flip) {
    const x = flip ? 7 - f : f,
      y = flip ? 7 - r : r;
    return { name: 'abcdefgh'[x] + (8 - y), light: (x + y) % 2 === 0 };
  }
  function drawBoard() {
    const s = shown(),
      g = gameAt(s.moves, s.ply, s.fen),
      flip = me() === 'b',
      box = $('squares');
    const hist = g.history({ verbose: true }).pop(),
      last = hist ? [hist.from, hist.to] : P().last;
    const targets = sel ? g.moves({ square: sel, verbose: true }).map((m) => m.to) : [];
    box.replaceChildren(
      ...Array.from({ length: 64 }, (_, i) => {
        const f = i % 8,
          r = i >> 3,
          q = sqEl(f, r, flip),
          pc = g.get(q.name);
        const d = el('div', {
          className: `sq ${q.light ? 'l' : 'd'}${last.includes(q.name) ? ' last' : ''}${sel === q.name ? ' sel' : ''}${targets.includes(q.name) ? ' dot' : ''}${pc ? ' has' : ''}`,
        });
        d.dataset.s = q.name;
        if (r === 7) d.append(el('i', { className: 'f', textContent: q.name[0] }));
        if (f === 0) d.append(el('i', { className: 'r', textContent: q.name[1] }));
        if (pc)
          d.append(
            el('img', {
              src: `vendor/pieces/${pc.color}${pc.type.toUpperCase()}.svg`,
              alt: '',
              draggable: false,
            }),
          );
        return d;
      }),
    );
    drawArrows();
    const side = g.turn() === 'w' ? 'White' : 'Black',
      you = me() === 'w' ? 'White' : 'Black';
    $('turn').textContent =
      `You are ${you}. ` +
      (g.in_checkmate()
        ? 'Checkmate.'
        : g.game_over()
          ? 'Drawn position.'
          : s.ply
            ? `${side} to move after ${s.moves[s.ply - 1]}.`
            : `${side} to move.`);
    $('board').setAttribute('aria-label', `Chess board, ${you} at the bottom. Position: ${g.fen()}`);
    $('board').setAttribute('role', 'group');
    $('step-back').disabled = s.ply < 1;
    $('step-fwd').disabled = s.ply >= s.moves.length;
    for (const m of ['move', 'draw']) $('mode-' + m).setAttribute('aria-pressed', mode === m);
    $('clear-arrows').disabled = !(S.arrows[key()] || []).length;
  }
  const xy = (q) => {
    const f = q.charCodeAt(0) - 97,
      r = 8 - q[1];
    return me() === 'b' ? [7.5 - f, 7.5 - r] : [f + 0.5, r + 0.5];
  };
  function drawArrows(tmp) {
    const list = [...(S.arrows[key()] || [])];
    let test;
    if (tmp) list.push(tmp);
    // after the verdict, the starting board shows the first tested move
    if (S.phase === 'done' && !S.out && !key() && S.a?.steps?.[0]) {
      const m = new Chess(P().fen).move(S.a.steps[0].move);
      if (m && !list.includes(m.from + m.to)) list.push((test = m.from + m.to));
    }
    $('arrows').innerHTML = list
      .map((a) => {
        const [x1, y1] = xy(a.slice(0, 2)),
          [x2, y2] = xy(a.slice(2, 4));
        if (x1 === x2 && y1 === y2)
          return `<circle cx="${x1}" cy="${y1}" r=".44" fill="none" style="stroke:var(--arrow)" stroke-width=".08"/>`;
        const L = Math.hypot(x2 - x1, y2 - y1),
          ux = (x2 - x1) / L,
          uy = (y2 - y1) / L,
          bx = x2 - ux * 0.38,
          by = y2 - uy * 0.38;
        const col = a === test ? 'var(--act)' : 'var(--arrow)';
        return `<g opacity=".88" style="fill:${col}" stroke="none"><path d="M${x1 + ux * 0.3} ${y1 + uy * 0.3}L${bx} ${by}" style="stroke:${col}" stroke-width=".15"/><path d="M${x2} ${y2}L${bx - uy * 0.24} ${by + ux * 0.24}L${bx + uy * 0.24} ${by - ux * 0.24}z"/></g>`;
      })
      .join('');
  }
  function tryMove(from, to) {
    const s = shown(),
      g = gameAt(s.moves, s.ply, s.fen),
      m = g.move({ from, to, promotion: 'q' });
    sel = null;
    if (!m) return drawBoard();
    if (S.view) {
      S.view = null;
      drawBoard();
      drawLines();
      return;
    }
    if (S.out) {
      if (S.out.busy || S.out.done || s.ply < s.moves.length) return drawBoard();
      S.out.moves.push(m.san);
      S.out.ply++;
      drawBoard();
      return outReply();
    }
    if (S.phase === 'talk' && S.tk) {
      const t = S.tk;
      if (t.ply < t.base) return drawBoard();
      t.moves = t.moves.slice(0, t.ply).concat(m.san);
      t.ply++;
      drawBoard();
      return drawLines();
    }
    if (S.phase !== 'plan') return drawBoard();
    const l = S.lines[S.cur];
    if (l[S.ply] !== m.san) {
      if (l.length > S.ply) S.tried = longest([...S.tried, [...l]]).slice(-40);
      l.length = S.ply;
      l.push(m.san);
    }
    S.ply++;
    drawBoard();
    drawLines();
    keep();
  }
  // keep only lines that aren't the start of a longer one
  const longest = (ls) => {
    const k = ls.map((l) => l.join(' '));
    return ls.filter(
      (l, i) => l.length && !k.some((o, j) => j !== i && (o.startsWith(k[i] + ' ') || (o === k[i] && j < i))),
    );
  };
  let drag = null;
  const sqAt = (e) => {
    const r = $('squares').getBoundingClientRect(),
      x = Math.floor(((e.clientX - r.left) / r.width) * 8),
      y = Math.floor(((e.clientY - r.top) / r.height) * 8);
    return x < 0 || y < 0 || x > 7 || y > 7 ? null : sqEl(x, y, me() === 'b').name;
  };
  $('board').addEventListener('contextmenu', (e) => e.preventDefault());
  $('board').addEventListener('pointerdown', (e) => {
    const q = sqAt(e);
    if (!q) return;
    e.preventDefault();
    $('board').focus({ preventScroll: true });
    $('board').setPointerCapture(e.pointerId);
    if (e.button === 2 || mode === 'draw') {
      drag = { arrow: true, from: q };
      return;
    }
    const s = shown(),
      g = gameAt(s.moves, s.ply, s.fen);
    if (sel && sel !== q && g.moves({ square: sel, verbose: true }).some((m) => m.to === q)) {
      const f = sel;
      return tryMove(f, q);
    }
    const pc = g.get(q);
    if (!pc || pc.color !== g.turn()) {
      sel = null;
      return drawBoard();
    }
    drag = { from: q, was: sel === q, x: e.clientX, y: e.clientY };
    sel = q;
    drawBoard();
  });
  $('board').addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (drag.arrow) {
      const q = sqAt(e);
      if (q) drawArrows(drag.from + q);
      return;
    }
    if (!drag.img && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) {
      const im = document.querySelector(`[data-s=${drag.from}] img`);
      if (!im) return;
      const w = im.getBoundingClientRect().width;
      drag.img = im.cloneNode();
      drag.w = w;
      drag.img.className = 'drag';
      drag.img.style.width = w + 'px';
      document.body.append(drag.img);
      im.style.opacity = 0.3;
    }
    if (drag.img) {
      drag.img.style.left = e.clientX - drag.w / 2 + 'px';
      drag.img.style.top = e.clientY - drag.w / 2 + 'px';
    }
  });
  const drop = (e) => {
    const d = drag;
    drag = null;
    if (!d) return;
    d.img?.remove();
    const q = sqAt(e);
    if (d.arrow) {
      if (!q || e.type === 'pointercancel') return drawArrows();
      const k = key(),
        a = d.from + q,
        l = (S.arrows[k] ||= []),
        i = l.indexOf(a);
      i < 0 ? l.push(a) : l.splice(i, 1);
      if (!l.length) delete S.arrows[k];
      drawBoard();
      return keep();
    }
    if (d.img && q && q !== d.from && e.type !== 'pointercancel') return tryMove(d.from, q);
    if (d.was && !d.img) sel = null;
    drawBoard();
  };
  $('board').addEventListener('pointerup', drop);
  $('board').addEventListener('pointercancel', drop);
  function step(n) {
    const s = S.view || S.out || (S.phase === 'talk' && S.tk) || S,
      len = shown().moves.length;
    s.ply = Math.max(0, Math.min(len, s.ply + n));
    sel = null;
    drawBoard();
    drawLines();
    markSan();
  }
  $('board').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      step(e.key === 'ArrowLeft' ? -1 : 1);
    }
  });
  $('step-back').onclick = () => step(-1);
  $('step-fwd').onclick = () => step(1);
  $('reset').onclick = () => {
    S.view = null;
    if (S.out) S.out.ply = 0;
    else if (S.phase === 'talk' && S.tk) {
      S.tk.moves.length = S.tk.base;
      S.tk.ply = S.tk.base;
    } else S.ply = 0;
    sel = null;
    drawBoard();
    drawLines();
    markSan();
  };
  $('clear-arrows').onclick = () => {
    delete S.arrows[key()];
    drawBoard();
    keep();
  };
  $('mode-move').onclick = () => {
    mode = 'move';
    drawBoard();
  };
  $('mode-draw').onclick = () => {
    mode = 'draw';
    sel = null;
    drawBoard();
  };

  const label = (i, fen = P().fen) => {
    const f = fen.split(' '),
      n = +f[5] + ((i + (f[1] === 'b' ? 1 : 0)) >> 1),
      w = (i + (f[1] === 'b' ? 1 : 0)) % 2 === 0;
    return w ? n + '. ' : i === 0 ? n + '… ' : '';
  };
  function drawLines() {
    const box = $('lines');
    if (S.view || S.out) {
      box.replaceChildren();
      return;
    }
    if (S.phase === 'talk' && S.tk) {
      const t = S.tk;
      box.replaceChildren(
        el(
          'div',
          { className: 'ln cur' },
          ...(t.moves.length
            ? t.moves.map((m, i) =>
                el('button', {
                  textContent: label(i, t.fen) + m,
                  className: t.ply === i + 1 ? 'at' : '',
                  onclick() {
                    t.ply = i + 1;
                    drawBoard();
                    drawLines();
                  },
                }),
              )
            : [
                el('span', {
                  className: 'sub',
                  textContent: 'Start position',
                }),
              ]),
        ),
      );
      return;
    }
    if (S.lines.length === 1 && !S.lines[0].length) {
      box.replaceChildren();
      return;
    }
    box.replaceChildren(
      ...S.lines.map((l, k) => {
        const d = el('div', { className: 'ln' + (k === S.cur ? ' cur' : '') });
        if (!l.length)
          d.append(
            el('span', {
              className: 'sub',
              textContent: 'No moves yet',
            }),
          );
        l.forEach((m, i) =>
          d.append(
            el('button', {
              textContent: label(i) + m,
              className: k === S.cur && S.ply === i + 1 ? 'at' : '',
              onclick() {
                S.cur = k;
                S.ply = i + 1;
                drawBoard();
                drawLines();
              },
            }),
          ),
        );
        if (S.phase === 'plan' && (l.length || S.lines.length > 1))
          d.append(
            el('button', {
              textContent: 'Remove',
              onclick() {
                S.lines.splice(k, 1);
                if (!S.lines.length) S.lines = [[]];
                S.cur = 0;
                S.ply = 0;
                drawBoard();
                drawLines();
                keep();
              },
            }),
          );
        return d;
      }),
    );
    if (S.phase === 'plan' && S.lines.every((l) => l.length) && S.lines.length < 4)
      box.append(
        el('button', {
          textContent: 'Show another line',
          onclick() {
            S.lines.push([]);
            S.cur = S.lines.length - 1;
            S.ply = 0;
            drawBoard();
            drawLines();
          },
        }),
      );
  }
  // ---------- drafts, saving ----------
  let since = Date.now();
  const lap = () => {
    if (S?.phase === 'plan' && !document.hidden) S.ms += Math.min(Date.now() - since, 6e5);
    since = Date.now();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (S?.phase === 'plan') S.ms += Math.min(Date.now() - since, 6e5);
    }
    since = Date.now();
  });
  const draft = () => ({
    lines: S.lines,
    cur: S.cur,
    ply: S.ply,
    arrows: S.arrows,
    tried: S.tried,
    text: $('plan').value,
    ms: S.ms,
  });
  function keep() {
    if (S.phase !== 'plan') return;
    lap();
    store.set(draftKey(P().id), draft());
  }
  $('plan').addEventListener('input', keep);
  const say = (t) => ($('save-state').textContent = t);
  let q = Promise.resolve();
  function put(id, data) {
    const body = JSON.parse(JSON.stringify(data));
    const r = q.then(async () => {
      if (!col) {
        say('Not saved. Your work is kept only until you close this page.');
        return false;
      }
      try {
        await col.doc(id).set(body);
        say(`Saved ${savedWhere}.`);
        return true;
      } catch (e) {
        console.warn(e);
        say('Could not save: ' + (e.message || e.code));
        return false;
      }
    });
    q = r;
    return r;
  }
  const saveAtt = () => {
    if (S.att) {
      saved[S.att.id] = S.att;
      strip();
      return put(S.att.id, S.att);
    }
  };
  let nt;
  $('note').addEventListener('input', () => {
    const id = P().id,
      v = $('note').value;
    notes[id] = v;
    store.set('pb-note-' + id, v);
    $('note-state').textContent = '';
    clearTimeout(nt);
    nt = setTimeout(async () => {
      if ((await put('note-' + id, { type: 'note', pos: id, text: v, at: Date.now() })) && P().id === id) {
        $('note-state').textContent = 'Note saved';
        store.del('pb-note-' + id);
      }
    }, 900);
  });

  // ---------- speech ----------
  let micFor = null;
  function micUI() {
    window.siteMusic?.hold(!!micFor);
    document.querySelectorAll('.mic').forEach((b) => {
      const on = micFor === b.dataset.for;
      b.classList.toggle('on', on);
      b.textContent = on ? 'Stop' : 'Speak';
    });
  }
  runtime.dictation().then((d) => {
    if (!d) return;
    dict = d;
    document.querySelectorAll('.mic').forEach((b) => {
      b.hidden = false;
      b.onclick = () => {
        if (micFor === b.dataset.for) {
          d.stop();
          return;
        }
        const start = () => {
          micFor = b.dataset.for;
          micUI();
          d.start().catch((e) => {
            micFor = null;
            micUI();
            $('partial-' + b.dataset.for).textContent =
              e?.code === 'not_granted'
                ? 'Speech is turned off for this page. You can type instead.'
                : 'Speech did not start. Try again, or type.';
          });
        };
        micFor ? d.stop().then(start, start) : start();
      };
    });
    d.onPartial(({ text }) => {
      if (micFor) $('partial-' + micFor).textContent = text;
    });
    d.onFinal(({ text }) => {
      const f = micFor || lastMic;
      if (!f) return;
      const t = $(f);
      t.value = (t.value.trimEnd() + ' ' + text.trim()).trimStart();
      $('partial-' + f).textContent = '';
      t.dispatchEvent(new Event('input'));
    });
    d.onState(({ state }) => {
      if (state === 'idle') {
        lastMic = micFor;
        micFor = null;
        micUI();
      }
    });
  });
  let lastMic = null;
  const stopMic = async () => {
    if (micFor && dict) await dict.stop().catch(() => {});
  };

  // ---------- asking Claude ----------
  const SAN = /\b(?:O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8])\b/g;
  function known(a) {
    const p = P(),
      s = new Set();
    const add = (l) => l?.forEach((m) => s.add(norm(m)));
    [
      ...p.best,
      p.threat,
      p.played,
      ...a.steps,
      ...a.steps.flatMap((x) => [
        x.better,
        ...(x.needs || []).map((n) => n.because),
        ...(x.needs || []).map((n) => n.because.better),
      ]),
      ...a.checks.flatMap((c) => c.problems.flatMap((x) => [x, x.better])),
      ...(a.extra || []),
    ].forEach((x) => add(x?.line));
    S.lines.forEach(add);
    for (const t of pieces(p.fen).split(/\s+/)) s.add(t);
    return s;
  }
  const unknown = (t, a) => {
    const k = known(a);
    return [...new Set((t.match(SAN) || []).filter((m) => !k.has(norm(m))))];
  };
  function para(tag, t, a) {
    const e = el(tag, { textContent: t }),
      u = unknown(t, a);
    if (u.length)
      e.append(
        ' ',
        el('span', { className: 'unchk', textContent: `(${u.join(', ')} not checked by Stockfish)` }),
      );
    return e;
  }

  const work = (t) => {
    $('progress').hidden = !t;
    $('progress').textContent = t || '';
  };
  // moves straight from the board, if the words name none
  function boardMoves() {
    const l = S.lines.find((l) => l.length);
    if (l) return l.filter((_, i) => i % 2 === 0);
    const g = new Chess(P().fen),
      out = [];
    for (const a of S.arrows[''] || []) {
      if (a.slice(0, 2) === a.slice(2)) continue;
      const c = g.moves({ verbose: true }).find((m) => m.from + m.to === a);
      if (c && !out.length) out.push(c.san);
      else if (out.length) out.push(a);
    }
    return out;
  }
  async function analyse(text) {
    const p = P(),
      a = { own: [], assessment: 'unstated', ideas: [], goal: '', steps: [], checks: [] };
    let read = null;
    if (sample && text)
      try {
        work('Reading your plan…');
        read = await sample.json(prompts.read(text), { modelTier: 'default' });
      } catch (e) {
        console.warn(e);
        a.err = e;
      }
    if (read) {
      a.own = (Array.isArray(read.own_moves) ? read.own_moves : []).map(String).slice(0, 6);
      if (['better', 'equal', 'worse'].includes(read.assessment)) a.assessment = read.assessment;
      a.ideas = (read.opponent_ideas || []).map(String).slice(0, 5);
      a.goal = String(read.goal || '');
    }
    if (!read) Object.assign(a, readWords(text, p.fen, p.side));
    if (!a.own.length) a.own = boardMoves();
    if (a.own.length)
      a.steps = await stressTest(eng, p.fen, a.own, p.best[0].cp, (n) =>
        work(`Testing your plan against Stockfish’s best defence, move ${n}…`),
      );
    for (const l of S.lines.filter((l) => l.length))
      a.checks.push({
        line: l,
        ...(await checkLine(eng, p.fen, l, p.best[0].cp, (n) =>
          work(`Checking the line you showed, move ${n}…`),
        )),
      });
    a.verdict = verdict(a);
    return a;
  }
  $('commit').onclick = async () => {
    if (busy) return;
    await stopMic();
    const text = $('plan').value.trim(),
      shownAny = S.lines.some((l) => l.length) || Object.keys(S.arrows).length;
    if (!text && !shownAny) {
      work('Say, type or show a plan first.');
      return;
    }
    lap();
    S.phase = 'busy';
    S.text = text;
    const st = S,
      p = P();
    busy = 1;
    lock();
    try {
      await caps.sample;
      const a = await analyse(text);
      if (S !== st) return;
      S.a = a;
      S.att = {
        type: 'attempt',
        v: 2,
        id: 'a-' + Date.now().toString(36),
        pos: p.id,
        at: Date.now(),
        day: today(),
        text,
        lines: S.lines.filter((l) => l.length),
        tried: S.tried.map((l) => l.join(' ')),
        arrows: Object.entries(S.arrows).map(([k, v]) => ({ after: k, list: v })),
        secs: Math.round(S.ms / 1000),
        result: slim(a),
        flagged: false,
        chat: [],
        open: true,
        queue: issues(a, P()),
        talk: [],
      };
      store.del(draftKey(p.id));
      saveAtt();
      if (S.att.queue.length) await nextQuestion(st);
      else await finish(st);
    } catch (e) {
      console.error(e);
      if (S === st) {
        if (S.att) {
          S.phase = 'done';
          S.att.open = false;
          saveAtt();
          return;
        }
        S.phase = 'plan';
        work(
          'The evaluation did not finish: ' +
            (e.message || e) +
            '. Your plan is still here, so you can commit again.',
        );
      }
    } finally {
      busy = 0;
      if (S === st && S.phase !== 'plan') work('');
      render();
    }
  };
  // ---------- the coach asks first ----------
  const past = () =>
    attempts()
      .filter((a) => a.id !== S.att?.id && !a.open)
      .slice(0, 8)
      .map(
        (a) =>
          `Position ${POS.findIndex((p) => p.id === a.pos) + 1} on ${a.day}: ${a.result?.verdict?.t}. Habit to build: ${HAB[a.result?.coach?.habit] || 'none'}.${a.think?.next ? ' Next step given: ' + a.think.next : ''}${a.takeaway ? ' Their own lesson: ' + a.takeaway : ''}`,
      )
      .join('\n') || 'none yet';
  async function nextQuestion(st) {
    const q = st.att.queue[st.att.talk.length];
    if (!q) return finish(st);
    work('Your coach is thinking of a question…');
    let text = '';
    if (sample)
      try {
        const r = await sample.json(prompts.question(q, st.att), { modelTier: 'complex' });
        text = String(r.question || '');
      } catch (e) {
        console.warn(e);
        if (e?.code === 'not_granted') return finish(st);
      }
    if (!text || leaks(text, q)) text = plainQ(q, P().side);
    if (S !== st) return;
    st.att.talk.push({ kind: q.kind, at: q.at, turns: [{ t: text }], tries: 0, found: null });
    openTalk(st);
    saveAtt();
  }
  // "What would they do if you passed?" is asked with the opponent to move
  const askFen = (q) => (q.kind === 'threat' ? flipTurn(P().fen) : P().fen);
  function openTalk(st) {
    const t = st.att.talk.at(-1);
    st.phase = 'talk';
    st.view = null;
    st.tk = { moves: [...t.at], ply: t.at.length, base: t.at.length, fen: askFen(t) };
    work('');
  }
  const msgs = (l) => l.map((m) => el('div', { className: 'msg ' + (m.me ? 'me' : 'it'), textContent: m.t }));
  const fold = (title, kids) => el('details', {}, el('summary', { textContent: title }), ...kids);
  // Only the coach's latest message is on screen. Everything said before it is folded away.
  function drawTalk() {
    const a = S.att,
      n = a.talk.length,
      t = a.talk.at(-1),
      all = a.talk.flatMap((k) => k.turns),
      i = all.findLastIndex((m) => !m.me),
      old = all.slice(0, i);
    $('talk-intro').textContent = `Question ${n} of ${a.queue.length}`;
    $('talk-now').textContent = all[i].t;
    $('talk-more').replaceChildren(
      ...(old.length ? [fold('Earlier in this conversation', msgs(old))] : []),
      fold('My original analysis', mine()),
    );
    const closed = t.found !== null;
    $('answer').hidden = closed;
    $('answer-send').textContent = closed
      ? n < a.queue.length
        ? 'Next question'
        : 'See the evaluation'
      : 'Answer';
    $('mic-answer').hidden = closed || !dict;
    $('answer-show').hidden = closed;
    $('answer-skip').hidden = closed && n >= a.queue.length;
  }
  // the player's own analysis: a short version, the lines they tried, and every word
  function mine() {
    const t = S.att,
      a = S.a || t.result || {},
      out = [];
    const short = [
      a.own?.length ? 'Your move: ' + a.own.join(', ') + '.' : '',
      a.goal ? 'Aim: ' + a.goal.replace(/\.$/, '') + '.' : '',
      a.ideas?.length ? 'Replies you considered: ' + a.ideas.join('; ') + '.' : '',
    ].filter(Boolean);
    if (short.length)
      out.push(el('h3', { textContent: 'In short' }), ...short.map((x) => el('p', { textContent: x })));
    const ls = longest([
      ...(t.lines || []),
      ...(t.tried || []).map((l) => l.split(' ')),
      ...(t.arrows || []).filter((x) => x.after).map((x) => x.after.split(' ')),
    ]);
    if (ls.length)
      out.push(el('h3', { textContent: 'Lines you looked at' }), ...ls.map((l) => sanRow('', null, l)));
    const parts = (t.text || '').match(/[^.!?]+[.!?]*\s*/g) || [],
      ps = [];
    for (let i = 0; i < parts.length; i += 5)
      ps.push(
        parts
          .slice(i, i + 5)
          .join('')
          .trim(),
      );
    const w = fold(
      'Everything you said',
      ps.length
        ? ps.map((x) => el('p', { textContent: x }))
        : [el('p', { className: 'sub', textContent: 'You showed this plan only on the board.' })],
    );
    w.open = (t.text || '').length < 900;
    out.push(w);
    return out;
  }
  // engine check of moves the player names in an answer, from the position on the board
  async function tryNamed(text, q) {
    const g = new Chess(askFen(q));
    for (const m of q.at) playMove(g, m);
    const fen = g.fen(),
      out = [],
      mine = g.turn() === me();
    for (const t of [...new Set(tokens(spokenMoves(text)))].slice(0, 8)) {
      if (out.length >= 3) break;
      const h = new Chess(fen),
        m = playMove(h, t);
      if (!m || out.some((o) => o.san === m.san)) continue;
      const r = await evalFor(eng, h, { ms: 450, depth: 15 });
      out.push({ san: m.san, cp: mine ? -r.cp : r.cp, line: pvSan(h.fen(), r.pv, 5) });
    }
    return out;
  }
  const namedTxt = (m) => `${m.san}: ${fmt(m.cp)} for the player, then ${m.line.join(' ')}`;
  async function answer() {
    await stopMic();
    if (busy) return;
    const st = S,
      a = st.att,
      t = a.talk.at(-1),
      q = a.queue[a.talk.length - 1];
    if (t.found !== null) {
      busy = 1;
      try {
        await (a.talk.length < a.queue.length ? nextQuestion(st) : finish(st));
      } finally {
        busy = 0;
        work('');
        render();
      }
      return;
    }
    const text = $('answer').value.trim(),
      mv = st.tk.moves.slice(st.tk.base);
    if (!text && !mv.length) {
      work('Say, type or play your answer first.');
      return;
    }
    busy = 1;
    $('answer-send').disabled = true;
    t.turns.push({
      me: true,
      t: text + (mv.length ? (text ? '\n' : '') + 'On the board: ' + mv.join(' ') : ''),
    });
    t.tries++;
    $('answer').value = '';
    try {
      work('Checking your answer…');
      const named = await tryNamed(text + ' ' + (mv[0] || ''), q);
      let board = '';
      if (mv.length) {
        const g = new Chess(st.tk.fen);
        for (const m of st.tk.moves) playMove(g, m);
        const r = await evalFor(eng, g, { ms: 600, depth: 16 });
        board = `They played ${mv.join(' ')}: ${fmt(g.turn() === me() ? r.cp : -r.cp)} for the player.`;
      }
      const last = t.tries >= 3,
        r = sample
          ? await sample.json(prompts.answer(q, t.turns, named.map(namedTxt), board, last), {
              modelTier: 'complex',
            })
          : grade(q, { text, named, tries: t.tries, side: P().side });
      let reply = String(r.reply || ''),
        f = r.found === 'yes';
      if (r.found === 'unclear') t.tries--;
      if (sample && !f && !last && (leaks(reply, q, text + ' ' + mv.join(' ')) || !reply))
        reply =
          'Not quite yet. ' +
          (q.kind === 'judge'
            ? 'Which side’s pieces are doing more, and whose king is safer?'
            : `List every check, capture and threat ${otherSide(P().side)} has in this position. Which one have you not looked at?`);
      t.turns.push({ t: reply || 'That’s it.' });
      if (f) t.found = true;
      else if (last && r.found !== 'unclear') t.found = false;
      if (t.found !== null) showSecret(st, q);
      else if (st.tk) {
        st.tk.moves.length = st.tk.base;
        st.tk.ply = st.tk.base;
      }
      work('');
    } catch (e) {
      console.warn(e);
      t.turns.pop();
      t.tries--;
      $('answer').value = text;
      work('No answer came back. Your answer is still in the box, so you can send it again.');
    } finally {
      busy = 0;
      $('answer-send').disabled = false;
      saved[a.id] = a;
      put(a.id, a);
      if (S === st) {
        render();
        $('talk').scrollIntoView({ block: 'nearest' });
      }
    }
  }
  const showSecret = (st, q) => {
    if (q.secret.length)
      st.tk = {
        moves: [...q.at, ...q.secret],
        ply: q.at.length + 1,
        base: q.at.length,
        fen: askFen(q),
      };
  };
  $('answer-send').onclick = answer;
  $('answer-show').onclick = () => {
    if (busy) return;
    const t = S.att.talk.at(-1),
      q = S.att.queue[S.att.talk.length - 1];
    t.found = false;
    t.shown = true;
    t.turns.push({
      t:
        q.kind === 'judge'
          ? `You are ${word(q.cp)} (${fmt(q.cp)}), not ${q.says}.`
          : `The move to see is ${q.secret[0]}: ${q.secret.join(' ')} (${fmt(q.cp)} for you). It is on the board now.`,
    });
    showSecret(S, q);
    saveAtt();
    render();
  };
  $('answer-skip').onclick = async () => {
    if (busy) return;
    await stopMic();
    const st = S;
    busy = 1;
    const t = S.att.talk.at(-1);
    if (t.found === null) {
      t.found = false;
      t.skipped = true;
    }
    try {
      await finish(st);
    } finally {
      busy = 0;
      work('');
      render();
    }
  };
  async function finish(st) {
    const a = st.a,
      att = st.att;
    st.phase = 'busy';
    st.view = null;
    st.tk = null;
    if (sample) {
      work('Writing the evaluation and reviewing your thinking…');
      const [c, t] = await Promise.allSettled([
        sample.json(prompts.review(att.text, a), { modelTier: 'complex' }),
        sample.json(prompts.thinking(att), { modelTier: 'complex' }),
      ]);
      if (c.status === 'fulfilled') a.coach = c.value;
      else {
        console.warn(c.reason);
        a.err = c.reason;
      }
      if (t.status === 'fulfilled') att.think = capThink(t.value, a, P());
      else console.warn(t.reason);
    }
    if (!a.coach) a.coach = localReview(a, P());
    att.result = slim(a);
    att.open = false;
    delete att.queue;
    st.phase = 'done';
    saved[att.id] = att;
    await put(att.id, att);
  }
  // ---------- quality of the thinking ----------
  const total = (t) => Object.keys(DIM).reduce((n, k) => n + (t.dims[k]?.s || 0), 0);
  const pips = (n) => {
    const d = el(
      'span',
      { className: 'pips' },
      ...[1, 2, 3].map((i) => el('i', { className: i <= n ? 'on' : '' })),
    );
    d.setAttribute('role', 'img');
    d.setAttribute('aria-label', `${LVL[n]}, ${n} of 3`);
    return d;
  };
  const dimRows = (t) =>
    el(
      'div',
      { className: 'dims' },
      ...Object.entries(DIM).flatMap(([k, v]) => [
        el('b', { textContent: v[0] }),
        pips(t.dims[k].s),
        el('span', { className: 'why', textContent: `${LVL[t.dims[k].s]}. ${t.dims[k].why}` }),
      ]),
    );
  const slim = (a) => ({
    own: a.own,
    assessment: a.assessment,
    ideas: a.ideas,
    goal: a.goal,
    steps: a.steps,
    checks: a.checks,
    verdict: a.verdict,
    coach: a.coach || null,
  });
  function lock() {
    const p = S.phase === 'plan';
    $('commit').disabled = !p;
    $('plan').readOnly = !p;
  }

  // ---------- results ----------
  function sanRow(tag, cp, line, note) {
    const d = el('div', { className: 'eline' });
    if (note) d.append(el('span', { className: 'tag', textContent: note }));
    if (cp != null) d.append(el('b', { textContent: fmt(cp) }));
    line.forEach((m, i) => {
      const b = el('button', {
        className: 'san',
        textContent: label(i) + m,
        onclick() {
          S.view = { moves: line, ply: i + 1 };
          drawBoard();
          drawLines();
          markSan();
        },
      });
      b._l = line;
      b._i = i + 1;
      d.append(b);
    });
    return d;
  }
  function markSan() {
    document
      .querySelectorAll('.san')
      .forEach((b) => b.classList.toggle('at', !!S.view && S.view.moves === b._l && S.view.ply === b._i));
  }
  // the move the verdict is about: the one that fails, or else the first one
  const tested = (a) => {
    const k = a.steps.find((s) => s.status === 'breaks') || a.steps[0];
    return k?.line?.length ? k : null;
  };
  const TABS = {
    summary: 'Summary',
    mine: 'My analysis',
    feedback: 'Feedback',
    lines: 'Lines',
    think: 'Thinking',
    ask: 'Ask the coach',
  };
  function drawResult() {
    const a = S.a,
      p = P(),
      box = $('result');
    box.hidden = false;
    const c = a.coach,
      th = S.att.think,
      ul = (l) => el('ul', {}, ...l.slice(0, 3).map((t) => para('li', String(t), a)));
    const bar = el(
      'div',
      { className: 'tabs', role: 'group' },
      ...Object.entries(TABS)
        .filter(
          ([k]) =>
            (k !== 'think' || th || S.att.talk?.length) && (k !== 'ask' || sample || S.att.chat?.length),
        )
        .map(([k, t]) => {
          const b = el('button', {
            textContent: t,
            onclick() {
              S.tab = k;
              S.view = null;
              drawBoard();
              drawLines();
              showTab();
              $('result').querySelector('[aria-pressed=true]')?.focus();
            },
          });
          b.setAttribute('aria-pressed', S.tab === k);
          return b;
        }),
    );
    bar.setAttribute('aria-label', 'Parts of the evaluation');
    box.replaceChildren(el('p', { className: 'verdict v-' + a.verdict.c, textContent: a.verdict.t }), bar);
    if (S.tab === 'mine') box.append(...mine());
    if (S.tab === 'summary') {
      const k = tested(a);
      if (k) box.append(sanRow('', k.cp ?? null, k.line, `${k.move} against the best replies`));
      if (c?.summary) box.append(para('p', String(c.summary), a));
      if (!c)
        box.append(
          el('p', {
            textContent:
              a.err?.code === 'not_granted'
                ? 'You turned off Claude for this page, so there is only the Stockfish test, without an explanation.'
                : 'The written explanation isn’t available right now. The Stockfish test still applies.',
          }),
        );
      const says = { better: 1, equal: 0, worse: -1 }[a.assessment],
        is = p.best[0].cp >= 40 ? 1 : p.best[0].cp <= -40 ? -1 : 0;
      if (says !== undefined)
        box.append(
          el('p', {
            textContent:
              says === is
                ? `You judged the position correctly: you are ${word(p.best[0].cp)}.`
                : `You called it ${a.assessment}, but you are ${word(p.best[0].cp)} here (${fmt(p.best[0].cp)}).`,
          }),
        );
      else
        box.append(
          el('p', {
            textContent: `You didn’t say who stands better. You are ${word(p.best[0].cp)} (${fmt(p.best[0].cp)}).`,
          }),
        );
      const h = c && HAB[c.habit];
      if (th?.next || h)
        box.append(
          el(
            'div',
            { className: 'habit' },
            h ? el('b', { textContent: h + '.' }) : null,
            th?.next ? el('p', { textContent: 'Next time: ' + th.next }) : null,
          ),
        );
    }
    if (S.tab === 'feedback') {
      if (c?.missed?.length) box.append(el('h3', { textContent: 'What you missed' }), ul(c.missed));
      if (c?.right?.length) box.append(el('h3', { textContent: 'What you read correctly' }), ul(c.right));
      if (c?.plan)
        box.append(el('h3', { textContent: 'What the position asks for' }), para('p', String(c.plan), a));
      if (!c)
        box.append(
          el('p', { className: 'sub', textContent: 'There is no written feedback for this attempt.' }),
        );
    }
    if (S.tab === 'think') {
      if (th)
        box.append(
          el('h3', { textContent: `How you thought: ${total(th)} of 18` }),
          dimRows(th),
          th.best ? el('p', { textContent: 'Best moment: ' + th.best }) : '',
          th.compare ? el('p', { textContent: th.compare }) : '',
        );
      else box.append(el('p', { className: 'sub', textContent: 'This attempt has no thinking review.' }));
      if (S.att.talk?.length)
        box.append(
          fold(
            `Questions: you found ${S.att.talk.filter((t) => t.found).length} of ${S.att.talk.length} yourself`,
            msgs(S.att.talk.flatMap((k) => k.turns)),
          ),
        );
      else if (S.att.v === 2)
        box.append(
          el('p', {
            className: 'sub',
            textContent: 'Nothing in your analysis was seriously wrong, so your coach had no questions.',
          }),
        );
      box.append(
        el('p', {
          className: 'sub',
          textContent: `You thought for ${S.att.secs < 90 ? S.att.secs + ' seconds' : Math.round(S.att.secs / 60) + ' minutes'}.`,
        }),
      );
    }
    if (S.tab === 'lines') {
      if (a.steps.length) {
        box.append(el('h3', { textContent: 'Your plan against the strongest replies' }));
        for (const s of a.steps) {
          for (const n of s.needs || [])
            box.append(
              sanRow(
                '',
                n.because.cp ?? null,
                n.because.line,
                n.because.status === 'unplayable'
                  ? `${n.because.move} isn’t possible yet, so ${n.move} comes first`
                  : `${s.move} at once fails, so ${n.move} comes first`,
              ),
            );
          box.append(
            sanRow(
              '',
              s.cp ?? null,
              s.line,
              {
                holds: `${s.move} holds`,
                costly: `${s.move} gives something away`,
                needs: `${s.move} works after that`,
                breaks: `${s.move} fails`,
                unplayable: `${s.move} can’t be played at this point${s.why ? ': ' + s.why : ''}`,
              }[s.status],
            ),
          );
          if (s.better && s.status !== 'needs')
            box.append(sanRow('', s.better.cp, s.better.line, 'Stronger here'));
        }
      }
      for (const k of a.checks)
        for (const x of k.problems)
          box.append(
            sanRow(
              '',
              x.better.cp,
              x.better.line,
              x.by === 'you'
                ? `In your line, ${x.move} was a mistake. Stronger:`
                : `Your line counts on ${x.move}. The better reply:`,
            ),
          );
      if (p.threat)
        box.append(
          el('h3', { textContent: 'What your opponent wants' }),
          el('p', {
            className: 'sub',
            textContent:
              'If you made no move at all, Stockfish would continue: ' +
              p.threat.line.join(' ') +
              ` (${fmt(p.threat.cp)} for you).`,
          }),
        );
      box.append(
        el('h3', { textContent: 'Stockfish’s own choices' }),
        ...p.best.slice(0, 3).map((b) => sanRow('', b.cp, b.line)),
      );
      box.append(
        el('h3', {
          textContent: p.source.kind === 'own' ? 'What happened in your game' : 'What the master played',
        }),
        sanRow('', p.played.cp, p.played.line, playedNote(p)),
      );
      if (/^https:\/\//.test(p.source.url))
        box.append(el('p', {}, el('a', { href: p.source.url, textContent: 'Open the game' })));
    }
  }
  function showTab() {
    drawResult();
    drawChat();
    $('lesson').hidden = S.tab !== 'summary';
    $('ask').hidden = S.tab !== 'ask';
    $('note-box').hidden = S.phase === 'talk' || (S.phase === 'done' && S.tab !== 'mine') || !!S.out;
    markSan();
  }
  function drawChat() {
    const l = S.att?.chat || [],
      i = l.findLastIndex((m) => !m.me),
      q = S.a?.coach?.question,
      msg = (m) => {
        const d = para('div', m.t, { ...S.a, extra: m.x || [] });
        d.className = 'msg ' + (m.me ? 'me' : 'it');
        return d;
      };
    $('chat').replaceChildren(
      ...(i >= 0
        ? [msg(l[i])]
        : q
          ? [
              el('p', { className: 'sub', textContent: 'One question to take it further:' }),
              para('p', String(q), S.a),
            ]
          : []),
    );
    $('chat-old').replaceChildren(
      ...(i > 0 ? [fold('Earlier in this conversation', l.slice(0, i).map(msg))] : []),
    );
  }
  $('send').onclick = async () => {
    await stopMic();
    const t = $('reply').value.trim();
    if (!t || busy || !S.att) return;
    if (!sample) {
      work('Claude isn’t available in this view, so replies can’t be answered.');
      return;
    }
    const st = S,
      a = S.a;
    busy = 1;
    $('send').disabled = true;
    st.att.chat.push({ me: true, t });
    $('reply').value = '';
    try {
      work('Checking what you said…');
      let x = [],
        own = [];
      try {
        const r = await sample.json(prompts.read(t), { modelTier: 'default' });
        own = (r.own_moves || []).map(String).slice(0, 5);
      } catch (e) {
        if (e?.code === 'not_granted') throw e;
      }
      if (own.length) {
        const s = await stressTest(eng, P().fen, own, P().best[0].cp);
        x = s
          .flatMap((z) => [z, z.better, ...(z.needs || []).map((n) => n.because)])
          .filter(Boolean)
          .map((z) => ({ line: z.line }));
        own = prompts.steps(s);
      } else own = 'none named';
      const hist = st.att.chat
        .slice(-7, -1)
        .map((m) => (m.me ? 'Player: ' : 'Coach: ') + m.t)
        .join('\n');
      const r = await sample(prompts.chat(a, hist, own, t), { modelTier: 'complex' });
      st.att.chat.push({ me: false, t: r.text.trim(), x });
      work('');
    } catch (e) {
      console.warn(e);
      st.att.chat.pop();
      $('reply').value = t;
      work(
        e?.code === 'not_granted'
          ? 'Claude is turned off for this page, so replies can’t be answered.'
          : 'No answer came back. Your message is still in the box, so you can send it again.',
      );
    } finally {
      busy = 0;
      $('send').disabled = false;
      if (S === st) drawChat();
      saved[st.att.id] = st.att;
      put(st.att.id, st.att);
    }
  };
  let tt;
  $('takeaway').addEventListener('input', () => {
    const a = S.att;
    if (!a) return;
    a.takeaway = $('takeaway').value;
    $('take-state').textContent = '';
    clearTimeout(tt);
    tt = setTimeout(async () => {
      saved[a.id] = a;
      if ((await put(a.id, a)) && S.att === a) $('take-state').textContent = 'Lesson saved';
    }, 900);
  });
  $('flag').onclick = () => {
    S.att.flagged = !S.att.flagged;
    $('flag').setAttribute('aria-pressed', S.att.flagged);
    saveAtt();
  };
  $('again').onclick = () => {
    if (busy) return;
    S.att.open = false;
    S = fresh();
    since = Date.now();
    $('plan').value = '';
    render();
    $('plan').focus();
  };
  $('next').onclick = () => go((pi + 1) % POS.length);

  // ---------- play it out ----------
  $('play').onclick = () => {
    if (busy) return;
    S.view = null;
    S.out = { moves: [], ply: 0, evals: [P().best[0].cp], busy: false, done: false };
    render();
    $('board').scrollIntoView({ block: 'nearest' });
  };
  async function outReply() {
    const o = S.out,
      g = gameAt(o.moves, o.moves.length);
    o.busy = true;
    drawOut();
    try {
      const r = await evalFor(eng, g, { ms: 700, depth: 18 });
      o.evals.push(-r.cp);
      if (!g.game_over() && r.pv[0]) {
        const m = playMove(g, r.pv[0]);
        if (S.out !== o) return;
        o.moves.push(m.san);
        o.ply = o.moves.length;
      }
      if (g.game_over()) o.done = true;
    } catch (e) {
      o.err = e.message;
    }
    o.busy = false;
    if (S.out === o) {
      drawBoard();
      drawOut();
      if (o.done) endOut();
    }
  }
  function drawOut() {
    const o = S.out,
      b = $('playout');
    b.hidden = !o;
    if (!o) return;
    b.replaceChildren(el('h2', { textContent: 'Play it out' }));
    if (!o.done) {
      b.append(
        el('p', {
          textContent: o.err
            ? 'The engine stopped: ' + o.err + '. Go back and try again.'
            : o.busy
              ? 'Stockfish is thinking…'
              : 'Your move. Stockfish plays the other side at full strength. The scores stay hidden until you stop.',
        }),
        el('p', { textContent: o.moves.map((m, i) => label(i) + m).join(' ') }),
        el(
          'div',
          { className: 'row' },
          el('button', {
            className: 'main',
            textContent: 'Stop and review',
            disabled: o.busy || !o.moves.length,
            onclick() {
              o.done = true;
              endOut();
            },
          }),
          el('button', {
            textContent: 'Back to the evaluation',
            disabled: o.busy,
            onclick() {
              S.out = null;
              render();
            },
          }),
        ),
      );
      return;
    }
    const a = o.evals[0],
      z = o.evals.at(-1);
    let w = { d: 0 };
    for (let i = 1; i < o.evals.length; i++) {
      const d = winp(o.evals[i - 1]) - winp(o.evals[i]);
      if (d > w.d) w = { d, i };
    }
    const g = gameAt(o.moves, o.moves.length);
    b.append(
      el('p', {
        className: 'verdict v-' + (winp(a) - winp(z) > 12 ? 'bad' : winp(a) - winp(z) > 5 ? 'warn' : 'good'),
        textContent: g.in_checkmate()
          ? g.turn() === me()
            ? 'You were checkmated'
            : 'You won by checkmate'
          : winp(a) - winp(z) > 12
            ? 'Your position got worse'
            : winp(z) - winp(a) > 5
              ? 'Your position improved'
              : winp(a) - winp(z) > 5
                ? 'You lost a little ground'
                : 'You kept your position',
      }),
      el('p', {
        textContent:
          `You started at ${fmt(a)} and finished at ${fmt(z)} after ${o.evals.length - 1} ${o.evals.length === 2 ? 'move' : 'moves'}.` +
          (w.d > 5
            ? ` The biggest slip was ${o.moves[(w.i - 1) * 2]}, from ${fmt(o.evals[w.i - 1])} to ${fmt(o.evals[w.i])}.`
            : ' No single move cost you much.'),
      }),
      sanRow('', null, o.moves),
      el(
        'div',
        { className: 'row' },
        el('button', { className: 'main', textContent: 'Play again', onclick: $('play').onclick }),
        el('button', {
          textContent: 'Back to the evaluation',
          onclick() {
            S.out = null;
            S.view = null;
            render();
          },
        }),
      ),
    );
  }
  function endOut() {
    const o = S.out;
    if (!o.kept && S.att) {
      o.kept = true;
      (S.att.outs ||= []).push({ moves: o.moves, evals: o.evals });
      saveAtt();
    }
    drawOut();
  }

  // ---------- pages ----------
  const attempts = () => Object.values(saved).sort((a, b) => b.at - a.at);
  function strip() {
    const done = new Set(attempts().map((a) => a.pos));
    $('strip').replaceChildren(
      ...POS.map((p, i) => {
        const b = el('button', {
          textContent: i + 1,
          className: done.has(p.id) ? 'done' : '',
          onclick() {
            go(i);
          },
        });
        b.setAttribute('aria-label', `Position ${i + 1}${done.has(p.id) ? ', tried' : ''}`);
        if (i === pi) b.setAttribute('aria-current', 'true');
        return b;
      }),
    );
  }
  function render() {
    sel = null;
    strip();
    drawBoard();
    drawLines();
    lock();
    const d = S.phase === 'done',
      tk = S.phase === 'talk';
    $('plan-panel').hidden = d || tk;
    $('talk').hidden = !tk;
    if (tk) drawTalk();
    $('result').hidden = !d || !!S.out;
    $('after').hidden = !d || !!S.out;
    $('note-box').hidden = d || tk;
    $('playout').hidden = !S.out;
    if (d && !S.out) {
      if (document.activeElement !== $('takeaway')) $('takeaway').value = S.att.takeaway || '';
      showTab();
      $('flag').setAttribute('aria-pressed', S.att.flagged);
    }
    if (S.out) drawOut();
    markSan();
  }
  function go(i, att) {
    if (busy) {
      work('Still working on this evaluation. One moment.');
      return;
    }
    if (micFor) dict.stop();
    if (S) keep();
    $('takeaway').blur();
    pi = i;
    S = fresh();
    since = Date.now();
    work('');
    $('reply').value = '';
    $('answer').value = '';
    $('take-state').textContent = '';
    att ||= attempts().find((a) => a.pos === P().id && a.open && a.queue);
    if (att) {
      S.phase = 'done';
      S.att = JSON.parse(JSON.stringify(att));
      S.a = { ...S.att.result };
      S.lines = att.lines?.length ? S.att.lines : [[]];
      for (const x of att.arrows || []) S.arrows[x.after] = [...x.list];
      S.text = S.att.text;
      if (S.att.open) {
        if (S.att.talk?.length) openTalk(S);
        else {
          S.att.open = false;
        }
      }
    } else {
      const d = store.get(draftKey(P().id));
      if (d) {
        Object.assign(S, {
          lines: d.lines || [[]],
          cur: d.cur || 0,
          ply: d.ply || 0,
          arrows: d.arrows || {},
          tried: d.tried || [],
          ms: d.ms || 0,
        });
        S.text = d.text || '';
      }
    }
    $('plan').value = S.text;
    $('note').value = store.get('pb-note-' + P().id) ?? notes[P().id] ?? '';
    $('note-state').textContent = '';
    $('note-box').open = !!$('note').value && S.phase === 'done';
    scrollTo(0, 0);
    store.set('pb-at', P().id);
    render();
  }
  function tab(n) {
    $('view-board').hidden = n;
    $('view-notebook').hidden = !n;
    if (n) notebook();
  }
  // the address picks the page: #memory, #some-position-id, or nothing for the board as you left it
  const asked = () => POS.findIndex((p) => p.id === location.hash.slice(1));
  addEventListener('hashchange', () => {
    tab(location.hash === '#memory');
    if (asked() >= 0) go(asked());
  });
  $('search').oninput = notebook;
  function mini(p) {
    const g = new Chess(p.fen),
      b = p.side === 'black';
    return el(
      'div',
      { className: 'mini' },
      ...Array.from({ length: 64 }, (_, i) => {
        const s = sqEl(i % 8, i >> 3, b),
          c = g.get(s.name),
          d = el('div', { className: 'sq ' + (s.light ? 'l' : 'd') });
        if (c) d.append(el('img', { src: `vendor/pieces/${c.color}${c.type.toUpperCase()}.svg`, alt: '' }));
        return d;
      }),
    );
  }
  function notebook() {
    const s = $('search').value.trim().toLowerCase(),
      all = attempts(),
      count = {};
    for (const a of all) {
      const h = a.result?.coach?.habit;
      if (HAB[h] && h !== 'none') count[h] = (count[h] || 0) + 1;
    }
    const top = Object.entries(count)
      .sort((a, b) => b[1] - a[1])
      .filter((x) => x[1] > 1)
      .slice(0, 3);
    const rated = all.filter((a) => a.think).reverse(),
      qs = all.flatMap((a) => a.talk || []),
      lessons = all.filter((a) => a.takeaway),
      avg = (l, k) => l.reduce((n, a) => n + a.think.dims[k].s, 0) / l.length;
    $('thinking').replaceChildren(
      ...(rated.length && !s
        ? [
            el(
              'section',
              { className: 'think' },
              el('h3', { textContent: 'Quality of your analyses' }),
              el('p', {
                className: 'sub',
                textContent:
                  rated.length < 6
                    ? `${rated.length} rated so far. A trend appears after six.`
                    : `Your first three compared with your latest three. Bars run from oldest to newest.`,
              }),
              el(
                'div',
                { className: 'dims' },
                ...Object.entries(DIM).flatMap(([k, v]) => {
                  const h = el(
                      'span',
                      { className: 'hist' },
                      ...rated.slice(-6).map((a) => {
                        const i = el('i');
                        i.style.height = (a.think.dims[k].s / 3) * 100 + '%';
                        return i;
                      }),
                    ),
                    now = avg(rated.slice(-3), k),
                    was = avg(rated.slice(0, 3), k);
                  h.setAttribute('aria-hidden', 'true');
                  return [
                    el('b', { textContent: v[0] }),
                    h,
                    el('span', {
                      className: 'why',
                      textContent:
                        (rated.length < 2 ? `${now} of 3` : `${now.toFixed(1)} of 3 lately`) +
                        (rated.length < 6
                          ? ''
                          : now - was >= 0.5
                            ? `, up from ${was.toFixed(1)}`
                            : was - now >= 0.5
                              ? `, down from ${was.toFixed(1)}`
                              : ', steady'),
                    }),
                  ];
                }),
              ),
              el('p', {
                textContent:
                  `Latest: ${total(rated.at(-1).think)} of 18.` +
                  (qs.length
                    ? ` You found ${qs.filter((t) => t.found).length} of ${qs.length} flaws yourself when asked.`
                    : ''),
              }),
              rated.at(-1).think.next
                ? el('p', {}, el('b', { textContent: 'Work on next: ' }), rated.at(-1).think.next)
                : null,
            ),
          ]
        : []),
      ...(top.length && !s
        ? [
            el(
              'div',
              { className: 'habit' },
              el('b', { textContent: 'What keeps coming up in your thinking' }),
              el(
                'ul',
                {},
                ...top.map(([h, n]) =>
                  el('li', { textContent: `${HAB[h]} (${n} of ${all.length} analyses)` }),
                ),
              ),
            ),
          ]
        : []),
      ...(lessons.length && !s
        ? [
            el('h3', { textContent: 'Your own lessons' }),
            el('ul', {}, ...lessons.map((a) => el('li', { textContent: a.takeaway }))),
          ]
        : []),
    );
    const rows = [];
    POS.forEach((p, i) => {
      const at = all.filter((a) => a.pos === p.id),
        n = notes[p.id] || '';
      if (!at.length && !n) return;
      const hay = [
        n,
        at.length ? sourceName(p) : '',
        p.structure,
        ...at.map((a) =>
          JSON.stringify([a.text, a.takeaway, a.think, a.talk, a.result?.verdict, a.result?.coach, a.chat]),
        ),
      ]
        .join(' ')
        .toLowerCase();
      if (s && !hay.includes(s)) return;
      rows.push(
        el(
          'div',
          { className: 'entry' },
          mini(p),
          el(
            'div',
            {},
            el('b', { textContent: `Position ${i + 1}` + (at.length ? `, ${sourceName(p)}` : '') }),
            n
              ? el('p', { textContent: 'Note: ' + (n.length > 280 ? n.slice(0, 280).trimEnd() + '…' : n) })
              : null,
            ...at.map((a) =>
              el(
                'div',
                {},
                el('p', {
                  textContent:
                    (a.text?.length > 280 ? a.text.slice(0, 280).trimEnd() + '…' : a.text) ||
                    'Shown on the board: ' + (a.result?.own || []).join(', '),
                }),
                el(
                  'div',
                  { className: 'row' },
                  el('b', {
                    className: 'v-' + a.result.verdict.c,
                    textContent: a.open ? 'Questions waiting for you' : a.result.verdict.t,
                  }),
                  a.think ? el('span', { textContent: `Thinking ${total(a.think)} of 18` }) : null,
                  el('span', {
                    className: 'sub',
                    textContent: a.day + (a.flagged ? ', marked as wrong' : ''),
                  }),
                  el('button', {
                    textContent: 'Open',
                    onclick() {
                      if (busy) return;
                      location.hash = 'board';
                      go(i, a);
                    },
                  }),
                ),
              ),
            ),
          ),
        ),
      );
    });
    $('entries').replaceChildren(
      ...(rows.length
        ? rows
        : [
            el('p', {
              textContent: s
                ? 'Nothing matches that search.'
                : 'Your plans, evaluations and notes will collect here after your first position.',
            }),
          ]),
    );
  }

  async function start() {
    try {
      const r = await fetch('positions.json');
      if (!r.ok) throw new Error(r.status);
      POS = await r.json();
    } catch (e) {
      work('The positions could not be loaded. Reload the page to try again.');
      return;
    }
    // carry on where you left off, unless the address names a position
    const at = asked() < 0 ? POS.findIndex((p) => p.id === store.get('pb-at')) : asked();
    go(at < 0 ? 0 : at);
    tab(location.hash === '#memory');
    $('engine-state').textContent = 'Loading Stockfish…';
    eng.start().then(
      () => ($('engine-state').textContent = eng.kind + ' is ready.'),
      () =>
        ($('engine-state').textContent =
          'Stockfish could not start in this browser, so plans can’t be tested.'),
    );
    const slow = setTimeout(() => say('Your saved work can’t be reached yet.'), 10000);
    const saves = await runtime.saves().catch(() => null);
    if (!saves) {
      clearTimeout(slow);
      say('Nothing will be saved in this view.');
      return;
    }
    const c = saves.col;
    col = c;
    savedWhere = saves.where;
    c.onSnapshot(
      (s) => {
        if (!s.metadata.fromCache) {
          clearTimeout(slow);
          if ($('save-state').textContent.includes('reached')) say('');
        }
        for (const d of s.docs) {
          const v = d.data();
          if (v.type === 'note') notes[v.pos] = v.text;
          else if (v.type === 'attempt' && v.id !== S.att?.id) saved[v.id] = v;
        }
        if (
          S.phase === 'plan' &&
          !busy &&
          !$('plan').value &&
          !S.lines[0].length &&
          attempts().some((a) => a.pos === P().id && a.open && a.queue)
        )
          go(pi);
        strip();
        if (
          document.activeElement !== $('note') &&
          store.get('pb-note-' + P().id) == null &&
          !$('note').value
        )
          $('note').value = notes[P().id] || '';
        if (!$('view-notebook').hidden) notebook();
      },
      (e) => {
        clearTimeout(slow);
        say('Your saved work can’t be reached: ' + e.message);
      },
    );
  }
  addEventListener('pagehide', () => S && keep());
  start();
}
