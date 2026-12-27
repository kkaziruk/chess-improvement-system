// The coaching rules: how a tested plan is judged, which flaws are worth a question, and how an answer is graded.
// No DOM and no engine in here, so all of it can be tested directly.
const fmt = (cp) =>
  cp >= 9000
    ? '#' + (10000 - cp)
    : cp <= -9000
      ? '-#' + (10000 + cp)
      : (cp > 0 ? '+' : '') + (cp / 100).toFixed(1);
const word = (cp) =>
  cp >= 300
    ? 'winning'
    : cp >= 120
      ? 'clearly better'
      : cp >= 40
        ? 'a little better'
        : cp > -40
          ? 'about equal'
          : cp > -120
            ? 'a little worse'
            : cp > -300
              ? 'clearly worse'
              : 'losing';
const pieces = (fen) => {
  const g = new Chess(fen),
    o = { w: [], b: [] };
  for (const r of '87654321')
    for (const f of 'abcdefgh') {
      const p = g.get(f + r);
      if (p) o[p.color].push((p.type === 'p' ? '' : p.type.toUpperCase()) + f + r);
    }
  return `White: ${o.w.join(' ')}\nBlack: ${o.b.join(' ')}`;
};
const HAB = {
  replies: 'Ask what the opponent will do about it',
  assess: 'Judge who stands better before planning',
  concrete: 'Turn the idea into actual moves',
  prepare: 'Check what must be prepared first',
  threat: 'Look at the opponent’s threat first',
  structure: 'Let the pawn structure pick the plan',
  pieces: 'Improve the worst piece',
  time: 'Find the plan sooner',
  none: 'Keep doing this',
};
function verdict(a) {
  const st = a.steps,
    bad = st.find((s) => s.status === 'breaks'),
    mine = a.checks.flatMap((c) => c.problems).find((x) => x.by === 'you' && x.drop > 12),
    weak = a.checks.flatMap((c) => c.problems).find((x) => x.by === 'opponent');
  if (!st.length && !a.checks.length) return { t: 'No concrete moves to test yet', c: 'warn' };
  if (bad)
    return {
      t: st.indexOf(bad) === 0 ? `It fails at once: ${bad.move} loses too much` : `It breaks at ${bad.move}`,
      c: 'bad',
    };
  if (mine) return { t: `Your line goes wrong at ${mine.move}`, c: 'bad' };
  if (st.some((s) => s.status === 'needs')) return { t: 'It can work, but a step is missing', c: 'warn' };
  if (st.some((s) => s.status === 'unplayable'))
    return { t: 'It starts well, but you can’t complete it as planned', c: 'warn' };
  if (weak) return { t: 'It holds, but you relied on a weak reply', c: 'warn' };
  if (st.some((s) => s.status === 'costly')) return { t: 'Playable, but it gives something away', c: 'warn' };
  if (a.own.length < 2 && !a.checks.some((k) => k.line.length > 2))
    return { t: `${st[0]?.move || a.checks[0].line[0]} holds up. No other move was tested`, c: 'warn' };
  return { t: 'It holds up against best defence', c: 'good' };
}
// Questions are only asked about flaws that matter: a move that loses about 12% or more winning chances, a line that
// depends on a weak reply, a wrong verdict on who is better, an unseen threat, or no concrete moves. Three at most.
function issues(a, p) {
  const out = [],
    base = p.best[0].cp,
    add = (x) => {
      const k = x.kind === 'judge' || x.kind === 'concrete' ? x.kind : x.at.join(' ');
      const o = out.find((y) => y.key === k);
      if (o) {
        if (x.w > o.w) o.w = x.w;
        if (!o.expected && x.expected) o.expected = x.expected;
      } else out.push({ key: k, ...x });
    };
  for (const s of a.steps) {
    if (s.status === 'breaks' && s.n)
      add({
        kind: 'breaks',
        at: s.line.slice(0, s.n),
        move: s.move,
        secret: s.line.slice(s.n),
        cp: s.cp,
        better: s.better?.line,
        w: s.n > 4 ? 10 : s.drop + 10,
      });
    for (const n of s.needs || [])
      if (n.because.n && n.because.status === 'breaks')
        add({
          kind: 'prepare',
          at: n.because.line.slice(0, n.because.n),
          move: n.because.move,
          secret: n.because.line.slice(n.because.n),
          cp: n.because.cp,
          better: n.because.better?.line,
          w: n.because.n > 4 ? 9 : n.because.drop,
        });
  }
  for (const c of a.checks) {
    let n = 0;
    for (const x of c.problems) {
      if (n >= 2) break;
      if (x.by === 'you' && x.drop > 12 && x.punish?.length) {
        add({
          kind: 'breaks',
          at: x.line,
          move: x.move,
          secret: x.punish,
          cp: x.cp,
          better: x.better.line,
          w: x.drop + 20,
        });
        n++;
      } else if (x.by === 'opponent') {
        const at = x.line.slice(0, -1),
          had = out.some((y) => y.key === at.join(' '));
        add({
          kind: 'reply',
          at,
          move: at.at(-1) || '',
          expected: x.move,
          secret: x.better.line.slice(at.length),
          cp: x.better.cp,
          w: x.drop + 20,
        });
        if (!had) n++;
      }
    }
  }
  if (!a.own.length && !a.checks.length)
    add({ kind: 'concrete', at: [], secret: p.best[0].line.slice(0, 4), cp: base, w: 50 });
  const says = { better: 1, equal: 0, worse: -1 }[a.assessment];
  if ((says === 1 && base < 0) || (says === -1 && base > 0) || (says === 0 && Math.abs(base) >= 120))
    add({ kind: 'judge', at: [], secret: [], cp: base, says: a.assessment, w: 25 });
  if (
    a.steps[0]?.status !== 'holds' &&
    p.threat &&
    winp(base) - winp(p.threat.cp) > 12 &&
    !a.ideas.some((t) => norm(t).includes(norm(p.threat.line[0])))
  )
    add({ kind: 'threat', at: [], secret: p.threat.line, cp: p.threat.cp, w: 12 });
  // the same enemy move missed twice is one flaw: ask about it once, at its first appearance
  const uniq = out.filter(
    (x) =>
      x.kind === 'judge' ||
      !out.some(
        (y) =>
          y !== x &&
          y.kind !== 'judge' &&
          y.secret[0] === x.secret[0] &&
          (y.at.length < x.at.length || (y.at.length === x.at.length && out.indexOf(y) < out.indexOf(x))),
      ),
  );
  return uniq.sort((x, y) => y.w - x.w).slice(0, 3);
}
const otherSide = (side) => (side === 'white' ? 'Black' : 'White');
const plainQ = (q, side) =>
  ({
    breaks: `Look at the board after ${q.move}. What is ${otherSide(side)}’s most annoying reply? Go through checks, captures and threats before you answer.`,
    reply: `After ${q.move || 'this position'}, you expected ${q.expected}. What else could ${otherSide(side)} play here that would bother you more?`,
    prepare: `You want ${q.move}. What goes wrong if you play it straight away in this position?`,
    concrete: 'What is your first move, and what reply do you expect?',
    judge: `You said you are ${q.says}. What supports that, and what speaks for ${otherSide(side)}? Compare king safety, piece activity, pawns and material.`,
    threat: `If you did nothing useful here, what would ${otherSide(side)} play?`,
  })[q.kind];
