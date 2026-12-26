const test = require('node:test');
const assert = require('node:assert/strict');
const b = require('./load.js');

const START = new b.Chess().fen();
const plain = (x) => JSON.parse(JSON.stringify(x));
const own = (text, fen = START, side = 'white') => plain(b.readWords(text, fen, side).own);

// An engine that knows a few positions and calls the rest equal. Scores are for the side to move.
const engine = (known = {}) => ({
  async search(fen) {
    const g = new b.Chess(fen);
    const hit = known[g.fen().split(' ').slice(0, 2).join(' ')];
    const m = g.moves({ verbose: true })[0];
    return [hit || { cp: 0, pv: [m.from + m.to] }];
  },
});
const at = (moves) => {
  const g = new b.Chess();
  for (const m of moves) assert.ok(b.playMove(g, m), m);
  return g.fen().split(' ').slice(0, 2).join(' ');
};

test('every shipped position is legal and its lines can be played', () => {
  assert.equal(b.positions.length, 10);
  for (const p of b.positions) {
    for (const { line } of [...p.best, p.played]) {
      const g = new b.Chess(p.fen);
      assert.equal(g.turn(), p.side[0]);
      for (const m of line) assert.ok(g.move(m), `${p.id}: ${m}`);
    }
    if (p.threat) {
      const g = new b.Chess(b.flipTurn(p.fen));
      for (const m of p.threat.line) assert.ok(g.move(m), `${p.id} threat: ${m}`);
    }
  }
});

test('spoken moves become notation', () => {
  assert.equal(b.spokenMoves('knight takes on d5'), 'Nxd5');
  assert.equal(b.spokenMoves('castle queenside then rook to e1'), 'O-O-O then Re1');
  assert.equal(b.spokenMoves('c takes d5'), 'cxd5');
});

test('a plan in words gives the player’s moves in order', () => {
  assert.deepEqual(own('I play e4, then knight to f3 and bishop c4 and castle.'), [
    'e4',
    'Nf3',
    'Bc4',
    'O-O',
  ]);
});

test('squares, rejected moves and the opponent’s replies are not plan moves', () => {
  assert.deepEqual(own('I want to control d5 and e4'), []);
  assert.deepEqual(own('Not Nf3 but Nc3'), ['Nc3']);
  const r = b.readWords('I play Nf3. If he plays Nc6 I play e4', START, 'white');
  assert.deepEqual(plain(r.own), ['Nf3', 'e4']);
  assert.deepEqual(plain(r.ideas), ['Nc6']);
});

test('the player’s own colour is not taken for the opponent', () => {
  const fen = new b.Chess();
  fen.move('e4');
  assert.deepEqual(own('Black should play e5 and then Nc6', fen.fen(), 'black'), ['e5', 'Nc6']);
});

test('assessments need a subject', () => {
  assert.equal(b.readAssessment('I am slightly better here', 'white'), 'better');
  assert.equal(b.readAssessment('Black is winning', 'white'), 'worse');
  assert.equal(b.readAssessment('It is about equal', 'white'), 'equal');
  assert.equal(b.readAssessment('the knight needs a better square', 'white'), 'unstated');
  assert.equal(b.readAssessment('it is better to wait', 'white'), 'unstated');
  assert.equal(b.readAssessment('I am not worse', 'white'), 'unstated');
});

test('a sound plan holds', async () => {
  const steps = await b.stressTest(engine(), START, ['e4', 'Nf3'], 0);
  assert.deepEqual(plain(steps.map((s) => s.status)), ['holds', 'holds']);
});

test('a losing first move breaks the plan and stops it', async () => {
  const bad = engine({ [at(['g4'])]: { cp: 500, pv: ['d7d5'] } });
  const steps = await b.stressTest(bad, START, ['g4', 'Nf3'], 0);
  assert.equal(steps.length, 1);
  assert.equal(steps[0].status, 'breaks');
  assert.equal(steps[0].reply, 'd5');
});

test('a later move may be prepared before it counts as broken', async () => {
  const known = engine({
    [at(['e4'])]: { cp: 0, pv: ['e7e5'] },
    [at(['e4', 'e5'])]: { cp: 0, pv: ['g1f3'] },
    [at(['e4', 'e5', 'Nf3'])]: { cp: 0, pv: ['f8c5'] },
    [at(['e4', 'e5', 'Nf3', 'Bc5'])]: { cp: 0, pv: ['f1c4'] },
    [at(['e4', 'e5', 'Nf3', 'Bc5', 'Bc4'])]: { cp: 0, pv: ['b8c6'] },
  });
  const steps = await b.stressTest(known, START, ['e4', 'O-O'], 0);
  assert.equal(steps[1].status, 'needs');
  assert.deepEqual(plain(steps[1].needs.map((n) => n.move)), ['Nf3', 'Bc4']);
});

