// The games library's data: every game must replay, and every moment must match the game it comes from.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Chess } = require('../web/vendor/chess.js');

const read = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, '../web/library', n), 'utf8'));
const rows = read('games.json'),
  moves = read('moves.json'),
  labels = read('labels.json'),
  at = new Map(rows.map((r, i) => [r[0], i]));
const san = (id) => moves[at.get(id)][1].split(' ');
const uci = (m) => m.from + m.to + (m.promotion || '');
const play = (c, u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] || 'q' });
// the position before half-move `ply`, counted from 1
function before(id, ply) {
  const c = new Chess();
  for (const m of san(id).slice(0, ply - 1)) assert.ok(c.move(m), `${id}: ${m}`);
  return c;
}
const place = (fen) => fen.split(' ').slice(0, 2).join(' ');

test('games, moves and labels line up', () => {
  assert.equal(rows.length, 1158);
  assert.equal(moves.length, rows.length);
  assert.equal(at.size, rows.length);
  rows.forEach((r, i) => {
    const n = moves[i][1] ? moves[i][1].split(' ').length : 0,
      [squares, , chances, best] = moves[i];
    assert.equal(squares.length, 2 * n, r[0]);
    assert.equal(chances.length, n + 1, r[0]);
    assert.equal(best.length, 2 * n, r[0]);
    assert.equal(labels[r[0]].length, n, r[0]);
    assert.ok([0, 1, 2].includes(r[6]), r[0]);
  });
});

test('games replay to the end, and mates are marked', () => {
  for (let i = 0; i < rows.length; i += 9) {
    const c = before(rows[i][0], Infinity);
    assert.equal(rows[i][7] === 'mate', c.in_checkmate(), rows[i][0]);
  }
});

test('each day has one clear answer and a score for every legal move', () => {
  const days = read('day.json');
  assert.ok(days.length >= 30);
  for (const d of days) {
    const c = before(d.id, d.ply);
    assert.equal(place(c.fen()), place(d.fen), d.id);
    const legal = c.moves({ verbose: true }).map(uci).sort();
    assert.deepEqual(Object.keys(d.moves).sort(), legal, d.id);
    const scores = Object.values(d.moves)
      .map((v) => v[0])
      .sort((a, b) => b - a);
    assert.equal(d.moves[d.line[0]][0], scores[0], d.id);
    assert.ok(scores[0] - scores[1] >= 20, d.id);
    for (const u of d.line) assert.ok(play(c, u), `${d.id}: ${u}`);
  }
});

test('positions to win again come from their games', () => {
  for (const [id, ply, , fen, was, then] of read('rescue.json')) {
    assert.equal(place(before(id, ply).fen()), place(fen), id);
    assert.ok(was - then >= 14, id);
  }
});

test('the walk points at the moves it talks about', () => {
  for (const room of read('walk.json'))
    for (const x of room.items) {
      assert.ok(at.has(x.id), x.id);
      const m = san(x.id)[x.ply - 1].replace(/[+#]/g, '');
      assert.ok(`${x.title} ${x.text}`.includes(m), `${x.id}: ${m} is not mentioned`);
    }
});

// My own games are published without the people I played, our ratings, the clock times or the game numbers.
const mine = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, '../web/mine', n), 'utf8'));

test('my games hold only what they are meant to', () => {
  const games = mine('games.json'),
    plays = mine('moves.json'),
    letters = mine('labels.json');
  assert.equal(games.length, 3110);
  assert.equal(plays.length, games.length);
  const opening = /^[A-Za-zéüöäñ0-9 '’.,:()/&-]+$/;
  games.forEach((r, i) => {
    assert.equal(r.length, 12);
    const [id, date, month, minutes, white, res, how, name, fam, shape, w, b] = r,
      n = plays[i][1].split(' ').length;
    assert.equal(id, `z-${i + 1}`);
    assert.match(date, /^202[56]-\d\d-\d\d$/);
    assert.match(month, /^[A-Z][a-z]+ 202[56]$/);
    assert.ok([3, 5, 10, 15, 30].includes(minutes) && [0, 1].includes(white) && [0, 1, 2].includes(res));
    assert.match(how, /^(mate|resigned|time|left|repetition|agreed|stalemate|material)$/);
    for (const t of [name, fam, shape]) assert.match(t, opening);
    assert.ok(w <= 100 && b <= 100);
    assert.equal(plays[i].length, 4);
    assert.equal(plays[i][0].length, 2 * n);
    assert.equal(plays[i][2].length, n + 1);
    assert.equal(plays[i][3].length, 2 * n);
    assert.equal(letters[id].length, n);
  });
});

test('nothing in my files leads back to a game on chess.com', () => {
  // moves.json is coded text, and its lengths are checked above
  const files = fs.readdirSync(path.join(__dirname, '../web/mine')).sort();
  assert.deepEqual(files, ['games.json', 'labels.json', 'map.jpg', 'moves.json', 'rescue.json', 'walk.json']);
  for (const f of ['games.json', 'labels.json', 'rescue.json', 'walk.json'])
    assert.ok(!/\d{9,}|https?:|chess\.com|@/.test(JSON.stringify(mine(f))), f);
});

test('my moments match the games they come from', () => {
  const games = mine('games.json'),
    plays = mine('moves.json');
  const at = (id, ply) => {
    const c = new Chess(),
      i = +id.slice(2) - 1;
    for (const m of plays[i][1].split(' ').slice(0, ply)) assert.ok(c.move(m), `${id}: ${m}`);
    return [c, games[i]];
  };
  const slips = mine('rescue.json');
  assert.equal(slips.length, 40);
  for (const [id, ply, , fen] of slips) {
    const [c, g] = at(id, ply - 1);
    assert.equal(place(c.fen()), place(fen), id);
    assert.equal(c.turn() === 'w', !!g[4], id);
  }
  for (const room of mine('walk.json'))
    for (const x of room.items) {
      const [, g] = at(x.id, x.ply);
      assert.equal(g[5], g[4] ? 2 : 0, x.id);
    }
});
