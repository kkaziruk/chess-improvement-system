// Shared pieces: data loading, a fast board, board drawing, saving. Views register themselves in VIEWS.
const $ = (i) => document.getElementById(i),
  VIEWS = {};
const el = (t, p = {}, ...k) => {
  const e = document.createElement(t);
  for (const [a, b] of Object.entries(p))
    if (b != null) {
      if (a === 'style') e.style.cssText = b;
      else if (a in e && a !== 'list') e[a] = b;
      else e.setAttribute(a, b);
    }
  e.append(...k.filter((x) => x != null));
  return e;
};
const AL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
  IX = Object.fromEntries([...AL].map((c, i) => [c, i]));
const still = matchMedia('(prefers-reduced-motion:reduce)'),
  store = {
    get(k) {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    },
    set(k, v) {
      try {
        v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
      } catch {}
    },
  };
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

// Squares: 0 = a1 ... 63 = h8. Pieces: 1-6 white pawn, knight, bishop, rook, queen, king; 7-12 black.
const NAMES = ['', 'wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'],
  START = (() => {
    const b = new Int8Array(64),
      r = [4, 2, 3, 5, 6, 3, 2, 4];
    for (let f = 0; f < 8; f++) {
      b[f] = r[f];
      b[8 + f] = 1;
      b[48 + f] = 7;
      b[56 + f] = r[f] + 6;
    }
    return b;
  })();
const sqn = (s) => 'abcdefgh'[s & 7] + ((s >> 3) + 1),
  sqi = (n) => n.charCodeAt(0) - 97 + 8 * (+n[1] - 1);
function put(b, f, t, promo) {
  const p = b[f],
    k = p > 6 ? p - 6 : p;
  if (k === 6 && Math.abs((f & 7) - (t & 7)) === 2 && f >> 3 === t >> 3) {
    const s = t > f,
      a = (f & 56) + (s ? 7 : 0),
      z = (f & 56) + (s ? 5 : 3);
    b[z] = b[a];
    b[a] = 0;
  } else if (k === 1 && (f & 7) !== (t & 7) && !b[t]) b[(f & 56) + (t & 7)] = 0;
  b[t] = promo ? promo + (p > 6 ? 6 : 0) : p;
  b[f] = 0;
}
const PROMO = { N: 2, B: 3, R: 4, Q: 5 };
// Position keys: a string-free hash good enough for a few hundred thousand positions.
const ZA = new Uint32Array(832),
  ZB = new Uint32Array(832);
{
  let s = 2463534242;
  const r = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return s >>> 0;
  };
  for (let i = 0; i < 832; i++) {
    ZA[i] = r();
    ZB[i] = r();
  }
}
function keyOf(b, black) {
  let x = black ? 0x9e3779b9 : 0,
    y = black ? 0x7f4a7c15 : 0;
  for (let i = 0; i < 64; i++)
    if (b[i]) {
      x ^= ZA[b[i] * 64 + i];
      y ^= ZB[b[i] * 64 + i];
    }
  return (x >>> 0) * 2097152 + ((y >>> 0) >>> 11);
}

// The same pages show two collections: every World Championship game, or my own games (games.html?mine).
const MINE = new URLSearchParams(location.search).has('mine'),
  DATA = MINE ? 'mine/' : 'library/',
  // whose score is counted: White's in the championship games, mine in my own
  WHO = MINE ? 'Zack' : 'White',
  VERDICT = MINE ? ['Lost', 'Drawn', 'Won'] : ['Black won', 'Drawn', 'White won'];

// One game. res is 2 when White won, 1 for a draw, 0 when Black won; out is the same from the side of WHO.
// Rows come from games.json, moves from moves.json, in the same order.
const plain = (t) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
const surname = (n) =>
  ({ 'Ding Liren': 'Ding', 'Gukesh Dommaraju': 'Gukesh' })[n] || n.slice(n.lastIndexOf(' ') + 1);
