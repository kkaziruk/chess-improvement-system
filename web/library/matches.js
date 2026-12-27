// The matches, one at a time, drawn as a running score. Tournaments are shown as a table.
{
  const B = $('mt-board');
  let L = null,
    r = null,
    i = 0,
    p = 0,
    timer = 0;
  const N = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'],
    num = (n) => N[n] ?? String(n),
    cap = (s) => s[0].toUpperCase() + s.slice(1),
    half = (n) => (Number.isInteger(n) ? n : (n > 1 ? Math.floor(n) : '') + '½');
  const stop = () => {
    clearInterval(timer);
    timer = 0;
  };
  // points for a player in one game: 1, ½ or 0
  const points = (g, who) => (g.names[0] === who ? g.res : 2 - g.res) / 2;
  function all() {
    const m = new Map();
    for (const g of G) m.has(g.event) ? m.get(g.event).push(g) : m.set(g.event, [g]);
    return [...m]
      .map(([event, a]) => {
        const T = new Map();
        for (const g of a) for (const w of g.names) T.set(w, (T.get(w) || 0) + points(g, w));
        const table = [...T].sort((x, y) => y[1] - x[1]);
        return { event, a, name: a[0].match, year: a[0].year, table, two: T.size === 2 };
      })
      .reverse();
  }
  const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
  function facts(x) {
    const o = [],
      a = x.a,
      drawn = a.filter((g) => g.res === 1).length;
    o.push(
      `${cap(num(a.length - drawn))} of the ${a.length} games ${a.length - drawn === 1 ? 'was' : 'were'} won, and ${num(drawn)} ${drawn === 1 ? 'was' : 'were'} drawn.`,
    );
    if (x.two) {
      const [one] = x.table[0],
        y = [0];
      a.forEach((g) => y.push(y.at(-1) + 2 * points(g, one) - 1));
      const low = Math.min(...y);
      if (low < 0 && x.table[0][1] > x.table[1][1])
        o.push(
          `${one} was ${num(-low)} ${low === -1 ? 'point' : 'points'} behind after game ${a[y.indexOf(low) - 1].round}.`,
        );
      let run = { n: 0 },
        c = 0;
      a.forEach((g, j) => {
        c = g.res === 1 ? c + 1 : 0;
        if (c > run.n) run = { n: c, j };
      });
      if (run.n >= 6) o.push(`Games ${a[run.j - run.n + 1].round} to ${a[run.j].round} were all drawn.`);
    }
    const long = a.reduce((s, g) => (g.n > s.n ? g : s));
    if (long.n >= 120)
      o.push(`The longest game was game ${long.round}, with ${Math.ceil(long.n / 2)} moves.`);
    const slips = a.filter((g) => g.slipped);
    if (slips.length)
      o.push(
        slips.length > 6
          ? `In ${slips.length} games a player had winning chances of 75% or more and did not win.`
          : `A player had winning chances of 75% or more and did not win in game${slips.length > 1 ? 's' : ''} ${list(slips.map((g) => g.round))}.`,
      );
    return o;
  }
  function line(x) {
    const a = x.a,
      one = x.table[0][0],
      n = a.length,
      W = 600,
      H = 150,
      y = [0];
    a.forEach((g) => y.push(y.at(-1) + 2 * points(g, one) - 1));
    const hi = Math.max(1, ...y),
      lo = Math.min(-1, ...y),
      X = (k) => 14 + (k * (W - 28)) / n,
      Y = (v) => 14 + ((hi - v) * (H - 28)) / (hi - lo);
    const box = el('div', { className: 'rv-line' });
    box.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" aria-hidden="true"><line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--line)"/><path d="${y.map((v, k) => (k ? 'L' : 'M') + X(k) + ' ' + Y(v)).join('')}" fill="none" stroke="var(--soft)" stroke-width="2"/></svg>`;
    a.forEach((g, k) =>
      box.append(
        el('button', {
          className: 'r' + 2 * points(g, one),
          'aria-label': `Game ${g.round}, ${g.verdict}`,
          title: `Game ${g.round}: ${g.verdict}`,
          'aria-pressed': k === i,
          style: `left:${(X(k + 1) / W) * 100}%;top:${(Y(y[k + 1]) / H) * 100}%`,
          onclick: () => game(k),
        }),
      ),
    );
    return box;
  }
  const table = (x) =>
    el(
      'div',
      { className: 'mt-table' },
      ...x.table.flatMap(([w, s]) => [
        el('span', { textContent: w }),
        el('i', {}, el('b', { style: `width:${(s / x.table[0][1]) * 100}%` })),
        el('span', { textContent: half(s) }),
      ]),
    );
  function show() {
    const g = r.a[i];
    board(B, g.at(p), { last: p ? [g.from(p - 1), g.to(p - 1)] : null });
    $('mt-cap').textContent = `Game ${g.round}: ${g.names[0]} v ${g.names[1]}. ${g.verdict}.`;
    $('mt-open').onclick = () => openGame(g.id, g.n);
  }
  function game(k) {
    stop();
    i = k;
    const g = r.a[k];
    p = still.matches ? g.n : Math.max(0, g.n - 8);
    show();
    [...document.querySelectorAll('.rv-line button')].forEach((b, j) =>
      b.setAttribute('aria-pressed', j === k),
    );
    if (p < g.n)
      timer = setInterval(() => {
        if (p >= g.n) return stop();
        p++;
        show();
      }, 450);
  }
  function pick(x) {
    r = x;
    i = x.a.length - 1;
    const wins = x.a.filter((g) => g.res !== 1);
    $('mt-side').replaceChildren(
      el('h2', { textContent: x.two ? x.table.map((t) => t[0]).join(' v ') : x.event }),
      ...(x.two
        ? [
            el('p', { className: 'sum', textContent: x.event }),
            el(
              'p',
              { className: 'rv-score' },
              ...x.table.flatMap(([w, s]) => [
                el('b', { textContent: half(s) }),
                el('span', { textContent: w }),
              ]),
            ),
            line(x),
            el('p', {
              className: 'sub',
              textContent: `The line goes up when ${x.table[0][0]} wins. Click a game to see how it ended.`,
            }),
          ]
        : [table(x)]),
      ...facts(x).map((t) => el('p', { textContent: t })),
      ...(x.two
        ? []
        : [
            el(
              'details',
              {},
              el('summary', { textContent: `The ${wins.length} games that were won` }),
              el('div', { className: 'grs' }, ...wins.map((g) => row(g, `${g.verdict}. ${g.name}`))),
            ),
          ]),
      el(
        'details',
        {},
        el('summary', { textContent: `All ${L.length} matches and tournaments` }),
        el(
          'div',
          { className: 'grs' },
          ...L.map((y) =>
            el(
              'button',
              {
                className: 'gr rv-row',
                'aria-pressed': y === x,
                onclick() {
                  pick(y);
                  $('view-matches').scrollTop = 0;
                },
              },
              el('b', { textContent: y.name }),
              el('span', { textContent: `${y.a.length} games` }),
              el('span', {
                textContent: y.two ? `${half(y.table[0][1])}–${half(y.table[1][1])}` : y.table[0][0],
              }),
            ),
          ),
        ),
      ),
    );
    game(i);
  }
  const hop = (d) => pick(L[(L.indexOf(r) + d + L.length) % L.length]);
  $('mt-prev').onclick = () => hop(1);
  $('mt-next').onclick = () => hop(-1);
  VIEWS.matches = {
    title: 'Matches',
    show() {
      L ??= all();
      if (!r) pick(L[0]);
      else {
        p = r.a[i].n;
        show();
      }
    },
    hide: stop,
    key(e) {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (d) {
        game(Math.max(0, Math.min(r.a.length - 1, i + d)));
        return true;
      }
    },
    peek: () => L.map((x) => [x.name, x.a.length, x.table, ...facts(x)]),
  };
}
