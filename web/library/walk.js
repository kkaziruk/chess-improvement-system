// The walk: one moment at a time. The board plays the last few moves up to it and stops there.
{
  const B = $('wk-board');
  let room = 0,
    at = [],
    p = 0,
    timer = 0;
  const stop = () => {
    clearInterval(timer);
    timer = 0;
  };
  const item = () => WALK[room].items[at[room]];
  function play() {
    stop();
    const x = item(),
      g = BY[x.id],
      wrong = WALK[room].wrong,
      // a mistake is shown just before it is played, with the better move beside it
      end = wrong ? x.ply - 1 : x.ply,
      show = () => {
        const i = x.ply - 1,
          done = p >= end,
          be = g.best(i);
        board(B, g.at(p), {
          flip: x.ply % 2 === 0,
          last: p ? [g.from(p - 1), g.to(p - 1)] : null,
          arrows: wrong && done ? [...(be ? [[...be, GOOD]] : []), [g.from(i), g.to(i), RED]] : [],
        });
      };
    p = still.matches ? end : Math.max(0, end - 7);
    show();
    if (p < end)
      timer = setInterval(() => {
        p++;
        show();
        if (p >= end) stop();
      }, 600);
  }
  function show() {
    const r = WALK[room],
      x = item(),
      g = BY[x.id];
    [...$('rooms').children].forEach((b, i) => b.setAttribute('aria-pressed', i === room));
    $('wk-count').textContent = `${at[room] + 1} of ${r.items.length}`;
    $('wk-foot').textContent = r.about;
    $('wk-list').replaceChildren(
      ...r.items.map((y, i) =>
        el('button', {
          className: 'gr',
          'aria-current': i === at[room] ? 'true' : null,
          textContent: y.title,
          onclick() {
            at[room] = i;
            show();
            $('view-walk').scrollTop = 0;
          },
        }),
      ),
    );
    $('wk-story').replaceChildren(el('h2', { textContent: x.title }), el('p', { textContent: x.text }));
    $('wk-key').hidden = !r.wrong;
    $('wk-cap').textContent = `${g.names[0]} v ${g.names[1]}, ${g.event}, game ${g.round}`;
    $('wk-open').onclick = () => openGame(x.id, x.ply);
    play();
  }
  const step = (d) => {
    const i = at[room] + d;
    if (i >= WALK[room].items.length) {
      room = (room + 1) % WALK.length;
      at[room] = 0;
    } else if (i < 0) {
      room = (room + WALK.length - 1) % WALK.length;
      at[room] = WALK[room].items.length - 1;
    } else at[room] = i;
    show();
  };
  $('walk-prev').onclick = () => step(-1);
  $('walk-next').onclick = () => step(1);
  $('wk-again').onclick = play;
  VIEWS.walk = {
    title: 'Walk',
    show() {
      if (at.length) return;
      at = WALK.map(() => 0);
      $('rooms').replaceChildren(
        ...WALK.map((r, i) =>
          el('button', {
            textContent: r.room,
            onclick() {
              room = i;
              show();
            },
          }),
        ),
      );
      show();
    },
    hide: stop,
    key(e) {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (d) {
        step(d);
        return true;
      }
    },
  };
}
