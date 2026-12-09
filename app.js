import { firebaseConfig, vapidKey } from './config.js';
import { CATS, catName, catOrder, categorize, parseEntry, parseSpeech, parseRecipe, norm, cap } from './logic.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot, writeBatch, increment } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }, del: k => { try { localStorage.removeItem(k); } catch (e) {} } };
const SUG = ['Mleko', 'Chleb', 'Jajka', 'Masło', 'Ser', 'Banany', 'Pomidory', 'Ziemniaki', 'Kawa', 'Papier toaletowy'];
const PANTRY = /^(sól|sol|pieprz|woda|wody)\b/i;
const CK = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
const PEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const fb = initializeApp(firebaseConfig);
const auth = getAuth(fb);
const db = initializeFirestore(fb, { localCache: persistentLocalCache() });

let list = ls.get('listId'), me = ls.get('myName') || '', dev = ls.get('dev');
if (!dev) { dev = rand(12); ls.set('dev', dev); }
let items = [], hist = {}, recipes = [], members = {}, unsubs = [], lastDel = null, tt = null, editing = null, preview = null;
let subs = [], cur = 'main';
const inCur = i => (i.lst || 'main') === cur;
$('myname').value = me;

function rand(n) { const a = new Uint32Array(n); crypto.getRandomValues(a); return [...a].map(x => ABC[x % ABC.length]).join(''); }
const fmt = c => c.slice(0, 5) + '-' + c.slice(5);
const clean = c => c.toUpperCase().replace(/[^A-Z0-9]/g, '');
const C = name => collection(db, 'lists', list, name);
const hkey = name => norm(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'x';
const who = n => n && n === me ? 'Ty' : (n || 'Ktoś');
function ago(ms) { const m = Math.round((Date.now() - ms) / 60000); if (m < 1) return 'przed chwilą'; if (m < 60) return m + ' min temu'; const h = Math.round(m / 60); if (h < 24) return h + ' godz. temu'; return new Date(ms).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' }); }

/* ---------- widoki ---------- */
function view(v) {
  for (const s of ['setup', 'list', 'rec', 'set']) $('v-' + s).hidden = s !== v;
  $('nav').hidden = v === 'setup';
  for (const b of $('nav').querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === v);
  if (v === 'set') renderSet();
  scrollTo(0, 0);
}
$('nav').onclick = e => { const b = e.target.closest('[data-v]'); if (b) view(b.dataset.v); };
const openOv = id => { $(id).hidden = false; };
const closeOv = () => document.querySelectorAll('.ov').forEach(o => o.hidden = true);
document.querySelectorAll('.ov').forEach(o => o.addEventListener('click', e => { if (e.target === o || e.target.closest('[data-close]')) closeOv(); }));

/* ---------- lista ---------- */
function row(it) {
  const meta = it.done ? `kupił(a): ${who(it.doneBy)}` : `${who(it.by)} · ${ago(it.at)}`;
  return `<li class="it ${it.done ? 'done' : ''}" data-id="${esc(it.id)}"><div class="in">
  <button class="ck" data-t aria-label="${it.done ? 'Odznacz' : 'Kupione'}">${CK}</button>
  <div class="tx" data-t><div class="nm">${esc(it.name)}</div>${it.note ? `<div class="note">${esc(it.note)}</div>` : ''}<div class="meta">${esc(meta)}</div></div>
  ${it.qty ? `<span class="q">${esc(it.qty)}</span>` : ''}
  <button class="ed" data-e aria-label="Edytuj">${PEN}</button></div></li>`;
}
function render() {
  const mine = items.filter(inCur);
  const todo = mine.filter(i => !i.done).sort((a, b) => catOrder(a.cat) - catOrder(b.cat) || b.at - a.at);
  const got = mine.filter(i => i.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  let html = '', last = null;
  for (const it of todo) { if (it.cat !== last) { html += (last !== null ? '</ul>' : '') + `<h3>${esc(catName(it.cat))}</h3><ul>`; last = it.cat; } html += row(it); }
  $('todo').innerHTML = html + (todo.length ? '</ul>' : '');
  $('bought').innerHTML = got.map(row).join('');
  $('emp').hidden = todo.length > 0;
  $('emp').innerHTML = got.length ? '<b>Wszystko kupione!</b>Możesz wyczyścić listę.' : '<b>Lista jest pusta</b>Dodaj produkt, powiedz go albo wybierz z przepisu.';
  $('bh').hidden = !got.length; $('bc').textContent = `Kupione (${got.length})`;
  const ppl = Object.values(members).map(m => m.name).filter(Boolean);
  $('st').textContent = `${todo.length} do kupienia` + (ppl.length > 1 ? ' · ' + ppl.join(' i ') : '');
  $('hint').hidden = !todo.length || !!ls.get('swiped');
  renderChips(); renderShop(); renderTabs();
}

/* ---------- kilka list ---------- */
const allLists = () => {
  const main = subs.find(s => s.id === 'main');
  return [{ id: 'main', name: (main && main.name) || 'Zakupy' }, ...subs.filter(s => s.id !== 'main').sort((a, b) => (a.at || 0) - (b.at || 0))];
};
const curName = () => (allLists().find(l => l.id === cur) || { name: 'Zakupy' }).name;
function setCur(id) { cur = id; ls.set('cur:' + list, id); render(); }
function renderTabs() {
  const counts = {};
  for (const i of items) if (!i.done) { const k = i.lst || 'main'; counts[k] = (counts[k] || 0) + 1; }
  $('tabs').innerHTML = allLists().map(l => `<button data-l="${esc(l.id)}" class="${l.id === cur ? 'on' : ''}">${esc(l.name)}${counts[l.id] ? `<span class="n">${counts[l.id]}</span>` : ''}</button>`).join('') + '<button class="new" data-new>+ Lista</button>';
}
let editingList = null;
const LSUG = ['Spożywcze', 'Rossmann', 'Na imprezę', 'Apteka', 'Budowlany', 'Na prezent'];
function openList(id) {
  editingList = id;
  const l = allLists().find(x => x.id === id);
  $('lp-title').textContent = id ? 'Edytuj listę' : 'Nowa lista';
  $('lp-name').value = l ? l.name : '';
  $('lp-sug').hidden = !!id;
  $('lp-sug').innerHTML = LSUG.filter(n => !allLists().some(x => x.name === n)).map(n => `<button data-n="${esc(n)}">${esc(n)}</button>`).join('');
  $('lp-del').hidden = !id || id === 'main'; $('lp-del').textContent = 'Usuń listę'; $('lp-del').dataset.sure = '';
  openOv('o-list');
}
$('tabs').onclick = e => {
  if (e.target.closest('[data-new]')) return openList(null);
  const b = e.target.closest('[data-l]'); if (!b) return;
  if (b.dataset.l === cur) openList(cur); else setCur(b.dataset.l);
};
$('lp-sug').onclick = e => { const b = e.target.closest('[data-n]'); if (b) $('lp-name').value = b.dataset.n; };
$('lp-save').onclick = async () => {
  const name = cap($('lp-name').value.trim()).slice(0, 30); if (!name) { $('lp-name').focus(); return; }
  const id = editingList || rand(8);
  closeOv();
  if (!editingList) { subs = [...subs, { id, name, at: Date.now() }]; setCur(id); }
  try { await setDoc(doc(C('sublists'), id), editingList ? { name } : { name, at: Date.now(), by: me }, { merge: true }); } catch (e) { fail(); }
};
$('lp-del').onclick = async () => {
  const b = $('lp-del'), id = editingList;
  const its = items.filter(i => (i.lst || 'main') === id);
  if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = its.length ? `Na pewno? (${its.length} prod.)` : 'Na pewno?'; return; }
  closeOv(); setCur('main');
  try { const w = writeBatch(db); for (const i of its) w.delete(doc(C('items'), i.id)); w.delete(doc(C('sublists'), id)); await w.commit(); flash('Usunięto listę'); } catch (e) { fail(); }
};

/* ---------- jestem w sklepie ---------- */
const SHOP_MS = 2 * 3600e3; // po 2 godzinach status sam wygasa
const shopping = m => !!(m && m.shopAt && Date.now() - m.shopAt < SHOP_MS);
function renderShop() {
  const mine = shopping(members[dev]);
  $('shopbtn').classList.toggle('on', mine);
  $('shopbtn').textContent = mine ? 'Jesteś w sklepie · stuknij, gdy skończysz' : 'Jestem w sklepie';
  const other = Object.entries(members).find(([k, m]) => k !== dev && shopping(m));
  $('shopban').hidden = !other;
  if (other) $('shopban').innerHTML = `${esc(other[1].name || 'Ktoś')} jest w sklepie<small>${esc(ago(other[1].shopAt))} · dopisz, czego brakuje</small>`;
}
$('shopbtn').onclick = async () => {
  const on = !shopping(members[dev]), at = on ? Date.now() : 0;
  members[dev] = { ...(members[dev] || {}), name: me, shopAt: at }; renderShop();
  try {
    await setDoc(doc(C('members'), dev), { name: me, shopAt: at }, { merge: true });
    if (on) await setDoc(doc(C('events'), rand(10) + Date.now().toString(36)), { type: 'shop', by: me, dev, at });
    flash(on ? 'Partner zobaczy, że jesteś w sklepie' : 'Zakupy zakończone');
  } catch (e) { fail(); }
};
function renderChips() {
  const onList = new Set(items.filter(i => !i.done && inCur(i)).map(i => hkey(i.name)));
  const h = Object.entries(hist).filter(([k]) => !onList.has(k));
  const fav = h.filter(([, v]) => v.fav).sort((a, b) => (b[1].count || 0) - (a[1].count || 0));
  const freq = h.filter(([, v]) => !v.fav).sort((a, b) => (b[1].count || 0) - (a[1].count || 0) || (b[1].last || 0) - (a[1].last || 0)).slice(0, 12);
  let chips = [...fav.map(([, v]) => ({ n: v.name, f: 1 })), ...freq.map(([, v]) => ({ n: v.name }))];
  if (chips.length < 6) chips = chips.concat(SUG.filter(s => !onList.has(hkey(s)) && !hist[hkey(s)]).map(n => ({ n })));
  $('chips').innerHTML = chips.map(c => `<button type="button" class="${c.f ? 'fav' : ''}" data-s="${esc(c.n)}">${c.f ? '★' : '+'} ${esc(c.n)}</button>`).join('');
  $('hist').innerHTML = Object.values(hist).map(v => `<option value="${esc(v.name)}">`).join('');
}

async function addMany(arr) {
  const b = writeBatch(db), added = [];
  let skipped = 0;
  for (let { name, qty = '', note = '' } of arr) {
    name = cap(String(name).trim()).slice(0, 80); if (!name) continue;
    const k = hkey(name);
    if (items.some(i => !i.done && inCur(i) && hkey(i.name) === k) || added.some(a => hkey(a) === k)) { skipped++; continue; }
    const cat = hist[k]?.cat || categorize(name);
    const id = rand(10) + Date.now().toString(36);
    b.set(doc(C('items'), id), { name, qty: String(qty).slice(0, 20), note: String(note).slice(0, 140), cat, done: false, by: me, at: Date.now(), dev, lst: cur });
    b.set(doc(C('history'), k), { name, cat, count: increment(1), last: Date.now() }, { merge: true });
    added.push(name);
  }
  if (added.length) b.set(doc(C('events'), rand(10) + Date.now().toString(36)), { by: me, dev, names: added.slice(0, 20), count: added.length, at: Date.now(), ln: curName() });
  if (skipped) flash(skipped === 1 && !added.length ? 'To już jest na liście' : `Dodano ${added.length}, pominięto ${skipped} (już są na liście)`);
  else if (added.length > 1) flash(`Dodano ${added.length} produktów`);
  try { if (added.length) await b.commit(); } catch (e) { fail(); }
}
async function toggle(id) {
  const it = items.find(i => i.id === id); if (!it) return; const done = !it.done;
  try { await updateDoc(doc(C('items'), id), { done, doneBy: done ? me : '', doneAt: done ? Date.now() : 0 }); } catch (e) { fail(); }
}
async function del(l) {
  lastDel = l.map(i => ({ ...i }));
  flash(l.length > 1 ? `Usunięto ${l.length} produktów` : `Usunięto „${l[0].name}”`, true);
  const b = writeBatch(db); for (const i of l) b.delete(doc(C('items'), i.id));
  try { await b.commit(); } catch (e) { fail(); }
}
async function undo() {
  if (!lastDel) return; const l = lastDel; lastDel = null; hideT();
  const b = writeBatch(db); for (const { id, ...d } of l) b.set(doc(C('items'), id), d);
  try { await b.commit(); } catch (e) { fail(); }
}
function flash(m, u) { $('tmsg').textContent = m; $('undo').hidden = !u; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(hideT, 5000); }
function hideT() { $('toast').classList.remove('on'); }
function fail() { flash('Nie udało się zapisać'); }

$('f').addEventListener('submit', e => {
  e.preventDefault();
  const p = parseEntry($('nm').value);
  addMany([{ ...p, qty: $('qt').value.trim() }]);
  $('nm').value = ''; $('qt').value = ''; $('nm').focus();
});
$('chips').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b) addMany([{ name: b.dataset.s }]); });
let noClick = false;
for (const el of [$('todo'), $('bought')]) el.addEventListener('click', e => {
  if (noClick) return;
  const li = e.target.closest('li'); if (!li) return; const id = li.dataset.id;
  if (e.target.closest('[data-e]')) openEdit(id);
  else if (e.target.closest('[data-t]')) toggle(id);
});
/* ---------- przesuwanie palcem: w prawo = kupione, w lewo = usuń ---------- */
let sw = null;
for (const el of [$('todo'), $('bought')]) el.addEventListener('pointerdown', e => {
  const inn = e.target.closest('.in'); if (!inn || e.button > 0) return;
  sw = { inn, li: inn.parentElement, x: e.clientX, y: e.clientY, dx: 0, on: false, id: e.pointerId };
});
addEventListener('pointermove', e => {
  if (!sw || e.pointerId !== sw.id) return;
  const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
  if (!sw.on) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; }
    if (Math.abs(dx) < 12) return;
    sw.on = true; sw.inn.classList.add('drag');
  }
  sw.dx = dx; sw.inn.style.transform = `translateX(${dx}px)`;
  sw.li.classList.toggle('swr', dx > 0); sw.li.classList.toggle('swl', dx < 0);
});
function endSwipe() {
  if (!sw) return; const s = sw; sw = null; if (!s.on) return;
  s.inn.classList.remove('drag'); noClick = true; setTimeout(() => { noClick = false; }, 60);
  const w = s.li.offsetWidth, id = s.li.dataset.id;
  if (Math.abs(s.dx) > Math.min(110, w * 0.3)) {
    s.inn.style.transform = `translateX(${s.dx > 0 ? w : -w}px)`;
    ls.set('swiped', '1');
    setTimeout(() => { if (s.dx > 0) toggle(id); else { const it = items.find(i => i.id === id); if (it) del([it]); } }, 180);
  } else { s.inn.style.transform = ''; setTimeout(() => s.li.classList.remove('swr', 'swl'), 200); }
}
addEventListener('pointerup', endSwipe); addEventListener('pointercancel', endSwipe);

