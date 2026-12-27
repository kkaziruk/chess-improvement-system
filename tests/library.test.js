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
