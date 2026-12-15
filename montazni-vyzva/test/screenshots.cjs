// Screenshoty s ukázkovými daty: node test/screenshots.cjs
const { chromium } = require('playwright'); const path = require('path'); const { pathToFileURL } = require('url');
const U = pathToFileURL(path.join(__dirname, '..', 'Montážní výzva ZRO.html')).href, S = path.join(__dirname, 'screenshots');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const ops = await c.newPage(), scr = await c.newPage(); await scr.setViewportSize({ width: 1920, height: 1080 });
  await ops.goto(U + '#tabulka'); await ops.evaluate(() => localStorage.clear()); await ops.reload();
  await ops.click('#btnDemo'); await ops.screenshot({ path: path.join(S, 'tabulka-zebricek.png'), fullPage: true });
  await ops.click('.tab[data-tab=soutezici]'); await ops.screenshot({ path: path.join(S, 'tabulka-soutezici.png'), fullPage: true });
  await ops.goto(U + '#obsluha'); await ops.reload(); await scr.goto(U + '#obrazovka'); await scr.reload(); await sleep(1200);
  await ops.screenshot({ path: path.join(S, 'obsluha-klid.png') }); await scr.screenshot({ path: path.join(S, 'obrazovka-klid.png') });
  await ops.locator('#pForm .f-name').nth(0).fill('Jan Novák'); await ops.locator('#pForm .f-contact').nth(0).fill('jan@firma.cz'); await ops.locator('#pForm .f-consent').nth(0).check();
  await ops.locator('#pForm .f-name').nth(1).fill('Petr Král'); await ops.locator('#pForm .f-contact').nth(1).fill('+420 600 111 222'); await ops.locator('#pForm .f-consent').nth(1).check();
  await ops.click('#btnPrep'); await sleep(400); await scr.screenshot({ path: path.join(S, 'obrazovka-pripraveno.png') });
  await ops.keyboard.press('Space'); await sleep(1200); await scr.screenshot({ path: path.join(S, 'obrazovka-odpocet.png') });
  await sleep(1800 + 5200); await scr.screenshot({ path: path.join(S, 'obrazovka-beh.png') }); await ops.screenshot({ path: path.join(S, 'obsluha-beh.png') });
  await scr.keyboard.press('Space'); await sleep(400); await ops.screenshot({ path: path.join(S, 'obsluha-vyber-viteze.png') });
  await ops.click('#w2'); await sleep(900); await scr.screenshot({ path: path.join(S, 'obrazovka-1-misto.png') }); await ops.screenshot({ path: path.join(S, 'obsluha-1-misto.png') });
  await b.close();
})();
