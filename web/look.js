// The two looks, shared by every page and remembered on this device. Load it in <head> so the page never flashes.
{
  const root = document.documentElement;
  const read = () => {
    try {
      return JSON.parse(localStorage.getItem('look')) === 'espresso' ? 'espresso' : 'stone';
    } catch {
      return 'stone';
    }
  };
  const set = (v) => {
    root.dataset.look = v;
    for (const b of document.querySelectorAll('.looks button'))
      b.setAttribute('aria-pressed', b.dataset.v === v);
    dispatchEvent(new Event('look'));
  };
  root.dataset.look = read();
  // a change made in the bar reaches the pages inside the site through storage
  addEventListener('storage', (e) => e.key === 'look' && set(read()));
  addEventListener('DOMContentLoaded', () => {
    set(root.dataset.look);
    for (const b of document.querySelectorAll('.looks button'))
      b.onclick = () => {
        try {
          localStorage.setItem('look', JSON.stringify(b.dataset.v));
        } catch {}
        set(b.dataset.v);
      };
  });
}
