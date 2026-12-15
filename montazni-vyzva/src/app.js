(function () {
'use strict';

/* =====================================================================
   Montážní výzva ZRO – offline časomíra a žebříček
   Všechna data: localStorage (klíče rotoZro.v1.*), synchronizace mezi okny:
   storage event + BroadcastChannel + polling 250 ms.
   ===================================================================== */

var P = 'rotoZro.v1.';
var KEYS = ['players', 'rounds', 'results', 'state', 'draft', 'settings', 'hb', 'logo'];
var GO_DELAY = 3000;      // odpočet 3-2-1
var IGNORE_AFTER = 2000;  // stisk do 2 s po startu se ignoruje
var REVEAL_MS = 8000;

var $ = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
var pad = function (n) { return (n < 10 ? '0' : '') + n; };
var uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };
var nowE = function () { return performance.timeOrigin + performance.now(); };

/* ---------------------------------------------------------------- úložiště */
var raw = {}, val = {}, storageOK = true, bc = null;

function emptyPlayer() { return { name: '', contact: '', consent: false, pid: null }; }
function emptyDraft() { return { p1: emptyPlayer(), p2: emptyPlayer() }; }
function dflt(k) {
  switch (k) {
    case 'players': case 'rounds': case 'results': return [];
    case 'state': return { phase: 'idle' };
    case 'draft': return emptyDraft();
    case 'settings': return { key: null, nameMode: 'short' };
    case 'hb': return 0;
    default: return null;
  }
}
function parse(k, r) {
  if (r == null) return dflt(k);
  try { var v = JSON.parse(r); return v == null ? dflt(k) : v; } catch (e) { return dflt(k); }
}
function safeGet(k) { try { return localStorage.getItem(P + k); } catch (e) { storageOK = false; return null; } }
try { localStorage.setItem(P + '_t', '1'); localStorage.removeItem(P + '_t'); } catch (e) { storageOK = false; }
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}

KEYS.forEach(function (k) { raw[k] = storageOK ? safeGet(k) : null; val[k] = parse(k, raw[k]); });

try { bc = new BroadcastChannel('rotoZro.v1'); } catch (e) { bc = null; }

function get(k) { return val[k]; }
function set(k, v) {
  val[k] = v;
  var r = JSON.stringify(v);
  raw[k] = r;
  if (storageOK) {
    try { localStorage.setItem(P + k, r); } catch (e) { storageOK = false; showWarn(); }
  }
  try { if (bc) bc.postMessage({ k: k, r: r }); } catch (e) {}
}
function pull() {
  var ch = [];
  if (!storageOK) return ch;
  KEYS.forEach(function (k) {
    var r = safeGet(k);
    if (r !== raw[k]) { raw[k] = r; val[k] = parse(k, r); ch.push(k); }
  });
  return ch;
}
function showWarn() {
  var w = $('#warn');
  if (!storageOK) {
    w.hidden = false;
    w.textContent = 'Úložiště prohlížeče není dostupné. Aplikace běží jen v paměti a po zavření okna se data ztratí. Průběžně používej Záloha dat a Export do Excelu.';
  } else { w.hidden = true; }
}
if (bc) {
  bc.onmessage = function (m) {
    var d = m.data || {};
    if (d.hello) { if (!storageOK) KEYS.forEach(function (k) { if (raw[k] != null) bc.postMessage({ k: k, r: raw[k] }); }); return; }
    if (storageOK) { changed(pull()); return; }
    if (d.k && raw[d.k] !== d.r) { raw[d.k] = d.r; val[d.k] = parse(d.k, d.r); changed([d.k]); }
  };
  if (!storageOK) { try { bc.postMessage({ hello: 1 }); } catch (e) {} }
}

