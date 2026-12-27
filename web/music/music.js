/* Site music. Put <span data-music="calm"></span> (or "moving") in the header and load this file from music/.
   Nothing plays before the first click or key press. siteMusic.hold(true) silences it, for example while someone speaks. */
{
  const TRACKS = [
    ['after-afternoon', 'After Afternoon', 'calm'],
    ['easy-going', 'Easy Going', 'calm'],
    ['lofi-beat', 'Lofi Beat', 'calm'],
    ['making-up', 'Making Up', 'calm'],
    ['shady', 'Shady', 'moving'],
    ['guitar-beat', 'Guitar Beat', 'moving'],
    ['uplifting', 'Uplifting', 'moving'],
  ];
  const base = new URL('.', document.currentScript.src).href,
    slot = document.querySelector('[data-music]'),
    mood = slot.dataset.music;
  const load = () => {
      try {
        return JSON.parse(localStorage.getItem('music')) || {};
      } catch {
        return {};
      }
    },
    st = Object.assign({ on: true, vol: 0.4, id: TRACKS.find((t) => t[2] === mood)[0], t: 0 }, load());
  if (!TRACKS.some((t) => t[0] === st.id)) st.id = TRACKS.find((t) => t[2] === mood)[0];
  const save = () => {
    try {
      localStorage.setItem('music', JSON.stringify(st));
    } catch {}
  };
  const css = document.createElement('style');
  css.textContent = `
[data-music]{position:relative;display:inline-flex}[data-music] button{font:600 14px/1.2 inherit;font-family:inherit;color:var(--ink);background:none;border:0;border-radius:8px;min-height:44px;cursor:pointer}
[data-music]>button{width:36px;padding:0;display:grid;place-items:center}[data-music]>button.more{width:24px}[data-music] button:hover{background:var(--tint)}[data-music] svg{width:20px;height:20px;display:block}
[data-music] .off{color:var(--soft)}[data-music] .list{position:absolute;right:0;top:48px;z-index:20;width:230px;padding:8px;background:var(--bg);border:1px solid var(--line);border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.16);max-height:calc(100vh - 70px);overflow:auto}[data-music] .list[hidden]{display:none}
[data-music] .list button{display:block;width:100%;text-align:left;padding:8px 10px;min-height:40px}[data-music] .list [aria-pressed=true]{background:var(--act);color:var(--on)}
[data-music] p{margin:8px 10px 2px;font-size:13px;color:var(--soft)}[data-music] label{display:block;margin:8px 10px 4px;font-size:13px;font-weight:400;color:var(--soft)}[data-music] input{display:block;width:100%;min-height:28px;padding:0;border:0;background:none;accent-color:var(--act)}[data-music] a{display:inline;min-height:0;padding:0;margin:6px 10px;font-size:13px;font-weight:400;color:var(--soft);text-decoration:underline}`;
  document.head.append(css);
  const el = (t, p) => Object.assign(document.createElement(t), p),
    NOTE =
      '<circle cx="8" cy="17.500" r="3" fill="currentColor"/><path d="M11 17.500V5l7 1.500" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round"/>';
  const btn = el('button', { type: 'button', id: 'music-switch' }),
    more = el('button', { type: 'button', className: 'more', id: 'music-more' }),
    list = el('div', { className: 'list', hidden: true });
  btn.setAttribute('aria-label', 'Music');
  more.setAttribute('aria-label', 'Choose music');
  more.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const rows = mood === 'moving' ? ['moving', 'calm'] : ['calm', 'moving'];
  for (const m of rows) {
    list.append(el('p', { textContent: m === 'calm' ? 'Calm' : 'Livelier' }));
    for (const t of TRACKS)
      if (t[2] === m) {
        const b = el('button', { type: 'button', textContent: t[1] });
        b.dataset.id = t[0];
        b.onclick = () => {
          st.on = true;
          pick(t[0]);
        };
        list.append(b);
      }
  }
  const lab = el('label', { textContent: 'Volume' }),
    vol = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: st.vol, id: 'music-volume' });
  lab.append(vol);
  list.append(lab, el('a', { href: base + 'credits.txt', textContent: 'Credits' }));
  slot.append(btn, more, list);
  const au = new Audio();
  au.preload = 'none';
  let held = false,
    ready = false,
    timer,
    src = '';
  const paint = () => {
    btn.className = st.on ? '' : 'off';
    btn.setAttribute('aria-pressed', st.on);
    btn.title = st.on ? 'Music on' : 'Music off';
    btn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${NOTE}${st.on ? '' : '<path d="M4 4l16 16" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"/>'}</svg>`;
    list.querySelectorAll('[data-id]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === st.id));
  };
  const want = () => ready && st.on && !held && !document.hidden;
  function fade(to, then) {
    clearInterval(timer);
    timer = setInterval(() => {
      const d = to - au.volume;
      if (Math.abs(d) < 0.03) {
        au.volume = to;
        clearInterval(timer);
        then?.();
      } else au.volume = Math.min(1, Math.max(0, au.volume + Math.sign(d) * 0.025));
    }, 30);
  }
  function sync(fast) {
    if (!want()) {
      if (fast) {
        clearInterval(timer);
        au.pause();
      } else if (!au.paused) fade(0, () => au.pause());
      return;
    }
    if (src !== st.id) {
      src = st.id;
      au.src = base + st.id + '.mp3';
      const at = st.t;
      au.addEventListener(
        'loadedmetadata',
        () => {
          if (at > 0 && at < au.duration - 5) au.currentTime = at;
        },
        { once: true },
      );
    }
    if (au.paused) au.volume = 0;
    au.play()
      .then(() => (want() ? fade(st.vol) : au.pause()))
      .catch(() => {});
  }
  function pick(id) {
    st.id = id;
    st.t = 0;
    ready = true;
    save();
    paint();
    sync();
  }
  au.onended = () => {
    const kind = TRACKS.find((t) => t[0] === st.id)[2],
      s = TRACKS.filter((t) => t[2] === kind);
    pick(s[(s.findIndex((t) => t[0] === st.id) + 1) % s.length][0]);
  };
  au.ontimeupdate = () => {
    if (src === st.id && Math.abs(au.currentTime - st.t) > 4) {
      st.t = au.currentTime;
      save();
    }
  };
  btn.onclick = () => {
    st.on = !st.on;
    ready = true;
    save();
    paint();
    sync();
  };
  more.onclick = () => {
    list.hidden = !list.hidden;
    more.setAttribute('aria-expanded', !list.hidden);
  };
  vol.oninput = () => {
    st.vol = +vol.value;
    clearInterval(timer);
    au.volume = st.vol;
    save();
  };
  document.addEventListener('click', (e) => {
    if (!slot.contains(e.target)) list.hidden = true;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') list.hidden = true;
  });
  const first = (e) => {
    if (
      ready ||
      slot.contains(e.target) ||
      ['Tab', 'Escape', 'Shift', 'Control', 'Meta', 'Alt'].includes(e.key)
    )
      return;
    ready = true;
    sync();
  };
  document.addEventListener('click', first);
  document.addEventListener('keydown', first);
  document.addEventListener('visibilitychange', () => sync(document.hidden));
  window.siteMusic = {
    hold(v) {
      if (held === !!v) return;
      held = !!v;
      sync(held);
    },
    get playing() {
      return !au.paused;
    },
    state: st,
  };
  paint();
}
