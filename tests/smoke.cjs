// Browser smoke test of the real page. Run: node tests/smoke.cjs   (needs Playwright + Chromium)
// Serves the site locally, blocks every outside feed, and checks the page still works from saved data.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

function serve(overrides = {}) {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
    if (overrides[rel] !== undefined) { res.writeHead(200, { 'content-type': TYPES[path.extname(rel)] || 'text/plain' }); return res.end(overrides[rel]); }
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => server.listen(0, () => r(server)));
}

const failures = [];
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failures.push(msg); };

async function open(browser, server, { viewport = { width: 1360, height: 900 }, init } = {}) {
  const ctx = await browser.newContext({ viewport, timezoneId: 'America/Chicago' });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const base = `http://localhost:${server.address().port}`;
  await page.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort());
  await page.goto(base + '/index.html');
  await page.waitForFunction(() => document.querySelectorAll('.cell').length > 0, null, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(800);
  return { page, errors, ctx };
}

(async () => {
  const browser = await chromium.launch();
  const server = await serve();

  // 1. Normal load with every outside feed down: page works from saved data.
  for (const [name, viewport] of [['desktop', { width: 1360, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
    const { page, errors, ctx } = await open(browser, server, { viewport });
    check(errors.length === 0, `${name}: no script errors${errors.length ? ' (' + errors.join('; ') + ')' : ''}`);
    check(await page.$$eval('.cell', x => x.length) >= 28, `${name}: calendar is drawn`);
    check((await page.$$eval('.cell .mini, .cell .dots i', x => x.length)) > 0, `${name}: calendar has events from saved data`);
    check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name}: nothing wider than the screen`);
    check((await page.textContent('#p-nba')).trim().length > 0 && !(await page.textContent('#p-nba')).includes('Loading'), `${name}: Thunder card shows saved games`);
    await ctx.close();
  }

  // 2. A broken event in config.js must not take the page down.
  const cfg = fs.readFileSync(path.join(ROOT, 'config.js'), 'utf8').replace('  events: [\n', "  events: [\n    { cat: 'fortnite', title: 'Broken, no date' },\n");
  const broken = await serve({ 'config.js': cfg });
  {
    const { page, errors, ctx } = await open(browser, broken);
    check(errors.length === 0, 'broken config event: no script errors');
    check(await page.$$eval('.cell', x => x.length) >= 28, 'broken config event: calendar still drawn');
    check(!(await page.textContent('#nextTitle')).includes('Loading'), 'broken config event: "Next up" still filled in');
    await ctx.close();
  }
  broken.close();

  // 3. A cancelled event kept in this browser's backup must not come back once the saved file dropped it.
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'events.json'), 'utf8'));
  const nba = data.events.filter(e => e.cat === 'nba' && Date.parse(e.start) > Date.now());
  if (nba.length >= 2 && data.sources.nba && data.sources.nba.ok) {
    const ghost = { ...nba[0], id: 'nbaGHOST', title: 'GHOST cancelled game', seen: 1 };
    const { page, ctx } = await open(browser, server, { init: `localStorage.setItem('hb:hist', ${JSON.stringify(JSON.stringify([ghost]))})` });
    const text = await page.evaluate(() => document.body.innerText);
    check(!text.includes('GHOST cancelled game'), 'cancelled event in browser backup stays gone');
    await ctx.close();
  } else console.log('SKIP  ghost test (no upcoming Thunder games in saved data)');

  // 4a. The alive layer: weather down, team records, extra cards.
  {
    const { page, errors, ctx } = await open(browser, server);
    check(/National Weather Service|forecast/.test(await page.textContent('#wxCard')), 'weather: says so when the forecast is unavailable');
    check(/\d+-\d+/.test(await page.textContent('#recs [data-team="OKC"]')), 'header: Thunder record is always shown');
    const teams = await page.evaluate(() => {
      const A = window.HB_APP, T = (name, rec) => ({ name, short: name, abbr: name.slice(0, 3), score: '', winner: false, rec }), shown = () => [...document.querySelectorAll('#recs [data-team]')].map(x => x.dataset.team).join();
      const add = (id, cat, name, days) => A.S.events.push({ id, cat, title: name, start: new Date(Date.now() + days * 864e5), state: 'pre', sub: '', names: [name], teams: [T(name, '1-0'), T('Other', '0-1')] });
      A.S.events = A.S.events.filter(e => !['cfb', 'mlb'].includes(e.cat)); A.onRender.forEach(f => f()); const off = shown();
      add('c', 'cfb', 'Oklahoma State Cowboys', 3); add('m', 'mlb', 'Boston Red Sox', 1); A.onRender.forEach(f => f()); return [off, shown()];
    });
    check(teams[0] === 'OKC' && teams[1] === 'OKC,OKST,BOS', 'header: Oklahoma State and Red Sox show only in season');
    check(await page.$$eval('[data-x]', x => x.length > 0 && x.every(c => c.textContent.trim().length > 20 && !/hit an error/.test(c.textContent))), 'extra cards: each one shows content or says why not');
    check(await page.$$eval('[data-x=west] tbody tr', x => x.length) === 15, 'extra cards: standings come from the saved copy when ESPN is unreachable');
    await page.mouse.move(400, 600); await page.waitForTimeout(150);
    check(await page.$$eval('.lit', x => x.length) === 0, 'mouse: no glow on cards');
    check(errors.length === 0, `alive layer: no script errors${errors.length ? ' (' + errors.join('; ') + ')' : ''}`);
    await ctx.close();
  }

  // 4b. Today section renders its cards.
  {
    const { page, errors, ctx } = await open(browser, server);
    check(await page.$$eval('#today .tcard', x => x.length) >= 2, 'today: Results and Your teams cards are drawn');
    await page.setViewportSize({ width: 1440, height: 800 });
    check(await page.evaluate(() => { scrollTo(0, 0); return document.querySelector('.cal').getBoundingClientRect().bottom <= innerHeight; }), 'calendar: the whole month is visible without scrolling');
    check(await page.evaluate(() => { const c = document.querySelector('.cell.today'), n = c.nextElementSibling || c.previousElementSibling, p = c.previousElementSibling || n; const t = x => Math.round(x.getBoundingClientRect().top); return [t(n), t(p)].includes(t(c)); }), "calendar: today's square lines up with its week");
    await page.click('.chip[data-cat="nba"]');
    check(/NBA/.test(await page.textContent('#hiddenNote')) && await page.isVisible('#showAll'), 'filters: hiding a category shows a notice');
    await page.click('#showAll');
    check(await page.isHidden('#hiddenNote') && await page.getAttribute('.chip[data-cat="nba"]', 'aria-pressed') === 'true', 'filters: "Show all" brings it back');
    check(errors.length === 0, 'today: no script errors');
    await ctx.close();
  }

  // 4c. Tech tab.
  {
    const { page, errors, ctx } = await open(browser, server, { viewport: { width: 390, height: 844 } });
    await page.click('.tabs a[data-view="tech"]'); await page.waitForSelector('.tk-s');
    check(await page.$eval('#view-home', e => e.hidden) && await page.$$eval('.tk-s', x => x.length) >= 3, 'tech tab: opens and lists the stories');
    check(await page.$$eval('.tk-s', x => x.every(c => c.querySelector('.tk-src a[href^="http"]'))), 'tech tab: every story links its source');
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'tech tab: fits a phone');
    check(errors.length === 0, 'tech tab: no script errors');
    await ctx.close();
  }

  // 4. Sprites tab: opens from its link, lists Epic's Sprites, and remembers Found / Mastered after a reload.
  {
    const { page, errors, ctx } = await open(browser, server);
    await page.goto(page.url().replace(/#.*$/, '') + '#sprites'); await page.waitForTimeout(500);
    check(await page.$eval('#view-home', e => e.hidden) && !(await page.$eval('#view-sprites', e => e.hidden)), 'sprites tab: #sprites shows the tracker');
    const cards = await page.$$eval('.sc [data-k="m"]', x => x.length);
    check(cards > 0, `sprites tab: ${cards} Sprites to track`);
    check(await page.$$eval('.sc [data-form]:not([data-form="Standard"])', x => x.length) > 0, 'sprites tab: variant forms (Infinite / Unvaulted) are trackable');
    const first = await page.$eval('.sc [data-k="m"]', b => b.dataset.sp);
    await page.click(`[data-sp="${first}"][data-k="m"]`);
    const variant = await page.$eval(`[data-sp="${first}"][data-form]:not([data-form="Standard"])`, b => b.dataset.form).catch(() => null);
    if (variant) await page.click(`[data-sp="${first}"][data-form="${variant}"]`);
    await page.reload(); await page.waitForTimeout(500);
    check(await page.$eval(`[data-sp="${first}"][data-form="Standard"]`, b => b.getAttribute('aria-pressed')) === 'true', 'sprites tab: Mastered also marks the Sprite as found and survives a reload');
    if (variant) check(await page.$eval(`[data-sp="${first}"][data-form="${variant}"]`, b => b.getAttribute('aria-pressed')) === 'true', `sprites tab: ${variant} form check-off survives a reload`);
    check(errors.length === 0, 'sprites tab: no script errors');
    await ctx.close();
  }

  server.close();
  await browser.close();
  if (failures.length) { console.error(`\n${failures.length} check(s) failed.`); process.exit(1); }
  console.log('\nAll browser checks passed.');
})().catch(err => { console.error(err); process.exit(1); });
