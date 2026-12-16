// Kontrola rozložení obrazovky (node test/layout.cjs): v 14 rozlišeních a všech stavech se nic nepřekrývá, nepřetéká ani nevyčnívá ze své oblasti
const { chromium } = require('playwright'); const { pathToFileURL } = require('url');
const U = pathToFileURL(process.argv[2] || require('path').join(__dirname, '..', 'Montážní výzva ZRO.html')).href;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SIZES = [[1920, 1080], [1366, 768], [1440, 900], [1536, 864], [1920, 1200], [1280, 720], [1280, 800], [1024, 768], [1280, 1024], [2560, 1080], [3840, 2160], [1080, 1920], [768, 1366], [1080, 1350]];
function check() {
  const W = innerWidth, H = innerHeight, P = [], B = [];
  const out = (b, n) => { if (b.top < -0.5 || b.left < -0.5 || b.right > W + 0.5 || b.bottom > H + 0.5) P.push(n + ' mimo obraz'); };
  const cross = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
  const rv = document.querySelector('#sRv');
  if (!rv.hidden) {   // odhalení pořadí: řádky uvnitř obrazu a bez překryvu
    const R = [...rv.querySelectorAll(':scope > p, #rvName, #rvTime')].filter(e => !e.hidden).map(e => [e, e.getBoundingClientRect()]);
    for (const [e, b] of R) { out(b, 'odhalení ' + (e.id || e.className)); if (e.scrollWidth > e.clientWidth + 1) P.push('odhalení ' + (e.id || e.className) + ' přetéká'); }
    const rows = R.filter(([e]) => e.parentNode === rv);
    for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) if (cross(rows[i][1], rows[j][1])) P.push('odhalení ' + (rows[i][0].id || rows[i][0].className) + ' × ' + (rows[j][0].id || rows[j][0].className));
    return P;
  }
  if (!document.querySelector('#sCd').hidden) { out(document.querySelector('#sCdN').getBoundingClientRect(), 'odpočet'); return P; }
  const box = (el, name) => { if (!el || el.hidden || !el.getClientRects().length) return; const b = el.getBoundingClientRect(); if (b.width && b.height) B.push({n: name, t: b.top, b: b.bottom, l: b.left, r: b.right}); };
  box(document.querySelector('.plate'), 'logo'); box(document.querySelector('.ttl'), 'název');
  const hv = [...document.querySelectorAll('.hero > div')].find(d => !d.hidden);
  for (const c of hv.children) box(c, hv.id + ' ' + (c.id || c.className.baseVal || c.className));
  box(document.querySelector('.board'), 'Top 5');
  for (const x of B) if (x.t < -0.5 || x.l < -0.5 || x.r > W + 0.5 || x.b > H + 0.5) P.push(x.n + ' mimo obraz');
  const inside = (sel, n) => { const o = document.querySelector(sel).getBoundingClientRect(); for (const c of document.querySelectorAll(sel + ' > *')) { if (c.hidden || !c.getClientRects().length) continue; const z = c.getBoundingClientRect(); if (z.top < o.top - 0.5 || z.bottom > o.bottom + 0.5 || z.left < o.left - 0.5 || z.right > o.right + 0.5) P.push((c.id || c.className.baseVal || c.className) + ' přesahuje ' + n); } };
  inside('.hd', 'hlavičku'); inside('.bh', 'řádek Top 5');
  { const t = document.querySelector('.bt').getBoundingClientRect(), d = document.querySelector('#sDemo'); if (!d.hidden) { const z = d.getBoundingClientRect(); if (Math.min(t.right, z.right) - Math.max(t.left, z.left) > 0.5 && Math.min(t.bottom, z.bottom) - Math.max(t.top, z.top) > 0.5) P.push('Top 5 × Ukázka'); } } inside('#' + hv.id, 'hlavní plochu'); inside('.board', 'žebříček');
  { const o = document.querySelector('.hero').getBoundingClientRect(), z = hv.getBoundingClientRect(); if (z.top < o.top - 0.5 || z.bottom > o.bottom + 0.5) P.push(hv.id + ' vyšší než hlavní plocha (' + Math.round(z.height) + ' > ' + Math.round(o.height) + ')'); }
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const a = B[i], b = B[j]; const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l), oy = Math.min(a.b, b.b) - Math.max(a.t, b.t); if (ox > 0.5 && oy > 0.5) P.push(a.n + ' × ' + b.n + ' (' + Math.round(oy) + ' px)'); }
  const over = (s, n) => { const e = document.querySelector(s); if (e && e.getClientRects().length && e.scrollWidth > e.clientWidth + 1) P.push(n + ' přetéká do šířky'); };
  over('.ttl', 'název'); over('.hl', 'otázka'); over('#sClk', 'stopky'); over('.cta', 'výzva'); over('#rRec', 'Do rekordu');
  const bd = document.querySelector('.board'); if (bd.scrollHeight > bd.clientHeight + 1) P.push('Top 5 přetéká');
  for (const li of document.querySelectorAll('#sTop .tm')) if (li.getBoundingClientRect().right > bd.getBoundingClientRect().right) P.push('čas mimo tabulku');
  return P;
}
(async () => {
  const b = await chromium.launch(); const c = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const ops = await c.newPage(), scr = await c.newPage();
  await ops.goto(U); await ops.evaluate(() => localStorage.clear()); await ops.reload(); await scr.goto(U + '#obrazovka');
  let bad = 0;
  const run = async name => { for (const [w, h] of SIZES) { await scr.setViewportSize({ width: w, height: h }); await sleep(320); const p = await scr.evaluate(check); if (p.length) { bad++; console.log('  ' + name + ' ' + w + '×' + h + ': ' + p.join('; ')); } } };
  await sleep(400); await run('prázdno');
  await ops.click('#bSet'); await ops.click('#bDemo'); await ops.click('#bSet'); await sleep(500); await run('klid');
  await ops.fill('#n1', 'Bohumila Nováková-Procházková'); await ops.fill('#n2', 'Maximilián Svatopluk Dvořáček'); await ops.click('button[type=submit]'); await sleep(300); await run('vs');
  await ops.click('#bSet'); await ops.click('[data-nm=full]'); await ops.click('#bSet'); await sleep(300); await run('vs-celá-jména');
  await ops.keyboard.press('Space'); await sleep(3600); await run('běh-celá-jména');
  await ops.click('#bSet'); await ops.click('[data-nm=short]'); await ops.click('#bSet');
  await scr.setViewportSize({ width: 1920, height: 1080 }); await sleep(2200); await scr.keyboard.press('Space'); await sleep(300); await run('stop');
  await ops.click('#bSet'); await ops.click('[data-nm=full]'); await ops.click('#bSet'); await sleep(200);
  await ops.click('#w0'); await sleep(700); await run('odhalení-celé-jméno'); if (await scr.locator('#sRv').isHidden()) { bad++; console.log('  odhalení se během kontroly skrylo'); } else console.log('  (odhalení: ' + (await scr.locator('#rvN').innerText()) + ' ' + (await scr.locator('#rvName').innerText()) + ')');
  await scr.evaluate(() => { const s = document.querySelector('#sCdN'); s.textContent = 'START!'; s.className = 'go'; document.querySelector('#sRv').hidden = true; document.querySelector('#sCd').hidden = false; });
  await run('START!'); await scr.evaluate(() => { document.querySelector('#sCd').hidden = true; });
  await ops.click('#bNext'); await sleep(300);
  await ops.fill('#n1', 'Sólo'); await ops.click('button[type=submit]'); await sleep(300); await run('vs-sólo');
  console.log(bad ? 'PROBLÉMŮ: ' + bad : 'ROZLOŽENÍ OK'); await b.close(); process.exit(bad ? 1 : 0);
})();