$('clr').onclick = () => { const l = items.filter(i => i.done && inCur(i)); if (l.length) del(l); };
$('undo').onclick = undo;

/* ---------- edycja ---------- */
function openEdit(id) {
  const it = items.find(i => i.id === id); if (!it) return;
  editing = { id, cat: it.cat || 'other', lst: it.lst || 'main' };
  $('e-name').value = it.name; $('e-qty').value = it.qty || ''; $('e-note').value = it.note || '';
  renderEditCats(); renderEditLists(); renderFav(); openOv('o-edit');
}
function renderEditLists() {
  const all = allLists(); $('e-lwrap').hidden = all.length < 2;
  $('e-lists').innerHTML = all.map(l => `<button data-l="${esc(l.id)}" class="${l.id === editing.lst ? 'sel' : ''}">${esc(l.name)}</button>`).join('');
}
$('e-lists').onclick = e => { const b = e.target.closest('[data-l]'); if (b) { editing.lst = b.dataset.l; renderEditLists(); } };
function renderEditCats() { $('e-cats').innerHTML = CATS.map(c => `<button data-c="${c.id}" class="${c.id === editing.cat ? 'sel' : ''}">${esc(c.name)}</button>`).join(''); }
function renderFav() { const f = hist[hkey($('e-name').value)]?.fav; $('e-fav').classList.toggle('on', !!f); $('e-fav').textContent = f ? '★ W ulubionych' : '☆ Dodaj do ulubionych'; }
$('e-cats').onclick = e => { const b = e.target.closest('[data-c]'); if (b) { editing.cat = b.dataset.c; renderEditCats(); } };
$('e-fav').onclick = async () => {
  const name = cap($('e-name').value.trim()); if (!name) return; const k = hkey(name);
  const fav = !hist[k]?.fav;
  hist[k] = { ...(hist[k] || { name, count: 0 }), fav }; renderFav();
  try { await setDoc(doc(C('history'), k), { name, fav, cat: editing.cat }, { merge: true }); } catch (e) { fail(); }
};
$('e-save').onclick = async () => {
  const name = cap($('e-name').value.trim()); if (!name) return;
  const d = { name, qty: $('e-qty').value.trim(), note: $('e-note').value.trim(), cat: editing.cat, lst: editing.lst };
  closeOv();
  try {
    await updateDoc(doc(C('items'), editing.id), d);
    await setDoc(doc(C('history'), hkey(name)), { name, cat: editing.cat }, { merge: true }); // zapamiętaj dział na przyszłość
  } catch (e) { fail(); }
};
$('e-del').onclick = () => { const it = items.find(i => i.id === editing.id); closeOv(); if (it) del([it]); };