test('a blocked pawn is explained', () => {
  const g = new b.Chess();
  g.move('Nf3');
  g.move('e5');
  assert.equal(b.blocked(g, 'f4'), 'your own knight on f3 is in the way');
});

const position = (cp, threat = null) => ({ side: 'white', best: [{ cp, line: ['e4'] }], threat });
const analysis = (over = {}) => ({
  own: ['g4'],
  assessment: 'unstated',
  ideas: [],
  steps: [],
  checks: [],
  ...over,
});
const broken = {
  move: 'g4',
  n: 1,
  status: 'breaks',
  cp: -500,
  drop: 36,
  line: ['g4', 'd5', 'h3'],
  better: { cp: 0, line: ['e4'] },
};

test('the coach asks about the move that broke, without naming the refutation', () => {
  const [q] = b.issues(analysis({ steps: [broken] }), position(0));
  assert.equal(q.kind, 'breaks');
  assert.deepEqual(plain(q.secret), ['d5', 'h3']);
  assert.ok(!b.leaks(b.plainQ(q, 'white'), q));
  assert.ok(b.leaks('What about d5?', q));
  assert.ok(!b.leaks('Yes, d5 is strong', q, 'I missed d5'));
});

test('a wrong verdict gets a question and a right one does not', () => {
  const kinds = (assessment, cp) =>
    b
      .issues(analysis({ steps: [{ ...broken, status: 'holds' }], assessment }), position(cp))
      .map((q) => q.kind);
  assert.deepEqual(plain(kinds('better', -100)), ['judge']);
  assert.deepEqual(plain(kinds('better', 100)), []);
});

const question = { kind: 'breaks', move: 'g4', secret: ['d5', 'h3'], cp: -500 };
test('grading accepts the engine’s move or one that is as strong', () => {
  const g = (named, tries = 1) => b.grade(question, { named, tries, side: 'white' });
  assert.equal(g([{ san: 'd5', cp: -480, line: [] }]).found, 'yes');
  assert.equal(g([{ san: 'e5', cp: -470, line: [] }]).found, 'yes');
  assert.equal(g([{ san: 'a6', cp: 20, line: [] }]).found, 'no');
  assert.equal(g([]).found, 'unclear');
});

test('hints do not give the answer away until the third try', () => {
  const named = [{ san: 'a6', cp: 20, line: [] }];
  for (const tries of [1, 2])
    assert.ok(!b.grade(question, { named, tries, side: 'white' }).reply.includes('d5'));
  assert.ok(b.grade(question, { named, tries: 3, side: 'white' }).reply.includes('d5'));
});

test('a verdict question is graded on the verdict', () => {
  const q = { kind: 'judge', secret: [], cp: -150, says: 'better' };
  assert.equal(b.grade(q, { text: 'OK, I am worse', side: 'white' }).found, 'yes');
  assert.equal(b.grade(q, { text: 'I am better', side: 'white' }).found, 'no');
});

test('the review names what failed and the habit that would help', () => {
  const r = b.localReview(analysis({ steps: [broken] }), position(0));
  assert.match(r.missed[0], /g4 runs into d5/);
  assert.equal(r.habit, 'replies');
});

test('a sound single move is told to become a full plan, not to keep doing this', () => {
  const holds = { move: 'Nc5', status: 'holds', cp: 30 };
  const p = { ...position(0), best: [{ cp: 20, san: ['Nc5'] }] };
  const text = 'We are equal. I play Nc5';
  const one = b.localReview(analysis({ steps: [holds], own: ['Nc5'], text }), p);
  const two = b.localReview(analysis({ steps: [holds], own: ['Nc5', 'b4'], text }), p);
  assert.equal(one.habit, 'concrete');
  assert.equal(two.habit, 'none');
});

test('ratings from a model cannot exceed what the engine found', () => {
  const all = Object.fromEntries(
    ['judge', 'features', 'candidates', 'opponent', 'calc', 'plan'].map((k) => [k, { s: 3 }]),
  );
  const t = b.capThink(all, analysis({ steps: [broken], verdict: { c: 'bad' } }), position(0));
  assert.equal(t.dims.judge.s, 0);
  assert.equal(t.dims.calc.s, 1);
  assert.equal(t.dims.features.s, 3);
});
