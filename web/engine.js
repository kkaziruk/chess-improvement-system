// Stockfish in a Web Worker, one search at a time. Scores are from the side to move unless stated.
class Engine {
  constructor() {
    this.chain = Promise.resolve();
    this.ready = null;
    this.kind = '';
  }
  start() {
    return (this.ready ??= this.boot('vendor/stockfish/stockfish-19-lite-single.js', 'Stockfish 19 lite')
      .catch((e) => {
        console.warn('wasm engine failed', e);
        return this.boot('vendor/stockfish/stockfish-19-asm.js', 'Stockfish 19, slow version');
      })
      .catch((e) => {
        this.ready = null;
        throw e;
      }));
  }
  boot(url, kind) {
    return new Promise((res, rej) => {
      let w;
      try {
        w = new Worker(url);
      } catch (e) {
        return rej(e);
      }
      const t = setTimeout(() => {
        w.terminate();
        rej(new Error('engine did not start'));
      }, 25000);
      w.onerror = (e) => {
        clearTimeout(t);
        w.terminate();
        rej(new Error(e.message || 'engine error'));
      };
      w.onmessage = (e) => {
        if (String(e.data).startsWith('uciok')) {
          clearTimeout(t);
          this.w = w;
          this.kind = kind;
          w.onerror = () => {
            this.fail?.(new Error('engine stopped'));
            this.ready = null;
          };
          w.postMessage('setoption name Hash value 32');
          res(this);
        }
      };
      w.postMessage('uci');
    });
  }
  // -> [{cp, pv:[uci]}], best first
  search(fen, { ms = 500, depth = 16, multipv = 1, only } = {}) {
    const run = async () => {
      await this.start();
      return new Promise((res, rej) => {
        const out = [];
        const t = setTimeout(
          () => {
            this.w.terminate();
            this.ready = null;
            rej(new Error('engine timed out'));
          },
          ms * 4 + 20000,
        );
        this.fail = (e) => {
          clearTimeout(t);
          rej(e);
        };
        this.w.onmessage = ({ data }) => {
          const s = String(data);
          const m = s.match(
            /^info .*?\bdepth (\d+).*? multipv (\d+).*? score (cp|mate) (-?\d+)(?! (?:lower|upper)bound).*? pv (.+)$/,
          );
          if (m && !/bound/.test(s)) {
            const v = +m[4];
            out[m[2] - 1] = {
              depth: +m[1],
              cp: m[3] === 'cp' ? v : v > 0 ? 10000 - v : -10000 - v,
              pv: m[5].trim().split(/\s+/),
            };
          }
          if (s.startsWith('bestmove')) {
            clearTimeout(t);
            res(out.filter(Boolean));
          }
        };
        this.w.postMessage('setoption name MultiPV value ' + multipv);
        this.w.postMessage('position fen ' + fen);
        this.w.postMessage(
          `go depth ${depth} movetime ${ms}` + (only ? ' searchmoves ' + only.join(' ') : ''),
        );
      });
    };
    const p = this.chain.then(run);
    this.chain = p.catch(() => {});
    return p;
  }
}
const winp = (cp) => 100 / (1 + Math.exp(-0.00368208 * cp));
const norm = (s) =>
  String(s)
    .replace(/0-0-0/g, 'O-O-O')
    .replace(/0-0/g, 'O-O')
    .replace(/^\d+\.+\s*/, '')
    .replace(/[!?+#]+$/, '')
    .replace(/=?([QRBN])$/, (m, x, i) => (i > 1 ? '=' + x : m))
    .trim();
// Accepts SAN or UCI in the current position; returns the move or null and plays it.
function playMove(g, mv) {
  if (typeof mv === 'object') return g.move(mv);
  const u = String(mv).match(/^([a-h][1-8])-?([a-h][1-8])([qrbn])?$/);
  if (u) return g.move({ from: u[1], to: u[2], promotion: u[3] || 'q' });
  const n = norm(mv).toLowerCase(),
    all = g.moves({ verbose: true });
  const c =
    all.find((m) => norm(m.san) === norm(mv)) ||
    all.find((m) => norm(m.san).toLowerCase().replace(/x/g, '') === n.replace(/x/g, '')) ||
    (() => {
      const p = norm(mv).match(/^([KQRBN])?([a-h])?([1-8])?x?([a-h][1-8])/);
      if (!p) return null;
      const h = all.filter(
        (m) =>
          m.to === p[4] &&
          m.piece === (p[1] || 'P').toLowerCase() &&
          (!p[2] || m.from[0] === p[2]) &&
          (!p[3] || m.from[1] === p[3]),
      );
      return h.length === 1 ? h[0] : null;
    })();
  return c ? g.move({ from: c.from, to: c.to, promotion: c.promotion || 'q' }) : null;
}
function pvSan(fen, pv, n = 8) {
  const g = new Chess(fen),
    r = [];
  for (const u of pv.slice(0, n)) {
    const m = playMove(g, u);
    if (!m) break;
    r.push(m.san);
  }
  return r;
}
const endScore = (g) => (g.in_checkmate() ? -10000 : g.game_over() ? 0 : null); // side to move
async function evalFor(eng, g, opt) {
  const e = endScore(g);
  if (e !== null) return { cp: e, pv: [] };
  const r = await eng.search(g.fen(), opt);
  return r[0] || { cp: 0, pv: [] };
}

// Says what stands in the way of a pawn push, if that is why it is impossible.
function blocked(g, mv) {
  const t = norm(mv).match(/^([a-h])([1-8])/);
  if (!t) return '';
  const w = g.turn() === 'w',
    nm = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  for (let r = +t[2], i = 0; i < 2 && r > 0 && r < 9; i++, r += w ? -1 : 1) {
    const p = g.get(t[1] + r);
    if (p && !(p.type === 'p' && p.color === g.turn() && i > 0))
      return `${p.color === g.turn() ? 'your own' : 'the opposing'} ${nm[p.type]} on ${t[1] + r} is in the way`;
  }
  return '';
}
// Plays the player's intended moves in order while Stockfish picks the strongest replies.
// The first move must stand on its own. A later move that fails at once may only need something
// first (a recapture, a preparing move), so Stockfish may insert up to two moves before it counts as broken.
async function stressTest(eng, fen, moves, baseCp, tick, limit = 12) {
  const g = new Chess(fen),
    steps = [],
    seq = [];
  let prev = baseCp,
    inserts = 0,
    n = 0;
  const reply = (r) => {
    if (!r.pv[0] || g.game_over()) return false;
    const m = playMove(g, r.pv[0]);
    if (!m) return false;
    seq.push(m.san);
    return true;
  };
  for (const mv of moves.slice(0, 8)) {
    let needs = [];
    for (;;) {
      const before = g.fen(),
        m = playMove(g, mv);
      let s;
      tick?.(++n);
      if (m) {
        const r = await evalFor(eng, g, { ms: 650, depth: 17 }),
          cp = -r.cp,
          drop = winp(prev) - winp(cp);
        s = {
          move: m.san,
          n: seq.length + 1,
          cp,
          drop: +drop.toFixed(1),
          line: [...seq, m.san, ...pvSan(g.fen(), r.pv, 6)],
        };
        s.reply = s.line[seq.length + 1] || null;
        if (drop <= limit) {
          s.status = needs.length ? 'needs' : drop > 5 ? 'costly' : 'holds';
          if (needs.length) s.needs = needs;
          steps.push(s);
          seq.push(m.san);
          prev = cp;
          if (!reply(r)) return steps;
          break;
        }
        s.status = 'breaks';
      } else s = { move: norm(mv), status: 'unplayable', line: [...seq], why: blocked(g, mv) };
      if (m) g.undo();
      const best = (await eng.search(before, { ms: 650, depth: 17 }))[0];
      if (!best) return steps;
      s.better = { cp: best.cp, line: [...seq, ...pvSan(before, best.pv, 6)] };
      if (!steps.length || inserts >= 2) {
        steps.push(s);
        return steps;
      }
      const own = playMove(g, best.pv[0]);
      inserts++;
      needs.push({ move: own.san, because: s });
      seq.push(own.san);
      const r = await evalFor(eng, g, { ms: 500, depth: 16 });
      prev = -r.cp;
      if (!reply(r)) {
        steps.push(s);
        return steps;
      }
    }
  }
  return steps;
}
// Checks a line the player moved out on the board, including the replies they expected.
async function checkLine(eng, fen, line, baseCp, tick) {
  const g = new Chess(fen),
    me = g.turn(),
    out = [];
  let prev = baseCp;
  const seq = [];
  for (const san of line.slice(0, 14)) {
    const mover = g.turn(),
      before = g.fen(),
      m = playMove(g, san);
    if (!m) break;
    seq.push(m.san);
    const r = await evalFor(eng, g, { ms: 450, depth: 15 }),
      cp = g.turn() === me ? r.cp : -r.cp;
    const d = mover === me ? winp(prev) - winp(cp) : winp(cp) - winp(prev);
    if (d > 8) {
      const b = (await eng.search(before, { ms: 600, depth: 16 }))[0];
      out.push({
        by: mover === me ? 'you' : 'opponent',
        move: m.san,
        line: [...seq],
        punish: pvSan(g.fen(), r.pv, 6),
        cp,
        drop: +d.toFixed(1),
        better: { cp: mover === me ? b.cp : -b.cp, line: [...seq.slice(0, -1), ...pvSan(before, b.pv, 6)] },
      });
    }
    prev = cp;
    tick?.(seq.length);
  }
  return { final: prev, problems: out };
}