const tokens = (t) =>
  (String(t).match(/\b(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8])\b/g) || []).map(norm);
const leaks = (t, q, said = '') =>
  q.kind === 'judge'
    ? /[+-]\d\.\d/.test(t)
    : !!q.secret[0] && tokens(t).includes(norm(q.secret[0])) && !tokens(said).includes(norm(q.secret[0]));
const DIM = {
  judge: [
    'Judging the position',
    '0 gave no verdict; 1 wrong or contradictory verdict; 2 right verdict; 3 right verdict backed by the right reasons',
  ],
  features: [
    'Seeing what matters',
    '0 named no features; 1 a few, not the key one; 2 the key feature; 3 the key feature, and used it to choose the plan',
  ],
  candidates: [
    'Comparing ideas',
    '0 one idea only; 1 several ideas but no real comparison, or a conclusion that contradicts their own analysis; 2 compared ideas and chose; 3 compared them fairly on the same terms and chose for a clear reason',
  ],
  opponent: [
    'Respecting the opponent',
    '0 no replies considered; 1 replies considered, strongest one missed; 2 strongest reply to the main idea found; 3 also understood what the opponent wants',
  ],
  calc: [
    'Calculating',
    '0 no lines; 1 a serious error early in the main line; 2 main line right; 3 several lines right',
  ],
  plan: [
    'Making a plan',
    '0 no plan; 1 vague, or does not fit the position; 2 fits; 3 fits, with the right order of moves',
  ],
};
const LVL = ['Not shown', 'Early', 'Solid', 'Strong'];
// the engine's findings set limits that the written review can't exceed
function capThink(t, a, p) {
  const cap = {},
    is = p.best[0].cp >= 40 ? 1 : p.best[0].cp <= -40 ? -1 : 0,
    says = { better: 1, equal: 0, worse: -1 }[a.assessment];
  if (says === undefined) cap.judge = 0;
  else if (says !== is) cap.judge = 1;
  if (!a.own.length && !a.checks.length) {
    cap.calc = 0;
    cap.plan = 1;
  }
  if (a.steps[0]?.status === 'breaks') {
    cap.calc = 1;
    cap.plan = 1;
  } else if (a.verdict.c === 'bad') cap.calc = 2;
  if (a.checks.some((c) => c.problems.some((x) => x.by === 'opponent'))) cap.opponent = 2;
  const out = {
    dims: {},
    best: String(t.best || ''),
    next: String(t.next || ''),
    compare: String(t.compare || ''),
  };
  for (const k in DIM) {
    const n = Math.max(0, Math.min(3, Math.round(+t[k]?.s || 0)));
    out.dims[k] = { s: Math.min(n, cap[k] ?? 3), why: String(t[k]?.why || '') };
  }
  return out;
}
// ---------- coaching without a language model ----------
const PIECE = { knight: 'N', night: 'N', bishop: 'B', rook: 'R', queen: 'Q', king: 'K' };
const flipTurn = (fen) => {
  const f = fen.split(' ');
  f[1] = f[1] === 'w' ? 'b' : 'w';
  f[3] = '-';
  return f.join(' ');
};
// "knight takes on d5" -> "Nxd5", "castle queenside" -> "O-O-O", "c takes d5" -> "cxd5"
const spokenMoves = (text) =>
  String(text)
    .replace(/\b(?:castles?|castling)\s+(?:queen\s?side|long)\b/gi, 'O-O-O')
    .replace(/\b(?:castles?|castling)(?:\s+(?:king\s?side|short))?\b/gi, 'O-O')
    .replace(
      /\b(knight|night|bishop|rook|queen|king)\s+(to\s+|takes\s+(?:on\s+)?|captures\s+(?:on\s+)?)?([a-h][1-8])\b/gi,
      (_, piece, how, square) =>
        PIECE[piece.toLowerCase()] + (/takes|captures/i.test(how || '') ? 'x' : '') + square,
    )
    .replace(/\b(?:pawn\s+)?([a-h])\s*(?:takes|captures)\s+(?:on\s+)?([a-h][1-8])\b/gi, '$1x$2');