class Game {
  constructor(r, i) {
    this.i = i;
    if (MINE) this.own(r);
    else this.master(r);
    this.out = this.white ? this.res : 2 - this.res;
    this.checked = this.accW != null;
  }
  master(r) {
    let w, b;
    [this.id, this.event, this.match, this.round, w, b, this.res, this.how, this.name, this.fam, this.str] =
      r;
    [this.accW, this.accB] = r.slice(11);
    this.full = [w, b];
    this.names = [surname(w), surname(b)];
    this.year = this.event.match(/\d{4}/)[0];
    this.pair = this.names.join('–');
    this.title = this.names.join(' v ');
    this.label = `${this.pair}, ${this.year}`;
    this.where = `${this.event}, game ${this.round}`;
    this.white = true;
  }
  own(r) {
    let date, minutes, white;
    [this.id, date, this.match, minutes, white, this.res, this.how, this.name, this.fam, this.str] = r;
    [this.accW, this.accB] = r.slice(10);
    this.white = !!white;
    this.full = this.names = white ? ['Zack', 'Opponent'] : ['Opponent', 'Zack'];
    this.year = date.slice(0, 4);
    this.title = new Date(date).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    this.pair = this.title.replace(/^(\d+ \w{3})\w*/, '$1');
    this.label = `${this.pair}, ${white ? 'White' : 'Black'}`;
    this.where = `${this.title}, ${minutes}-minute game`;
  }
  get verdict() {
    const how = HOW[this.how] || '';
    if (this.res === 1) return MINE ? `Drawn ${how}` : 'Drawn';
    return `${this.wins} won ${how}`.trim();
  }
  get wins() {
    return this.by(this.res === 2 ? 0 : 1);
  }
  get loses() {
    return this.by(this.res === 2 ? 1 : 0);
  }
  // the player who made half-move i
  by(i) {
    return this.names[i % 2].replace('Opponent', 'The opponent');
  }
  // chances of whoever made half-move i, after p half-moves
  chance(p, i) {
    return i % 2 ? 100 - this.ev(p) : this.ev(p);
  }
  // White's lowest and highest chances in the game
  get low() {
    return this.lowest(0);
  }
  get high() {
    return 100 - this.lowest(1);
  }
  lowest(side) {
    if (!this.range) {
      const e = [...this.evS].map((c) => c.charCodeAt(0) - 40);
      this.range = [Math.min(...e), 100 - Math.max(...e)];
    }
    return this.range[side];
  }
  get comeback() {
    return this.res !== 1 && this.lowest(this.res === 2 ? 0 : 1) <= 25;
  }
  get slipped() {
    return (this.res < 2 && 100 - this.lowest(1) >= 75) || (this.res > 0 && 100 - this.lowest(0) >= 75);
  }
  set moves(m) {
    [this.mv, this.sanS, this.evS, this.bestS] = m;
    this.n = this.mv.length / 2;
  }
  get san() {
    return (this._san ??= this.sanS.split(' '));
  }
  from(i) {
    return IX[this.mv[2 * i]];
  }
  to(i) {
    return IX[this.mv[2 * i + 1]];
  }
  promo(i) {
    const m = this.san[i].match(/=([QRBN])/);
    return m ? PROMO[m[1]] : 0;
  }
  ev(p) {
    return this.evS ? this.evS.charCodeAt(p) - 40 : null;
  } // White's winning chances after p half-moves, 0 to 100
  best(i) {
    return this.bestS && this.bestS.slice(2 * i, 2 * i + 2) !== 'AA'
      ? [IX[this.bestS[2 * i]], IX[this.bestS[2 * i + 1]]]
      : null;
  }
  at(p) {
    const b = START.slice();
    for (let i = 0; i < p; i++) put(b, this.from(i), this.to(i), this.promo(i));
    return b;
  }
  get quality() {
    return this.checked && this.n >= 24 ? Math.min(this.accW, this.accB) : 0;
  }
}
// The name of a move that was not played: 47... Qh6. Takes the half-move it would replace.
const numbered = (i, san) => `${Math.floor(i / 2) + 1}${i % 2 ? '...' : '.'} ${san}`;
function nameMove(g, i, f, t) {
  const c = new Chess();
  for (let k = 0; k < i; k++) if (!c.move(g.san[k])) return null;
  const m = c.move({ from: sqn(f), to: sqn(t), promotion: 'q' });
  return m && numbered(i, m.san);
}
const HOW = {
  mate: 'by checkmate',
  stalemate: 'by stalemate',
  resigned: 'by resignation',
  time: 'on time',
  left: 'when the other player left',
  repetition: 'by repetition',
  agreed: 'by agreement',
  material: 'with too little left to mate',
};
let G = [],
  BY = {},
  WALK = null;
