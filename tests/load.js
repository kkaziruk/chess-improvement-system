// The board's scripts are plain browser scripts that share one scope, so tests load them into one context.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const web = path.join(__dirname, '..', 'web');
const read = (f) => fs.readFileSync(path.join(web, f), 'utf8');
const names =
  'Chess winp norm playMove pvSan stressTest checkLine blocked verdict issues plainQ leaks capThink readWords readAssessment spokenMoves grade localReview flipTurn word fmt';

const source = ['vendor/chess.js', 'engine.js', 'coach.js'].map(read).join('\n');
module.exports = vm.runInNewContext(`${source}\n;({${names.split(' ').join(',')}})`, {
  console,
  setTimeout,
  clearTimeout,
});
module.exports.positions = JSON.parse(read('positions.json'));
