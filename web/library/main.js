// Routing and start-up. The bar and the links are drawn by the site around this page (shell.js).
const lookUI = () => {
  for (const v of Object.values(VIEWS)) v.look?.();
};
addEventListener('look', lookUI);
{
  const ideas = MINE
    ? ['caro-kann won', 'comeback', 'isolated d-pawn', 'december 2026', 'e4 c6 d4 d5 e5 c5']
    : ['kasparov won', 'comeback', "isolated queen's pawn", '1972', 'e4 e5 Nf3 Nc6 Bb5 Nf6'];
  $('map-ideas').replaceChildren(...ideas.map((t) => el('button', { type: 'button', textContent: t })));
  VERDICT.forEach((t, r) => ($('map-key').children[2 - r].textContent = t));
  if (MINE) $('by-match').textContent = 'Month';
}
let now = null;
function route() {
  const h = location.hash.slice(1),
    m = h.match(/^game-([a-z0-9]+-\d+)(?:-(\d+))?$/);
  // #again-<game> puts that game's position up to be won again
  const lost = h.match(/^again-(.+)$/)?.[1],
    v = m && BY[m[1]] ? 'game' : lost ? 'again' : VIEWS[h] && h !== 'game' ? h : 'map';
  const was = now;
  now = v;
  if (was !== v) VIEWS[was]?.hide?.();
  for (const k in VIEWS) $('view-' + k).hidden = k !== v;
  if (v === 'game') VIEWS.game.open(m[1], m[2] != null ? +m[2] : null, was && was !== 'game' ? was : null);
  else VIEWS[v].show?.(lost);
}
addEventListener('keydown', (e) => {
  if (e.target.closest?.('input,textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (VIEWS[now]?.key?.(e)) e.preventDefault();
});
(async () => {
  try {
    let a = 0,
      b = 0;
    const T = MINE ? 2.6e6 : 1.4e6,
      tick = () => ($('load-bar').style.width = Math.min(98, ((a + b) / T) * 100) + '%');
    const [rows, mv, w] = await Promise.all([
      grab(DATA + 'games.json', (n) => {
        a = n;
        tick();
      }),
      grab(DATA + 'moves.json', (n) => {
        b = n;
        tick();
      }),
      grab(DATA + 'walk.json'),
      grab(DATA + 'rescue.json').then((r) => (LOST = r)),
      MINE || grab('library/day.json').then((r) => (DAYS = r)),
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