async function grab(u, on) {
  const r = await fetch(u);
  if (!r.ok) throw new Error(u + ' ' + r.status);
  if (!r.body) return r.json();
  const rd = r.body.getReader(),
    parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    parts.push(value);
    n += value.length;
    on?.(n);
  }
  return JSON.parse(await new Blob(parts).text());
}

// Draw a position. arrows: [[from,to,colour]].
function board(
  host,
  b,
  { flip = false, last = null, arrows = [], sel = null, dots = null, coords = true } = {},
) {
  let sq = host._sq;
  if (!sq) {
    host.classList.add('bd');
    const g = el('div', { className: 'sqs' });
    sq = host._sq = [];
    for (let i = 0; i < 64; i++) {
      const s = el('div');
      g.append(s);
      sq.push(s);
    }
    host._ar = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    host._ar.setAttribute('viewBox', '0 0 8 8');
    host._ar.setAttribute('aria-hidden', 'true');
    host.replaceChildren(g, host._ar);
  }
  for (let i = 0; i < 64; i++) {
    const s = flip ? (i >> 3) * 8 + 7 - (i & 7) : (7 - (i >> 3)) * 8 + (i & 7),
      d = sq[i],
      p = b[s];
    d.dataset.s = s;
    d.className =
      'sq ' +
      (((s >> 3) + (s & 7)) & 1 ? 'l' : 'd') +
      (last && (last[0] === s || last[1] === s) ? ' last' : '') +
      (sel === s ? ' sel' : '') +
      (dots?.has(s) ? ' dot' + (p ? ' has' : '') : '');
    if (d._p !== p) {
      d._p = p;
      d._im?.remove();
      d._im = p ? el('img', { src: `vendor/pieces/${NAMES[p]}.svg`, alt: NAMES[p], draggable: false }) : null;
      if (p) d.prepend(d._im);
    }
    if (coords) {
      const f = i > 55 ? sqn(s)[0] : '',
        r = i % 8 === 0 ? sqn(s)[1] : '';
      if (d._c !== f + '|' + r) {
        d._c = f + '|' + r;
        d.querySelectorAll('i').forEach((x) => x.remove());
        if (f) d.append(el('i', { className: 'f', textContent: f }));
        if (r) d.append(el('i', { className: 'r', textContent: r }));
      }
    }
  }
  const xy = (s) => (flip ? [7.5 - (s & 7), (s >> 3) + 0.5] : [(s & 7) + 0.5, 7.5 - (s >> 3)]);
  host._ar.innerHTML = arrows
    .map(([f, t, c]) => {
      const [x1, y1] = xy(f),
        [x2, y2] = xy(t);
      if (f === t)
        return `<circle cx="${x1}" cy="${y1}" r=".44" fill="none" style="stroke:${c}" stroke-width=".08"/>`;
      const L = Math.hypot(x2 - x1, y2 - y1) || 1,
        ux = (x2 - x1) / L,
        uy = (y2 - y1) / L,
        ex = x2 - ux * 0.42,
        ey = y2 - uy * 0.42,
        w = 0.24;
      return `<g style="fill:${c};stroke:${c}" opacity=".88"><line x1="${x1 + ux * 0.25}" y1="${y1 + uy * 0.25}" x2="${ex}" y2="${ey}" stroke-width=".15"/><path style="stroke:none" d="M${x2 - ux * 0.06} ${y2 - uy * 0.06}L${ex - uy * w} ${ey + ux * w}L${ex + uy * w} ${ey - ux * w}Z"/></g>`;
    })
    .join('');
}
const RED = 'var(--bad)',
  GOOD = 'var(--better)',
  ARROW = 'var(--arrow)';
