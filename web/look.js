// The two looks, shared by every page and remembered on this device. Load it in <head> so the page never flashes.
{
  const root = document.documentElement;
  try {
    root.dataset.look = JSON.parse(localStorage.getItem('look')) === 'espresso' ? 'espresso' : 'stone';
  } catch {
    root.dataset.look = 'stone';
  }
  addEventListener('DOMContentLoaded', () => {
    const buttons = [...document.querySelectorAll('.looks button')];
    const set = (v) => {
      root.dataset.look = v;
      buttons.forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === v));
      dispatchEvent(new Event('look'));
    };
    set(root.dataset.look);
    for (const b of buttons)
      b.onclick = () => {
        set(b.dataset.v);
        try {
          localStorage.setItem('look', JSON.stringify(b.dataset.v));
        } catch {}
      };
  });
}
