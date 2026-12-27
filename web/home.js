// The landing page: a worked example that plays by itself, and the ten positions as small boards.
{
  const $ = (id) => document.getElementById(id);
  const el = (tag, props, ...kids) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  };

  // A small board that slides its pieces. flip puts Black at the bottom.
  class Board {
    constructor(host, fen, flip = false) {
      this.host = host;
      this.flip = flip;
      host.classList.add('bd');
      this.set(fen);
    }
    place(img, square) {
      const f = square.charCodeAt(0) - 97,
        r = 8 - square[1];
      img.style.transform = `translate(${(this.flip ? 7 - f : f) * 100}%, ${(this.flip ? 7 - r : r) * 100}%)`;
    }
    set(fen) {
      this.game = new Chess(fen);
      this.at = {};
      this.host.replaceChildren();
      for (const f of 'abcdefgh')
        for (let r = 1; r < 9; r++) {
          const p = this.game.get(f + r);
          if (!p) continue;
          const img = el('img', { src: `vendor/pieces/${p.color}${p.type.toUpperCase()}.svg`, alt: '' });
          this.place(img, f + r);
          this.host.append((this.at[f + r] = img));
        }
    }
    move(san) {
      const m = this.game.move(san),
        img = this.at[m.from],
        gone = this.at[m.to];
      if (gone) {
        gone.style.opacity = 0;
        setTimeout(() => gone.remove(), 300);
      }
      delete this.at[m.from];
      this.at[m.to] = img;
      this.host.append(img);
      this.place(img, m.to);
    }
    arrow(from, to) {
      this.host.querySelector('svg')?.remove();
      if (!from) return;
      const xy = (s) => [s.charCodeAt(0) - 96.5, 8.5 - s[1]],
        [x1, y1] = xy(from),
        [x2, y2] = xy(to),
        n = Math.hypot(x2 - x1, y2 - y1),
        u = (x2 - x1) / n,
        v = (y2 - y1) / n,
        bx = x2 - u * 0.4,
        by = y2 - v * 0.4;
      this.host.insertAdjacentHTML(
        'beforeend',
        `<svg viewBox="0 0 8 8"><path d="M${x1 + u * 0.3} ${y1 + v * 0.3}L${bx} ${by}"/>` +
          `<path d="M${x2} ${y2}L${bx - v * 0.25} ${by + u * 0.25}L${bx + v * 0.25} ${by - u * 0.25}Z"/></svg>`,
      );
    }
  }

  // ---------- the worked example ----------
  // The plan, the replies and the score are what the board itself gives for this position.
  const FEN = 'r4rk1/p3bppp/2p1bn2/1q1p4/N7/4BPP1/PP2P1BP/2RQ1RK1 w - - 1 15';
  const demo = new Board($('demo-board'), FEN),
    say = $('demo-say');
  demo.host.setAttribute('role', 'img');
  demo.host.setAttribute(
    'aria-label',
    'An example. The plan is to take the pawn on a7 with the bishop. Black’s rook takes the bishop, and White is left 6.4 behind.',
  );
  const speak = (text, bad) => {
    say.className = '';
    void say.offsetWidth;
    say.className = 'on';
    say.replaceChildren(bad ? el('span', { className: 'bad', textContent: text }) : text);
  };
  const steps = [
    [
      3800,
      () => {
        demo.set(FEN);
        speak('“I am winning. I play Bxa7, then Nc5.”');
      },
    ],
    [2200, () => demo.arrow('e3', 'a7')],
    [
      3600,
      () => {
        demo.arrow();
        demo.move('Bxa7');
        speak('The coach asks: what is Black’s most annoying reply?');
      },
    ],
    [1500, () => demo.move('Rxa7')],
    [
      5200,
      () => speak('It fails at once. You thought you were winning, and Bxa7 leaves you 6.4 behind.', true),
    ],
  ];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches,
    button = $('demo-play');
  let at = 0,
    timer = 0;
  const next = () => {
    const [ms, act] = steps[at];
    act();
    at = (at + 1) % steps.length;
    timer = setTimeout(next, ms);
  };
  const playing = (on) => {
    clearTimeout(timer);
    timer = 0;
    button.textContent = on ? 'Pause' : 'Play';
    button.setAttribute('aria-label', on ? 'Pause the example' : 'Play the example');
    if (on) next();
  };
  button.onclick = () => playing(!timer);
  if (still) {
    steps[0][1]();
    demo.arrow('e3', 'a7');
    playing(false);
  } else playing(true);

  // ---------- the ten positions ----------
  fetch('positions.json')
    .then((r) => r.json())
    .then((all) =>
      $('positions').replaceChildren(
        ...all.map((p) => {
          const s = p.source,
            last = (n) => n.split(' ').pop(),
            host = el('div');
          new Board(host, p.fen, p.side === 'black');
          return el(
            'a',
            { href: 'board.html#' + p.id },
            host,
            el('b', { textContent: `${last(s.white)} v ${last(s.black)}` }),
            el('span', { textContent: `${s.year}, ${p.side === 'black' ? 'Black' : 'White'} to move` }),
          );
        }),
      ),
    )
    .catch(() => $('positions').closest('section').remove());
}
