// Ověření v headless Chrome: node test/verify.cjs   (potřebuje playwright, zdrojový build musí existovat)
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const FILE = path.join(__dirname, '..', 'Montážní výzva ZRO.html');
const URL0 = pathToFileURL(FILE).href;
const OUT = process.env.OUT || path.join(__dirname, 'out');
const SHOTS = path.join(__dirname, 'screenshots');
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(SHOTS, { recursive: true });

let fails = 0;
const ok = (c, msg) => { console.log((c ? '  OK   ' : '  CHYBA ') + msg); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ls = (p, k) => p.evaluate(k => { const v = localStorage.getItem('rotoZro.v1.' + k); return v ? JSON.parse(v) : (['players','rounds','results'].includes(k) ? [] : null); }, k);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true, deviceScaleFactor: 1 });
  const errors = [], requests = [];
  const watch = (p, n) => {
    p.on('console', m => { if (['error', 'warning'].includes(m.type())) errors.push(n + ': ' + m.text()); });
    p.on('pageerror', e => errors.push(n + ' pageerror: ' + e.message));
  };
  ctx.on('request', r => { const u = r.url(); if (!/^(file|data|blob|about):/.test(u)) requests.push(u); });

  const ops = await ctx.newPage(); watch(ops, 'ops');
  const scr = await ctx.newPage(); watch(scr, 'scr');
  await scr.setViewportSize({ width: 1920, height: 1080 });
  await ops.goto(URL0 + '#obsluha');
  await scr.goto(URL0 + '#obrazovka');
  await ops.evaluate(() => localStorage.clear());
  await ops.reload(); await scr.reload();
  await sleep(1500);

  console.log('\n[1] Základ a indikátor obrazovky');
  ok(await ops.locator('#scrInd.on').count() === 1, 'Obsluha vidí, že běží okno Obrazovka');
  ok((await scr.locator('#sMain').getAttribute('data-mode')) === 'idle', 'Obrazovka v klidu');
  const rob = await scr.evaluate(() => getComputedStyle(document.body).fontFamily + '|' + document.fonts.check('900 20px Roboto'));
  ok(/Roboto/.test(rob) && /true/.test(rob), 'Font Roboto je načtený (' + rob + ')');
  ok((await scr.locator('#sTop li').count()) === 5 && /– – –/.test(await scr.locator('#sTop li').first().innerText()), 'Prázdná místa top 5 jako „– – –  --:--.--“');

  const fill = async (a, b) => {
    const c = ops.locator('#pForm .card');
    await c.nth(0).locator('.f-name').fill(a[0]); await c.nth(0).locator('.f-contact').fill(a[1]);
    await c.nth(0).locator('.f-consent').setChecked(a[2] !== false);
    await c.nth(1).locator('.f-name').fill(b ? b[0] : ''); await c.nth(1).locator('.f-contact').fill(b ? b[1] : '');
    await c.nth(1).locator('.f-consent').setChecked(!!b && b[2] !== false);
  };
  const next = async () => { if (await ops.locator('#btnNext:visible').count()) await ops.click('#btnNext'); };
  const phase = async () => (await ls(ops, 'state')).phase;

  console.log('\n[2] Kolo od jmen po vítěze, stop v okně Obrazovka, ignorované stisky');
  await fill(['Jan Novák', 'jan@firma.cz'], ['Petr Král', '+420 600 111 222']);
  await ops.click('#btnPrep');
  ok(await phase() === 'ready', 'Kolo připraveno');
  ok((await ls(ops, 'players')).length === 0, 'Před startem se kontakty ještě neukládají');
  await sleep(400);
  ok(/JAN N\. VS PETR K\./i.test(await scr.locator('#rdVs').innerText()), 'Obrazovka: „JAN N. VS PETR K.“ (' + (await scr.locator('#rdVs').innerText()) + ')');
  await ops.keyboard.press('Space');                       // start
  await sleep(300);
  const s1 = await ls(ops, 'state');
  ok(s1.phase === 'started', 'Mezerník v Obsluze spustil odpočet');
  ok((await ls(ops, 'players')).length === 2, 'Kontakty obou hráčů uloženy při startu');
  await scr.keyboard.press('Space');                       // během odpočtu → ignorovat
  await sleep(250);
  ok((await ls(ops, 'state')).startAt === s1.startAt && await phase() === 'started', 'Stisk během odpočtu ignorován');
  ok(await scr.locator('#sCd:not([hidden])').count() === 1, 'Obrazovka ukazuje odpočet');
  const cdTxt = await scr.locator('#sCdTxt').innerText();
  ok(/^[123]$/.test(cdTxt), 'Odpočet zobrazuje číslo (' + cdTxt + ')');
  await sleep(3300 - 550);                                 // ~ 0.3 s po startu
  await scr.screenshot({ path: path.join(OUT, 'dbg-start.png') });
  await scr.keyboard.press('Space');                       // do 2 s po startu → ignorovat
  await sleep(250);
  ok(await phase() === 'started', 'Stisk do 2 s po startu ignorován');
  await sleep(2600);
  await scr.screenshot({ path: path.join(SHOTS, 'obrazovka-beh.png') });
  await ops.screenshot({ path: path.join(SHOTS, 'obsluha-beh.png') });
  ok(/^\d\d:\d\d\.\d\d$/.test(await scr.locator('#sClock').innerText()), 'Obrazovka ukazuje běžící čas mm:ss.cc');
  await scr.keyboard.press('Space');                       // stop v okně Obrazovka
  await sleep(300);
  const s2 = await ls(ops, 'state');
  ok(s2.phase === 'stopped', 'Stop stiskem v okně Obrazovka');
  const ms = s2.stopAt - s2.startAt;
  ok(ms > 2300 && ms < 3800, 'Naměřený čas odpovídá (' + Math.round(ms) + ' ms)');
  ok(await ops.locator('#rWin:not([hidden])').count() === 1, 'Obsluha nabízí výběr vítěze');
  await ops.click('#w2');                                  // vítěz Petr
  await sleep(500);
  let res = await ls(ops, 'results');
  ok(res.length === 1 && res[0].pid === (await ls(ops, 'players'))[1].id, 'Vítěz (Petr) zapsán do žebříčku');
  ok((await scr.locator('#sMain').getAttribute('data-mode')) === 'reveal', 'Obrazovka ukazuje odhalení pořadí');
  ok((await scr.locator('#rvN').innerText()) === '1.' && /nový rekord/i.test(await scr.locator('#rvTop').innerText()), '1. místo s nápisem „Nový rekord!“');
  ok(await scr.evaluate(() => getComputedStyle(document.querySelector('#rvN')).color) === 'rgb(255, 200, 61)', '1. místo je zlaté');
  await sleep(700);
  ok(+(await scr.evaluate(() => document.body.dataset.confettiParts || 0)) > 20, 'Konfety létají (částic: ' + await scr.evaluate(() => document.body.dataset.confettiParts) + ')');
  await scr.screenshot({ path: path.join(SHOTS, 'obrazovka-1-misto.png') });
  await ops.screenshot({ path: path.join(SHOTS, 'obsluha-vitez.png') });
  await sleep(8200);
  ok((await scr.locator('#sMain').getAttribute('data-mode')) === 'idle', 'Odhalení po ~8 s zmizí');

  console.log('\n[3] Omyl, Změnit vítěze');
  await ops.click('#btnMistake'); await sleep(300);
  ok(await phase() === 'started' && (await ls(ops, 'results')).length === 0, '„Omyl, čas běží dál“: čas běží, výsledek zrušen');
  ok((await ls(ops, 'state')).startAt === s2.startAt, 'Čas pokračuje od původního startu');
  await scr.keyboard.press('Space'); await sleep(300);
  ok(await phase() === 'stopped', 'Znovu zastaveno');
  await ops.click('#w1'); await sleep(300);
  res = await ls(ops, 'results'); const pl = await ls(ops, 'players');
  ok(res.length === 1 && res[0].pid === pl[0].id, 'Vítěz = Jan');
  await ops.click('#btnChange'); await ops.click('#w2'); await sleep(300);
  res = await ls(ops, 'results');
  ok(res.length === 1 && res[0].pid === pl[1].id && res[0].oppId === pl[0].id, '„Změnit vítěze“ přepsal vítěze bez duplicity');

  console.log('\n[4] Zrušit kolo bez duplicit kontaktů');
  await next();
  await fill(['Eva Svobodová', 'eva@x.cz'], ['Karel Malý', 'karel@x.cz']);
  await ops.click('#btnPrep'); await ops.keyboard.press('Space'); await sleep(300);
  ok((await ls(ops, 'players')).length === 4, 'Po startu 4 kontakty');
  await ops.click('#btnCancel');                    // 1. klik: potvrzení
  ok(await phase() === 'started', 'Zrušení chce druhý klik');
  await ops.click('#btnCancel'); await sleep(300);
  ok(await phase() === 'idle', 'Kolo zrušeno');
  ok(await ops.locator('#pForm .f-name').first().inputValue() === 'Eva Svobodová', 'Hráči zůstali vyplnění');
  ok((await ls(ops, 'rounds')).length === 1, 'Zrušené kolo nezůstalo v kolech');
  await ops.click('#btnPrep'); await ops.keyboard.press('Space'); await sleep(300);
  ok((await ls(ops, 'players')).length === 4, 'Nové spuštění po zrušení nevytvořilo duplicitní kontakty');
  await ops.click('#btnCancel'); await ops.click('#btnCancel'); await sleep(200);
  await next();

  console.log('\n[5] Sólo + klávesa F9');
  await ops.locator('#settings summary').click();
  await ops.click('#btnLearn');
  await ops.keyboard.press('F9'); await sleep(200);
  ok((await ls(ops, 'settings')).key.code === 'F9', 'USB tlačítko nastaveno na F9');
  await fill(['Sólo Hráč', 'solo@x.cz'], null);
  await ops.click('#btnPrep');
  await ops.keyboard.press('F9'); await sleep(300);
  ok(await phase() === 'started', 'F9 spouští');
  await sleep(3000 + 2200);
  await ops.keyboard.press('F9'); await sleep(400);
  ok(await phase() === 'done', 'Sólo: po stopu se čas rovnou zapíše bez výběru vítěze');
  res = await ls(ops, 'results');
  ok(res.length === 2 && res[1].oppId === null, 'Sólo čas v žebříčku bez soupeře');
  ok(await ops.locator('#rWin[hidden]').count() === 1, 'Výběr vítěze se u sóla nenabízí');
  await next();

  console.log('\n[6] Stříbro, bronz a ostatní (a další zlato)');
  const round = async (name, stopAfter, stopWin) => {
    await next();
    await fill([name, name.split(' ')[0].toLowerCase() + '@x.cz'], null);
    await ops.click('#btnPrep'); await ops.keyboard.press('F9');
    await sleep(3000 + stopAfter);
    await (stopWin || scr).keyboard.press('F9'); await sleep(500);
  };
  await next();
  // aktuálně: Petr ~3.4 s, Sólo ~2.2 s → další časy: pomalejší = 3. a dál
  const modeInfo = async () => ({ n: await scr.locator('#rvN').innerText(), col: await scr.evaluate(() => getComputedStyle(document.querySelector('#rvN')).color), top: await scr.locator('#rvTop').innerText() });
  await round('Druhý Hráč', 2800);
  let mi = await modeInfo();
  ok(mi.n === '2.' && mi.col === 'rgb(201, 205, 210)', '2. místo stříbrně (' + mi.n + ' ' + mi.col + ')');
  await scr.screenshot({ path: path.join(OUT, 'dbg-stribro.png') });
  await round('Třetí Hráč', 5200);
  mi = await modeInfo();
  ok(mi.n === '3.' && mi.col === 'rgb(205, 127, 50)', '3. místo bronzově (' + mi.n + ' ' + mi.col + ')');
  await scr.screenshot({ path: path.join(OUT, 'dbg-bronz.png') });
  await round('Čtvrtý Hráč', 6500);
  mi = await modeInfo();
  ok(mi.n === '4.' && mi.col === 'rgb(255, 255, 255)' && mi.top === '', '4. místo bíle, bez „Nový rekord“ (' + mi.n + ')');
  const before = await scr.evaluate(() => +document.body.dataset.confetti || 0);
  await round('Zlatý Hráč', 2100);
  mi = await modeInfo();
  ok(mi.n === '1.' && mi.col === 'rgb(255, 200, 61)' && /nový rekord/i.test(mi.top), '1. místo znovu zlatě');
  ok((await scr.evaluate(() => +document.body.dataset.confetti || 0)) > before, 'Konfety znovu vystřelily');
  await scr.screenshot({ path: path.join(OUT, 'dbg-zlato2.png') });
  const top = await scr.locator('#sTop li .tm').allInnerTexts();
  ok(top.length === 5 && top.every((x, i) => i === 0 || top[i - 1] <= x || x === '--:--.--'), 'Top 5 seřazena od nejrychlejšího: ' + top.join(' '));
  await next();

  console.log('\n[7] Tabulka, export, záloha');
  await ops.click('#lnkTab'); await sleep(300);
  const cnt = (await ls(ops, 'results')).length;
  ok((await ops.locator('#tblRank tbody tr').count()) === cnt && cnt === 6, 'Tabulka ukazuje ' + cnt + ' časů');
  const times = await ops.locator('#tblRank td.t').allInnerTexts();
  ok(times.every((x, i) => i === 0 || times[i - 1] <= x), 'Žebříček je seřazen od nejrychlejšího');
  const dl = ops.waitForEvent('download');
  await ops.click('#btnXlsx');
  const d1 = await dl; const xp = path.join(OUT, 'export.xlsx'); await d1.saveAs(xp);
  ok(fs.statSync(xp).size > 1000, 'XLSX stažen: ' + d1.suggestedFilename());
  fs.writeFileSync(path.join(OUT, 'expected-times.json'), JSON.stringify(await ls(ops, 'results')));
  // smazání druhým klikem
  const firstDel = ops.locator('[data-del]').last();
  await firstDel.click();
  ok((await ops.locator('[data-del]').last().innerText()).includes('Opravdu'), 'První klik jen vyžádá potvrzení');
  ok((await ls(ops, 'results')).length === 6, 'Po prvním kliku nic nesmazáno');
  await ops.locator('[data-del]').last().click(); await sleep(200);
  ok((await ls(ops, 'results')).length === 5, 'Druhý klik čas smazal');
  // záloha
  const dl2 = ops.waitForEvent('download'); await ops.click('#btnBackup');
  const d2 = await dl2; const bp = path.join(OUT, 'zaloha.json'); await d2.saveAs(bp);
  const bak = JSON.parse(fs.readFileSync(bp, 'utf8'));
  ok(bak.results.length === 5 && bak.players.length >= 6, 'Záloha JSON: ' + bak.results.length + ' časů, ' + bak.players.length + ' soutěžících');
  await ops.click('#btnWipe');
  ok(await ops.locator('#tbConfirm:not([hidden])').count() === 1, 'Smazat vše vyžádá potvrzení přímo ve stránce');
  await ops.click('#cfYes'); await sleep(200);
  ok((await ls(ops, 'results')).length === 0 && (await ls(ops, 'players')).length === 0, 'Smazat vše vymazalo data');
  await ops.setInputFiles('#fileRestore', bp); await sleep(300);
  ok(await ops.locator('#tbConfirm:not([hidden])').count() === 1, 'Obnova vyžádá potvrzení');
  await ops.click('#cfYes'); await sleep(300);
  ok((await ls(ops, 'results')).length === 5 && (await ls(ops, 'players')).length === bak.players.length, 'Obnova ze zálohy vrátila data');
  ok((await ops.locator('#tblRank tbody tr').count()) === 5, 'Tabulka po obnově ukazuje 5 časů');
  await ops.click('.tab[data-tab=soutezici]'); await sleep(100);
  ok((await ops.locator('#tblPlayers tbody tr').count()) === bak.players.length, 'Záložka Soutěžící: ' + bak.players.length + ' řádků');
  await ops.screenshot({ path: path.join(OUT, 'dbg-soutezici.png') });
  await ops.click('.tab[data-tab=zebricek]');

  console.log('\n[8] Ukázková data a filtr dnů');
  ok(await ops.locator('#dayWrap[hidden]').count() === 1, 'Filtr dnů skrytý, když jsou data z jednoho dne');
  await ops.click('#btnDemo'); await sleep(200);
  ok(await ops.locator('#demoBan:not([hidden])').count() === 1, 'Viditelné upozornění na ukázková data');
  ok(await ops.locator('#dayWrap:not([hidden])').count() === 1, 'Filtr po dnech se objeví při datech z více dnů');
  const all = await ops.locator('#tblRank tbody tr').count();
  const days = await ops.locator('#daySel option').allInnerTexts();
  await ops.selectOption('#daySel', { index: 1 }); await sleep(100);
  ok((await ops.locator('#tblRank tbody tr').count()) < all, 'Filtr dne zužuje výpis (' + days.join(' | ') + ')');
  await ops.selectOption('#daySel', 'all');
  await ops.screenshot({ path: path.join(OUT, 'dbg-demo.png'), fullPage: true });
  await ops.click('#btnDemoDel'); await sleep(200);
  ok((await ls(ops, 'results')).length === 5 && (await ls(ops, 'results')).every(r => !r.demo), 'Smazat ukázku smaže jen ukázku');

  console.log('\n[9] Mobil 390 px');
  const m = await browser.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2 });
  const mp = await m.newPage(); watch(mp, 'mobil');
  for (const h of ['#obsluha', '#tabulka']) {
    await mp.goto(URL0 + h); await mp.reload(); await sleep(300);
    if (h === '#tabulka') { await mp.click('#btnDemo'); await sleep(200); }
    const w = await mp.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    ok(w[0] <= w[1], 'Mobil ' + h + ': bez vodorovného scrollu (' + w.join('/') + ')');
    await mp.screenshot({ path: path.join(OUT, 'mobil' + h.replace('#', '-') + '.png'), fullPage: true });
  }
  await mp.goto(URL0 + '#obsluha'); await mp.reload();
  await mp.locator('#pForm .f-name').first().fill('Mobil Test'); await mp.click('#btnPrep'); await mp.keyboard.press('Space'); await sleep(300);
  ok(await mp.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobil: bez vodorovného scrollu i při běžícím kole');
  await mp.screenshot({ path: path.join(OUT, 'mobil-beh.png'), fullPage: true });
  await m.close();

  console.log('\n[10] Portrét obrazovky bez myši');
  const pv = await ctx.newPage(); watch(pv, 'portret');
  await pv.setViewportSize({ width: 1080, height: 1920 });
  await pv.goto(URL0 + '#obrazovka'); await pv.reload(); await sleep(500);
  const ov = await pv.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight, innerWidth, innerHeight]);
  ok(ov[0] <= ov[2] && ov[1] <= ov[3], 'Obrazovka na výšku bez přetečení (' + ov.join('/') + ')');
  ok(await pv.evaluate(() => getComputedStyle(document.querySelector('#sCtrl')).opacity) === '0', 'Ovládání je bez pohybu myši skryté');
  await pv.mouse.move(300, 300); await pv.mouse.move(400, 400);
  ok(await pv.evaluate(() => getComputedStyle(document.querySelector('#sCtrl')).opacity) === '1', 'Po pohybu myši se ovládání ukáže');
  await pv.screenshot({ path: path.join(OUT, 'dbg-portret.png') });
  await pv.close();

  console.log('\n[11] Čeština – všechny znaky jsou ve fontu');
  const txt = await scr.evaluate(() => document.documentElement.innerText + document.documentElement.textContent);
  fs.writeFileSync(path.join(OUT, 'texty.txt'), txt);

  console.log('\n[12] Klid s daty (screenshoty)');
  await ops.goto(URL0 + '#obsluha'); await ops.reload(); await sleep(400);
  await next();
  await sleep(300);
  await ops.screenshot({ path: path.join(SHOTS, 'obsluha-klid.png') });
  await scr.reload(); await sleep(700);
  await scr.screenshot({ path: path.join(SHOTS, 'obrazovka-klid.png') });

  console.log('\n[13] Síť a konzole');
  ok(requests.length === 0, 'Žádné síťové požadavky' + (requests.length ? ': ' + requests.join(', ') : ''));
  ok(errors.length === 0, 'Žádné chyby ani varování v konzoli' + (errors.length ? ': ' + errors.join(' || ') : ''));

  await browser.close();
  console.log(fails ? '\nSELHALO: ' + fails : '\nVŠE V POŘÁDKU');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
