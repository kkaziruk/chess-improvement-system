// Drives the real page with the real engine.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const web = path.join(__dirname, '..', 'web');
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
};
const shots = process.env.SHOTS;
let server, browser, site, page;
const errors = [];

test.before(async () => {
  server = http.createServer((req, res) => {
    const f = path.join(web, req.url === '/' ? 'index.html' : decodeURI(req.url.split('?')[0]));
    if (!f.startsWith(web) || !fs.existsSync(f)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'text/plain' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, r));
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  site = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  site.on('pageerror', (e) => errors.push(e.message));
  await open('board');
});
test.after(async () => {
  await browser?.close();
  server?.close();
});
// Goes to an address of the site. `page` is then the frame that shows it, or the site itself.
async function open(address) {
  const root = `http://localhost:${server.address().port}/`;
  await site.goto(root + '#' + address);
  await site.waitForSelector('#main a[aria-current]');
  const frame = await site.$('#stage iframe:not([hidden])');
  page = frame ? await frame.contentFrame() : site;
  if (frame) await page.waitForLoadState();
}
const shot = (name) => (shots ? site.screenshot({ path: path.join(shots, name + '.png') }) : null);
const text = (sel) => page.locator(sel).innerText();
const drag = async (from, to) => {
  await page.click(`[data-s=${from}]`);
  await page.click(`[data-s=${to}]`);
};

test('Stockfish starts', async () => {
  await page.waitForFunction(
    () => /is ready/.test(document.querySelector('#engine-state').textContent),
    null,
    { timeout: 40000 },
  );
  assert.match(await text('#engine-state'), /Stockfish 19 lite/);
});

test('a weak typed plan is questioned, answered and reviewed', async () => {
  await page.fill('#plan', 'I am winning. I play Bxa7, then Nc5.');
  await shot('plan');
  await page.click('#commit');
  await page.waitForSelector('#talk:not([hidden])', { timeout: 60000 });
  await shot('question');
  const question = await text('#talk-now');
  assert.match(question, /after Bxa7|winning|better/);
  await page.fill('#answer', 'rook takes a7');
  await page.click('#answer-send');
  await page.waitForFunction((q) => document.querySelector('#talk-now').textContent !== q, question, {
    timeout: 30000,
  });
  await shot('answer');
  await page.click('#answer-skip', { timeout: 2000 }).catch(() => page.click('#answer-send'));
  await page.waitForSelector('#result:not([hidden]) .verdict', { timeout: 30000 });
  assert.match(await text('.verdict'), /Bxa7/);
  await shot('review');
  await page.click('.tabs >> text=Lines');
  assert.match(await text('#result'), /Akiba Rubinstein v Georg Salwe/);
  await shot('lines');
});

test('work survives a reload', async () => {
  await page.click('.tabs >> text=Summary');
  await page.fill('#takeaway', 'Check captures first');
  await page.waitForFunction(() => document.querySelector('#take-state').textContent === 'Lesson saved');
  await site.reload();
  await open('memory');
  await page.waitForSelector('.entry');
  assert.match(await text('#view-notebook'), /Check captures first/);
  await shot('memory');
  await open('board');
});

test('a good plan shown on the board holds up, from Black’s side too', async () => {
  await page.click('#strip button:nth-child(7)');
  assert.match(await text('#turn'), /You are Black/);
  await drag('d8', 'd7');
  await page.click('#commit');
  await page.waitForSelector('#result:not([hidden]) .verdict, #talk:not([hidden])', { timeout: 60000 });
  assert.match(await text('.verdict'), /^Qd7 holds up/);
});

test('the position can be played out against the engine', async () => {
  await page.click('#play');
  await drag('d8', 'd7');
  await page.waitForFunction(() => /Your move/.test(document.querySelector('#playout').textContent), null, {
    timeout: 30000,
  });
  await page.click('text=Stop and review');
  assert.match(await text('#playout'), /You started at/);
});

test('home leads to a plan, a position a day and a game that got away', async () => {
  await open('home');
  await page.waitForSelector('#cards .card');
  assert.equal(await page.locator('#cards .card').count(), 3);
  await page.click('#cards .card:nth-child(3)');
  await site.waitForURL(/#again-z-\d+$/);
  const mine = site.frameLocator('iframe[title="Ones that got away"]');
  await mine.locator('button:text-is("Take over")').waitFor();
  assert.match(await mine.locator('.idea').innerText(), /Zack was (White|Black)/);
});

test('my games: map, search, explorer and a game', async () => {
  await open('map');
  await page.waitForSelector('#app:not([hidden])', { timeout: 30000 });
  await page.fill('#map-q', 'caro-kann won');
  await page.waitForSelector('#map-panel:not([hidden])');
  assert.match(await text('#map-panel'), /All won\./);
  await open('explorer');
  await page.waitForSelector('#ex-moves .mv');
  const count = async () => +(await text('#ex-sum b')).replace(/\D/g, '');
  const white = await count();
  await page.click('#ex-side [data-v=b]');
  assert.equal(white + (await count()), 3110);
  await open('walk');
  await page.click('#wk-open');
  await site.waitForURL(/#game-z-\d+-\d+$/);
  assert.match(await text('#g-sub'), /-minute game\. Zack won/);
  assert.equal(await site.locator('#main [aria-current]').innerText(), 'Games');
  await site.goBack();
  await page.waitForSelector('#view-walk:not([hidden])');
});

test('the World Championship games: search, explorer, a game, the day and the matches', async () => {
  await open('champions');
  await page.waitForSelector('#app:not([hidden])', { timeout: 30000 });
  await page.fill('#map-q', 'kasparov won');
  await page.waitForSelector('#map-panel:not([hidden])');
  assert.match(await text('#map-panel'), /Kasparov/);
  await open('champions-explorer');
  await page.waitForSelector('#ex-moves .mv');
  assert.match(await text('#ex-sum'), /1,158/);
  await page.click('#ex-moves .mv');
  assert.match(await text('#ex-turn'), /Black to move/);
  await open('game-1972-6');
  await page.waitForFunction(() => /Fischer v Spassky/.test(document.querySelector('#g-title').textContent));
  assert.match(await text('#g-sub'), /1972, game 6\. Fischer won/);
  await page.click('#gt-notes');
  await page.fill('#g-note', 'The Tartakower');
  await open('today');
  await page.click('button:text-is("Show me")');
  await page.waitForSelector('#dy-side button:text-is("Open the game")');
  await open('matches');
  await page.waitForSelector('.rv-score');
});

test('addresses from before the site had one frame around it still work', async () => {
  const root = `http://localhost:${server.address().port}/`;
  for (const [old, now] of [
    ['games.html', '#champions'],
    ['games.html#game-1972-6', '#game-1972-6'],
    ['games.html#again', '#champions-again'],
    ['board.html', '#board'],
  ]) {
    await site.goto(root + old);
    await site.waitForURL(root + now);
  }
});

test('a slipped win can be taken over against the engine', async () => {
  await open('champions-again');
  await page.click('button:text-is("Take over")');
  await page.waitForFunction(() => document.querySelector('#ag-turn').textContent === 'Your move', null, {
    timeout: 40000,
  });
  await page.click('text=Give up');
  assert.match(await text('#ag-side'), /Stopped/);
});

test('nothing threw along the way', () => assert.deepEqual(errors, []));
