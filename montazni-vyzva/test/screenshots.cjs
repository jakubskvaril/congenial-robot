// node test/screenshots.cjs – screenshoty s ukázkovými daty do test/screenshots/
const { chromium } = require('playwright'); const path = require('path'), { pathToFileURL } = require('url');
const U = pathToFileURL(path.join(__dirname, '..', 'Montážní výzva ZRO.html')).href, S = path.join(__dirname, 'screenshots');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const ops = await c.newPage(), scr = await c.newPage(); await scr.setViewportSize({ width: 1920, height: 1080 });
  await ops.goto(U); await ops.evaluate(() => localStorage.clear()); await ops.reload(); await scr.goto(U + '#obrazovka');
  await ops.click('#bSet'); await ops.click('#bDemo'); await ops.click('#bSet'); await sleep(2500);
  await ops.screenshot({ path: path.join(S, 'obsluha-klid.png') }); await scr.screenshot({ path: path.join(S, 'obrazovka-klid.png') });
  await ops.fill('#n1', 'Jan Novák'); await ops.fill('#c1', 'jan@firma.cz'); await ops.locator('#k1').check(); await ops.fill('#n2', 'Petr Král'); await ops.fill('#c2', '+420 600 111 222');
  await ops.click('button[type=submit]'); await sleep(400); await scr.screenshot({ path: path.join(S, 'obrazovka-pripraveno.png') });
  await ops.keyboard.press('Space'); await sleep(1300); await scr.screenshot({ path: path.join(S, 'obrazovka-odpocet.png') });
  await sleep(1700 + 4300); await scr.screenshot({ path: path.join(S, 'obrazovka-beh.png') }); await ops.screenshot({ path: path.join(S, 'obsluha-beh.png') });
  await scr.keyboard.press('Space'); await sleep(400); await ops.screenshot({ path: path.join(S, 'obsluha-vyber-viteze.png') });
  await ops.click('#w1'); await sleep(1200); await scr.screenshot({ path: path.join(S, 'obrazovka-1-misto.png') }); await ops.screenshot({ path: path.join(S, 'obsluha-1-misto.png') });
  await ops.evaluate(() => { location.hash = 'tabulka'; }); await sleep(300); await ops.screenshot({ path: path.join(S, 'tabulka-zebricek.png'), fullPage: true });
  await b.close();
})();