/* ---------- głos ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
if (!SR) { $('mic').hidden = true; $('f').classList.add('nomic'); }
let rec = null;
$('mic').onclick = () => {
  if (rec) { rec.stop(); return; }
  try {
    rec = new SR(); rec.lang = 'pl-PL'; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = e => { const t = e.results[0][0].transcript; const arr = parseSpeech(t); if (arr.length) addMany(arr); else flash('Nie zrozumiałem — spróbuj jeszcze raz'); };
    rec.onerror = e => flash(e.error === 'not-allowed' ? 'Zezwól na mikrofon w ustawieniach' : 'Nie usłyszałem — spróbuj jeszcze raz');
    rec.onend = () => { rec = null; $('mic').classList.remove('on'); };
    rec.start(); $('mic').classList.add('on'); flash('Mów, np. „mleko, chleb i dwa kilo ziemniaków”');
  } catch (e) { rec = null; flash('Dyktowanie nie działa — użyj mikrofonu na klawiaturze'); }
};

/* ---------- przepisy ---------- */
function renderRec() {
  $('r-list').innerHTML = recipes.length ? recipes.sort((a, b) => b.at - a.at).map(r => `<div class="card" data-id="${esc(r.id)}">
    <div class="tx"><b>${esc(r.title)}</b><div class="meta">${(r.items || []).length} składników</div></div>
    <button class="pill" data-add>Dodaj</button><button class="ed" data-rdel aria-label="Usuń przepis">×</button></div>`).join('')
    : '<div class="empty"><b>Brak zapisanych przepisów</b>Dodaj pierwszy — przy następnym gotowaniu wystarczy jedno kliknięcie.</div>';
}
$('r-new').onclick = () => { $('r-title').value = ''; $('r-text').value = ''; openOv('o-rnew'); };
$('r-next').onclick = () => {
  const arr = parseRecipe($('r-text').value);
  if (!arr.length) { flash('Wklej składniki, każdy w osobnej linii'); return; }
  closeOv(); showPreview($('r-title').value.trim(), arr, true);
};
$('r-list').onclick = async e => {
  const card = e.target.closest('.card'); if (!card) return; const r = recipes.find(x => x.id === card.dataset.id); if (!r) return;
  if (e.target.closest('[data-add]')) showPreview(r.title, r.items || [], false);
  if (e.target.closest('[data-rdel]')) { try { await deleteDoc(doc(C('recipes'), r.id)); flash(`Usunięto przepis „${r.title}”`); } catch (err) { fail(); } }
};
function showPreview(title, arr, isNew) {
  preview = { title, isNew, arr: arr.map(x => ({ ...x, on: !PANTRY.test(x.name) && !items.some(i => !i.done && inCur(i) && hkey(i.name) === hkey(x.name)) })) };
  $('rp-title').textContent = title || 'Czego brakuje?';
  renderPreview(); openOv('o-rprev');
}
function renderPreview() {
  $('rp-list').innerHTML = preview.arr.map((x, i) => `<label class="row ${x.on ? '' : 'off'}"><input type="checkbox" data-i="${i}" ${x.on ? 'checked' : ''}>
    <div class="tx"><div class="nm">${esc(x.name)}</div>${x.note ? `<div class="note">${esc(x.note)}</div>` : ''}</div>${x.qty ? `<span class="q">${esc(x.qty)}</span>` : ''}</label>`).join('');
  const n = preview.arr.filter(x => x.on).length;
  $('rp-add').textContent = n ? `Dodaj ${n}` + (preview.isNew && preview.title ? ' i zapisz' : '') : (preview.isNew && preview.title ? 'Tylko zapisz' : 'Dodaj');
}
$('rp-list').onchange = e => { const i = e.target.dataset.i; if (i != null) { preview.arr[i].on = e.target.checked; renderPreview(); } };
$('rp-add').onclick = async () => {
  const sel = preview.arr.filter(x => x.on).map(({ name, qty, note }) => ({ name, qty, note }));
  closeOv();
  if (preview.isNew && preview.title) {
    try { await setDoc(doc(C('recipes'), rand(10)), { title: preview.title, items: preview.arr.map(({ name, qty, note }) => ({ name, qty, note })), at: Date.now(), by: me }); } catch (e) { fail(); }
  }
  if (sel.length) { await addMany(sel); view('list'); } else if (preview.isNew && preview.title) flash('Zapisano przepis');
};

