// The map, in words: every opening, variation and game is a name floating in space, and lines join the ones whose pawns look alike.
// Drag turns it any way you like, a right or shift drag (or two fingers) moves it, the wheel zooms. A name you come close to opens into the names inside it.
{
  const cv = $('sky'),
    cx = cv.getContext('2d'),
    GA = Math.PI * (3 - Math.sqrt(5)),
    PLY = 30;
  let N = [],
    W = 0,
    H = 0,
    dpr = 1,
    F = 1100,
    cam = { x: 0, y: 0, z: 0, d: 1200, ox: 0, oy: 0, asp: 1.4 },
    M = [1, 0, 0, 0, 1, 0, 0, 0, 1],
    to = null,
    drift = true,
    spin = null,
    group = 'fam',
    root = null,
    cur = null,
    focus = null,
    rel = [],
    links = [],
    lens = 'all',
    hits = null,
    isle = null,
    hov = null,
    raf = 0,
    ink = {},
    ready = false,
    move = null,
    tags = [],
    ghost = [];
  const probe = el('i', { hidden: true });
  document.body.append(probe);
  const paint = (n) => {
    probe.style.color = `var(${n})`;
    return getComputedStyle(probe).color;
  };
  const inks = () => {
    ink = {
      0: paint('--lost'),
      1: paint('--drew'),
      2: paint('--won'),
      ink: paint('--ink'),
      soft: paint('--soft'),
      bg: paint('--bg'),
      act: paint('--act'),
      l: paint('--l'),
      d: paint('--d'),
    };
    kick();
  };
  const bits = (b, w) => {
    const o = [0, 0, 0, 0];
    for (let s = 8; s < 56; s++) {
      const p = b[s];
      if (p !== 1 && p !== 7) continue;
      const mine = (p === 1) === w,
        q = w ? s : s ^ 56;
      o[(mine ? 0 : 2) + (q > 31 ? 1 : 0)] |= 1 << (q & 31);
    }
    return o;
  };
  const pop = (x) => {
    x -= (x >>> 1) & 0x55555555;
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0xf0f0f0f) * 0x1010101) >>> 24;
  };
  function study() {
    // compact features for similarity, read off the first 60 half-moves
    for (const g of G) {
      const b = START.slice(),
        k = [],
        pw = [];
      let q = 0,
        cw = 0,
        cb = 0;
      for (let i = 0; i < Math.min(g.n, 60); i++) {
        const f = g.from(i),
          t = g.to(i),
          p = b[f];
        if ((p === 6 || p === 12) && Math.abs((f & 7) - (t & 7)) === 2) {
          if (p === 6) cw = t > f ? 1 : 2;
          else cb = t > f ? 1 : 2;
        }
        if (b[t] === 5 || b[t] === 11) q = q || i + 1;
        put(b, f, t, g.promo(i));
        if (i < 24) k.push(keyOf(b, i % 2 === 0));
        if (i === 23 || i === 37 || i === 51) pw.push(bits(b, g.white));
      }
      if (!pw.length) pw.push(bits(b, g.white));
      g.f = { k, pw, q: q || 99, me: g.white ? cw : cb, op: g.white ? cb : cw };
    }
  }
  const jac = (a, b) => {
    let i = 0,
      u = 0;
    for (let k = 0; k < 4; k++) {
      i += pop(a[k] & b[k]);
      u += pop(a[k] | b[k]);
    }
    return u ? i / u : 0;
  };
  function alike(a, b) {
    const A = a.f,
      B = b.f;
    let d = 0;
    if (a.white === b.white)
      for (let p = Math.min(A.k.length, B.k.length) - 1; p >= 2; p--)
        if (A.k[p] === B.k[p]) {
          d = p + 1;
          break;
        }
    let s = 0,
      w = 0;
    for (let i = 0; i < 3; i++) {
      const x = A.pw[i],
        y = B.pw[i];
      if (!x || !y) {
        if (x || y) w += 0.5;
        continue;
      }
      s += jac(x, y);
      w++;
    }
    const pawns = Math.max(0, (s / w - 0.4) / 0.6),
      op = Math.min(1, d / 18) ** 0.7;
    let st = 0;
    st +=
      (A.me === B.me ? 0.14 : 0) +
      (A.op === B.op ? 0.14 : 0) +
      0.22 * Math.max(0, 1 - Math.abs(Math.min(A.q, 60) - Math.min(B.q, 60)) / 30) +
      0.15 * Math.max(0, 1 - Math.abs(a.n - b.n) / 60) +
      (a.out === b.out ? 0.12 : 0) +
      (a.how === b.how ? 0.08 : 0);
    if (a.checked && b.checked)
      st += 0.15 * Math.max(0, 1 - (Math.abs(a.low - b.low) + Math.abs(a.high - b.high)) / 80);
    else st += 0.05;
    return { pawns, op, st, d, all: 0.5 * pawns + 0.32 * op + 0.18 * st };
  }
  const LENS = {
    all: (x) => x.all,
    pawns: (x) => x.pawns * 0.96 + x.all * 0.04,
    op: (x) => x.op * 0.93 + x.all * 0.07,
    story: (x) => x.st * 0.97 + x.all * 0.03,
  };
  const why = (a, b, x) => {
    const o = [];
    if (x.d >= 5) o.push(`same position after ${Math.ceil(x.d / 2)} moves`);
    if (x.pawns > 0.72) o.push('almost the same pawns');
    else if (x.pawns > 0.45) o.push('similar pawns');
    if (a.str === b.str && !o.length) o.push('same structure');
    if (a.f.me && a.f.me === b.f.me && a.f.op === b.f.op && o.length < 2) o.push('same castling');
    if (!o.length) o.push(a.str === b.str ? 'same structure' : 'similar course');
    return o.slice(0, 2).join(', ');
  };

  // Detail comes with zoom, as on a street map: groups, then the openings inside them, then variations, then single games.
  const variation = (g) => {
    const f = g.fam.replace(/^Sicilian: /, '');
    let v = g.name;
    if (v.startsWith(f)) v = v.slice(f.length);
    v = v
      .replace(/^( (Defense|Opening|Game|Attack|System))+/, '')
      .replace(/ Variation$/, '')
      .trim();
    return v && !/^(Game|Defense|Opening)$/.test(v) ? v : f;
  };
  // A tree of names. Each one owns a ball of space around it, and the names inside it sit on that ball.
  const shown = (g) => !hits || (hits.get(g) || 0) > 0.12;
  const KEYS = () =>
    ({
      str: [(g) => g.str, (g) => g.fam, variation],
      match: [(g) => g.match, (g) => g.fam],
      fam: [(g) => g.fam, variation, (g) => g.str],
    })[group];
  const clean = (k) => k.replace(/ \(.*\)/, '').replace(/^Sicilian: /, 'Sicilian ');
  function centroid(f) {
    const m = (f.m = new Float32Array(128));
    for (const n of f.a) {
      const w = n.g.f.pw[0];
      for (let i = 0; i < 128; i++) if ((w[i >> 5] >>> (i & 31)) & 1) m[i]++;
    }
    let s = 0;
    for (const v of m) s += v * v;
    s = Math.sqrt(s) || 1;
    for (let i = 0; i < 128; i++) m[i] /= s;
  }
  function grow(p, lv) {
    // fill a name with what is inside it: smaller groups, or the games themselves
    const K = KEYS();
    let L = null;
    for (; lv < K.length && p.a.length > 30; lv++) {
      const M = new Map(),
        key = K[lv];
      for (const n of p.a) {
        const k = key(n.g);
        M.has(k) || M.set(k, []);
        M.get(k).push(n);
      }
      if (
        M.size < 2 ||
        (lv < K.length - 1 && Math.max(...[...M.values()].map((a) => a.length)) > p.a.length * 0.8)
      )
        continue;
      const most = lv ? 16 : 32,
        min = Math.max(3, p.a.length * (lv ? 0.012 : 0.003));
      L = [...M].sort((x, y) => y[1].length - x[1].length);
      const keep = L.filter(([, a], i) => a.length >= min && i < most),
        odd = L.filter((x) => !keep.includes(x)).flatMap((x) => x[1]);
      if (odd.length)
        keep.push([lv ? 'Rare lines' : group === 'str' ? 'Rare structures' : 'Rare openings', odd]);
      L = keep.map(([k, a]) => ({
        k,
        t: k === p.k ? `Other ${clean(k)}` : clean(k),
        a,
        up: p,
        to: [],
        v: 0,
      }));
      break;
    }
    if (L) {
      for (const f of L) {
        f.a.sort((x, y) => y.g.quality - x.g.quality);
        centroid(f);
      }
      knit(p, L);
      p.kids = L;
      p.w = L.map((f) => f.a.length);
      p.odd = L.map((f) => /^(Rare |Other )/.test(f.t));
    } else {
      p.kids = p.a.map((n) => ({ n, t: n.g.pair, up: p, to: [], v: 0 }));
      p.ties = [];
      p.w = p.a.map((n) => Math.max(1, (n.g.quality - 84) / 2));
      p.games = true;
    }
    place(p);
    if (L) for (const f of L) grow(f, lv + 1);
  }
  const affin = (L) => {
    const mean = new Float32Array(128);
    L.forEach((f) => f.m.forEach((v, i) => (mean[i] += v / L.length)));
    return (a, b) => {
      let s = 0,
        x = 0,
        y = 0;
      for (let i = 0; i < 128; i++) {
        const p = a.m[i] - mean[i],
          q = b.m[i] - mean[i];
        s += p * q;
        x += p * p;
        y += q * q;
      }
      return s / Math.sqrt(x * y || 1);
    };
  };
  // Lines: the strongest ties that join every name to the rest, plus each one's closest match.
  function knit(p, L) {
    const aff = affin(L),
      E = [];
    p.aff = L.map(() => []);
    for (let i = 0; i < L.length; i++)
      for (let j = i + 1; j < L.length; j++) {
        const w = aff(L[i], L[j]);
        p.aff[i][j] = p.aff[j][i] = w;
        E.push([w, L[i], L[j]]);
      }
    E.sort((a, b) => b[0] - a[0]);
    p.ties = [];
    const top = new Map(L.map((f) => [f, f])),
      up = (f) => {
        while (top.get(f) !== f) f = top.get(f);
        return f;
      };
    for (const [w, a, b] of E) {
      const A = up(a),
        B = up(b);
      if (A !== B || (a.to.length < 2 && b.to.length < 2 && w > 0.25)) {
        top.set(A, B);
        p.ties.push({ a, b, w: Math.max(0.1, Math.min(1, w)) });
        a.to.push(b);
        b.to.push(a);
      }
    }
  }
  // Names sit at even heights around the ball, so they rarely cover each other. Big names go near the middle, related ones side by side.
  let asp = 1.4;
  function place(p) {
    const n = p.kids.length,
      S = [];
    for (let i = 0; i < n; i++) {
      const v = n === 1 ? 0 : 1 - (2 * (i + 0.5)) / n,
        q = n === 1 ? 0 : Math.sqrt(1 - v * v);
      S.push([Math.cos(i * GA) * q, -v, Math.sin(i * GA) * q]);
    }
    const top = Math.max(...p.w.filter((_, i) => !p.odd?.[i]), p.games ? 6 : 1);
    p.kids.forEach(
      (f, i) => (f.big = p.odd?.[i] ? Math.min(0.4, Math.sqrt(p.w[i] / top)) : Math.sqrt(p.w[i] / top)),
    );
    S.sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]));
    const at = p.kids.map((_, i) => i).sort((a, b) => p.w[b] - p.w[a]),
      slot = [];
    at.forEach((k, i) => (slot[k] = S[i]));
    if (p.aff && n > 3 && n < 40) {
      const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
        cost = (i, s, j) => {
          let c = p.kids[i].big * Math.abs(s[1]) * n * 0.35;
          for (let k = 0; k < n; k++)
            if (k !== i && k !== j) c += Math.max(0, p.aff[i][k]) ** 2 * D(s, slot[k]);
          return c;
        };
      for (let r = 0, go = true; r < 8 && go; r++) {
        go = false;
        for (let i = 0; i < n; i++)
          for (let j = i + 1; j < n; j++)
            if (
              cost(i, slot[j], j) + cost(j, slot[i], i) <
              cost(i, slot[i], j) + cost(j, slot[j], i) - 1e-6
            ) {
              [slot[i], slot[j]] = [slot[j], slot[i]];
              go = true;
            }
      }
    }
    p.kids.forEach((f, i) => {
      const s = slot[i];
      f.x = p.x + s[0] * p.r;
      f.y = p.y + s[1] * p.r;
      f.z = p.z + s[2] * p.r;
      f.r = p.r * 0.16;
      f.big0 = f.big;
    });
  }
  const stage = () => {
    const v = view(W > 760 ? 30 : 20);
    return (v.h / 2) * 0.88;
  }; // how far the ball reaches up and down on screen
  function layout() {
    fade();
    for (const n of N) n.on = shown(n.g);
    root = { k: '', t: '', a: N.filter((n) => n.on), x: 0, y: 0, z: 0, r: 300, to: [], ties: [], kids: [] };
    root.a.sort((x, y) => (hits ? hits.get(y.g) - hits.get(x.g) : 0) || y.g.quality - x.g.quality);
    if (root.a.length) grow(root, 0);
    isle = null;
    cur = root;
    hov = null;
    sift();
  }
  // Play into it: moves on the small board leave only the names you can still reach, sized by the games through that position.
  // Positions are compared, not move orders, so transpositions count.
  let line = [],
    pos = new Chess(),
    picked = null,
    through = [],
    open = store.get('map-board') ? store.get('map-board') === '1' : innerWidth > 760;
  const cells = () => {
    const b = new Int8Array(64);
    pos.board().forEach((r, y) =>
      r.forEach((q, x) => {
        if (q) b[(7 - y) * 8 + x] = 'pnbrqk'.indexOf(q.type) + 1 + (q.color === 'b' ? 6 : 0);
      }),
    );
    return b;
  };
  const keysTo = (g, n) => {
    if (n <= g.f.k.length || g.n <= g.f.k.length) return g.f.k;
    if (!g._keys) {
      const b = START.slice();
      g._keys = [];
      for (let i = 0; i < g.n; i++) {
        put(b, g.from(i), g.to(i), g.promo(i));
        g._keys.push(keyOf(b, i % 2 === 0));
      }
    }
    return g._keys;
  };
  const got = (f) => f.got || f.a;
  function sift() {
    if (focus) return;
    const key = line.length ? keyOf(cells(), pos.turn() === 'b') : 0,
      ok = (n) => keysTo(n.g, line.length).includes(key);
    const mark = (p, a) => {
      const own = p.games && line.length ? new Set(a) : null;
      for (const f of p.kids) {
        if (!line.length) f.got = null;
        else if (f.kids) f.got = a.length ? f.a.filter((n) => live.has(n)) : [];
        f.gone = line.length ? (f.kids ? !f.got.length : !own.has(f.n)) : false;
        f.goal = null;
      }
      if (line.length && !p.games) {
        const top = Math.max(1, ...p.kids.filter((_, i) => !p.odd[i]).map((f) => f.got.length));
        p.kids.forEach((f, i) => (f.goal = Math.min(p.odd[i] ? 0.4 : 1, Math.sqrt(f.got.length / top))));
      }
      for (const f of p.kids) if (f.kids) mark(f, got(f));
    };
    through = line.length ? root.a.filter(ok) : root.a;
    const live = new Set(through);
    mark(root, through);
    little();
  }
  // The deepest name that still holds nearly all of those games: where the map goes as you play.
  const aim = () => {
    let p = root;
    if (!line.length || focus) return p;
    for (;;) {
      const f = p.kids.find((f) => f.kids && got(f).length >= through.length * 0.9);
      if (!f || !through.length) return p;
      p = f;
    }
  };
  const nextMove = () => {
    const c = new Map(),
      m = pos.moves({ verbose: true }),
      k = line.length ? keyOf(cells(), pos.turn() === 'b') : 0;
    for (const { g } of through) {
      const i = line.length ? keysTo(g, line.length).indexOf(k) + 1 : 0;
      if (i < g.n) {
        const u = g.from(i) * 64 + g.to(i);
        c.set(u, (c.get(u) || 0) + 1);
      }
    }
    const u = [...c].sort((a, b) => b[1] - a[1])[0]?.[0];
    return u == null ? null : m.find((x) => x.from === sqn(u >> 6) && x.to === sqn(u & 63));
  };
  function little() {
    const h = pos.history({ verbose: true }).at(-1),
      n = through.length;
    board($('mp-board'), cells(), {
      coords: false,
      sel: picked,
      last: h ? [sqi(h.from), sqi(h.to)] : null,
      dots:
        picked != null
          ? new Set(
              pos
                .moves({ verbose: true })
                .filter((m) => m.from === sqn(picked))
                .map((m) => sqi(m.to)),
            )
          : null,
    });
    $('mp-say').replaceChildren(
      el('b', {
        textContent: line.length
          ? line
              .map((s, i) => (i % 2 ? '' : i / 2 + 1 + '. ') + s)
              .slice(Math.max(0, Math.ceil(line.length / 2) * 2 - 6))
              .join(' ')
          : 'Every game',
      }),
      el('span', {
        textContent: n
          ? `${n.toLocaleString()} game${n === 1 ? '' : 's'}, ${WHO} scores ${pc(score(through.map((n) => n.g)))}`
          : 'No game got here',
      }),
    );
    $('mp-back').disabled = $('mp-start').disabled = !line.length;
    $('mp-fwd').disabled = !nextMove();
  }
  function played() {
    picked = null;
    drift = false;
    spin = null;
    if (hits) {
      hits = null;
      $('map-q').value = '';
      $('map-clear').hidden = true;
      layout();
    } else sift();
    isle = null;
    closeP();
    crumbs();
    fit();
  }
  const step = (m) => {
      const r = m && pos.move({ from: m.from, to: m.to, promotion: 'q' });
      if (r) {
        line.push(r.san);
        played();
      }
    },
    restart = () => {
      line = [];
      pos = new Chess();
      picked = null;
    };
  drive($('mp-board'), {
    moves: () => pos.moves({ verbose: true }),
    sel: (v) => (v === undefined ? picked : ((picked = v), little())),
    go: (f, t) => step({ from: sqn(f), to: sqn(t) }),
  });
  $('mp-back').onclick = () => {
    pos.undo();
    line.pop();
    played();
  };
  $('mp-fwd').onclick = () => step(nextMove());
  $('mp-start').onclick = () => {
    restart();
    played();
  };
  const openBoard = (on) => {
    open = on;
    store.set('map-board', on ? '1' : '0');
    if (line.length) {
      restart();
      played();
    } else {
      crumbs();
      fit();
    }
  };
  $('mp-close').onclick = () => openBoard(false);
  $('map-open').onclick = () => openBoard(true);
  const beside = () => (W > 760 && !$('map-play').hidden ? $('map-play').offsetWidth + 16 : 0);
  // The chosen game sits in the middle; the closer and larger a name, the more alike the games are.
  function orbit(g) {
    fade();
    const f = LENS[lens],
      S = [];
    for (const m of N)
      if (m.g !== g) {
        const x = alike(g, m.g);
        S.push({ n: m, x, s: f(x) });
      }
    S.sort((a, b) => b.s - a.s);
    rel = S.slice(0, W > 760 ? 18 : 12);
    const hi = rel[0]?.s || 1,
      lo = rel.at(-1)?.s || 0,
      n = N[g.i],
      me = { n, t: g.pair, x: 0, y: 0, z: 0, r: 1, to: [], v: 0, big: 1.35, me: true };
    focus = { g, n, me };
    const k = group === 'str' ? 'fam' : 'str',
      fam = [...new Set(rel.map((r) => r.n.g[k]))],
      ord = rel.slice().sort((a, b) => fam.indexOf(a.n.g[k]) - fam.indexOf(b.n.g[k])),
      m = ord.length;
    // Even heights again, skipping the middle where the chosen game is.
    ord.forEach((r, i) => {
      r.u = (r.s - lo) / (hi - lo || 1);
      let v = 1 - (2 * (i + 0.5)) / m;
      v = Math.sign(v || 1) * (0.17 + 0.83 * Math.abs(v));
      const q = Math.sqrt(1 - v * v * 0.8),
        d = 1 - 0.38 * r.u;
      r.w = {
        n: r.n,
        t: r.n.g.pair,
        why: why(g, r.n.g, r.x),
        x: Math.cos(i * GA) * q * 300 * d,
        y: v * 300 * (0.75 + 0.25 * d),
        z: Math.sin(i * GA) * q * 300 * d,
        r: 1,
        to: [],
        v: 0,
        big: 0.12 + 0.75 * r.u,
        u: r.u,
      };
    });
    root = {
      k: '',
      t: '',
      a: [n],
      x: 0,
      y: 0,
      z: 0,
      r: 300,
      to: [],
      ties: rel.map((r) => ({ a: me, b: r.w, w: 0.15 + 0.85 * r.u })),
      kids: [me, ...rel.map((r) => r.w)],
      games: true,
    };
    links = [];
    for (let i = 0; i < rel.length; i++)
      for (let j = i + 1; j < rel.length; j++) {
        const s = f(alike(rel[i].n.g, rel[j].n.g));
        if (s > lo + (hi - lo) * 0.6) root.ties.push({ a: rel[i].w, b: rel[j].w, w: 0.1, thin: true });
      }
    isle = null;
    cur = root;
    hov = null;
    panel();
    crumbs();
    fit(true);
  }
  const side = () => (W > 760 && !$('map-panel').hidden ? $('map-panel').offsetWidth + 24 : 0),
    under = () =>
      W <= 760 && !$('map-panel').hidden
        ? $('map-panel').offsetHeight
        : W <= 760 && !$('map-play').hidden
          ? $('map-play').offsetHeight + 8
          : 0,
    TOP = () => (W > 760 ? 72 : focus ? 64 : 112);
  // The camera looks at a point from a distance. M holds its right, down and forward directions; F is the focal length in pixels;
  // ox and oy keep the middle clear of the panel. The picture is stretched sideways by asp, so the ball fills a wide screen however it is turned.
  const eye = (x, y, z) => {
    x -= cam.x;
    y -= cam.y;
    z -= cam.z;
    return [
      (M[0] * x + M[1] * y + M[2] * z) * asp,
      M[3] * x + M[4] * y + M[5] * z,
      M[6] * x + M[7] * y + M[8] * z,
    ];
  };
  const swing = (i, j, a) => {
    const c = Math.cos(a),
      n = Math.sin(a);
    for (let k = 0; k < 3; k++) {
      const p = M[i + k],
        q = M[j + k];
      M[i + k] = p * c - q * n;
      M[j + k] = p * n + q * c;
    }
  };
  const unit = (i) => {
    const h = Math.hypot(M[i], M[i + 1], M[i + 2]);
    for (let k = 0; k < 3; k++) M[i + k] /= h;
  };
  // Turn by two angles about the screen's own axes, around the middle of the group you are in, so nothing swings out of sight.
  function spinBy(a, b) {
    const hub = cur && (cur.r * F) / cam.d < stage() * 1.9 ? cur : cam,
      o = [cam.x - hub.x, cam.y - hub.y, cam.z - hub.z],
      v = [0, 3, 6].map((i) => M[i] * o[0] + M[i + 1] * o[1] + M[i + 2] * o[2]);
    swing(0, 6, a);
    swing(3, 6, b);
    unit(6);
    const t = M[0] * M[6] + M[1] * M[7] + M[2] * M[8];
    for (let k = 0; k < 3; k++) M[k] -= t * M[6 + k];
    unit(0);
    M[3] = M[7] * M[2] - M[8] * M[1];
    M[4] = M[8] * M[0] - M[6] * M[2];
    M[5] = M[6] * M[1] - M[7] * M[0];
    if (hub !== cam) {
      cam.x = hub.x + M[0] * v[0] + M[3] * v[1] + M[6] * v[2];
      cam.y = hub.y + M[1] * v[0] + M[4] * v[1] + M[7] * v[2];
      cam.z = hub.z + M[2] * v[0] + M[5] * v[1] + M[8] * v[2];
    }
  }
  const view = (h = W > 760 ? 64 : 14) => {
    const L = beside(),
      w = W - side() - L,
      t = TOP(),
      v = H - under() - t - Math.max(h, W <= 760 && !under() ? 104 : 0);
    return { w, h: v, ox: L + w / 2 - W / 2, oy: t + v / 2 - H / 2 };
  };
  function fly(t, now) {
    to = { ...cam, ...t };
    if (still.matches || now) {
      cam = to;
      to = null;
    }
    kick();
  }
  function frame(p, now) {
    const v = view(),
      T = Math.max(60, (v.h / 2) * 0.88);
    fly(
      {
        x: p.x,
        y: p.y,
        z: p.z,
        ox: v.ox,
        oy: v.oy,
        asp: Math.max(0.5, Math.min(1.7, (v.w / 2 - (W > 760 ? 95 : 58)) / T)),
        d: (F * p.r) / T,
      },
      now,
    );
  }
  const fit = (now) => {
    if (!root || !W) return;
    frame(aim(), now);
  };
  const see = (o) => {
    const [a, b, e] = eye(o.x, o.y, o.z),
      q = cam.d + e;
    o.q = q;
    o.s = q > cam.d * 0.12 ? F / q : 0;
    o.sx = W / 2 + cam.ox + a * o.s;
    o.sy = H / 2 + cam.oy + b * o.s;
  };
  const fade = () => {
    ghost = still.matches ? [] : tags.map((t) => ({ ...t[5] }));
  };
  function kick() {
    if (!raf && !$('view-map').hidden) raf = requestAnimationFrame(draw);
  }
  const lineup = (w, cap) => {
    if (w.L && w.cap === cap) return w;
    w.cap = cap;
    cx.font = '700 100px "Source Serif 4",serif';
    w.L = wrap(w.t, cap * 100);
    w.wid = Math.max(...w.L.map((l) => cx.measureText(l).width)) / 100;
    return w;
  };
  const write = (o) => {
    cx.globalAlpha = o.al;
    if (o.R) mini(o.n, o.x, o.by, o.R, o.hot);
    cx.font = `${o.wt} ${o.px}px "Source Serif 4",serif`;
    cx.lineWidth = Math.min(9, 3 + o.px * 0.12);
    cx.strokeStyle = ink.bg;
    cx.fillStyle = o.col;
    o.L.forEach((l, i) => {
      const y = o.y + (i - (o.L.length - 1) / 2) * o.px * 1.04;
      cx.strokeText(l, o.x, y);
      cx.fillText(l, o.x, y);
    });
    if (o.sub) {
      cx.font = `500 13px "Source Serif 4",serif`;
      cx.lineWidth = 4;
      cx.fillStyle = ink.soft;
      const y = o.y + o.L.length * o.px * 0.52 + 11;
      cx.strokeText(o.sub, o.x, y);
      cx.fillText(o.sub, o.x, y);
    }
  };
  function draw() {
    raf = 0;
    if (!W || !root) return;
    let live = false;
    const e = still.matches ? 1 : 0.13;
    if (to) {
      let far = 0;
      for (const p in to) {
        const d = to[p] - cam[p];
        cam[p] += d * e;
        far = Math.max(far, Math.abs(d) * (p === 'ox' || p === 'oy' ? 1 : p === 'asp' ? 200 : F / cam.d));
      }
      if (far < 0.4) {
        cam = to;
        to = null;
      }
      live = true;
    }
    if (spin) {
      spinBy(...spin);
      spin = [spin[0] * 0.93, spin[1] * 0.93];
      if (Math.abs(spin[0]) + Math.abs(spin[1]) < 0.0004) spin = null;
      live = true;
    }
    if (drift && !focus && !isle && !hits && !still.matches) {
      spinBy(0.0009, 0);
      live = true;
    }
    asp = cam.asp;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.clearRect(0, 0, W, H);
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    cx.lineJoin = 'round';
    const T = stage(),
      edge = W - side(),
      words = [],
      phone = W <= 760,
      open = [];
    let next = root;
    // Walk down the tree: the one name you are close to gives way to the names inside it.
    const visit = (p, al) => {
      let best = null,
        o = 0,
        near = 1e9;
      see(p);
      const reach = p.r;
      for (const f of p.kids) {
        see(f);
        const g = f.goal ?? f.big0;
        if (g != null && f.big !== g) {
          f.big = Math.abs(g - f.big) < 0.004 || still.matches ? g : f.big + (g - f.big) * 0.14;
          live = true;
        }
        if (f.kids && !f.gone) {
          const R = (f.r * F) / cam.d / T,
            c = Math.hypot(f.x - cam.x, f.y - cam.y, f.z - cam.z) / f.r;
          if (R > 0.3 && c < near && c < 2.2) {
            near = c;
            best = f;
            o = Math.max(0, Math.min(1, (R - 0.34) / 0.26));
          }
        }
      }
      open.push([p, al * (1 - o)]);
      for (const f of p.kids) {
        if (f.s <= 0) {
          f.v = 0;
          continue;
        }
        const dep = Math.max(-1, Math.min(1, (f.q - cam.d - (p.q - cam.d)) / reach));
        words.push([f, p, al * (1 - o), dep]);
      }
      if (best && o > 0.5) next = best;
      if (best && o > 0) visit(best, al * o);
    };
    visit(root, 1);
    if (next !== cur) {
      cur = next;
      crumbs();
    }
    // Lines first, faint, so the words stay on top.
    if (!cur.games || focus)
      for (const [p, al] of open)
        if (al > 0.05)
          for (const t of p.ties) {
            if (t.a.s <= 0 || t.b.s <= 0) continue;
            const on = hov && (t.a === hov || t.b === hov),
              back = Math.max(0, Math.min(1, (((t.a.q + t.b.q) / 2 - p.q) / p.r) * 0.5 + 0.5));
            const sure = Math.min(1, Math.min(t.a.v, t.b.v) * 2.5);
            if ((t.thin && !on) || sure < 0.05) continue;
            cx.globalAlpha = al * sure * (on ? 0.8 : hov && !focus ? 0.12 : 0.36 - 0.2 * back);
            cx.strokeStyle = on ? ink.act : ink.soft;
            cx.lineWidth = on ? 1.8 : t.thin ? 1 : 0.8 + t.w * (focus ? 2.4 : 1.2);
            cx.beginPath();
            cx.moveTo(t.a.sx, t.a.sy);
            cx.lineTo(t.b.sx, t.b.sy);
            cx.stroke();
          }
    // Then the words, nearest and largest first. One that would cover another waits until there is room.
    const placed = [],
      out = [],
      mp = $('map-play');
    if (!mp.hidden && mp.offsetWidth)
      placed.push([
        mp.offsetLeft + mp.offsetWidth / 2,
        mp.offsetTop + mp.offsetHeight / 2,
        mp.offsetWidth + 8,
        mp.offsetHeight + 8,
      ]);
    words.sort(
      (a, b) =>
        (b[0] === hov) - (a[0] === hov) ||
        (b[0].me ? 1 : 0) - (a[0].me ? 1 : 0) ||
        a[3] -
          a[0].big * 2.2 -
          (a[0].v > 0.5 ? 0.25 : 0) -
          (b[3] - b[0].big * 2.2 - (b[0].v > 0.5 ? 0.25 : 0)),
    );
    tags = [];
    for (const [f, p, al, dep] of words) {
      const z = Math.min(1.7, Math.max(0.55, (p.r * F) / cam.d / T)) ** (p.games ? 0.35 : 0.8),
        front = (1 - dep) / 2,
        lo = phone ? 9 : 10,
        hi = phone ? 21 : p === root && !p.games ? 42 : 34;
      let px = (lo + hi * f.big) * z * (f.n ? 0.8 + 0.35 * front : 0.9 + 0.18 * front);
      px = Math.round(Math.max(phone ? 11 : 12, Math.min(phone ? 34 : f.n ? 26 : 62, px)) * 2) / 2;
      lineup(f, f.n ? 20 : phone ? 6.5 : 8.2);
      const sub =
        f === hov || f.me
          ? f.n
            ? f.me
              ? f.n.g.name
              : f.why || f.n.g.name
            : `${got(f).length} game${got(f).length === 1 ? '' : 's'}, ${WHO} scores ${pc(score(got(f).map((n) => n.g)))}`
          : null;
      const R = f.n
        ? Math.min(
            f.me ? (phone ? 34 : 58) : phone ? 26 : 44,
            (phone ? 15 : 21) * (0.75 + 0.4 * front) * (focus ? 0.8 + 1.1 * f.big : 1.05 + 0.5 * f.big) * z,
          ) * (phone ? Math.max(0.62, Math.min(1, (p.r * F) / cam.d / 190)) : 1)
        : 0;
      const w = Math.max(f.wid * px + 10, R * 2 + 8),
        X =
          f.sx - w / 2 < 4 && f.sx + w / 2 > w * 0.4
            ? 4 + w / 2
            : f.sx + w / 2 > edge - 4 && f.sx - w / 2 < edge - w * 0.4
              ? edge - 4 - w / 2
              : f.sx,
        h = f.L.length * px * 1.04 + 4 + R * 2 + (R ? 6 : 0),
        Y0 = f.sy,
        Y = f.sy + (R ? R + 3 : 0),
        hid = X + w / 2 < 0 || X - w / 2 > W || Y0 + h / 2 < 0 || Y0 - h / 2 > H,
        slack = f.v > 0.5 ? 3 : 0,
        hit =
          hid ||
          f.gone ||
          placed.some(
            (q) =>
              Math.abs(q[0] - X) < (q[2] + w) / 2 - slack && Math.abs(q[1] - Y0) < (q[3] + h) / 2 - slack,
          );
      const want =
        hit || al < 0.04 ? 0 : al * (f === hov || f.me ? 1 : 0.68 + 0.32 * Math.min(1, front * 1.25));
      if (!hit && al > 0.3) placed.push([X, Y0 + (sub ? 8 : 0), w, h + (sub ? 18 : 0)]);
      const dv = want - f.v;
      if (Math.abs(dv) > 0.015) {
        f.v += dv * (still.matches ? 1 : 0.2);
        live = true;
      } else f.v = want;
      if (f.v < 0.03 || hid) continue;
      const o = {
        x: X,
        y: Y,
        by: Y0 - px * 0.52 - 4,
        R,
        n: f.n,
        hot: f === hov || f.me,
        px,
        L: f.L,
        sub,
        al: f.v,
        wt: f.big > 0.55 ? 800 : f.big > 0.25 ? 700 : 600,
        col: f === hov ? ink.act : ink.ink,
      };
      out.push(o);
      if (want > 0.2) tags.push([X - w / 2 - 3, Y0 - h / 2 - 5, w + 6, h + 10, f, o]);
    }
    if (ghost.length) {
      for (const g of ghost) {
        g.al -= 0.09;
        if (g.al > 0.02) write(g);
      }
      ghost = ghost.filter((g) => g.al > 0.02);
      live = true;
    }
    for (let i = out.length; i--;) write(out[i]);
    cx.globalAlpha = 1;
    $('map-key').hidden = !cur.games;
    $('zoom-fit').hidden =
      !!focus ||
      (cur === root && !isle && !to && cam.d > ((F * root.r) / T) * 0.6 && cam.d < ((F * root.r) / T) * 2.2);
    if (live) kick();
  }
  // A single game is a small round board with the pawns where they stood, seen from White’s side. The ring is the result.
  function mini(n, x, y, R, hot) {
    const p = n.g.f.pw[1] || n.g.f.pw[0],
      c = (R * 2) / 8.6;
    cx.save();
    cx.beginPath();
    cx.arc(x, y, R, 0, 7);
    cx.fillStyle = ink.bg;
    const al = cx.globalAlpha;
    cx.globalAlpha = 1;
    cx.fill();
    cx.globalAlpha = al;
    cx.clip();
    cx.fillStyle = ink.l;
    cx.fillRect(x - R, y - R, R * 2, R * 2);
    cx.fillStyle = ink.d;
    for (let i = 0; i < 64; i++)
      if (!(((i >> 3) + (i & 7)) & 1)) cx.fillRect(x + ((i & 7) - 4) * c, y + (3 - (i >> 3)) * c, c, c);
    cx.lineWidth = Math.max(0.6, c * 0.09);
    cx.strokeStyle = '#26282b';
    for (let i = 0; i < 64; i++) {
      const m = (p[i >> 5] >>> (i & 31)) & 1,
        o = (p[2 + (i >> 5)] >>> (i & 31)) & 1;
      if (!m && !o) continue;
      cx.beginPath();
      cx.arc(x + ((i & 7) - 3.5) * c, y + (3.5 - (i >> 3)) * c, c * 0.34, 0, 7);
      cx.fillStyle = !!m === n.g.white ? '#fff' : '#26282b';
      cx.fill();
      cx.stroke();
    }
    cx.restore();
    cx.beginPath();
    cx.arc(x, y, R, 0, 7);
    cx.lineWidth = Math.max(2.5, R * 0.1);
    cx.strokeStyle = ink[n.g.out];
    cx.stroke();
    if (hot) {
      cx.beginPath();
      cx.arc(x, y, R + cx.lineWidth + 0.5, 0, 7);
      cx.lineWidth = 1.5;
      cx.strokeStyle = ink.ink;
      cx.stroke();
    }
  }
  function wrap(t, w) {
    const o = [''];
    for (const x of t.split(' ')) {
      const c = (o.at(-1) + ' ' + x).trim();
      if (cx.measureText(c).width > w && o.at(-1)) o.push(x);
      else o[o.length - 1] = c;
    }
    return o.slice(0, 3);
  }
  // Where you are, as a path you can climb back up.
  function crumbs() {
    $('map-play').hidden = !open || !!focus;
    $('map-open').hidden = open || !!focus;
    const C = $('map-path'),
      up = [];
    for (let p = cur; p; p = p.up) up.unshift(p);
    C.hidden = !!focus || up.length < 2;
    if (C.hidden) return;
    C.replaceChildren(
      ...up.map((p) =>
        el('button', {
          type: 'button',
          textContent: p === root ? (hits ? 'Search' : 'All games') : p.t,
          'aria-current': p === cur ? 'true' : null,
          onclick: () => (p === root ? home() : goIsle(p)),
        }),
      ),
    );
  }
  const home = () => {
    isle = null;
    if (!hits) closeP();
    frame(root);
  };

  // Search: words, results, opponents, dates or opening moves. The better the match, the bigger the dot.
  const SY = {
      qga: "queen's gambit accepted",
      qgd: "queen's gambit declined",
      iqp: 'isolated',
      caro: 'caro-kann',
      kid: "king's indian",
      ruy: 'ruy lopez',
      spanish: 'ruy lopez',
      win: 'won',
      wins: 'won',
      loss: 'lost',
      losses: 'lost',
      draws: 'drew',
      draw: 'drew',
      sharp: 'sharp',
    },
    SKIP = new Set(
      'games game where i my me the a an in on as with and of against vs v like that was were'.split(' '),
    );
  const NAMED = new Set();
  const hay = (g) =>
    (g._h ??= [
      g.name,
      g.fam,
      g.str,
      g.full[0],
      g.full[1],
      g.where,
      MINE
        ? ['lost', 'drew draw', 'won'][g.out]
        : g.res === 1
          ? 'drew draw'
          : `won lost ${g.wins}-won ${g.loses}-lost`,
      g.year,
      g.comeback ? 'comeback' : '',
      g.slipped ? 'got away' : '',
      g.f.q < 40 && g.n > 40 ? 'queens off early' : '',
      g.f.q === 99 ? 'queens on' : '',
      g.f.me && g.f.op && g.f.me !== g.f.op ? 'opposite castling' : '',
      g.n < 50 ? 'short' : g.n > 120 ? 'long' : '',
      g.quality >= 96 ? 'high quality' : '',
    ]
      .join(' ')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, ''));
  function search(q) {
    q = q.trim();
    hits = null;
    if (q) restart();
    if (focus) leave(false);
    $('map-clear').hidden = !q;
    if (!q) {
      closeP();
      layout();
      crumbs();
      fit();
      return;
    }
    const sans = q
        .replace(/\d+\.+/g, ' ')
        .split(/\s+/)
        .filter(Boolean),
      isMoves = /^\s*(1\.\s*)?([a-h][3-6]|N[acfh][36]|O-O)(\s|$)/.test(q);
    hits = new Map();
    if (isMoves) {
      for (const g of G) {
        let k = 0;
        while (k < sans.length && g.san[k] && g.san[k].replace(/[+#]/, '') === sans[k].replace(/[+#]/, ''))
          k++;
        const s = k / sans.length;
        if (s >= Math.min(1, 0.5 + 0.1 * sans.length) * 0.99 || (k > 2 && s > 0.6)) hits.set(g, s ** 1.5);
      }
    } else {
      const T = q
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\b([a-z]+) (won|lost)\b/g, (m, n, v) => (NAMED.has(n) ? `${n}-${v}` : m))
        .split(/[\s,]+/)
        .filter((t) => t && !SKIP.has(t))
        .map((t) => SY[t] || t);
      for (const g of G) {
        const h = hay(g);
        let m = 0;
        for (const t of T) if (h.includes(t) || h.replace(/['-]/g, '').includes(t.replace(/['-]/g, ''))) m++;
        const s = m / (T.length || 1);
        if (s === 1) hits.set(g, 0.45 + 0.55 * Math.max(0, (g.quality - 85) / 14));
        else if (T.length > 2 && s >= 0.66) hits.set(g, 0.12);
      }
    }
    layout();
    panel();
    crumbs();
    cam.d *= 1.25;
    fit();
  }
  function pick(g) {
    focus && N[g.i] === focus.n ? openGame(g.id) : orbit(g);
  }
  function leave(re = true) {
    focus = null;
    rel = [];
    if (re) {
      closeP();
      layout();
      if (hits) panel();
      crumbs();
      cam.d *= 1.2;
      fit();
    }
  }
  function closeP() {
    $('map-panel').hidden = true;
  }
  const list = (a, f) => el('div', { className: 'grs' }, ...a.map((g) => row(g, f?.(g))));
  const rec = (a) => {
    const c = [0, 0, 0];
    a.forEach((g) => c[g.out]++);
    return c;
  };
  function panel() {
    $('view-map').classList.toggle('one', !!focus);
    const P = $('map-panel'),
      X = el('button', {
        className: 'x',
        'aria-label': 'Close',
        textContent: '×',
        onclick() {
          if (focus) leave();
          else if (isle) {
            home();
            if (hits) panel();
          } else {
            $('map-q').value = '';
            search('');
          }
        },
      });
    P.hidden = false;
    P.scrollTop = 0;
    if (focus) {
      const g = focus.g,
        b = el('div', { className: 'pbd' });
      board(b, g.at(Math.min(g.n, PLY)), { flip: !g.white, coords: false });
      P.replaceChildren(
        X,
        el(
          'div',
          { className: 'phead' },
          b,
          el(
            'div',
            {},
            el('h2', { textContent: g.name }),
            el('p', {
              className: 'sub',
              textContent: `${g.where}. ${g.verdict}. Shown at move ${Math.ceil(Math.min(g.n, PLY) / 2)}.`,
            }),
          ),
        ),
        el(
          'div',
          { className: 'btns' },
          el('button', { className: 'main', textContent: 'Open this game', onclick: () => openGame(g.id) }),
        ),
        el(
          'div',
          { className: 'tabs', role: 'group', 'aria-label': 'Related by' },
          ...[
            ['all', 'All'],
            ['pawns', 'Pawns'],
            ['op', 'Opening'],
            ['story', 'Story'],
          ].map(([k, t]) =>
            el('button', {
              textContent: t,
              'aria-pressed': lens === k,
              onclick() {
                lens = k;
                orbit(g);
              },
            }),
          ),
        ),
        el('h3', { textContent: 'Closest relatives' }),
        el(
          'div',
          { className: 'grs' },
          ...rel.slice(0, 4).map((r) => {
            const x = row(r.n.g, `${r.n.g.fam}: ${why(g, r.n.g, r.x)}`);
            x.onclick = () => orbit(r.n.g);
            return x;
          }),
        ),
      );
    } else if (isle) {
      const a = got(isle).map((n) => n.g),
        c = rec(a),
        s = score(a),
        pb = el('div', { className: 'pawns', role: 'img', 'aria-label': 'Where the pawns usually stand' }),
        A = new Float32Array(64),
        B = new Float32Array(64);
      for (const g of a) {
        const p = g.f.pw[1] || g.f.pw[0];
        for (let i = 0; i < 64; i++) {
          A[i] += (p[i >> 5] >>> (i & 31)) & 1;
          B[i] += (p[2 + (i >> 5)] >>> (i & 31)) & 1;
        }
      }
      for (let i = 0; i < 64; i++) {
        const q = (7 - (i >> 3)) * 8 + (i & 7),
          m = A[q] / a.length,
          o = B[q] / a.length;
        pb.append(
          el(
            'div',
            { className: 'sq ' + (((q >> 3) + (q & 7)) & 1 ? 'l' : 'd') },
            m > 0.08 ? el('b', { className: 'me', style: `opacity:${Math.min(1, m * 1.15)}` }) : null,
            o > 0.08 ? el('b', { className: 'op', style: `opacity:${Math.min(1, o * 1.15)}` }) : null,
          ),
        );
      }
      P.replaceChildren(
        X,
        el(
          'div',
          { className: 'phead' },
          pb,
          el(
            'div',
            {},
            el('h2', { textContent: isle.t }),
            el('p', {
              className: 'sub',
              textContent: `${a.length} games. Where the pawns usually stand.`,
            }),
          ),
        ),
        bar(c[2], c[1], c[0]),
        el(
          'p',
          {},
          el('b', { textContent: `${WHO} scores ${pc(s)}` }),
          a.length < 40
            ? `. That is too few games to read much into.`
            : `. Over all of these games it is ${pc(score(G))}.`,
        ),
        el('h3', { textContent: 'Best played on both sides' }),
        list(a.filter((g) => g.quality).slice(0, 4)),
        ...(isle.to.some((f) => !f.gone)
          ? [
              el('h3', { textContent: 'Closest pawn play' }),
              el(
                'div',
                { className: 'btns' },
                ...isle.to
                  .filter((f) => !f.gone)
                  .slice(0, 4)
                  .map((f) => el('button', { textContent: f.t, onclick: () => goIsle(f) })),
              ),
            ]
          : []),
      );
    } else if (hits) {
      const a = [...hits]
          .filter(([g]) => N[g.i].on)
          .sort((p, q) => q[1] - p[1] || q[0].quality - p[0].quality || q[0].i - p[0].i)
          .map((x) => x[0]),
        top = a.filter((g) => hits.get(g) > 0.12),
        u = top.length ? top : a,
        c = rec(u);
      P.replaceChildren(
        X,
        el('h2', {
          textContent: u.length ? `${u.length} game${u.length === 1 ? '' : 's'}` : 'Nothing found',
        }),
        ...(u.length
          ? [
              bar(c[2], c[1], c[0]),
              c.filter(Boolean).length > 1
                ? el('p', {
                    textContent: `${WHO} scores ${pc(score(u))} in these.`,
                  })
                : el('p', {
                    className: 'sub',
                    textContent: `All ${(MINE ? ['lost', 'drawn', 'won'] : ['won by Black', 'drawn', 'won by White'])[u[0].out]}.`,
                  }),
              el(
                'div',
                { className: 'grs' },
                ...u.slice(0, 6).map((g) => {
                  const x = row(g);
                  x.onclick = () => orbit(g);
                  return x;
                }),
              ),
            ]
          : [
              el('p', {
                className: 'sub',
                textContent: 'Try fewer words.',
              }),
            ]),
      );
    } else closeP();
  }
  const tagAt = (x, y) =>
    tags.find((t) => x > t[0] && x < t[0] + t[2] && y > t[1] && y < t[1] + t[3])?.[4] || null;
  const goIsle = (f) => {
    drift = false;
    isle = f;
    panel();
    frame(f);
  };
  const climb = () => {
    const p = (isle || cur).up;
    if (!p || p === root) {
      home();
      if (hits) panel();
    } else goIsle(p);
  };
  {
    const P = new Map();
    let moved = 0,
      pin = 0;
    const pos = (e) => {
      const r = cv.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    // Slide the view by screen pixels. Zooming in heads for the name nearest the pointer; zooming out heads for the middle of where you are.
    const slide = (dx, dy) => {
        const u = cam.d / F;
        dx /= asp;
        cam.x -= (dx * M[0] + dy * M[3]) * u;
        cam.y -= (dx * M[1] + dy * M[4]) * u;
        cam.z -= (dx * M[2] + dy * M[5]) * u;
      },
      free = () => {
        to = null;
        drift = false;
      };
    const zoom = (x, y, f) => {
      free();
      const inn = f > 1;
      let t = null,
        m = 1e9;
      if (inn && !cur.games)
        for (const g of tags) {
          const d = Math.hypot(g[5].x - x, g[5].y - y) * (g[4].q > cam.d ? 1.6 : 1);
          if (d < m) {
            m = d;
            t = g[4];
          }
        }
      t = t || ((cur.r * F) / cam.d < stage() * 0.55 && cur.up) || cur;
      const least = cur.games
          ? (((cur.r * F) / stage()) * 0.9) / Math.max(1, Math.sqrt(cur.kids.length / 14))
          : 0,
        d = Math.max(least, Math.min(((F * root.r) / stage()) * 1.2, cam.d / f)),
        k = (d / cam.d) ** (inn ? 2.1 : -0.6);
      if (inn) {
        cam.x = t.x + (cam.x - t.x) * k;
        cam.y = t.y + (cam.y - t.y) * k;
        cam.z = t.z + (cam.z - t.z) * k;
      } else {
        const j = Math.min(0.94, (cam.d / d) ** 1.4);
        cam.x = t.x + (cam.x - t.x) * j;
        cam.y = t.y + (cam.y - t.y) * j;
        cam.z = t.z + (cam.z - t.z) * j;
      }
      cam.d = d;
      kick();
    };
    // The near side follows the pointer, with no limit in any direction.
    const roll = (dx, dy) => spinBy(dx * 0.0045, dy * 0.0055);
    let v = [0, 0],
      vt = 0,
      mid = null;
    cv.oncontextmenu = (e) => e.preventDefault();
    cv.onwheel = (e) => {
      e.preventDefault();
      zoom(...pos(e), Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.012 : 0.004)));
    };
    cv.onpointerdown = (e) => {
      cv.setPointerCapture(e.pointerId);
      P.set(e.pointerId, pos(e));
      moved = P.size > 1 ? 99 : 0;
      pin = 0;
      mid = null;
      drift = false;
      spin = null;
      v = [0, 0];
    };
    cv.onpointermove = (e) => {
      const p = pos(e),
        o = P.get(e.pointerId);
      if (!o) {
        const h = tagAt(...p);
        if (h !== hov) {
          hov = h;
          kick();
        }
        cv.style.cursor = h ? 'pointer' : 'grab';
        tip(h?.n && !h.me ? h.n : null, p);
        return;
      }
      const dx = p[0] - o[0],
        dy = p[1] - o[1];
      moved += Math.hypot(dx, dy);
      P.set(e.pointerId, p);
      if (P.size === 2) {
        const [a, b] = [...P.values()],
          d = Math.hypot(a[0] - b[0], a[1] - b[1]),
          m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (pin) zoom(...m, d / pin);
        if (mid) {
          slide(m[0] - mid[0], m[1] - mid[1]);
          kick();
        }
        pin = d;
        mid = m;
      } else if (moved > 5) {
        free();
        hov = null;
        tip();
        cv.style.cursor = 'grabbing';
        if (e.shiftKey || e.buttons & 6) slide(dx, dy);
        else {
          roll(dx, dy);
          v = [dx * 0.0045, dy * 0.0055];
          vt = performance.now();
        }
        kick();
      }
    };
    cv.onpointerup = cv.onpointercancel = (e) => {
      if (!P.has(e.pointerId)) return;
      const p = pos(e);
      P.delete(e.pointerId);
      pin = 0;
      mid = null;
      cv.style.cursor = 'grab';
      if (moved > 5 || e.type === 'pointercancel') {
        if (!P.size && !still.matches && performance.now() - vt < 60) {
          spin = v;
          kick();
        }
        v = [0, 0];
        return;
      }
      if (e.button === 2) return;
      tip();
      const h = tagAt(...p);
      hov = null;
      if (h) return h.n ? pick(h.n.g) : goIsle(h);
      if (focus) leave();
      else climb();
    };
    move = { roll, zoom, free };
    cv.onpointerleave = () => {
      hov = null;
      tip();
      kick();
    };
    $('zoom-fit').onclick = () => {
      home();
      if (hits) panel();
    };
  }
  function tip(n, p) {
    const T = $('tip');
    T.hidden = !n;
    if (!n) return;
    T.replaceChildren(
      el('b', { textContent: n.g.name }),
      el('span', { textContent: `${n.g.where}. ${n.g.verdict}` }),
    );
    T.style.left = Math.min(p[0] + 14, W - T.offsetWidth - 8) + 'px';
    T.style.top = Math.min(p[1] + 14, H - T.offsetHeight - 8) + 'px';
  }
  const toggle = (id, set) => {
    for (const b of $(id).children)
      b.onclick = () => {
        for (const c of $(id).children) c.setAttribute('aria-pressed', c === b);
        set(b.dataset.v);
      };
  };
  toggle('map-group', (v) => {
    group = v;
    if (focus) leave(false);
    closeP();
    hits = null;
    $('map-q').value = '';
    $('map-clear').hidden = true;
    layout();
    crumbs();
    cam.d *= 1.2;
    fit();
  });
  let tm;
  $('map-q').oninput = (e) => {
    clearTimeout(tm);
    tm = setTimeout(() => search(e.target.value), 180);
  };
  $('map-form').onsubmit = (e) => {
    e.preventDefault();
    search($('map-q').value);
    $('map-q').blur();
  };
  $('map-clear').onclick = () => {
    $('map-q').value = '';
    search('');
  };
  $('map-ideas').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $('map-q').value = b.textContent;
    search(b.textContent);
  };
  const size = () => {
    const r = cv.getBoundingClientRect();
    if (!r.width) return;
    const first = !W,
      o = W;
    W = r.width;
    H = r.height;
    dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = W * dpr;
    cv.height = H * dpr;
    if (ready) {
      if (first || Math.abs(o - W) > 200) {
        if (focus) orbit(focus.g);
        else {
          closeP();
          layout();
          crumbs();
          fit(true);
        }
      } else kick();
    }
  };
  new ResizeObserver(size).observe(cv);
  VIEWS.map = {
    title: 'Map',
    boot() {
      swing(0, 6, 0.5);
      swing(3, 6, 0.12);
      study();
      N = G.map((g) => ({ g }));
      if (!MINE) for (const g of G) g.names.forEach((n) => NAMED.add(plain(n)));
      inks();
      size();
      if (W) {
        crumbs();
        layout();
        fit(true);
      }
      ready = true;
      document.fonts?.ready.then(() => {
        for (const w of root?.kids || []) w.L = null;
        kick();
      });
      kick();
    },
    show() {
      size();
      inks();
      if (root && !root.kids.length) layout();
      kick();
    },
    look: inks,
    relatives(g) {
      hits = null;
      $('map-q').value = '';
      $('map-clear').hidden = true;
      lens = 'all';
      size();
      orbit(g);
      crumbs();
    },
    key(e) {
      const M = move,
        k = e.key;
      if (k === 'Escape' && (focus || isle || cur !== root)) {
        focus ? leave() : climb();
        return true;
      }
      const d = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, 30], ArrowDown: [0, -30] }[k];
      if (d) {
        M.free();
        M.roll(...d);
        kick();
        return true;
      }
      if (k === '+' || k === '=' || k === '-') {
        M.zoom(W / 2 + cam.ox, H / 2 + cam.oy, k === '-' ? 0.8 : 1.25);
        return true;
      }
    },
    peek: () => ({
      cam,
      M: [...M],
      focus: focus?.g.id,
      rel: rel.length,
      isle: isle?.t,
      cur: cur?.t,
      games: !!cur?.games,
      kids: cur?.kids.length,
      ties: cur?.ties.length,
      line: [...line],
      through: through.length,
      words: tags.map((t) => ({
        t: t[4].t,
        x: t[5].x,
        y: t[5].y,
        q: t[4].q,
        px: t[5].px,
        al: t[5].al,
        game: !!t[4].n,
      })),
    }),
  };
}