const STAND = [
  ['better', /better|winning|on top|pressing/],
  ['worse', /worse|losing|struggling|under pressure/],
  ['equal', /equal|level|balanced|even/],
];
// How the player says they stand. Only counts when someone is the subject, so "a better square" is ignored.
function readAssessment(text, side) {
  const m = String(text)
    .toLowerCase()
    .match(
      /\b(i|we|white|black|he|she|they|opponent|position|game|it)(?:'m|’m|'re|’re|'s|’s| am| are| is| stand| stands| have| has)\s+(not\s+)?(?:(?:about|roughly|slightly|clearly|much|a little|a bit|probably|just|still|completely|the|more or less)\s+)*(better|winning|on top|pressing|worse|losing|struggling|under pressure|equal|level|balanced|even)\b(?!\s+(?:to|for|if|than|square|move|plan|way|idea|though))/,
    );
  if (!m || m[2]) return 'unstated';
  const said = STAND.find(([, words]) => words.test(m[3]))[0];
  if (said === 'equal') return said;
  if (['it', 'position', 'game'].includes(m[1])) return 'unstated';
  const mine = ['i', 'we', side].includes(m[1]);
  return mine ? said : said === 'better' ? 'worse' : 'better';
}

// Finds the moves in a typed or spoken plan. A clause about the opponent gives replies, not plan moves, and a bare
// square counts as a pawn move only after a word such as "play" or "push", so "control c5" is not a move.
function readWords(text, fen, side) {
  const rival = otherSide(side).toLowerCase();
  const theirs = new RegExp(
    `\\b(he|she|they|opponent|opponent's|${rival}|if|against|threat|threatens)\\b`,
    'i',
  );
  const ours = new RegExp(`\\b(i|i'll|i’ll|we|my|then|${side})\\b`, 'i');
  const against =
    /\b(?:not|don't|don’t|avoid|instead of|rather than|without|prevents?|stops?)\s+(?:playing\s+)?$/i;
  const pushes = /(?:^|\b(?:play|playing|push|pushing|pawn|pawn to|then|break|move|advance)\s+)$/i;
  const follows = /\b(?:and|with|by)\s+$/i; // only after a move in the same clause
  const own = [];
  const ideas = [];
  const g = new Chess(fen);
  for (const clause of spokenMoves(text).split(
    /[.;,!?\n]+|\b(?=so i\b|then i\b|but i\b|and i\b|i play\b)/i,
  )) {
    const re = /\b(?:O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|[a-h][1-8])\b/g;
    let rivalTurn = false;
    let from = 0;
    const ownBefore = own.length;
    for (let m; (m = re.exec(clause)); from = re.lastIndex) {
      const lead = clause.slice(from, m.index);
      if (theirs.test(lead)) rivalTurn = true;
      else if (ours.test(lead)) rivalTurn = false;
      const before = clause.slice(0, m.index);
      if (against.test(before)) continue;
      const bare = /^[a-h][1-8]$/.test(m[0]);
      const pawnMove = pushes.test(before) || (own.length > ownBefore && follows.test(before));
      if (bare && !pawnMove && !(rivalTurn && /\bplays?\s+$/i.test(before))) continue;
      if (rivalTurn) {
        ideas.push(m[0]);
        continue;
      }
      const legal = playMove(g, m[0]);
      if (legal) {
        own.push(norm(legal.san));
        g.load(flipTurn(g.fen())); // skip the opponent's reply
      } else if (own.length && !bare) own.push(norm(m[0]));
    }
  }
  return {
    own: [...new Set(own)].slice(0, 6),
    assessment: readAssessment(text, side),
    ideas: [...new Set(ideas)].slice(0, 5),
    goal: '',
  };
}

const ANSWER = { yes: 5, partly: 12 }; // winning chances short of the engine's answer, in percent
// Grades an answer to one of the coach's questions. `named` holds the engine's test of each move the player gave.
function grade(q, { text = '', named = [], tries = 1, side }) {
  const last = tries >= 3;
  if (q.kind === 'judge') {
    const now = readAssessment(text, side);
    const right = q.cp >= 40 ? 'better' : q.cp <= -40 ? 'worse' : 'equal';
    if (now === right) return { found: 'yes', reply: `Yes. You are ${word(q.cp)} (${fmt(q.cp)}).` };
    if (last) return { found: 'no', reply: `You are ${word(q.cp)} (${fmt(q.cp)}), not ${q.says}.` };
    if (now === 'unstated')
      return {
        found: 'unclear',
        reply: 'Say it as a verdict: I am better, it is equal, or I am worse. Then give the reason.',
      };
    return {
      found: 'no',
      reply: 'Look again. Count the material, then compare the worst piece on each side and the two kings.',
    };
  }
  const answer = `${q.secret.slice(0, 5).join(' ')} (${fmt(q.cp)} for you)`;
  const mine = q.kind === 'concrete';
  // how far each move falls short of the best one, seen from the side that is to play it
  const short = (m) => (mine ? winp(q.cp) - winp(m.cp) : winp(m.cp) - winp(q.cp));
  const best = [...named].sort((a, b) => short(a) - short(b))[0];
  if (best && (norm(best.san) === norm(q.secret[0]) || short(best) <= ANSWER.yes))
    return {
      found: 'yes',
      reply: mine
        ? `${best.san} is a sound start (${fmt(best.cp)}). Expect ${best.line[0] || 'no good reply'}.`
        : `Yes, ${best.san} is the problem: ${[best.san, ...best.line].slice(0, 5).join(' ')} (${fmt(best.cp)} for you).`,
    };
  if (last) return { found: 'no', reply: `The move to see is ${q.secret[0]}: ${answer}.` };
  if (!best)
    return {
      found: 'unclear',
      reply: mine
        ? 'Name one move for yourself, or play it on the board.'
        : `Name a move for ${otherSide(side)}, or play it on the board.`,
    };
  if (short(best) <= ANSWER.partly)
    return {
      found: 'partly',
      reply: `${best.san} is a real try, but there is something stronger in the same position.`,
    };
  const kind =
    { N: 'a knight', B: 'a bishop', R: 'a rook', Q: 'the queen', K: 'the king', O: 'the king' }[
      q.secret[0][0]
    ] || 'a pawn';
  if (tries === 2)
    return {
      found: 'no',
      reply: `Not ${best.san}. Look at what ${mine ? 'you' : otherSide(side)} can do with ${kind}.`,
    };
  return {
    found: 'no',
    reply: mine
      ? `${best.san} costs you too much. Which of your pieces could do more?`
      : `${best.san} does not hurt you. List every check, capture and threat ${otherSide(side)} has here.`,
  };
}

// A written review built only from what the engine test found.
function localReview(a, p) {
  const found = issues(a, p);
  const base = p.best[0].cp;
  const missed = found
    .filter((q) => q.kind !== 'judge')
    .map(
      (q) =>
        ({
          breaks: `${q.move} runs into ${q.secret.slice(0, 4).join(' ')}, which leaves you at ${fmt(q.cp)}.`,
          reply: `You expected ${q.expected}. The better reply is ${q.secret.slice(0, 4).join(' ')} (${fmt(q.cp)}).`,
          prepare: `${q.move} needs preparing. Played at once, it allows ${q.secret.slice(0, 4).join(' ')} (${fmt(q.cp)}).`,
          concrete: `A plan needs a first move. Stockfish would start with ${q.secret[0]}.`,
          threat: `If you do nothing useful, ${otherSide(p.side)} has ${q.secret.slice(0, 4).join(' ')} (${fmt(q.cp)}).`,
        })[q.kind],
    );
  const right = a.steps.filter((s) => s.status === 'holds').map((s) => `${s.move} holds up (${fmt(s.cp)}).`);
  const end = a.steps.at(-1)?.cp ?? a.checks.at(-1)?.final;
  const summary =
    end === undefined
      ? 'There was no move to test, so the plan stays an idea.'
      : `You start at ${fmt(base)}. Against the strongest replies, your plan ends at ${fmt(end)}.`;
  const oneMove = a.own.length < 2 && !a.checks.some((k) => k.line.length > 2);
  const habit =
    { breaks: 'replies', reply: 'replies', judge: 'assess' }[found[0]?.kind] ||
    found[0]?.kind ||
    (oneMove ? 'concrete' : 'none');
  return { summary, missed, right, habit };
}
