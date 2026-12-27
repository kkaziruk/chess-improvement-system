// The planning board and the games pages run inside the site (index.html, shell.js).
// Opened on their own, they go to their place in it. Inside it, they follow its links and report where they are.
{
  const board = /board\.html$/.test(location.pathname),
    mine = new URLSearchParams(location.search).has('mine'),
    // the World Championship pages that have a twin among my own games
    TWINS = {
      map: 'champions',
      explorer: 'champions-explorer',
      walk: 'champions-walk',
      again: 'champions-again',
    };
  const address = () => {
    const h = location.hash.slice(1);
    if (board) return !h || h === 'memory' ? h || 'board' : h === 'board' ? h : 'board-' + h;
    return mine ? h || 'map' : TWINS[h || 'map'] || h;
  };
  if (top === self) location.replace('./#' + address());
  else {
    const up = (m) => parent.postMessage(m, location.origin);
    window.siteMusic = { hold: (v) => up({ hold: !!v }) };
    addEventListener('message', (e) => {
      if (e.source !== parent || typeof e.data?.go !== 'string') return;
      if (location.hash.slice(1) !== e.data.go) location.replace('#' + e.data.go);
    });
    addEventListener('hashchange', () => up({ at: address() }));
    addEventListener('load', () => up({ ready: true }));
  }
}