/* ---------- ustawienia ---------- */
function renderSet() {
  $('s-name').value = me; $('codetxt').textContent = list ? fmt(list) : '';
  const ppl = Object.values(members).map(m => m.name).filter(Boolean);
  $('s-ppl').textContent = ppl.length > 1 ? 'Na tej liście: ' + ppl.join(' i ') : 'Partner jeszcze nie dołączył — wyślij mu ten kod.';
  renderNotif();
}
$('s-name').onchange = async () => {
  const n = $('s-name').value.trim().slice(0, 30); if (!n) { $('s-name').value = me; return; }
  me = n; ls.set('myName', me); render();
  try { await setDoc(doc(C('members'), dev), { name: me, at: Date.now() }, { merge: true }); flash('Zapisano imię'); } catch (e) { fail(); }
};
$('copy').onclick = async () => { try { await navigator.clipboard.writeText(fmt(list)); flash('Skopiowano kod'); } catch (e) { flash('Zaznacz kod i skopiuj ręcznie'); } };
$('leave').onclick = () => { unsubs.forEach(u => u()); unsubs = []; ls.del('listId'); list = null; items = []; hist = {}; recipes = []; members = {}; subs = []; $('joincode').value = ''; view('setup'); };

/* ---------- powiadomienia ---------- */
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function renderNotif() {
  const on = ls.get('notif') === list;
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    $('n-st').textContent = isIOS && !standalone ? 'Na iPhonie najpierw dodaj apkę do ekranu początkowego (Safari → Udostępnij → Do ekranu początkowego) i otwórz ją z ikony.' : 'Ta przeglądarka nie obsługuje powiadomień.';
    $('n-btn').hidden = true; return;
  }
  $('n-btn').hidden = false;
  $('n-st').textContent = on ? 'Włączone — dostaniesz powiadomienie, gdy druga osoba coś doda.' : (Notification.permission === 'denied' ? 'Powiadomienia są zablokowane w ustawieniach telefonu dla tej apki.' : 'Dostaniesz powiadomienie, gdy druga osoba coś doda.');
  $('n-btn').textContent = on ? 'Wyłącz powiadomienia' : 'Włącz powiadomienia';
  $('n-btn').classList.toggle('ghost', on);
}
$('n-btn').onclick = async () => {
  if (ls.get('notif') === list) {
    ls.del('notif'); renderNotif();
    try { await deleteDoc(doc(C('tokens'), dev)); } catch (e) {}
    return;
  }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { renderNotif(); flash('Nie zezwolono na powiadomienia'); return; }
    const { getMessaging, getToken, isSupported } = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js');
    if (!(await isSupported())) { flash('Powiadomienia nie działają w tej przeglądarce'); return; }
    const reg = await navigator.serviceWorker.ready;
    const token = await getToken(getMessaging(fb), { vapidKey, serviceWorkerRegistration: reg });
    await setDoc(doc(C('tokens'), dev), { token, name: me, at: Date.now() });
    ls.set('notif', list); renderNotif(); flash('Powiadomienia włączone');
  } catch (e) { console.error(e); flash('Nie udało się włączyć powiadomień'); }
};