const resDot = (r) => el('span', { className: 'rd r' + r, title: VERDICT[r] });
const row = (g, extra) =>
  el(
    'button',
    { className: 'gr', onclick: () => openGame(g.id) },
    resDot(g.out),
    el(
      'span',
      { className: 'gr-t' },
      el('b', { textContent: g.label }),
      el('span', { textContent: extra || g.name }),
    ),
    g.quality
      ? el('span', {
          className: 'mono',
          title: 'Accuracy of the weaker side',
          textContent: Math.round(g.quality),
        })
      : null,
  );
const bar = (w, d, l) => {
  const n = w + d + l || 1;
  return el(
    'span',
    {
      className: 'wdl',
      role: 'img',
      'aria-label': `${VERDICT[2]} ${w}, ${d} drawn, ${VERDICT[0].toLowerCase()} ${l}`,
    },
    ...[
      [w, 'r2'],
      [d, 'r1'],
      [l, 'r0'],
    ].map(([x, c]) => el('span', { className: c, style: `width:${(x / n) * 100}%` })),
  );
};
const score = (a) => (a.length ? a.reduce((s, g) => s + g.out / 2, 0) / a.length : 0),
  pc = (x) => Math.round(x * 100) + '%';

// Notes, stars and rescued positions are kept in this browser.
const read = (k) => {
    try {
      return JSON.parse(store.get(k)) || {};
    } catch {
      return {};
    }
  },
  SAVED = read('lib-games'),
  TRIED = read('lib-rescue');
function save(id, patch) {
  SAVED[id] = { star: false, note: '', ...SAVED[id], ...patch };
  store.set('lib-games', JSON.stringify(SAVED));
  dispatchEvent(new Event('saved'));
}
const openGame = (id, ply) => {
  location.hash = 'game-' + id + (ply != null ? '-' + ply : '');
};

// Click or drag pieces on a board. o.moves(): legal moves; o.sel(v): get or set the selected square; o.go(from,to,promo).
// With o.mark(from,to,done), a right drag, or any drag while o.draw() is true, draws an arrow; a click circles the square.
function drive(B, o) {
  let d = null;
  const at = (e) => {
      const s = document.elementFromPoint(e.clientX, e.clientY)?.closest('.sq');
      return s && B.contains(s) ? +s.dataset.s : null;
    },
    go = (f, t) => {
      const m = o.moves().find((m) => m.from === sqn(f) && m.to === sqn(t));
      if (!m) return false;
      o.go(f, t, m.promotion ? 5 : 0);
      return true;
    };
  let a = null;
  if (o.mark) B.oncontextmenu = (e) => e.preventDefault();
  B.onpointerdown = (e) => {
    const s = at(e);
    if (s == null) return;
    e.preventDefault();
    if (o.mark && (e.button === 2 || o.draw())) {
      a = s;
      B.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button) return;
    const c = o.sel();
    if (c != null && c !== s && go(c, s)) return;
    const can = o.moves().some((m) => m.from === sqn(s));
    d = can ? { s, was: c === s } : null;
    o.sel(can ? s : null);
    if (can) B.setPointerCapture(e.pointerId);
  };
  B.onpointermove = (e) => {
    if (a != null) {
      const s = at(e);
      if (s != null) o.mark(a, s, false);
      return;
    }
    if (!d) return;
    if (!d.im) {
      d.im = B._sq.find((q) => +q.dataset.s === d.s)._im;
      if (!d.im) return;
      const r = d.im.getBoundingClientRect();
      d.x = r.left + r.width / 2;
      d.y = r.top + r.height / 2;
    }
    d.im.style.cssText = `transform:translate(${e.clientX - d.x}px,${e.clientY - d.y}px);z-index:5;position:relative`;
  };
  B.onpointerup = B.onpointercancel = (e) => {
    if (a != null) {
      const f = a,
        s = at(e);
      a = null;
      o.mark(f, e.type === 'pointerup' ? s : null, true);
      return;
    }
    if (!d) return;
    const w = d;
    d = null;
    if (w.im) w.im.style.cssText = '';
    const s = at(e);
    if (e.type === 'pointerup' && s != null && s !== w.s) {
      if (!go(w.s, s)) o.sel(null);
    } else if (w.was) o.sel(null);
  };
}
