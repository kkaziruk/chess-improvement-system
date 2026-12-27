// The site: one bar and six sections. The planning board and the games pages run in frames that stay open,
// so nothing is lost when you move between them. Home and the findings are drawn on the page itself.
{
  // [address, name, frame, address inside the frame]
  const SITE = [
    ['Home', [['home', 'Home']]],
    [
      'Openings',
      [
        ['explorer', 'Explorer', 'mine', 'explorer'],
        ['repertoire', 'Repertoire', 'champions', 'repertoire'],
      ],
    ],
    [
      'Practice',
      [
        ['board', 'Planning board', 'board', 'board'],
        ['today', 'Position of the day', 'champions', 'today'],
        ['again', 'Ones that got away', 'mine', 'again'],
      ],
    ],
    [
      'Learn',
      [
        ['champions', 'World Championship games', 'champions', 'map'],
        ['champions-walk', 'Famous moves', 'champions', 'walk'],
        ['champions-explorer', 'Their openings', 'champions', 'explorer'],
        ['matches', 'Matches', 'champions', 'matches'],
        ['champions-again', 'Wins they let slip', 'champions', 'again'],
      ],
    ],
    [
      'Games',
      [
        ['map', 'Map', 'mine', 'map'],
        ['walk', 'Highlights', 'mine', 'walk'],
      ],
    ],
    [
      'Progress',
      [
        ['findings', 'Findings'],
        ['memory', 'Memory bank', 'board', 'memory'],
      ],
    ],
  ];
  const SRC = { board: 'board.html', mine: 'games.html?mine', champions: 'games.html' };
  const frames = {},
    stage = document.getElementById('stage'),
    page = document.getElementById('page'),
    main = document.getElementById('main'),
    sub = document.getElementById('sub');
  let now = '',
    leave = null;

  // the section, page and frame an address belongs to
  function where(h) {
    for (const sec of SITE)
      for (const [id, name, frame, inside] of sec[1]) if (id === h) return { sec, id, name, frame, inside };
    if (h.startsWith('board-')) return { ...where('board'), inside: h.slice(6) };
    if (h.startsWith('again-')) return { ...where('again'), inside: h };
    if (h.startsWith('game-')) {
      const mine = h.startsWith('game-z-');
      return { sec: SITE[mine ? 4 : 3], name: 'Game', frame: mine ? 'mine' : 'champions', inside: h };
    }
    return where('home');
  }

  const link = ([id, name], on, kind) => {
    const a = Object.assign(document.createElement('a'), { href: '#' + id, textContent: name });
    if (on) a.setAttribute('aria-current', kind);
    return a;
  };

  function show(h) {
    const w = where(h);
    now = h;
    main.replaceChildren(...SITE.map((s) => link([s[1][0][0], s[0]], s === w.sec, 'true')));
    sub.hidden = w.sec === SITE[0];
    sub.replaceChildren(...(sub.hidden ? [] : w.sec[1].map((p) => link(p, p[0] === w.id, 'page'))));
    sub.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    document.title = w.id === 'home' ? 'Lekochess' : `${w.name}, Lekochess`;

    for (const k in frames) frames[k].el.hidden = k !== w.frame;
    page.hidden = !!w.frame;
    leave?.();
    leave = null;
    if (!w.frame) {
      page.replaceChildren(document.getElementById('t-' + w.id).content.cloneNode(true));
      page.scrollTop = 0;
      if (w.id === 'home') leave = startHome();
      if (h === 'about') document.getElementById('about').scrollIntoView();
      return;
    }
    page.replaceChildren();
    let f = frames[w.frame];
    if (!f) {
      const el = document.createElement('iframe');
      el.src = SRC[w.frame] + '#' + w.inside;
      el.allow = 'microphone; clipboard-write';
      f = frames[w.frame] = { el };
      stage.append(el);
    }
    f.el.title = w.name;
    f.go = w.inside;
    if (f.ready) f.el.contentWindow.postMessage({ go: w.inside }, location.origin);
  }

  addEventListener('hashchange', () => {
    const h = location.hash.slice(1);
    if (h !== now) show(h);
  });
  addEventListener('message', (e) => {
    const k = Object.keys(frames).find((k) => frames[k].el.contentWindow === e.source);
    if (!k || e.origin !== location.origin) return;
    const f = frames[k],
      m = e.data;
    if (m.ready) {
      f.ready = true;
      f.el.contentWindow.postMessage({ go: f.go }, location.origin);
    }
    if ('hold' in m) window.siteMusic?.hold(m.hold);
    // a link followed inside a page gets its own address, so Back works
    if (typeof m.at === 'string' && !f.el.hidden && m.at !== now) location.hash = m.at;
  });
  show(location.hash.slice(1));
}
