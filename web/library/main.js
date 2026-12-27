// Routing, theme and start-up.
const lookUI = () => {
  for (const v of Object.values(VIEWS)) v.look?.();
};
addEventListener('look', lookUI);
let now = null;
function route() {
  const h = location.hash.slice(1),
    m = h.match(/^game-([a-z0-9]+-\d+)(?:-(\d+))?$/);
  let v = m && BY[m[1]] ? 'game' : VIEWS[h] && h !== 'game' ? h : 'map';
  const was = now;
  now = v;
  if (was !== v) VIEWS[was]?.hide?.();
  for (const k in VIEWS) $('view-' + k).hidden = k !== v;
  for (const k of ['map', 'today', 'explorer', 'repertoire', 'walk', 'again', 'matches']) {
    $('nav-' + k).toggleAttribute('aria-current', k === v);
    if (k === v) {
      $('nav-' + k).setAttribute('aria-current', 'page');
      const a = $('nav-' + k),
        n = a.parentNode;
      n.scrollLeft = a.offsetLeft - n.offsetLeft - (n.clientWidth - a.offsetWidth) / 2;
    }
  }
  if (v === 'game') VIEWS.game.open(m[1], m[2] != null ? +m[2] : null, was && was !== 'game' ? was : null);
  else VIEWS[v].show?.();
}
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input,textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (VIEWS[now]?.key?.(e)) e.preventDefault();
});
(async () => {
  try {
    let a = 0,
      b = 0;
    const T = 1.4e6,
      tick = () => ($('load-bar').style.width = Math.min(98, ((a + b) / T) * 100) + '%');
    const [rows, mv, w] = await Promise.all([
      grab('library/games.json', (n) => {
        a = n;
        tick();
      }),
      grab('library/moves.json', (n) => {
        b = n;
        tick();
      }),
      grab('library/walk.json'),
      grab('library/rescue.json').then((r) => (LOST = r)),
      grab('library/day.json').then((r) => (DAYS = r)),
    ]);
    G = rows.map((r, i) => new Game(r, i));
    G.forEach((g, i) => {
      g.moves = mv[i];
      BY[g.id] = g;
    });
    WALK = w;
    $('loading').hidden = true;
    $('app').hidden = false;
    VIEWS.map.boot();
    lookUI();
    addEventListener('hashchange', route);
    route();
  } catch (e) {
    console.error(e);
    $('load-t').textContent = 'The games could not be loaded. Reload the page to try again.';
  }
})();
