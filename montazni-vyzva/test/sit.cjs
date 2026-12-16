// Test notebook → displej přes síť:  PWSH=cesta/k/pwsh IP=adresa_v_síti node test/sit.cjs
// Spustí server.ps1, notebook (obsluha na localhost) a displej (jiné „zařízení“ přes IP, hodiny o 7 s napřed).
const { chromium } = require('playwright');
const { spawn } = require('child_process'), path = require('path'), os = require('os');
const PORT = 8765, PWSH = process.env.PWSH || 'pwsh';
const IP = process.env.IP || Object.values(os.networkInterfaces()).flat().find(a => a && a.family === 'IPv4' && !a.internal).address;
let fails = 0; const ok = (c, m) => { console.log((c ? '  OK    ' : '  CHYBA ') + m); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const t2ms = t => { const m = /^(\d\d):(\d\d)\.(\d\d)$/.exec(t); return m ? (+m[1] * 60 + +m[2]) * 1000 + +m[3] * 10 : NaN; };
let srv = null, log = '';
const start = async () => {
  srv = spawn(PWSH, ['-NoProfile', '-File', path.join(__dirname, '..', 'server.ps1'), '-NoBrowser'], { stdio: ['ignore', 'pipe', 'pipe'] });
  srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
  for (let i = 0; i < 60 && !/Na displeji/.test(log); i++) await sleep(250);
};
const stop = async () => { if (srv) { srv.kill(); await new Promise(r => srv.once('exit', r)); srv = null; } };

(async () => {
  await start();
  ok(new RegExp('http://' + IP.replace(/\./g, '\\.') + ':' + PORT + '/tv').test(log), 'Server vypíše adresu pro displej: http://' + IP + ':' + PORT + '/tv');
  const b = await chromium.launch();
  const errors = [];
  const nb = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const tv = await b.newContext({ viewport: { width: 1920, height: 1080 } });
  await tv.addInitScript(() => {   // displej s hodinami o 7 s napřed
    const D = Date.now, o = performance.timeOrigin; Date.now = () => D() + 7000;
    Object.defineProperty(performance, 'timeOrigin', { get: () => o + 7000 });
  });
  const ops = await nb.newPage(), scr = await tv.newPage();
  for (const [p, n] of [[ops, 'notebook'], [scr, 'displej']]) { p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/Failed to load resource/.test(m.text())) errors.push(n + ': ' + m.text()); }); p.on('pageerror', e => errors.push(n + ': ' + e.message)); }
  await ops.goto('http://localhost:' + PORT + '/'); await ops.evaluate(() => localStorage.clear()); await ops.reload();
  await scr.goto('http://' + IP + ':' + PORT + '/tv'); await sleep(1500);

  console.log('\n[1] Spojení');
  ok(await scr.locator('#vScr').isVisible() && await scr.locator('#hIdle').isVisible(), 'Displej ukazuje obrazovku (klid)');
  ok(await scr.locator('.sctl a').isHidden(), 'Na displeji není odkaz na obsluhu');
  ok(await ops.locator('#scrDot.on').count() === 1, 'Notebook hlásí „Obrazovka běží“');
  await ops.click('#bSet');
  ok((await ops.locator('#netUrl').innerText()) === 'http://' + IP + ':' + PORT + '/tv', 'V Nastavení je adresa pro displej');
  let t0 = Date.now(); await ops.click('#bDemo'); await ops.click('#bSet');
  await scr.waitForFunction(() => document.querySelectorAll('#sTop li:not(.no)').length === 5, null, { timeout: 3000, polling: 20 });
  ok(true, 'Ukázka se na displeji objevila za ' + (Date.now() - t0) + ' ms');

  console.log('\n[2] Kolo');
  await ops.click('[data-demodel]').catch(() => {});
  await ops.fill('#n1', 'Jan Novák'); await ops.fill('#c1', 'jan@firma.cz'); await ops.locator('#k1').setChecked(true);
  await ops.fill('#n2', 'Petr Král'); await ops.fill('#c2', '+420 600 111 222'); await ops.locator('#k2').setChecked(true);
  t0 = Date.now(); await ops.click('button[type=submit]');
  await scr.waitForFunction(() => !document.querySelector('#hArmed').hidden, null, { timeout: 3000, polling: 20 });
  ok(/JAN N\.[\s\S]*PETR K\./.test(await scr.locator('#hArmed').innerText()), 'Displej: JAN N. vs PETR K. (' + (Date.now() - t0) + ' ms)');
  await ops.keyboard.press('Space');
  await scr.waitForFunction(() => !document.querySelector('#sCd').hidden, null, { timeout: 3000, polling: 20 });
  ok(/^[123]$/.test(await scr.locator('#sCdN').innerText()), 'Odpočet na displeji');
  await sleep(4500);
  // hodiny: oba ukazují stejný čas, i když displej má hodiny o 7 s napřed
  const pair = await Promise.all([ops.evaluate(() => document.querySelector('#opClk').textContent), scr.evaluate(() => document.querySelector('#sClk').textContent)]);
  const dif = Math.abs(t2ms(pair[0]) - t2ms(pair[1]));
  ok(dif < 150, 'Stopky souhlasí: notebook ' + pair[0] + ', displej ' + pair[1] + ' (rozdíl ' + dif + ' ms)');
  await scr.keyboard.press('Space'); await sleep(400);
  ok(await ops.evaluate(() => JSON.parse(localStorage.getItem('rotoZro.v1.live')).phase) === 'running', 'Klávesa na displeji nic nezmění (displej jen zobrazuje)');
  await ops.keyboard.press('Space'); await sleep(300);
  const tm = await ops.evaluate(() => JSON.parse(localStorage.getItem('rotoZro.v1.live')).round.timeMs);
  await scr.waitForFunction(() => document.querySelector('#rK').classList.contains('stop'), null, { timeout: 3000, polling: 20 });
  ok(t2ms(await scr.locator('#sClk').innerText()) === Math.floor(tm / 10) * 10, 'Po stopce displej ukáže přesně změřený čas');
  await ops.click('#w1');
  await scr.waitForFunction(() => !document.querySelector('#sRv').hidden, null, { timeout: 3000, polling: 20 });
  ok((await scr.locator('#rvN').innerText()) === '1.' && await scr.locator('#rvRec').isVisible(), 'Displej: 1. místo, Nový rekord!');
  await sleep(8800);
  ok(await scr.locator('#sRv').isHidden(), 'Odhalení na displeji po ~8 s zmizí (správně i s posunutými hodinami)');

  console.log('\n[3] Soukromí a zabezpečení');
  const st = await scr.evaluate(async () => (await fetch('/api/state?seq=-1')).text());
  ok(!/jan@firma|600 111|@/.test(st), 'Do sítě nejdou kontakty (jen jména a časy)');
  const code = await scr.evaluate(async () => (await fetch('/api/state', { method: 'POST', body: '{"rev":999,"live":{}}' })).status);
  ok(code === 403, 'Displej ani nikdo jiný v síti stav změnit nemůže (' + code + ')');

  console.log('\n[4] Výpadek a obnova');
  await stop(); await sleep(4500);
  ok(await scr.locator('#sLost').isVisible(), 'Při výpadku displej ukáže „Čekám na spojení s notebookem…“');
  ok(await scr.locator('#sTop li:not(.no)').count() >= 1, 'Žebříček na displeji zůstal');
  await start(); await sleep(2500);
  ok(await scr.locator('#sLost').isHidden(), 'Po spuštění serveru se displej sám připojí');
  await ops.click('#bNext'); await ops.fill('#n1', 'Eva Malá'); await ops.fill('#n2', ''); await ops.locator('#k2').setChecked(false); await ops.click('button[type=submit]');
  await scr.waitForFunction(() => !document.querySelector('#hArmed').hidden, null, { timeout: 3000, polling: 20 }).catch(() => {});
  ok(/EVA M\./.test(await scr.locator('#hArmed').innerText()), 'A dál ukazuje, co se děje na notebooku');
  await scr.reload(); await sleep(1500);
  ok(/EVA M\./.test(await scr.locator('#hArmed').innerText()) && (await scr.locator('#sTop li:not(.no)').count()) >= 1, 'Po obnovení stránky na displeji se vše hned načte');

  console.log('\n[5] Konzole');
  ok(errors.length === 0, 'Žádné chyby skriptu (nedostupný server při testu výpadku se nepočítá)' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close(); await stop();
  console.log(fails ? '\nSELHALO: ' + fails : '\nSÍŤ V POŘÁDKU'); process.exit(fails ? 1 : 0);
})().catch(async e => { console.error(e); await stop(); process.exit(2); });
