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
};
const shots = process.env.SHOTS;
let server, browser, page;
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
  page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.route(/fonts\.g/, (r) => r.abort());
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/`);
});
test.after(async () => {
  await browser?.close();
  server?.close();
});
const shot = (name) => (shots ? page.screenshot({ path: path.join(shots, name + '.png') }) : null);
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
  await page.reload();
  await page.click('#tab-notebook');
  await page.waitForSelector('.entry');
  assert.match(await text('#view-notebook'), /Check captures first/);
  await shot('memory');
  await page.click('#tab-board');
});

test('a good plan shown on the board holds up, from Black’s side too', async () => {
  await page.click('#strip button:nth-child(7)');
  assert.match(await text('#turn'), /You are Black/);
  await drag('d8', 'd7');
  await page.click('#commit');
  await page.waitForSelector('#result:not([hidden]) .verdict, #talk:not([hidden])', { timeout: 60000 });
  assert.match(await text('.verdict'), /sound first move/);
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

test('nothing threw along the way', () => assert.deepEqual(errors, []));