/* ---------- start ---------- */
function open() {
  cur = ls.get('cur:' + list) || 'main';
  view('list');
  unsubs.forEach(u => u()); unsubs = [];
  const timer = setTimeout(() => { $('st').textContent = 'Brak połączenia'; }, 10000);
  unsubs.push(onSnapshot(C('items'), s => {
    clearTimeout(timer); $('dot').classList.toggle('on', !s.metadata.fromCache);
    items = s.docs.map(d => ({ id: d.id, ...d.data() })); render();
  }, () => { clearTimeout(timer); $('st').textContent = 'Błąd połączenia'; }));
  unsubs.push(onSnapshot(C('history'), s => { hist = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); renderChips(); }));
  unsubs.push(onSnapshot(C('recipes'), s => { recipes = s.docs.map(d => ({ id: d.id, ...d.data() })); renderRec(); }));
  unsubs.push(onSnapshot(C('sublists'), s => { subs = s.docs.map(d => ({ id: d.id, ...d.data() })); if (!allLists().some(l => l.id === cur)) setCur('main'); else render(); }));
  unsubs.push(onSnapshot(C('members'), s => { members = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); render(); if (!$('v-set').hidden) renderSet(); }));
  setDoc(doc(C('members'), dev), { name: me, at: Date.now() }, { merge: true }).catch(() => {});
  renderRec();
}
function needName() { me = $('myname').value.trim().slice(0, 30); if (!me) { flash('Wpisz swoje imię'); $('myname').focus(); return false; } ls.set('myName', me); return true; }
$('create').onclick = () => { if (!needName()) return; list = rand(10); ls.set('listId', list); open(); view('set'); flash('Wyślij ten kod partnerowi'); };
$('join').onclick = () => { if (!needName()) return; const c = clean($('joincode').value); if (c.length !== 10) { flash('Kod ma 10 znaków'); return; } list = c; ls.set('listId', list); open(); };
setInterval(() => { if (list) render(); }, 60000);

onAuthStateChanged(auth, u => { if (!u) return; if (list && me) open(); else view('setup'); });
signInAnonymously(auth).catch(() => { view('setup'); flash('Brak połączenia z Firebase — sprawdź config.js'); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
