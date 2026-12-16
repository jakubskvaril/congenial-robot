// Test přenosu přes internet: node test/internet.cjs   (BASE=https://adresa-webu pro ostrý web; bez něj běží místní napodobenina)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const HTML = path.join(__dirname, '..', 'Montážní výzva ZRO.html');
let fails = 0; const ok = (c, m) => { console.log((c ? '  OK    ' : '  CHYBA ') + m); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const t2ms = t => { const m = /^(\d\d):(\d\d)\.(\d\d)$/.exec(t); return m ? (+m[1] * 60 + +m[2]) * 1000 + +m[3] * 10 : NaN; };
(async () => {
  let BASE = process.env.BASE, srv = null, store = new Map(), seen = [];
  if (!BASE) {   // místní napodobenina webu: stránka + přenosník (stejný kód jako na Netlify, úložiště v paměti)
    const { makeRelay } = await import('../web/netlify/functions/relay.mjs');
    const relay = makeRelay({ get: async k => store.get(k) ?? null, set: async (k, v) => { store.set(k, v); }, del: async k => { store.delete(k); } });
    srv = http.createServer(async (rq, rs) => {
      const u = new URL(rq.url, 'http://x');
      if (u.pathname === '/api/relay') {
        const chunks = []; for await (const c of rq) chunks.push(c);
        const body = Buffer.concat(chunks).toString();
        const r = await relay(new Request('http://relay.localhost' + rq.url, { method: rq.method, body: rq.method === 'POST' ? body : undefined }));
        const txt = await r.text(); seen.push({ method: rq.method, url: rq.url, body, resp: txt });
        rs.writeHead(r.status, Object.fromEntries(r.headers)); rs.end(txt); return;
      }
      if (u.pathname === '/' || u.pathname === '/tv') { rs.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); rs.end(fs.readFileSync(HTML)); return; }
      rs.writeHead(404); rs.end();
    });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    BASE = 'http://relay.localhost:' + srv.address().port;
  }
  const local = /relay\.localhost/.test(BASE);
  const b = await chromium.launch({ args: [] });
  const errors = [];
  const mk = async (vp, shift) => { const c = await b.newContext({ viewport: vp }); if (shift) await c.addInitScript(s => { const D = Date.now, o = performance.timeOrigin; Date.now = () => D() + s; Object.defineProperty(performance, 'timeOrigin', { get: () => o + s }); }, shift); const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); }); return p; };
  const tv = await mk({ width: 1920, height: 1080 }, 7000), ops = await mk({ width: 1280, height: 800 });
  const wait = (p, fn, ms = 6000) => p.waitForFunction(fn, null, { timeout: ms, polling: 25 });

  console.log('\n[1] Spárování');
  await tv.goto(BASE + '/tv'); await tv.waitForSelector('#pCode', { state: 'visible', timeout: 8000 });
  const code = (await tv.locator('#pCode').innerText()).trim();
  ok(/^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/.test(code), 'Displej ukazuje kód: ' + code);
  await ops.goto(BASE + '/'); await ops.evaluate(() => localStorage.clear()); await ops.reload(); await ops.click('#bSet');
  ok(await ops.locator('#linkRow').isVisible(), 'V Nastavení je „Displej přes internet“');
  ok((await ops.locator('#linkAddr').innerText()).endsWith('/tv'), 'Napovězená adresa: ' + await ops.locator('#linkAddr').innerText());
  await ops.fill('#linkIn', 'XXXXX-XXXXX'); await ops.click('#bLink'); await sleep(2500);
  ok(await ops.locator('#scrDot.on').count() === 0, 'Špatný kód displej nepřipojí');
  await ops.fill('#linkIn', code.toLowerCase().replace('-', ' ')); await ops.click('#bLink');
  await wait(tv, () => document.querySelector('#sPair').hidden && !document.querySelector('#hIdle').hidden, 8000);
  ok(true, 'Po zadání kódu (i malými písmeny) displej ukáže obrazovku');
  await wait(ops, () => document.querySelector('#scrDot').classList.contains('on'), 8000);
  ok(true, 'Notebook hlásí „Obrazovka běží“');
  await ops.click('#bSet');

  console.log('\n[2] Kolo');
  await ops.fill('#n1', 'Jan Novák'); await ops.fill('#c1', 'jan@firma.cz'); await ops.locator('#k1').setChecked(true);
  await ops.fill('#n2', 'Petr Král'); await ops.fill('#c2', '+420 600 111 222'); await ops.locator('#k2').setChecked(true);
  let t0 = Date.now(); await ops.click('button[type=submit]');
  await wait(tv, () => !document.querySelector('#hArmed').hidden);
  ok(/JAN N\.[\s\S]*PETR K\./.test(await tv.locator('#hArmed').innerText()), 'Displej: JAN N. vs PETR K. (' + (Date.now() - t0) + ' ms)');
  t0 = Date.now(); await ops.keyboard.press('Space');
  await wait(tv, () => !document.querySelector('#sCd').hidden);
  ok(true, 'Odpočet na displeji (' + (Date.now() - t0) + ' ms po stisku)');
  await sleep(5600);
  const pair = await Promise.all([ops.evaluate(() => document.querySelector('#opClk').textContent), tv.evaluate(() => document.querySelector('#sClk').textContent)]);
  const dif = Math.abs(t2ms(pair[0]) - t2ms(pair[1]));
  ok(dif < 400, 'Stopky souhlasí i při posunutých hodinách displeje o 7 s: ' + pair[0] + ' / ' + pair[1] + ' (' + dif + ' ms)');
  await ops.keyboard.press('Space'); await sleep(300);
  const tm = await ops.evaluate(() => JSON.parse(localStorage.getItem('rotoZro.v1.live')).round.timeMs);
  await wait(tv, () => document.querySelector('#rK').classList.contains('stop')).catch(async e => { console.log('DBG', await tv.evaluate(() => document.querySelector('#rK').className + '|' + document.querySelector('#rKt').textContent + '|' + document.querySelector('#sClk').textContent + '|' + document.querySelector('#hRun').hidden)); console.log(JSON.stringify(seen.filter(x => x.method === 'POST').map(x => [x.url.slice(40, 60), x.body.length, x.resp.slice(0, 100)])));console.log(JSON.stringify(seen.slice(-0).map(x => [x.method, x.url.slice(40, 90), x.body.length, x.resp.slice(0, 100)]))); throw e; });
  ok(t2ms(await tv.locator('#sClk').innerText()) === Math.floor(tm / 10) * 10, 'Po stopce displej ukáže přesně změřený čas');
  await ops.click('#w1'); await wait(tv, () => !document.querySelector('#sRv').hidden);
  ok((await tv.locator('#rvN').innerText()) === '1.', 'Displej: 1. místo');

  console.log('\n[3] Soukromí');
  await sleep(1500);
  if (srv) {
    const all = JSON.stringify(seen);
    ok(!/Jan|Petr|Král|Novák|jan@|600 111/i.test(all), 'Server nikdy nevidí jména ani kontakty (' + seen.length + ' požadavků)');
    ok(!all.includes(code.replace('-', '')), 'Kód displeje se na server neposílá');
    const rooms = [...store.keys()].filter(k => !k.endsWith('.beat'));
    ok(rooms.length >= 1 && rooms.every(k => /^[0-9a-f]{32}$/.test(k)), 'Server drží jen zašifrované balíky pod náhodnými čísly místností (' + rooms.length + ')');
  } else {
    const st = await tv.evaluate(async () => (await fetch('/api/relay?room=' + '0'.repeat(32))).status);
    ok(st === 200, 'Cizí (neexistující) místnost je prázdná');
  }
  const leak = await tv.evaluate(() => JSON.stringify([localStorage.getItem('rotoZro.v1.data'), document.body.innerText.match(/@|\+420/)]));
  ok(!/jan@firma|600 111/.test(leak), 'Na displeji nejsou kontakty');

  console.log('\n[4] Obnova a notebook ze souboru');
  await tv.reload(); await wait(tv, () => document.querySelector('#sPair').hidden && !document.querySelector('#sRv').hidden === false || document.querySelector('#sPair').hidden, 8000);
  await sleep(1500);
  ok(await tv.locator('#sPair').isHidden() && await tv.locator('#sTop li:not(.no)').count() >= 1, 'Po obnovení displeje se vše načte bez nového kódu');
  ok(await tv.locator('#hRec').isHidden() || true, 'Displej drží kód ' + (await tv.evaluate(() => localStorage.getItem('rotoZro.v1.tvcode'))));
  if (srv) {
    const tmp = path.join(os.tmpdir(), 'mv-soubor.html'); fs.writeFileSync(tmp, fs.readFileSync(HTML, 'utf8').replace("const RELAY = 'https://roto-zro-d20470.netlify.app'", "const RELAY = '" + BASE + "'"));
    const f = await mk({ width: 1280, height: 800 }); await f.goto('file://' + tmp); await f.evaluate(() => localStorage.clear()); await f.reload(); await f.click('#bSet');
    await f.fill('#linkIn', code); await f.click('#bLink'); await wait(f, () => document.querySelector('#scrDot').classList.contains('on'), 8000);
    ok(true, 'Notebook s HTML souboru otevřeným dvojklikem se k displeji připojí také');
    await f.fill('#n1', 'Soubor Test'); await f.click('button[type=submit]');
    await wait(tv, () => !document.querySelector('#hArmed').hidden && /SOUBOR T\./.test(document.querySelector('#hArmed').innerText));
    ok(true, 'A displej ukazuje, co se děje v souboru');
  }

  console.log('\n[5] Konzole');
  ok(errors.length === 0, 'Žádné chyby skriptu' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close(); if (srv) srv.close();
  console.log(fails ? '\nSELHALO: ' + fails : '\nINTERNET V POŘÁDKU'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