/* ------------------------------------------------------------- odvozené */
function sortedResults(list) {
  return (list || get('results')).slice().sort(function (a, b) { return a.ms - b.ms || a.at - b.at || (a.id < b.id ? -1 : 1); });
}
function pById(id) { return get('players').filter(function (p) { return p.id === id; })[0] || null; }
function rankOf(id) {
  var s = sortedResults();
  for (var i = 0; i < s.length; i++) if (s[i].id === id) return i + 1;
  return 0;
}
function fmt(ms) {
  if (ms == null || isNaN(ms)) return '--:--.--';
  var cs = Math.max(0, Math.floor(ms / 10));
  return pad(Math.floor(cs / 6000)) + ':' + pad(Math.floor(cs / 100) % 60) + '.' + pad(cs % 100);
}
function shortName(n) {
  var w = String(n || '').trim().split(/\s+/).filter(Boolean);
  if (w.length < 2) return w[0] || '';
  return w[0] + ' ' + Array.from(w[w.length - 1])[0].toUpperCase() + '.';
}
function scrName(n) { return get('settings').nameMode === 'full' ? String(n || '').trim() : shortName(n); }
function dayKey(t) { var d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function fmtDay(k) { var a = k.split('-'); return (+a[2]) + '. ' + (+a[1]) + '. ' + a[0]; }
function fmtWhen(t) { var d = new Date(t); return d.getDate() + '. ' + (d.getMonth() + 1) + '. ' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function normContact(c) { return String(c || '').toLowerCase().replace(/[\s\-()]/g, ''); }
function placeWord(n) { return n + '. místo'; }

/* ------------------------------------------------------------ logika kola */
function validateDraft(d) {
  var n1 = d.p1.name.trim(), n2 = d.p2.name.trim();
  if (!n1) return 'Vyplň jméno hráče 1.';
  if (!n2 && d.p2.contact.trim()) return 'Hráč 2 má vyplněný kontakt, ale ne jméno. Doplň jméno, nebo údaje hráče 2 smaž (sólo).';
  return '';
}
function upsertPlayer(d, players, now, exclude) {
  var nc = normContact(d.contact), nl = d.name.trim().toLowerCase();
  // id z rozepsaného formuláře (zrušené kolo) se použije jen když jde pořád o stejného člověka
  var p = d.pid ? players.filter(function (x) { return x.id === d.pid && x.id !== exclude && ((nc && normContact(x.contact) === nc) || x.name.trim().toLowerCase() === nl); })[0] : null;
  if (!p && nc) p = players.filter(function (x) { return !x.demo && x.id !== exclude && normContact(x.contact) === nc; })[0];
  if (p) {
    p.name = d.name.trim(); p.contact = d.contact.trim(); p.consent = !!d.consent;
  } else {
    p = { id: uid(), name: d.name.trim(), contact: d.contact.trim(), consent: !!d.consent, created: Math.round(now) };
    players.push(p);
  }
  d.pid = p.id;
  return p;
}
function actPrepare() {
  pull();
  var d = get('draft');
  var e = validateDraft(d);
  if (e) return e;
  set('state', { phase: 'ready' });
  changed(['state']);
  return '';
}
function actStart(t) {
  pull();
  var s = get('state');
  if (s.phase !== 'ready') return false;
  var d = get('draft'), players = get('players'), rounds = get('rounds');
  var p1 = upsertPlayer(d.p1, players, t, null);
  var p2 = d.p2.name.trim() ? upsertPlayer(d.p2, players, t, p1.id) : null;
  if (!p2) d.p2 = emptyPlayer();
  var rid = uid();
  rounds.push({ id: rid, ids: p2 ? [p1.id, p2.id] : [p1.id], at: Math.round(t) });
  set('players', players); set('draft', d); set('rounds', rounds);
  set('state', { phase: 'started', roundId: rid, p: p2 ? [p1.id, p2.id] : [p1.id], pressAt: t, startAt: t + GO_DELAY, stopAt: null, resultId: null, reveal: null });
  changed(['players', 'draft', 'rounds', 'state']);
  return true;
}
function actStop(t) {
  var s = get('state');
  if (s.phase !== 'started' || t < s.startAt + IGNORE_AFTER) return false;
  s.stopAt = t; s.phase = 'stopped';
  set('state', s);
  if (s.p.length === 1) { assignWinner(s.p[0]); return true; }   // sólo: vítěz je jasný
  changed(['state']);
  return true;
}
function assignWinner(pid) {
  pull();
  var s = get('state');
  if (s.phase !== 'stopped' && s.phase !== 'done') return;
  var results = get('results'), r = results.filter(function (x) { return x.id === s.resultId; })[0];
  var opp = s.p.filter(function (x) { return x !== pid; })[0] || null;
  if (r) { r.pid = pid; r.oppId = opp; }
  else {
    r = { id: uid(), roundId: s.roundId, pid: pid, oppId: opp, ms: Math.round(s.stopAt - s.startAt), at: Math.round(s.stopAt) };
    results.push(r);
  }
  s.resultId = r.id; s.phase = 'done';
  var n = nowE();
  s.reveal = { resultId: r.id, place: rankOf(r.id), at: n, until: n + REVEAL_MS };
  set('results', results); set('state', s);
  changed(['results', 'state']);
}
function removeResult(id) {
  if (!id) return;
  set('results', get('results').filter(function (x) { return x.id !== id; }));
}
function actMistake() {
  pull();
  var s = get('state');
  if (s.phase !== 'stopped' && s.phase !== 'done') return;
  if (s.resultId) removeResult(s.resultId);
  s.phase = 'started'; s.stopAt = null; s.resultId = null; s.reveal = null;
  set('state', s); changed(['state', 'results']);
}
function actCancel() {
  pull();
  var s = get('state');
  if (s.resultId) removeResult(s.resultId);
  if (s.roundId) set('rounds', get('rounds').filter(function (r) { return r.id !== s.roundId; }));
  set('state', { phase: 'idle' });   // draft (včetně pid) zůstává → žádné duplicity
  changed(['state', 'results', 'rounds']);
}
function actEdit() { pull(); set('state', { phase: 'idle' }); changed(['state']); }
function actNext() {
  pull();
  set('draft', emptyDraft()); set('state', { phase: 'idle' });
  changed(['draft', 'state']);
}

/* stisk tlačítka – vrací text pro obsluhu */
function handlePress(t) {
  pull();
  var s = get('state');
  if (s.phase === 'ready') { actStart(t); return 'Start'; }
  if (s.phase === 'started') {
    if (t < s.startAt) return 'ignorován (odpočet)';
    if (t < s.startAt + IGNORE_AFTER) return 'ignorován (do 2 s po startu)';
    actStop(t); return 'Stop';
  }
  return 'ignorován (' + (s.phase === 'idle' ? 'kolo není připravené' : 'čas už stojí') + ')';
}

/* --------------------------------------------------------------- klávesy */
var learning = false;
function keyLabel(e) {
  var c = e.code || e.key;
  if (c === 'Space') return 'Mezerník';
  if (/^Key[A-Z]$/.test(c)) return c.slice(3);
  if (/^Digit\d$/.test(c)) return c.slice(5);
  if (/^Numpad/.test(c)) return 'Num ' + c.slice(6);
  return c;
}
function inTextField(el) {
  if (!el) return false;
  var tag = el.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') { var ty = (el.type || 'text').toLowerCase(); return ['checkbox', 'radio', 'button', 'file', 'submit', 'range', 'color'].indexOf(ty) < 0; }
  return !!el.isContentEditable;
}
function pressTime(e) {
  var n = nowE(), t = performance.timeOrigin + e.timeStamp;
  return (isFinite(t) && Math.abs(t - n) < 2000) ? t : n;
}
function onKey(e) {
  var up = e.type === 'keyup';
  if (learning) {
    e.preventDefault(); e.stopPropagation();
    if (up) return;
    if (e.key === 'Escape') { learning = false; renderSettings(); return; }
    if (['Shift', 'Control', 'Alt', 'Meta'].indexOf(e.key) >= 0) return;
    var st = get('settings'); st.key = { code: e.code, key: e.key, label: keyLabel(e) };
    set('settings', st); learning = false; renderSettings();
    return;
  }
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  var cfg = get('settings').key;
  var match = e.code === 'Space' || (cfg && e.code === cfg.code);
  if (!match) return;
  if (inTextField(document.activeElement) && (e.code === 'Space' || e.key.length === 1)) return;  // píše se jméno
  e.preventDefault(); e.stopPropagation();
  if (up || e.repeat) return;
  var res = handlePress(pressTime(e));
  lastPressTxt = keyLabel(e) + ' · ' + res;
  var lp = $('#lastPress'); if (lp) lp.textContent = 'Poslední stisk: ' + lastPressTxt;
}
var lastPressTxt = '–';
window.addEventListener('keydown', onKey, true);
window.addEventListener('keyup', onKey, true);
document.addEventListener('click', function (e) { if (e.detail > 0) { var b = e.target.closest && e.target.closest('button'); if (b) b.blur(); } });

/* ------------------------------------------------------------ routování */
var view = 'obsluha';
function route() {
  var h = (location.hash || '').replace('#', '');
  view = (h === 'obrazovka' || h === 'tabulka') ? h : 'obsluha';
  ['obsluha', 'obrazovka', 'tabulka'].forEach(function (v) { $('#v-' + v).hidden = v !== view; });
  document.documentElement.classList.toggle('v-screen', view === 'obrazovka');
  document.title = { obsluha: 'Montážní výzva ZRO – Obsluha', obrazovka: 'Montážní výzva ZRO – Obrazovka', tabulka: 'Montážní výzva ZRO – Tabulka' }[view];
  if (view === 'obrazovka') { beat(); lastMode = null; lastReveal = null; }
  changed(KEYS);
}
window.addEventListener('hashchange', route);

var hbTimer = 0;
function beat() { if (view === 'obrazovka') set('hb', Date.now()); }
setInterval(beat, 1000);

function changed(keys) {
  if (!keys || !keys.length) return;
  showWarn();
  var only = keys.length === 1 && keys[0] === 'hb';
  if (view === 'obsluha') { renderOpsIndicator(); if (!only) renderOps(keys); }
  else if (view === 'obrazovka') { if (!only) renderScreen(true); }
  else if (view === 'tabulka') { if (!only) renderTable(); }
}
setInterval(function () { changed(pull()); if (view === 'obsluha') renderOpsIndicator(); }, 250);
window.addEventListener('storage', function (e) { if (e.key == null || e.key.indexOf(P) === 0) changed(pull()); });

/* ===================================================================== OBSLUHA */
var changing = false, fillDone = false;

function renderOpsIndicator() {
  var on = Date.now() - (get('hb') || 0) < 3000;
  var el = $('#scrInd'); el.classList.toggle('on', on);
  $('#scrTxt').textContent = on ? 'Obrazovka běží' : 'Obrazovka neběží';
}
function readSlot(card) {
  return { name: $('.f-name', card).value, contact: $('.f-contact', card).value, consent: $('.f-consent', card).checked };
}
function saveDraft() {
  var d = get('draft');
  var c = $$('#pForm .card');
  [1, 2].forEach(function (i) {
    var v = readSlot(c[i - 1]), cur = d['p' + i];
    d['p' + i] = { name: v.name, contact: v.contact, consent: v.consent, pid: cur.pid };
  });
  set('draft', d);
}
function fillForm(force) {
  var d = get('draft'), c = $$('#pForm .card');
  [1, 2].forEach(function (i) {
    var card = c[i - 1], s = d['p' + i];
    var nm = $('.f-name', card), ct = $('.f-contact', card), cs = $('.f-consent', card);
    if (force || document.activeElement !== nm) nm.value = s.name;
    if (force || document.activeElement !== ct) ct.value = s.contact;
    cs.checked = !!s.consent;
  });
}
function clockInfo(s, t) {
  if (s.phase === 'started') {
    var dt = t - s.startAt;
    if (dt < 0) return { cd: Math.ceil(-dt / 1000), text: String(Math.ceil(-dt / 1000)) };
    return { cd: 0, text: fmt(dt), ms: dt };
  }
  if (s.phase === 'stopped' || s.phase === 'done') return { cd: 0, text: fmt(s.stopAt - s.startAt), ms: s.stopAt - s.startAt };
  return { cd: 0, text: '00:00.00' };
}
function nameOf(id) { var p = pById(id); return p ? p.name : '?'; }

function renderOps() {
  var s = get('state'), ph = s.phase;
  $('#cnt').textContent = get('results').length;
  $('#pForm').hidden = ph === 'idle' ? false : true;
  $('#pRound').hidden = ph === 'idle';
  if (ph === 'idle') { fillForm(!fillDone); fillDone = true; changing = false; }
  else fillDone = false;
  if (ph !== 'done') changing = false;

  var d = get('draft');
  if (ph === 'ready') {
    var n2 = d.p2.name.trim();
    $('#rVs').innerHTML = '<b>' + esc(d.p1.name.trim()) + '</b>' + (n2 ? ' vs <b>' + esc(n2) + '</b>' : ' · sólo proti času');
  } else if (ph !== 'idle') {
    var ids = s.p || [];
    $('#rVs').innerHTML = ids.length > 1 ? '<b>' + esc(nameOf(ids[0])) + '</b> vs <b>' + esc(nameOf(ids[1])) + '</b>' : '<b>' + esc(nameOf(ids[0])) + '</b> · sólo proti času';
  }
  var show = {
    btnStart: ph === 'ready', btnStop: ph === 'started',
    btnChange: ph === 'done' && (s.p || []).length > 1 && !changing,
    btnMistake: ph === 'stopped' || ph === 'done',
    btnEdit: ph === 'ready', btnNext: ph === 'done',
    btnCancel: ph !== 'idle'
  };
  Object.keys(show).forEach(function (id) { $('#' + id).hidden = !show[id]; });
  var wantWin = (ph === 'stopped') || (ph === 'done' && changing);
  $('#rWin').hidden = !wantWin;
  if (wantWin) {
    var res = get('results').filter(function (r) { return r.id === s.resultId; })[0];
    [0, 1].forEach(function (i) {
      var b = $('#w' + (i + 1)), id = s.p[i];
      b.dataset.pid = id;
      b.innerHTML = esc(nameOf(id)) + '<small>' + (res && res.pid === id ? 'Zapsaný vítěz' : 'Klikni, pokud vyhrál(a)') + '</small>';
      b.classList.toggle('on', !!(res && res.pid === id));
    });
  }
  tickOps();
  renderSettings();
}
function tickOps() {
  if (view !== 'obsluha') return;
  var s = get('state'), ph = s.phase;
  if (ph === 'idle') return;
  var t = nowE(), ci = clockInfo(s, t);
  var ck = $('#rClock');
  if (ck.textContent !== ci.text) ck.textContent = ci.text;
  ck.classList.toggle('cd', ci.cd > 0);
  var msg = '';
  if (ph === 'ready') msg = 'Hráči jsou připraveni. Stiskni USB tlačítko (nebo Start) a začne odpočet 3, 2, 1.';
  else if (ph === 'started') {
    if (ci.cd > 0) msg = 'Odpočet… stisky se teď ignorují.';
    else if (t < s.startAt + IGNORE_AFTER) msg = 'Čas běží. Stop se aktivuje 2 s po startu.';
    else msg = 'Čas běží. První, kdo je hotový, mačká tlačítko (Stop).';
  } else if (ph === 'stopped') msg = '<b>Čas zastaven.</b> Vyber vítěze:';
  else if (ph === 'done') {
    var r = get('results').filter(function (x) { return x.id === s.resultId; })[0];
    if (r) msg = 'Zapsáno: <b>' + esc(nameOf(r.pid)) + '</b> · ' + fmt(r.ms) + ' · ' + placeWord(rankOf(r.id)) + (r.oppId ? ' (soupeř: ' + esc(nameOf(r.oppId)) + ')' : ' (sólo)');
  }
  var m = $('#rMsg'); if (m.dataset.h !== msg) { m.dataset.h = msg; m.innerHTML = msg; }
}
function renderSettings() {
  var st = get('settings');
  $('#keyLbl').textContent = st.key ? st.key.label + ' (a mezerník)' : 'Mezerník';
  var h = $('#learnHint');
  h.textContent = learning ? 'Stiskni nové USB tlačítko… (Esc zruší)' : 'Mezerník funguje vždy jako záloha. Stisk se zachytává všude mimo zadávání jmen.';
  h.classList.toggle('live', learning);
  $('#btnLearn').textContent = learning ? 'Čekám na stisk…' : 'Nastavit USB tlačítko';
  $$('input[name=nm]').forEach(function (r) { r.checked = r.value === st.nameMode; });
  $('#lastPress').textContent = 'Poslední stisk: ' + lastPressTxt;
  var embedded = !!$('#v-obsluha .logo[data-embedded]');
  $('#logoSet').hidden = embedded;
  $('#logoDel').hidden = !get('logo');
}

/* Zrušit / potvrzení druhým klikem u statických tlačítek */
function twoClick(btn, needConfirm, fn) {
  var timer = 0, label = btn.textContent;
  function disarm() { clearTimeout(timer); btn.classList.remove('armed'); btn.textContent = label; btn.dataset.armed = ''; }
  btn.addEventListener('click', function () {
    if (!needConfirm()) { fn(); return; }
    if (btn.dataset.armed) { disarm(); fn(); return; }
    btn.dataset.armed = '1'; btn.classList.add('armed'); btn.textContent = 'Opravdu? Klikni znovu';
    timer = setTimeout(disarm, 4000);
  });
}

function initOps() {
  $$('#pForm input').forEach(function (i) { i.addEventListener('input', saveDraft); i.addEventListener('change', saveDraft); });
  $('#btnPrep').addEventListener('click', function () {
    saveDraft();
    var e = actPrepare(), box = $('#formErr');
    box.hidden = !e; box.textContent = e;
  });
  $('#btnStart').addEventListener('click', function () { actStart(nowE()); });
  $('#btnStop').addEventListener('click', function () {
    var s = get('state'), t = nowE();
    if (s.phase === 'started' && t < s.startAt + IGNORE_AFTER) return;
    actStop(t);
  });
  $('#btnEdit').addEventListener('click', actEdit);
  $('#btnMistake').addEventListener('click', actMistake);
  $('#btnChange').addEventListener('click', function () { changing = true; renderOps(); });
  $('#btnNext').addEventListener('click', actNext);
  twoClick($('#btnCancel'), function () { return get('state').phase !== 'ready'; }, actCancel);
  ['w1', 'w2'].forEach(function (id) {
    $('#' + id).addEventListener('click', function () {
      var pid = this.dataset.pid, s = get('state');
      var cur = get('results').filter(function (r) { return r.id === s.resultId; })[0];
      if (cur && cur.pid === pid) { changing = false; renderOps(); return; }
      changing = false; assignWinner(pid);
    });
  });
  $('#btnLearn').addEventListener('click', function () { learning = !learning; renderSettings(); });
  $$('input[name=nm]').forEach(function (r) { r.addEventListener('change', function () { var st = get('settings'); st.nameMode = r.value; set('settings', st); }); });
  $('#btnOpenScr').addEventListener('click', function () {
    var url = location.href.split('#')[0] + '#obrazovka';
    var w = null; try { w = window.open(url, 'rotoObrazovka'); } catch (e) {}
    if (!w) { var b = $('#warn'); b.hidden = false; b.textContent = 'Prohlížeč okno nepovolil. Povol vyskakovací okna, nebo otevři stejný soubor ručně s koncem #obrazovka.'; setTimeout(showWarn, 6000); }
  });
  $('#logoFile').addEventListener('change', function () {
    var f = this.files && this.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () { set('logo', rd.result); applyLogo(); renderSettings(); };
    rd.readAsDataURL(f);
  });
  $('#logoDel').addEventListener('click', function () { set('logo', null); applyLogo(); renderSettings(); });
}
function applyLogo() {
  var lg = get('logo');
  $$('.logo-slot').forEach(function (sl) {
    if (sl.querySelector('.logo[data-embedded]')) return;
    sl.innerHTML = lg ? '<img class="logo" alt="Roto" src="' + esc(lg) + '">' : '<span class="logo-ph">Zde patří logo Roto</span>';
  });
}

/* ===================================================================== OBRAZOVKA */
var lastMode = null, lastReveal = null;

function screenMode(t) {
  var s = get('state');
  if (s.phase === 'ready') return 'ready';
  if (s.phase === 'started') return 'run';
  if (s.phase === 'stopped') return 'stop';
  if (s.phase === 'done' && s.reveal && t < s.reveal.until) return 'reveal';
  return 'idle';
}
function namesLine() {
  var s = get('state'), d = get('draft'), a, b;
  if (s.phase === 'ready') { a = d.p1.name.trim(); b = d.p2.name.trim(); }
  else { var ids = s.p || []; a = ids[0] ? nameOf(ids[0]) : ''; b = ids[1] ? nameOf(ids[1]) : ''; }
  return b ? esc(scrName(a)) + ' vs ' + esc(scrName(b)) : esc(scrName(a)) + ' · sólo';
}
function recordText() {
  var s = sortedResults();
  if (!s.length) return null;
  var p = pById(s[0].pid);
  return { name: p ? scrName(p.name) : '?', ms: s[0].ms };
}
function renderTop(hlId) {
  var s = sortedResults().slice(0, 5), html = '';
  for (var i = 0; i < 5; i++) {
    var r = s[i];
    if (r) {
      var p = pById(r.pid);
      html += '<li class="' + (r.id === hlId ? 'hl' : '') + '"><span class="n n' + (i + 1) + '">' + (i + 1) + '</span><span class="nm">' + esc(p ? scrName(p.name) : '?') + '</span><span class="tm">' + fmt(r.ms) + '</span></li>';
    } else html += '<li class="empty"><span class="n">' + (i + 1) + '</span><span class="nm">– – –</span><span class="tm">--:--.--</span></li>';
  }
  $('#sTop').innerHTML = html;
}
function renderLast() {
  var all = get('results');
  if (!all.length) { $('#lastName').textContent = '– – –'; $('#lastPlace').textContent = ''; $('#lastTime').textContent = '--:--.--'; return; }
  var last = all.slice().sort(function (a, b) { return b.at - a.at; })[0], p = pById(last.pid);
  $('#lastName').textContent = p ? scrName(p.name) : '?';
  $('#lastPlace').textContent = placeWord(rankOf(last.id));
  $('#lastTime').textContent = fmt(last.ms);
}
function renderScreen(force) {
  var t = nowE(), s = get('state'), mode = screenMode(t);
  var main = $('#sMain');
  var rv = s.reveal, hl = mode === 'reveal' && rv ? rv.resultId : null;
  if (force || mode !== lastMode) {
    main.dataset.mode = mode;
    var rec = recordText();
    $('#idRecName').textContent = rec ? rec.name : '– – –';
    $('#idRecTime').textContent = rec ? fmt(rec.ms) : '--:--.--';
    $('#rdVs').innerHTML = namesLine();
    $('#ckVs').innerHTML = namesLine();
    $('#ckRec').innerHTML = rec ? 'Rekord <b>' + fmt(rec.ms) + '</b> · ' + esc(rec.name) : 'Zatím žádný rekord';
    renderTop(hl); renderLast();
    if (mode === 'reveal') fillReveal(rv);
    lastMode = mode;
  } else if (mode === 'reveal') renderTop(hl);
  if (mode === 'reveal' && rv) {
    var key = rv.resultId + ':' + rv.at;
    if (key !== lastReveal) { lastReveal = key; fillReveal(rv); if (rankOf(rv.resultId) === 1 && t - rv.at < 3000) fireConfetti(); }
  }
}
function fillReveal(rv) {
  if (!rv) return;
  var r = get('results').filter(function (x) { return x.id === rv.resultId; })[0];
  if (!r) return;
  var place = rankOf(r.id), p = pById(r.pid), box = $('#rv');
  box.className = 'm m-reveal ' + (place <= 3 ? 'p' + place : 'pn');
  $('#rvTop').textContent = place === 1 ? 'Nový rekord!' : '';
  $('#rvN').textContent = place + '.';
  $('#rvName').textContent = p ? scrName(p.name) : '?';
  $('#rvTime').textContent = fmt(r.ms);
}
function tickScreen() {
  if (view !== 'obrazovka') return;
  var t = nowE(), s = get('state');
  var mode = screenMode(t);
  if (mode !== lastMode) renderScreen(false);
  var cd = $('#sCd');
  if (s.phase === 'started' && t < s.startAt + 900) {
    var dt = s.startAt - t, txt = dt > 0 ? String(Math.ceil(dt / 1000)) : 'START!';
    if (cd.hidden) cd.hidden = false;
    cd.classList.toggle('go', dt <= 0);
    var b = $('#sCdTxt');
    if (b.textContent !== txt) { var nb = b.cloneNode(false); nb.textContent = txt; b.parentNode.replaceChild(nb, b); nb.id = 'sCdTxt'; }
  } else if (!cd.hidden) cd.hidden = true;
  if (mode === 'run' || mode === 'stop') {
    var txt2 = (s.phase === 'started') ? (t < s.startAt ? '00:00.00' : fmt(t - s.startAt)) : fmt(s.stopAt - s.startAt);
    var c = $('#sClock'); if (c.textContent !== txt2) c.textContent = txt2;
  }
}

/* --- konfety (pixelové čtverečky, canvas) --- */
var cf = { parts: [], raf: 0, timers: [] };
var CF_COLORS = ['#FFC83D', '#FFC83D', '#FE0009', '#FE0009', '#FFFFFF'];
function fireConfetti() {
  var cv = $('#confetti');
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
  document.body.dataset.confetti = String((+document.body.dataset.confetti || 0) + 1);
  cf.timers.forEach(clearTimeout); cf.timers = [];
  [0, 300, 700, 1200, 1800, 2600].forEach(function (d) { cf.timers.push(setTimeout(function () { burst(cv, dpr); }, d)); });
  burst(cv, dpr);
  if (!cf.raf) cf.raf = requestAnimationFrame(stepConfetti);
}
function burst(cv, dpr) {
  var w = cv.width, h = cv.height, u = Math.max(w, h) / 1920;
  for (var side = 0; side < 2; side++) {
    var dir = side ? -1 : 1, x0 = side ? w : 0;
    for (var i = 0; i < 55; i++) {
      var sp = (14 + Math.random() * 22) * u * (dpr > 1 ? 1 : 1);
      var ang = (35 + Math.random() * 40) * Math.PI / 180;
      cf.parts.push({
        x: x0, y: h * (0.5 + Math.random() * 0.4),
        vx: dir * Math.cos(ang) * sp, vy: -Math.sin(ang) * sp * 1.1,
        s: Math.max(4, Math.round((6 + Math.random() * 10) * u / 4) * 4),
        c: CF_COLORS[Math.floor(Math.random() * CF_COLORS.length)], g: 0.55 * u
      });
    }
  }
}
function stepConfetti() {
  var cv = $('#confetti'), ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.imageSmoothingEnabled = false;
  cf.parts = cf.parts.filter(function (p) {
    p.vy += p.g; p.vx *= 0.992; p.vy *= 0.994; p.x += p.vx; p.y += p.vy;
    if (p.y > cv.height + 40) return false;
    ctx.fillStyle = p.c; ctx.fillRect(Math.round(p.x / 4) * 4, Math.round(p.y / 4) * 4, p.s, p.s);
    return true;
  });
  document.body.dataset.confettiParts = String(cf.parts.length);
  if (cf.parts.length || cf.timers.length) cf.raf = requestAnimationFrame(stepConfetti);
  else { cf.raf = 0; ctx.clearRect(0, 0, cv.width, cv.height); }
}
function initScreen() {
  var ctrl = $('#sCtrl'), tmo = 0, root = $('#v-obrazovka');
  root.classList.add('nocursor');
  document.addEventListener('mousemove', function () {
    if (view !== 'obrazovka') return;
    ctrl.classList.add('show'); root.classList.remove('nocursor');
    clearTimeout(tmo); tmo = setTimeout(function () { ctrl.classList.remove('show'); root.classList.add('nocursor'); }, 2500);
  });
  $('#btnFull').addEventListener('click', function () {
    try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch (e) {}
  });
  setInterval(function () { cf.timers = cf.timers.filter(function () { return true; }); }, 5000);
}

/* ===================================================================== TABULKA */
var tab = 'zebricek', dayFilter = 'all', armedId = null, armTmr = 0, pending = null;

function msgBar(text, bad) {
  var b = $('#tbMsg'); b.hidden = !text; b.textContent = text || ''; b.classList.toggle('bad', !!bad);
}
function stats() {
  var results = get('results'), rounds = get('rounds'), players = get('players');
  return players.map(function (p) {
    var my = rounds.filter(function (r) { return r.ids.indexOf(p.id) >= 0; }).sort(function (a, b) { return b.at - a.at; });
    var wins = results.filter(function (r) { return r.pid === p.id; });
    var best = wins.length ? Math.min.apply(null, wins.map(function (r) { return r.ms; })) : null;
    var out = '–';
    if (my.length) {
      var rr = results.filter(function (r) { return r.roundId === my[0].id; })[0];
      out = !rr ? 'bez výsledku' : rr.pid === p.id ? (my[0].ids.length > 1 ? 'Vítěz' : 'Sólo') : 'Prohrál(a)';
    }
    return { p: p, rounds: my, wins: wins, best: best, out: out };
  });
}
function renderTable() {
  $('#cnt').textContent = get('results').length;
  var results = sortedResults(), players = get('players');
  $$('.tab').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
  var demo = results.some(function (r) { return r.demo; }) || players.some(function (p) { return p.demo; });
  $('#demoBan').hidden = !demo;
  // dny
  var days = []; results.forEach(function (r) { var k = dayKey(r.at); if (days.indexOf(k) < 0) days.push(k); });
  days.sort().reverse();
  if (dayFilter !== 'all' && days.indexOf(dayFilter) < 0) dayFilter = 'all';
  $('#dayWrap').hidden = days.length < 2;
  var sel = $('#daySel');
  sel.innerHTML = '<option value="all">Všechny dny</option>' + days.map(function (k) { return '<option value="' + k + '">' + fmtDay(k) + '</option>'; }).join('');
  sel.value = dayFilter;
  var inDay = function (t) { return dayFilter === 'all' || dayKey(t) === dayFilter; };

  var rankWrap = $('#tblRank').parentNode, plWrap = $('#tblPlayers').parentNode;
  rankWrap.hidden = tab !== 'zebricek'; plWrap.hidden = tab !== 'soutezici';

  var list = results.filter(function (r) { return inDay(r.at); });
  var h = '<thead><tr><th>#</th><th>Jméno</th><th>Kontakt</th><th>Souhlas</th><th class="num">Čas</th><th>Soupeř</th><th>Kdy</th><th></th></tr></thead><tbody>';
  if (!list.length) h += '<tr><td class="empty" colspan="8">Zatím žádné časy.</td></tr>';
  list.forEach(function (r, i) {
    var p = pById(r.pid) || { name: '?', contact: '', consent: false }, o = r.oppId ? pById(r.oppId) : null;
    var armed = armedId === r.id;
    h += '<tr class="' + (i < 3 ? 'r' + (i + 1) : '') + '"><td class="rk">' + (i + 1) + '</td><td>' + esc(p.name) + (r.demo ? '<span class="tag">ukázka</span>' : '') + '</td><td>' + esc(p.contact || '–') + '</td><td>' + (p.consent ? 'Ano' : 'Ne') + '</td><td class="t num">' + fmt(r.ms) + '</td><td>' + (o ? esc(o.name) : 'sólo') + '</td><td>' + fmtWhen(r.at) + '</td><td><button class="btn danger' + (armed ? ' armed' : '') + '" data-del="' + r.id + '" type="button">' + (armed ? 'Opravdu smazat?' : 'Smazat') + '</button></td></tr>';
  });
  $('#tblRank').innerHTML = h + '</tbody>';

  var st = stats().filter(function (x) { return dayFilter === 'all' || x.rounds.some(function (r) { return inDay(r.at); }) || (!x.rounds.length && inDay(x.p.created)); });
  st.sort(function (a, b) { return (a.best == null) - (b.best == null) || a.best - b.best || a.p.name.localeCompare(b.p.name, 'cs'); });
  var h2 = '<thead><tr><th>Jméno</th><th>Kontakt</th><th>Souhlas</th><th class="num">Kol</th><th class="num">Výhry</th><th class="num">Nejlepší čas</th><th>Poslední kolo</th></tr></thead><tbody>';
  if (!st.length) h2 += '<tr><td class="empty" colspan="7">Zatím žádní soutěžící.</td></tr>';
  st.forEach(function (x) {
    h2 += '<tr><td>' + esc(x.p.name) + (x.p.demo ? '<span class="tag">ukázka</span>' : '') + '</td><td>' + esc(x.p.contact || '–') + '</td><td>' + (x.p.consent ? 'Ano' : 'Ne') + '</td><td class="num">' + x.rounds.length + '</td><td class="num">' + x.wins.length + '</td><td class="t num">' + (x.best == null ? '–' : fmt(x.best)) + '</td><td>' + x.out + '</td></tr>';
  });
  $('#tblPlayers').innerHTML = h2 + '</tbody>';
}
function askConfirm(text, fn) {
  pending = fn; $('#tbConfirmTxt').textContent = text; $('#tbConfirm').hidden = false;
  $('#tbConfirm').scrollIntoView({ block: 'nearest' });
}
function closeConfirm() { pending = null; $('#tbConfirm').hidden = true; }

function download(name, blob) {
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function stamp() { return dayKey(Date.now()); }

function makeDemo() {
  var names = ['Jan Novák', 'Petr Král', 'Eva Svobodová', 'Martin Dvořák', 'Lucie Černá', 'Tomáš Procházka', 'Jana Veselá', 'Ondřej Horák', 'Karolína Marková', 'David Pospíšil', 'Barbora Němcová', 'Filip Kučera', 'Zuzana Beneš', 'Michal Fiala', 'Tereza Sedláčková', 'Adam Kolář'];
  var players = get('players'), rounds = get('rounds'), results = get('results');
  // nejdřív smaž starou ukázku
  players = players.filter(function (p) { return !p.demo; }); rounds = rounds.filter(function (r) { return !r.demo; }); results = results.filter(function (r) { return !r.demo; });
  var seed = 7, rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  var now = Date.now(), y = new Date(now); y.setDate(y.getDate() - 1); y.setHours(10, 0, 0, 0);
  var k = 0;
  for (var i = 0; i < 12; i++) {
    var solo = i % 4 === 3;
    var a = { id: uid(), name: names[(k++) % names.length], contact: 'demo' + (i * 2 + 1) + '@example.com', consent: i % 5 !== 0, created: 0, demo: true };
    var b = solo ? null : { id: uid(), name: names[(k++) % names.length], contact: '+420 000 000 0' + pad(i * 2 + 2), consent: i % 3 !== 0, created: 0, demo: true };
    var at = i < 7 ? y.getTime() + i * 38 * 60000 : now - (12 - i) * 9 * 60000;
    a.created = at; if (b) b.created = at;
    players.push(a); if (b) players.push(b);
    var rid = uid();
    rounds.push({ id: rid, ids: b ? [a.id, b.id] : [a.id], at: at - 90000, demo: true });
    var win = (!b || rnd() > .5) ? a : b, lose = win === a ? b : a;
    results.push({ id: uid(), roundId: rid, pid: win.id, oppId: lose ? lose.id : null, ms: Math.round(52000 + rnd() * 96000), at: at, demo: true });
  }
  set('players', players); set('rounds', rounds); set('results', results);
}

function initTable() {
  $$('.tab').forEach(function (b) { b.addEventListener('click', function () { tab = b.dataset.tab; renderTable(); }); });
  $('#daySel').addEventListener('change', function () { dayFilter = this.value; renderTable(); });
  $('#tblRank').addEventListener('click', function (e) {
    var b = e.target.closest('[data-del]'); if (!b) return;
    var id = b.dataset.del;
    if (armedId === id) {
      clearTimeout(armTmr); armedId = null;
      var s = get('state'); if (s.resultId === id) { set('state', { phase: 'idle' }); }
      removeResult(id); msgBar('Čas byl smazán.'); renderTable();
    } else {
      armedId = id; clearTimeout(armTmr);
      armTmr = setTimeout(function () { armedId = null; renderTable(); }, 4000);
      renderTable();
    }
  });
  $('#btnBackup').addEventListener('click', function () {
    var data = { app: 'rotoZro', version: 1, exported: new Date().toISOString(), players: get('players'), rounds: get('rounds'), results: get('results') };
    download('Montazni-vyzva-ZRO-zaloha-' + stamp() + '.json', new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
    msgBar('Záloha stažena (' + data.results.length + ' časů, ' + data.players.length + ' soutěžících).');
  });
  $('#btnRestore').addEventListener('click', function () { $('#fileRestore').value = ''; $('#fileRestore').click(); });
  $('#fileRestore').addEventListener('change', function () {
    var f = this.files && this.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      var d; try { d = JSON.parse(rd.result); } catch (e) { d = null; }
      if (!d || d.app !== 'rotoZro' || !Array.isArray(d.players) || !Array.isArray(d.results) || !Array.isArray(d.rounds)) { msgBar('Tento soubor není záloha Montážní výzvy.', true); return; }
      askConfirm('Obnovit ze zálohy z ' + (d.exported ? fmtWhen(Date.parse(d.exported)) : '?') + ' (' + d.results.length + ' časů, ' + d.players.length + ' soutěžících)? Současná data budou přepsána.', function () {
        set('players', d.players); set('rounds', d.rounds); set('results', d.results);
        set('state', { phase: 'idle' }); set('draft', emptyDraft());
        msgBar('Data obnovena ze zálohy.'); renderTable();
      });
    };
    rd.readAsText(f);
  });
  $('#btnWipe').addEventListener('click', function () {
    askConfirm('Smazat všechny časy i kontakty soutěžících? Tuto akci nelze vrátit. Doporučujeme předtím udělat Zálohu dat.', function () {
      set('players', []); set('rounds', []); set('results', []); set('state', { phase: 'idle' }); set('draft', emptyDraft());
      msgBar('Všechna data byla smazána.'); renderTable();
    });
  });
  $('#btnDemo').addEventListener('click', function () { makeDemo(); msgBar('Přidána ukázková data. Jsou označená a půjdou smazat tlačítkem Smazat ukázku.'); renderTable(); });
  $('#btnDemoDel').addEventListener('click', function () {
    set('players', get('players').filter(function (p) { return !p.demo; }));
    set('rounds', get('rounds').filter(function (r) { return !r.demo; }));
    set('results', get('results').filter(function (r) { return !r.demo; }));
    msgBar('Ukázková data byla smazána.'); renderTable();
  });
  $('#cfYes').addEventListener('click', function () { var f = pending; closeConfirm(); if (f) f(); });
  $('#cfNo').addEventListener('click', closeConfirm);
  $('#btnXlsx').addEventListener('click', exportXlsx);
}

/* --------------------------------------------------------------- XLSX */
var crcT = null;
function crc32(b) {
  if (!crcT) { crcT = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; } }
  var c2 = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c2 = crcT[(c2 ^ b[i]) & 255] ^ (c2 >>> 8);
  return (c2 ^ 0xFFFFFFFF) >>> 0;
}
function zipStore(files) {
  var enc = new TextEncoder(), parts = [], cd = [], off = 0, d = new Date();
  var dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF;
  var dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
  files.forEach(function (f) {
    var nm = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
    var lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dt, true); lh.setUint16(12, dd, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nm.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), nm, data);
    var ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, dt, true); ch.setUint16(14, dd, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nm.length, true);
    ch.setUint32(42, off, true);
    cd.push(new Uint8Array(ch.buffer), nm);
    off += 30 + nm.length + data.length;
  });
  var cdSize = cd.reduce(function (s, a) { return s + a.length; }, 0);
  var end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
  return new Blob(parts.concat(cd, [new Uint8Array(end.buffer)]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
function xe(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); }
function colL(i) { return String.fromCharCode(65 + i); }
function xlsxDate(t) { var d = new Date(t); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) / 86400000 + 25569; }
function sheetXml(headers, rows, widths, types) {
  // types: 's' text, 'n' číslo, 't' čas [m]:ss.00, 'd' datum
  var sx = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
  sx += '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>';
  sx += '<cols>' + widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>';
  sx += '<row r="1" ht="22" customHeight="1">' + headers.map(function (h, i) { return '<c r="' + colL(i) + '1" s="1" t="inlineStr"><is><t>' + xe(h) + '</t></is></c>'; }).join('') + '</row>';
  rows.forEach(function (row, ri) {
    var r = ri + 2;
    sx += '<row r="' + r + '">' + row.map(function (v, i) {
      var ref = colL(i) + r, ty = types[i];
      if (v == null || v === '') return '';
      if (ty === 's') return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + xe(v) + '</t></is></c>';
      if (ty === 'n') return '<c r="' + ref + '" s="4"><v>' + v + '</v></c>';
      if (ty === 'c') return '<c r="' + ref + '" s="5" t="inlineStr"><is><t>' + xe(v) + '</t></is></c>';
      if (ty === 't') return '<c r="' + ref + '" s="2"><v>' + (Math.floor(v / 10) / 8640000) + '</v></c>';
      return '<c r="' + ref + '" s="3"><v>' + xlsxDate(v) + '</v></c>';
    }).join('') + '</row>';
  });
  sx += '</sheetData><autoFilter ref="A1:' + colL(headers.length - 1) + (rows.length + 1) + '"/></worksheet>';
  return sx;
}
function exportXlsx() {
  var results = sortedResults(get('results').filter(function (r) { return !r.demo; }));
  var pl = get('players').filter(function (p) { return !p.demo; });
  if (!results.length && !pl.length) { msgBar('Není co exportovat. Ukázková data se do Excelu neexportují.', true); return; }
  var rows1 = results.map(function (r, i) {
    var p = pById(r.pid) || { name: '?', contact: '', consent: false }, o = r.oppId ? pById(r.oppId) : null;
    return [i + 1, p.name, p.contact, p.consent ? 'Ano' : 'Ne', r.ms, o ? o.name : 'sólo', r.at];
  });
  var st = stats().filter(function (x) { return !x.p.demo; });
  st.sort(function (a, b) { return (a.best == null) - (b.best == null) || a.best - b.best || a.p.name.localeCompare(b.p.name, 'cs'); });
  var rows2 = st.map(function (x) { return [x.p.name, x.p.contact, x.p.consent ? 'Ano' : 'Ne', x.rounds.length, x.wins.length, x.best, x.out, x.p.created]; });
  var s1 = sheetXml(['Pořadí', 'Jméno', 'Kontakt', 'Souhlas', 'Čas', 'Soupeř', 'Kdy'], rows1, [9, 26, 32, 10, 12, 26, 18], ['n', 's', 's', 's', 't', 's', 'd']);
  var s2 = sheetXml(['Jméno', 'Kontakt', 'Souhlas', 'Kol', 'Výhry', 'Nejlepší čas', 'Poslední kolo', 'Zapsán'], rows2, [26, 32, 10, 8, 8, 14, 18, 18], ['s', 's', 's', 'n', 'n', 't', 's', 'd']);
  var H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  var styles = H + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="2"><numFmt numFmtId="164" formatCode="[m]:ss.00"/><numFmt numFmtId="165" formatCode="dd\\.mm\\.yyyy\\ hh:mm"/></numFmts>' +
    '<fonts count="2"><font><sz val="11"/><name val="Roboto"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Roboto"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF16171A"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right"/></xf>' +
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="left"/></xf>' +
    '<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  var wb = H + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="Žebříček" sheetId="1" r:id="rId1"/><sheet name="Soutěžící" sheetId="2" r:id="rId2"/></sheets>' +
    '<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">\'Žebříček\'!$A$1:$G$' + (rows1.length + 1) + '</definedName><definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">\'Soutěžící\'!$A$1:$H$' + (rows2.length + 1) + '</definedName></definedNames></workbook>';
  var files = [
    { name: '[Content_Types].xml', data: H + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { name: '_rels/.rels', data: H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: wb },
    { name: 'xl/_rels/workbook.xml.rels', data: H + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', data: styles },
    { name: 'xl/worksheets/sheet1.xml', data: s1 },
    { name: 'xl/worksheets/sheet2.xml', data: s2 }
  ];
  download('Montazni-vyzva-ZRO-' + stamp() + '.xlsx', zipStore(files));
  msgBar('Export hotov (' + rows1.length + ' časů, ' + rows2.length + ' soutěžících).');
}

/* ------------------------------------------------------------------ start */
function frame() { tickOps(); tickScreen(); requestAnimationFrame(frame); }
function init() {
  initOps(); initScreen(); initTable();
  applyLogo();
  showWarn();
  route();
  requestAnimationFrame(frame);
  setInterval(function () { tickOps(); tickScreen(); }, 100);   // záloha, když rAF stojí
}
init();
})();
