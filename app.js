'use strict';
/* Domáca kasa. Bez účtu sú údaje v localStorage, v spoločnej domácnosti vo Firestore (cloud.js). Sumy sú v centoch. */

const KEY = 'domaca-kasa';
const TYPES = {
  vydavok: { one: 'Výdaj', many: 'Výdaje', hint: 'Běžné útraty: potraviny, drogerie, oblečení' },
  naklad: { one: 'Náklad', many: 'Náklady', hint: 'Pravidelné platby: bydlení, energie, pojištění' },
  strata: { one: 'Ztráta', many: 'Ztráty', hint: 'Nečekané a zbytečné: pokuty, opravy, zkažené věci' },
  prijem: { one: 'Příjem', many: 'Příjmy', hint: 'Peníze, které přišly: výplata, přídavky, prodej' },
};
const OUT = ['naklad', 'vydavok', 'strata'];
const DEFAULT_CATS = [
  ['potraviny', 'vydavok', '🛒', 'Potraviny'], ['drogeria', 'vydavok', '🧴', 'Drogerie'],
  ['oblecenie', 'vydavok', '👕', 'Oblečení'], ['deti', 'vydavok', '🧸', 'Děti'],
  ['lekaren', 'vydavok', '💊', 'Zdraví'], ['auto', 'vydavok', '⛽', 'Auto a doprava'],
  ['zabava', 'vydavok', '🎬', 'Volný čas'], ['restauracie', 'vydavok', '🍽️', 'Restaurace'],
  ['ine-vydavky', 'vydavok', '📦', 'Jiné výdaje'],
  ['byvanie', 'naklad', '🏠', 'Nájem, hypotéka'], ['energie', 'naklad', '💡', 'Energie'],
  ['voda', 'naklad', '🚰', 'Voda'], ['internet', 'naklad', '📱', 'Internet, telefón'],
  ['poistky', 'naklad', '🛡️', 'Pojištění'], ['skola', 'naklad', '🎒', 'Škola, školka'],
  ['splatky', 'naklad', '🏦', 'Splátky'], ['ine-naklady', 'naklad', '📄', 'Jiné náklady'],
  ['opravy', 'strata', '🔧', 'Opravy'], ['pokuty', 'strata', '🚫', 'Pokuty, poplatky'],
  ['pokazene', 'strata', '🗑️', 'Vyhozené, zkažené'], ['ine-straty', 'strata', '❗', 'Jiné ztráty'],
  ['vyplata', 'prijem', '💶', 'Výplata'], ['pridavky', 'prijem', '👶', 'Přídavky, dávky'],
  ['brigada', 'prijem', '🧰', 'Přivýdělek'], ['dary', 'prijem', '🎁', 'Dary'],
  ['ine-prijmy', 'prijem', '➕', 'Jiné příjmy'],
].map(([id, type, icon, name]) => ({ id, type, icon, name, upd: 0 }));

const MONTHS = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
const MON = ['led', 'úno', 'bře', 'dub', 'kvě', 'čvn', 'čvc', 'srp', 'zář', 'říj', 'lis', 'pro'];
const DAYS = ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'];

/* ---------- Pomocné funkcie ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const sum = a => a.reduce((x, y) => x + y, 0);
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
const today = () => iso(new Date());
const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
const CURRENCIES = { CZK: ['Kč', 'Česká koruna', 25], EUR: ['€', 'Euro', 1] };
const RATE = 24.5; // predvolený kurz: 1 EUR = 24,5 CZK
const cleanCur = c => Object.hasOwn(CURRENCIES, c) ? c : 'CZK';
const cleanRate = x => Number(x) >= 1 && Number(x) <= 1000 ? Number(x) : RATE;
const rateText = x => `1 € = ${x.toLocaleString('cs', { maximumFractionDigits: 4 })} Kč`;
/** Prepočet medzi CZK a EUR podľa kurzu (Kč za 1 €). */
const conv = (cents, from, to, rate) => from === to ? cents : Math.round(from === 'EUR' ? cents * rate : cents / rate);
/** Hodnota záznamu v hlavnej mene; záznam si drží kurz platný pri zápise. */
const val = r => conv(r.cents, r.cur, db.cur, r.rate);
const fmts = {};
/** Centy (haliere) → text v danej mene; celé sumy sú bez desatinných miest. */
const moneyIn = (c, cur) => (fmts[cur + (c % 100 === 0)] ??= new Intl.NumberFormat('cs-CZ', { style: 'currency', currency: cur, minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })).format(c / 100).replace('-', '−');
const money = c => moneyIn(c, db.cur);
const signed = c => (c > 0 ? '+' : '') + money(c);
const validDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && iso(toDate(s)) === s;

/** „1 234,50“, „1234.5“ aj „1.234,50“ → centy; neplatná suma → null */
function parseAmount(text) {
  let s = String(text).replace(/\s|€|Kč/gi, '');
  const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
  if (c >= 0 && d >= 0) s = s.split(c > d ? '.' : ',').join('');
  s = s.replace(',', '.');
  if (!/^(\d{1,8}(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/* ---------- Údaje ---------- */
const cleanCat = c => c && typeof c.id === 'string' && Object.hasOwn(TYPES, c.type) && typeof c.name === 'string' && c.name.trim()
  ? { id: c.id, type: c.type, icon: String(c.icon || '•').slice(0, 8), name: c.name.trim().slice(0, 40), hidden: !!c.hidden, upd: Number(c.upd) || 0, ...(c.own ? { own: true } : {}) } : null;
const cleanPerson = p => p && typeof p.id === 'string' && typeof p.name === 'string' && p.name.trim()
  ? { id: p.id, name: p.name.trim().slice(0, 40), hidden: !!p.hidden, upd: Number(p.upd) || 0, ...(Array.isArray(p.cats) ? { cats: p.cats.filter(x => typeof x === 'string').slice(0, 500) } : {}), ...(p.demo ? { demo: true } : {}) } : null;
const cleanRec = r => r && typeof r.id === 'string' && typeof r.cat === 'string' && Number.isSafeInteger(r.cents) && r.cents > 0 && validDate(r.date)
  ? { id: r.id, cat: r.cat, person: String(r.person || ''), cents: r.cents, cur: cleanCur(r.cur), rate: cleanRate(r.rate), date: r.date, note: String(r.note || '').slice(0, 120), upd: Number(r.upd) || 0, ...(r.demo ? { demo: true } : {}) } : null;
const list = (a, clean) => (Array.isArray(a) ? a : []).map(clean).filter(Boolean);
/** Surové údaje (localStorage, záloha alebo domácnosť) → čistý stav. Staršie záznamy bez meny a osoby sa doplnia. */
function build(raw) {
  const persons = list(raw.persons, cleanPerson);
  if (!persons.length) persons.push({ id: uid(), name: 'Já', hidden: false, upd: 0 });
  const cats = new Map(DEFAULT_CATS.map(c => [c.id, { ...c }]));
  for (const c of list(raw.cats, cleanCat)) if (c.upd || !cats.has(c.id)) cats.set(c.id, c);
  const cur = cleanCur(raw.cur);
  return { v: 2, cur, rate: cleanRate(raw.rate), start: Number.isSafeInteger(raw.start) ? raw.start : 0, startCur: cleanCur(raw.startCur || cur),
    persons, cats: [...cats.values()], recs: list(raw.recs, r => cleanRec(r && { cur, ...r, person: r.person || persons[0].id })) };
}

let db, catMap, loadFailed = false;
function load() {
  db = build({});
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw) db = build(raw);
  } catch (e) {
    console.error(e);
    loadFailed = true; // poškodené údaje neprepisujeme bez odloženia kópie
    try { localStorage.setItem(KEY + '-poskodene', localStorage.getItem(KEY)); } catch { /* bez miesta */ }
  }
  index();
}
function index() {
  catMap = new Map(db.cats.map(c => [c.id, c]));
  db.recs = db.recs.filter(r => catMap.has(r.cat));
  db.recs.sort((a, b) => b.date.localeCompare(a.date) || b.upd - a.upd);
}
/** Uloží zmenu; ak sa zápis do zariadenia nepodarí, vráti pôvodný stav a vyhodí chybu. */
function commit(change) {
  const before = JSON.stringify(db);
  change();
  index();
  if (inCloud()) pushDiff(JSON.parse(before));
  else try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {
    db = JSON.parse(before); index();
    toast('Nepodařilo se uložit – v zařízení není místo.');
    throw e;
  }
  render();
}
/** Do domácnosti pošle iba to, čo sa naozaj zmenilo. */
function pushDiff(old) {
  const ops = [], meta = {};
  for (const col of ['persons', 'cats', 'recs']) {
    const was = new Map(old[col].map(x => [x.id, JSON.stringify(x)]));
    for (const x of db[col]) { if (was.get(x.id) !== JSON.stringify(x)) ops.push([col, x.id, x]); was.delete(x.id); }
    if (col === 'recs') for (const id of was.keys()) ops.push([col, id, null]);
  }
  for (const k of ['cur', 'rate', 'start', 'startCur']) if (old[k] !== db[k]) meta[k] = db[k];
  cl.api.push(cl.hid, ops, Object.keys(meta).length ? meta : null).catch(e => toast(errText(e)));
}
const typeOf = r => catMap.get(r.cat).type;
const net = recs => sum(recs.map(r => typeOf(r) === 'prijem' ? val(r) : -val(r)));
const byType = recs => { const t = { prijem: 0, naklad: 0, vydavok: 0, strata: 0 }; for (const r of recs) t[typeOf(r)] += val(r); return t; };
const outOf = t => t.naklad + t.vydavok + t.strata;

/* ---------- Obdobia (mesiac „2027-01“, týždeň = dátum pondelka) ---------- */
const P = {
  m: {
    key: s => s.slice(0, 7),
    shift: (k, n) => { const d = toDate(k); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); },
    long: k => `${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}`,
    short: k => MON[+k.slice(5) - 1],
  },
  w: {
    key: s => addDays(s, -((toDate(s).getDay() + 6) % 7)),
    shift: (k, n) => addDays(k, 7 * n),
    long: k => { const a = toDate(k), b = toDate(addDays(k, 6)); return `${a.getDate()}. ${a.getMonth() + 1}. – ${b.getDate()}. ${b.getMonth() + 1}. ${b.getFullYear()}`; },
    short: k => { const a = toDate(k); return `${a.getDate()}.${a.getMonth() + 1}.`; },
  },
};
/** Záznamy vybranej osoby, alebo všetkých. */
const shown = () => ui.person ? db.recs.filter(r => r.person === ui.person) : db.recs;
const personName = id => db.persons.find(p => p.id === id)?.name || 'Neznámá osoba';
/** Kategórie, ktoré si osoba zvolila; kým nič nezmenila, má predvolené. Samotné kategórie sú spoločné, aby fungovali súčty. */
const catsOf = id => {
  const own = db.persons.find(p => p.id === id)?.cats;
  return own ? own.map(c => catMap.get(c)).filter(Boolean) : db.cats.filter(c => !c.hidden && !c.own);
};
const activePersons = () => db.persons.filter(p => !p.hidden);
const inPeriod = (unit, k) => shown().filter(r => P[unit].key(r.date) === k);

/* ---------- Stav obrazovky ---------- */
const ui = {
  tab: 'home', month: today().slice(0, 7), type: '', q: '', person: '', house: '', catType: 'vydavok', catPerson: '',
  unit: 'm', count: 6, a: null, b: null, cmp: 'out', trend: 'potraviny', picks: {},
};
const ICONS = {
  home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
  recs: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  charts: '<path d="M5 20v-8M12 20V4M19 20v-5"/>',
  more: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
};
const TABS = { home: 'Přehled', recs: 'Záznamy', charts: 'Grafy', more: 'Více' };

function render() {
  const sc = screen();
  document.body.classList.toggle('plain', sc !== 'app');
  if (sc !== 'app') { $('#view').innerHTML = { wait: viewWait, login: viewLogin, house: viewHouse, who: viewWho }[sc](); return; }
  if (ui.person && !db.persons.some(p => p.id === ui.person)) ui.person = '';
  const add = '<button id="add" data-act="new"><span aria-hidden="true">+</span>Zapsat</button>';
  $('#nav').innerHTML = Object.entries(TABS).map(([k, n]) =>
    `${k === 'charts' ? add : ''}<button data-act="tab" data-v="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>${n}</button>`).join('');
  const demo = db.recs.some(r => r.demo)
    ? '<div class="note">Toto jsou <b>ukázková data</b>. <button class="link" data-act="demo-off">Smazat ukázku a začít</button></div>' : '';
  const broken = loadFailed && !inCloud() ? '<div class="note neg">Uložená data se nepodařilo načíst. Obnovte je ze zálohy v části Více.</div>' : '';
  $('#view').innerHTML = broken + demo + { home: viewHome, recs: viewRecs, charts: viewCharts, more: viewMore }[ui.tab]();
  if (ui.tab === 'charts') drawCharts();
}
/** Prepínač Všichni / jednotlivé osoby; pri jednej osobe sa nezobrazuje. */
function personBar() {
  const ps = db.persons.filter(p => !p.hidden || db.recs.some(r => r.person === p.id));
  return ps.length < 2 ? '' : `<div class="people" role="group" aria-label="Osoba">${[['', 'Všichni'], ...ps.map(p => [p.id, p.name])].map(([v, n]) =>
    `<button data-act="person" data-v="${esc(v)}" aria-pressed="${v === ui.person}">${esc(n)}</button>`).join('')}</div>`;
}

const monthBar = () => `<div class="month">
  <button data-act="month" data-v="-1" aria-label="Předchozí měsíc">‹</button><strong>${P.m.long(ui.month)}</strong>
  <button data-act="month" data-v="1" aria-label="Další měsíc" ${ui.month >= lastMonth() ? 'disabled' : ''}>›</button></div>`;
const lastMonth = () => [today().slice(0, 7), ...(db.recs[0] ? [db.recs[0].date.slice(0, 7)] : [])].sort().pop();

const recRow = r => {
  const c = catMap.get(r.cat), plus = c.type === 'prijem';
  const sub = [db.persons.length > 1 && !ui.person ? personName(r.person) : '', r.cur !== db.cur ? moneyIn(r.cents, r.cur) : '', r.note].filter(Boolean).join(' · ') || TYPES[c.type].one;
  return `<button class="rec" data-act="edit" data-v="${esc(r.id)}"><span class="ico">${esc(c.icon)}</span>
    <span class="txt"><span>${esc(c.name)}</span><span class="sub">${esc(sub)}</span></span>
    <span class="num">${plus ? '+' : '−'}${money(val(r))}</span></button>`;
};

function viewHome() {
  if (!db.recs.length) return `<h1>Domácí kasa</h1><div class="card empty"><h2>Zatím tu nic není</h2>
    <p>Klepněte dole na „Zapsat“ a přidejte první nákup nebo výplatu.</p>
    ${inCloud() ? '' : '<button class="btn" data-act="demo-on">Nejdřív si prohlédnout ukázku</button>'}</div>`;
  const recs = inPeriod('m', ui.month), t = byType(recs), n = net(recs);
  const cats = groupCats(recs.filter(r => typeOf(r) !== 'prijem')), max = cats[0]?.cents, out = outOf(t);
  const ps = ui.person ? [] : groupPersons(recs), pmax = Math.max(1, ...ps.flatMap(p => [p.plus, p.minus]));
  return `${personBar()}${monthBar()}
  <section class="card"><div class="sub">${n < 0 ? 'Tento měsíc chybí' : 'Za měsíc zůstalo'}</div>
    <div class="hero ${n < 0 ? 'neg' : ''}">${money(n)}</div>
    <div class="total"><span class="sub">${ui.person ? `${esc(personName(ui.person))} za celou dobu` : 'V kase celkem'}</span><b class="num">${money((ui.person ? 0 : conv(db.start, db.startCur, db.cur, db.rate)) + net(shown()))}</b></div></section>
  <div class="tiles">${['prijem', ...OUT].map(k => `<button class="tile" data-act="show-type" data-v="${k}">
    <span class="sub"><i class="dot" style="background:var(--${k})"></i>${TYPES[k].many}</span><b>${money(t[k])}</b></button>`).join('')}</div>
  ${ps.length > 1 ? `<section class="card"><h2>Podle osob</h2><p class="sub">Klepněte na osobu a uvidíte jen její záznamy.</p>${ps.map(p => `
    <button class="cmp who" data-act="person" data-v="${esc(p.id)}"><span class="row-head"><b>${esc(personName(p.id))}</b><span class="sub num">${signed(p.plus - p.minus)}</span></span>
    ${[['Příjmy', p.plus, 'prijem'], ['Odešlo', p.minus, 'vydavok']].map(([n, v, t]) => `<span class="line3"><span class="sub">${n}</span><span class="track">${v ? `<i style="width:${v / pmax * 100}%;background:var(--${t})"></i>` : ''}</span><span class="num">${money(v)}</span></span>`).join('')}</button>`).join('')}</section>` : ''}
  ${cats.length ? `<section class="card"><h2>Kam šly peníze</h2>${cats.slice(0, 6).map(({ c, cents }) => `
    <div class="hbar"><div class="row-head"><span>${esc(c.icon)} ${esc(c.name)}</span><span class="num">${money(cents)} <span class="sub">${Math.round(cents / out * 100)} %</span></span></div>
    <div class="track"><i style="width:${cents / max * 100}%;background:var(--${c.type})"></i></div></div>`).join('')}</section>` : ''}
  <div class="row-head"><h2>Poslední záznamy</h2><button class="link" data-act="show-type" data-v="">Všechny</button></div>
  ${recs.length ? `<div class="list">${recs.slice(0, 5).map(recRow).join('')}</div>` : '<p class="sub">V tomto měsíci nejsou žádné záznamy.</p>'}`;
}
function groupPersons(recs) {
  const m = new Map(db.persons.filter(p => !p.hidden).map(p => [p.id, { id: p.id, plus: 0, minus: 0 }]));
  for (const r of recs) { if (!m.has(r.person)) m.set(r.person, { id: r.person, plus: 0, minus: 0 }); m.get(r.person)[typeOf(r) === 'prijem' ? 'plus' : 'minus'] += val(r); }
  return [...m.values()];
}
function groupCats(recs) {
  const m = new Map();
  for (const r of recs) m.set(r.cat, (m.get(r.cat) || 0) + val(r));
  return [...m].map(([id, cents]) => ({ c: catMap.get(id), cents })).sort((a, b) => b.cents - a.cents);
}

function viewRecs() {
  return `<h1>Záznamy</h1>${personBar()}${monthBar()}<div class="filters">
    <select data-set="type" aria-label="Druh">${[['', 'Vše'], ...Object.entries(TYPES).map(([k, t]) => [k, t.many])].map(([k, n]) => opt(k, n, ui.type)).join('')}</select>
    <input type="search" id="q" placeholder="Hledat" aria-label="Hledat v měsíci" value="${esc(ui.q)}"></div><div id="recs">${recList()}</div>`;
}
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function recList() {
  const q = plain(ui.q.trim());
  const recs = inPeriod('m', ui.month).filter(r => (!ui.type || typeOf(r) === ui.type) && (!q || plain(catMap.get(r.cat).name + ' ' + r.note).includes(q)));
  if (!recs.length) return '<div class="empty"><p>Nic se nenašlo.</p></div>';
  const days = new Map();
  for (const r of recs) days.set(r.date, [...(days.get(r.date) || []), r]);
  return [...days].map(([d, rs]) => {
    const x = toDate(d), name = d === today() ? 'dnes' : d === addDays(today(), -1) ? 'včera' : DAYS[x.getDay()];
    return `<div class="day"><span>${name}, ${x.getDate()}. ${x.getMonth() + 1}.</span><span class="num">${signed(net(rs))}</span></div><div class="list">${rs.map(recRow).join('')}</div>`;
  }).join('');
}
const opt = (v, n, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(n)}</option>`;
const seg = (key, items, cur) => items.map(([v, n]) => `<button type="button" data-act="${key}" data-v="${v}" aria-pressed="${v === cur}">${n}</button>`).join('');

/* ---------- Grafy ---------- */
function viewCharts() {
  const u = P[ui.unit], now = u.key(today());
  ui.a ??= now; ui.b ??= u.shift(now, -1);
  const use = new Set([...activePersons().filter(p => !ui.person || p.id === ui.person).flatMap(p => catsOf(p.id).map(c => c.id)), ...shown().map(r => r.cat)]), offered = db.cats.filter(c => use.has(c.id));
  if (!use.has(ui.trend) && offered.length) ui.trend = offered[0].id;
  const keys = Array.from({ length: 24 }, (_, i) => u.shift(now, -i));
  const pick = (name, cur, label) => `<select data-set="${name}" aria-label="${label}">${keys.map(k => opt(k, u.long(k), cur)).join('')}</select>`;
  return `<h1>Grafy</h1>${personBar()}
  <div class="filters"><div class="seg">${seg('unit', [['w', 'Týdny'], ['m', 'Měsíce']], ui.unit)}</div>
    <select data-set="count" aria-label="Počet období">${(ui.unit === 'm' ? [6, 12] : [8, 12]).map(n => opt(String(n), `posledních ${n}`, String(ui.count))).join('')}</select></div>
  <section class="card" style="margin-top:12px"><h2>Příjmy a výdaje</h2><p class="sub">Klepněte na sloupec a uvidíte částky.</p><div id="c-flow"></div></section>
  <section class="card"><h2>Porovnání podle kategorií</h2>
    <div class="pair"><i class="dot" style="background:var(--naklad)"></i>${pick('a', ui.a, 'První období')}<i class="dot" style="background:var(--muted-bar)"></i>${pick('b', ui.b, 'Druhé období')}</div>
    <select data-set="cmp" aria-label="Co porovnat">${[['out', 'Vše, co odešlo'], ...Object.entries(TYPES).map(([k, t]) => [k, t.many])].map(([k, n]) => opt(k, n, ui.cmp)).join('')}</select>
    ${compare()}</section>
  <section class="card"><h2>Vývoj jedné kategorie</h2>
    <select data-set="trend" aria-label="Kategorie" style="margin-top:8px">${Object.entries(TYPES).map(([k, t]) => `<optgroup label="${t.many}">${offered.filter(c => c.type === k).map(c => opt(c.id, `${c.icon} ${c.name}`, ui.trend)).join('')}</optgroup>`).join('')}</select>
    <div id="c-trend"></div></section>`;
}
function compare() {
  const u = P[ui.unit];
  const pickRecs = k => inPeriod(ui.unit, k).filter(r => ui.cmp === 'out' ? typeOf(r) !== 'prijem' : typeOf(r) === ui.cmp);
  const A = new Map(groupCats(pickRecs(ui.a)).map(x => [x.c.id, x.cents])), B = new Map(groupCats(pickRecs(ui.b)).map(x => [x.c.id, x.cents]));
  const rows = [...new Set([...A.keys(), ...B.keys()])].map(id => ({ c: catMap.get(id), a: A.get(id) || 0, b: B.get(id) || 0 })).sort((x, y) => Math.max(y.a, y.b) - Math.max(x.a, x.b));
  if (!rows.length) return '<p class="empty sub">V těchto obdobích nejsou žádné záznamy.</p>';
  const max = Math.max(...rows.flatMap(r => [r.a, r.b])), ta = sum([...A.values()]), tb = sum([...B.values()]);
  const diff = d => d === 0 ? 'stejně' : `${d > 0 ? '▲' : '▼'} ${signed(d)}`;
  const now = u.key(today());
  const line = (v, col) => `<div class="line"><div class="track">${v ? `<i style="width:${v / max * 100}%;background:${col}"></i>` : ''}</div><span class="num">${money(v)}</span></div>`;
  return `<div class="read"><div class="row-head"><span>Celkem</span><b class="num">${diff(ta - tb)}</b></div><span class="num">${money(ta)}</span> oproti <span class="num">${money(tb)}</span><br>
    ${ui.a === now || ui.b === now ? '<span class="sub">Aktuální období ještě neskončilo.</span>' : ''}</div><div style="margin-top:12px">
    ${rows.map(r => `<div class="cmp"><div class="row-head"><span>${esc(r.c.icon)} ${esc(r.c.name)}</span><span class="sub num">${diff(r.a - r.b)}</span></div>
      ${line(r.a, 'var(--naklad)')}${line(r.b, 'var(--muted-bar)')}</div>`).join('')}</div>`;
}
function drawCharts() {
  const u = P[ui.unit], now = u.key(today());
  const keys = Array.from({ length: ui.count }, (_, i) => u.shift(now, i - ui.count + 1));
  const groups = new Map(keys.map(k => [k, []]));
  for (const r of shown()) groups.get(u.key(r.date))?.push(r);
  const flow = keys.map(k => byType(groups.get(k)));
  columns($('#c-flow'), 'flow', keys, flow.map(t => [[['prijem', t.prijem]], OUT.map(k => [k, t[k]])]),
    i => [['Příjmy', flow[i].prijem], ...OUT.map(k => [TYPES[k].many, flow[i][k]]), ['Zůstalo', flow[i].prijem - outOf(flow[i])]], ['prijem', ...OUT]);
  if (!catMap.has(ui.trend)) ui.trend = db.cats[0].id;
  const type = catMap.get(ui.trend).type, vals = keys.map(k => sum(groups.get(k).filter(r => r.cat === ui.trend).map(val)));
  // Priemer len z ukončených období, od prvého záznamu v kase.
  const mine = shown(), first = mine.length ? u.key(mine[mine.length - 1].date) : now, done = vals.filter((_, i) => keys[i] >= first && keys[i] < now);
  columns($('#c-trend'), 'trend', keys, vals.map(v => [[[type, v]]]), i => [[catMap.get(ui.trend).name, vals[i]], ...(done.length ? [['Průměr', Math.round(sum(done) / done.length)]] : [])], []);
}
/** Stĺpcový graf. data[i] = zoznam stĺpcov, stĺpec = [[druh, centy], …] poskladané na seba. */
function columns(el, id, keys, data, info, legend) {
  const u = P[ui.unit], W = Math.max(260, el.clientWidth), H = 210, L = 52, T = 10, B = 24, ih = H - T - B;
  const top = Math.max(0, ...data.flat().map(col => sum(col.map(s => s[1])))) / 100;
  if (!top) { el.innerHTML = '<p class="empty sub">V tomto období nejsou žádné záznamy.</p>'; return; }
  const raw = top / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 2.5, 5, 10].find(m => m * mag >= raw) * mag);
  const max = Math.ceil(top / step) * step, y = v => T + ih - v / max * ih, band = (W - L) / keys.length;
  const n = data[0].length, bw = Math.min(n === 1 ? 24 : 18, (band - 6 - 2 * (n - 1)) / n);
  const tick = v => max >= 10000 ? (v ? `${(v / 1000).toLocaleString('cs')} tis.` : '0') : v.toLocaleString('cs');
  let svg = '';
  for (let v = 0; v <= max + step / 2; v += step) svg += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(${v ? '--line' : '--axis'})"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${tick(v)}</text>`;
  const every = Math.ceil((ui.unit === 'w' ? 36 : 26) / band);
  let hits = '';
  data.forEach((cols, i) => {
    const mid = L + band * (i + .5), x0 = mid - (n * bw + 2 * (n - 1)) / 2;
    cols.forEach((col, j) => {
      const x = x0 + j * (bw + 2), parts = col.filter(s => s[1] > 0);
      let base = 0;
      parts.forEach(([type, c], p) => {
        const lo = y(base / 100) - (p ? 2 : 0), hi = Math.min(y((base + c) / 100), lo - 1), r = p === parts.length - 1 ? Math.min(4, lo - hi, bw / 2) : 0;
        svg += `<path fill="var(--${type})" d="M${x} ${lo}V${hi + r}q0 ${-r} ${r} ${-r}H${x + bw - r}q${r} 0 ${r} ${r}V${lo}z"/>`;
        base += c;
      });
    });
    if ((keys.length - 1 - i) % every === 0) svg += `<text x="${mid}" y="${H - 6}" text-anchor="middle">${u.short(keys[i])}</text>`;
    hits += `<rect class="hit" tabindex="0" role="button" data-i="${i}" x="${L + band * i}" y="0" width="${band}" height="${H}" rx="6" aria-label="${esc(u.long(keys[i]) + ': ' + info(i).map(([a, b]) => `${a} ${money(b)}`).join(', '))}"/>`;
  });
  el.innerHTML = `${legend.length ? `<div class="legend">${legend.map(k => `<span><i class="dot" style="background:var(--${k})"></i>${TYPES[k].many}</span>`).join('')}</div>` : ''}
    <div class="read"></div><svg class="chart" viewBox="0 0 ${W} ${H}" height="${H}">${svg}${hits}</svg>
    <details><summary>Zobrazit jako tabulku</summary><div class="scroll"><table><tr><th>Období</th>${info(0).map(r => `<th>${esc(r[0])}</th>`).join('')}</tr>
    ${keys.map((k, i) => `<tr><td>${u.long(k)}</td>${info(i).map(r => `<td>${money(r[1])}</td>`).join('')}</tr>`).reverse().join('')}</table></div></details>`;
  const select = i => {
    ui.picks[id] = keys[i];
    el.querySelectorAll('.hit').forEach(h => h.classList.toggle('on', +h.dataset.i === i));
    el.querySelector('.read').innerHTML = `<b>${u.long(keys[i])}</b><dl>${info(i).map(([a, b]) => `<div><dt>${esc(a)}</dt><dd class="num">${money(b)}</dd></div>`).join('')}</dl>`;
  };
  for (const ev of ['click', 'pointerover', 'focusin']) el.querySelector('svg').addEventListener(ev, e => { const h = e.target.closest('.hit'); if (h) select(+h.dataset.i); });
  const kept = keys.indexOf(ui.picks[id]);
  select(kept >= 0 ? kept : keys.length - 1);
}

/* ---------- Viac ---------- */
let installEvt = null;
function viewMore() {
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const last = Number(localStorage.getItem(KEY + '-zaloha'));
  const how = installEvt ? '<button class="btn main" data-act="install">Nainstalovat</button>'
    : ios ? '<p>V Safari klepněte na <b>Sdílet</b> a potom na <b>Přidat na plochu</b>. Zapisovat začněte až v aplikaci z plochy, má vlastní data.</p>'
      : '<p>V nabídce prohlížeče (⋮) zvolte <b>Přidat na plochu</b> nebo <b>Nainstalovat aplikaci</b>.</p>';
  return `<h1>Více</h1>
  ${installed ? '' : `<section class="card"><h2>Aplikace na ploše</h2>${how}</section>`}
  <a class="btn" style="margin:0 0 14px;text-align:center;text-decoration:none;color:inherit;line-height:30px" href="navod.html">Návod k použití</a>
  ${houseCard()}
  <section class="card"><h2>Osoby</h2><p class="sub">Ke každé osobě se zapisuje zvlášť, přehled umí ukázat všechny dohromady.</p><div class="list">
    ${activePersons().map(p => `<button class="rec" data-act="person-edit" data-v="${esc(p.id)}"><span class="ico">👤</span><span class="txt"><span>${esc(p.name)}</span></span><span class="sub">Upravit</span></button>`).join('')}
    </div><button class="btn" data-act="person-new">+ Přidat osobu</button></section>
  <section class="card"><h2>Měna a kurz</h2><p class="sub">V hlavní měně se ukazují součty a grafy. Zapisovat můžete v korunách i eurech.</p>
    <select data-set="cur" aria-label="Hlavní měna" style="margin-top:10px">${Object.entries(CURRENCIES).map(([k, [sym, n]]) => opt(k, `${n} (${sym})`, db.cur)).join('')}</select>
    <button class="btn" data-act="rate">${rateText(db.rate)} – změnit</button></section>
  <section class="card"><h2>Počáteční stav</h2><p class="sub">Kolik peněz máte před prvním záznamem (hotovost a účet). Přičte se k částce „V kase celkem“.</p>
    <button class="btn" data-act="start">${moneyIn(db.start, db.startCur)} – změnit</button></section>
  ${catCard()}
  <section class="card"><h2>Záloha</h2><p class="sub">${inCloud() ? 'Data domácnosti jsou na internetu i v telefonu. Záloha je kopie pro jistotu.' : 'Data jsou jen v tomto zařízení. Jednou za čas si uložte zálohu, třeba do e-mailu nebo na disk.'}<br>
    ${last ? `Poslední záloha: ${new Date(last).toLocaleDateString('cs')}` : 'Zatím bez zálohy.'}</p>
    <button class="btn main" data-act="backup">Uložit zálohu</button>
    <button class="btn" data-act="restore">Načíst zálohu</button>
    <p class="sub" style="margin-top:8px">Načtení data doplní, nic nesmaže.</p>
    <button class="btn" data-act="csv">Tabulka pro Excel (CSV)</button></section>`;
}
/** Komu sa práve upravuje zoznam kategórií. */
const catPerson = () => [ui.catPerson, myPerson(), localStorage.getItem(KEY + '-osoba')].find(id => activePersons().some(p => p.id === id)) || (activePersons()[0] || db.persons[0]).id;
function catCard() {
  const who = catPerson(), ps = activePersons();
  return `<section class="card"><h2>Kategorie</h2><p class="sub">${ps.length > 1 ? 'Každá osoba má vlastní seznam. ' : ''}Klepnutím kategorii přejmenujete nebo odstraníte.</p>
    ${ps.length > 1 ? `<select data-set="catPerson" aria-label="Čí kategorie" style="margin-top:10px">${ps.map(p => opt(p.id, p.name, who)).join('')}</select>` : ''}
    <div class="seg types" style="margin:10px 0">${seg('cat-type', Object.entries(TYPES).map(([k, t]) => [k, t.many]), ui.catType)}</div>
    <div class="list">${catsOf(who).filter(c => c.type === ui.catType).map(c => `<button class="rec" data-act="cat" data-v="${esc(c.id)}"><span class="ico">${esc(c.icon)}</span><span class="txt"><span>${esc(c.name)}</span></span><span class="sub">Upravit</span></button>`).join('') || '<p class="sub">Zatím žádná kategorie.</p>'}</div>
    <button class="btn" data-act="cat-new">+ Přidat kategorii</button></section>`;
}
async function saveFile(name, type, text) {
  const file = new File([text], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
const realRecs = () => db.recs.filter(r => !r.demo);
async function backup() {
  if (await saveFile(`domaci-kasa-${today()}.json`, 'application/json', JSON.stringify({ app: KEY, ...db, persons: db.persons.filter(p => !p.demo), recs: realRecs() }, null, 1))) {
    localStorage.setItem(KEY + '-zaloha', Date.now());
    render(); toast('Záloha je připravená.');
  }
}
function csv() {
  const cell = s => { s = String(s); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = realRecs().map(r => { const c = catMap.get(r.cat); const k = c.type === 'prijem' ? 1 : -1, n = x => (k * x / 100).toFixed(2).replace('.', ','); return [r.date, personName(r.person), TYPES[c.type].one, c.name, r.note].map(cell).concat(n(val(r)), n(r.cents), r.cur, String(r.rate).replace('.', ',')).join(';'); });
  return '\ufeff' + [`Datum;Osoba;Druh;Kategorie;Poznámka;Částka (${db.cur});Zapsaná částka;Měna;Kurz CZK za EUR`, ...rows].join('\r\n');
}
/** Zlúči zálohu: pri rovnakom zázname vyhráva novšia úprava. */
function restore(text) {
  let d;
  try { d = JSON.parse(text); } catch { /* ohlási sa nižšie */ }
  if (d?.app !== KEY || !Array.isArray(d.cats) || !Array.isArray(d.recs)) return toast('Toto není záloha z Domácí kasy.');
  const merge = (mine, theirs) => { const m = new Map(mine.map(x => [x.id, x])); for (const x of theirs) if (!m.has(x.id) || x.upd > m.get(x.id).upd) m.set(x.id, x); return [...m.values()]; };
  const before = realRecs().length, fresh = !before && !inCloud(), b = build({ ...d, persons: d.persons?.length ? d.persons : db.persons });
  commit(() => {
    db.persons = merge(fresh ? [] : db.persons, b.persons);
    db.cats = merge(db.cats, b.cats);
    db.recs = merge(db.recs, b.recs);
    if (fresh) Object.assign(db, { cur: b.cur, rate: b.rate });
    if (!db.start) Object.assign(db, { start: b.start, startCur: b.startCur });
    loadFailed = false;
  });
  toast(`Hotovo, přibylo záznamů: ${realRecs().length - before}`);
}

/* ---------- Formuláre ---------- */
const sheet = $('#sheet');
let form = null, onSave = null, onBack = null;
const head = t => `<div class="sheet-head"><h2>${t}</h2><button type="button" class="x" data-act="close" aria-label="Zavřít">×</button></div>`;
function openSheet(html, save, back = null) {
  onSave = save; onBack = back;
  sheet.innerHTML = `<form novalidate>${html}</form>`;
  if (!sheet.open) sheet.showModal();
}
const fail = msg => { sheet.querySelector('.err').textContent = msg; };
const centsText = c => c ? (c / 100).toFixed(c % 100 ? 2 : 0).replace('.', ',') : '';

/** draft = rozpísaný záznam, ku ktorému sa vraciame po pridaní kategórie. */
function openRecord(r, draft) {
  const last = localStorage.getItem(KEY + '-osoba'), ps = activePersons();
  form = r ? { id: r.id, type: typeOf(r), cat: r.cat, person: r.person, cur: r.cur, rate: r.rate } : { id: null, cur: db.cur, rate: db.rate, person: [ui.person, inCloud() ? myPerson() : last].find(id => ps.some(p => p.id === id)) || ps[0]?.id || db.persons[0].id, type: TYPES[ui.type] && ui.tab === 'recs' ? ui.type : 'vydavok', cat: null };
  openSheet(`${head(r ? 'Upravit záznam' : 'Nový záznam')}
    <div class="seg types" id="f-types"></div>
    <div class="amount"><input id="f-sum" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="Částka" value="${centsText(r?.cents)}"><span class="seg cur" id="f-cur"></span></div>
    <p class="sub hint" id="f-conv" aria-live="polite"></p><div id="f-who"></div>
    <p class="sub hint" id="f-hint"></p><div class="cats" id="f-cats"></div>
    <div class="two"><label class="f">Datum<input type="date" id="f-date" value="${r?.date || today()}"></label>
    <label class="f">Poznámka<input type="text" id="f-note" maxlength="120" autocomplete="off" placeholder="nepovinné" value="${esc(r?.note || '')}"></label></div>
    <p class="err" role="alert"></p><button class="btn main">Uložit</button>
    ${r ? '<button type="button" class="btn del" data-act="del">Smazat záznam</button>' : ''}`, saveRecord);
  if (draft) { form = draft.form; for (const k of ['sum', 'date', 'note']) $('#f-' + k).value = draft[k]; }
  drawForm();
  if (!r && !draft) $('#f-sum').focus();
}
/** Ponuka osoby, ktorej záznam patrí; pri úprave aj pôvodná kategória, hoci ju už v zozname nemá. */
function formCats() {
  const mine = catsOf(form.person).filter(c => c.type === form.type), now = catMap.get(form.cat);
  return now && now.type === form.type && !mine.includes(now) ? [now, ...mine] : mine;
}
function drawForm() {
  $('#f-types').innerHTML = seg('f-type', Object.entries(TYPES).map(([k, t]) => [k, t.one]), form.type);
  $('#f-cur').innerHTML = seg('f-cur', Object.entries(CURRENCIES).map(([k, c]) => [k, c[0]]), form.cur);
  const ps = db.persons.filter(p => !p.hidden || p.id === form.person);
  $('#f-who').innerHTML = ps.length < 2 ? '' : `<div class="people" role="group" aria-label="Osoba">${ps.map(p => `<button type="button" data-act="f-person" data-v="${esc(p.id)}" aria-pressed="${p.id === form.person}">${esc(p.name)}</button>`).join('')}</div>`;
  drawConv();
  $('#f-hint').textContent = TYPES[form.type].hint;
  $('#f-cats').innerHTML = formCats().map(c =>
    `<button type="button" data-act="f-cat" data-v="${esc(c.id)}" aria-pressed="${c.id === form.cat}"><span>${esc(c.icon)}</span>${esc(c.name)}</button>`).join('') + '<button type="button" data-act="f-cat-new"><span>＋</span>Přidat</button>';
}
/** Pod sumou v druhej mene ukáže prepočet. */
function drawConv() {
  const other = form.cur !== db.cur, c = parseAmount($('#f-sum').value);
  $('#f-conv').textContent = !other ? '' : `${c ? `= ${money(conv(c, form.cur, db.cur, form.rate))}, ` : ''}kurz ${rateText(form.rate)}`;
}
function saveRecord() {
  const cents = parseAmount($('#f-sum').value), date = $('#f-date').value;
  if (!cents) { $('#f-sum').focus(); return fail('Zadejte částku, například 250'); }
  if (!form.cat) return fail('Vyberte kategorii');
  if (!validDate(date)) return fail('Vyberte datum');
  const old = db.recs.find(r => r.id === form.id);
  const rec = cleanRec({ id: form.id || uid(), cat: form.cat, person: form.person, cents, cur: form.cur, rate: form.rate, date, note: $('#f-note').value.trim(), upd: Date.now(), demo: old?.demo });
  commit(() => { db.recs = db.recs.filter(r => r.id !== rec.id).concat(rec); });
  sheet.close();
  navigator.storage?.persist?.();
  localStorage.setItem(KEY + '-osoba', rec.person);
  toast(`Uloženo: ${catMap.get(rec.cat).name} ${moneyIn(cents, rec.cur)}`);
}
function deleteRecord() {
  const old = db.recs.find(r => r.id === form.id);
  commit(() => { db.recs = db.recs.filter(r => r !== old); });
  sheet.close();
  toast('Záznam smazán.', () => commit(() => { db.recs.push(old); }));
}
/** Formulár kategórie osoby who; done(id) sa zavolá po uložení, back pri zatvorení bez uloženia. */
function openCat(c, type, who, done = () => sheet.close(), back = null) {
  openSheet(`${head(c ? 'Upravit kategorii' : `Nová kategorie: ${TYPES[type].many}`)}
    <div class="cat-new"><span id="c-icon" aria-hidden="true">${esc(c?.icon || ICON_DEFAULT[type])}</span>
    <label class="f">Název<input type="text" id="c-name" maxlength="40" autocomplete="off" value="${esc(c?.name || '')}"></label></div>
    <p class="sub hint">Ikona se vybere sama podle názvu.</p>
    <p class="err" role="alert"></p><button class="btn main">Uložit</button>
    ${c ? '<button type="button" class="btn del" data-act="cat-del">Odstranit ze seznamu</button><p class="sub hint">Staré záznamy v této kategorii zůstanou.</p>' : ''}`, () => {
    const name = $('#c-name').value.trim();
    if (!name) return fail('Zadejte název');
    if (catsOf(who).some(x => x.id !== c?.id && x.type === type && plain(x.name) === plain(name))) return fail('Takovou kategorii už máte');
    done(saveCat(who, c && catMap.get(c.id), type, name));
  }, back);
  form = { catId: c?.id, who, catType: type };
  if (!c) $('#c-name').focus();
}
/** Pridá alebo premenuje kategóriu iba tejto osobe a vráti jej id. */
function saveCat(who, c, type, name) {
  const same = db.cats.find(x => x.id !== c?.id && x.type === type && plain(x.name) === plain(name));
  const shared = c && (db.recs.some(r => r.cat === c.id && r.person !== who) || activePersons().some(p => p.id !== who && catsOf(p.id).includes(c)));
  const now = Date.now();
  let id = same?.id;
  commit(() => {
    // Kategóriu, ktorú nepoužíva nikto iný, stačí premenovať.
    if (c && !same && (!shared || plain(c.name) === plain(name))) { Object.assign(c, { name, icon: iconFor(name, type), upd: now }); id = c.id; return; }
    // Inak dostane osoba vlastnú (alebo už existujúcu rovnakého mena) a jej záznamy sa presunú; ostatným sa nič nezmení.
    const ids = catsOf(who).map(x => x.id);
    if (!id) { id = uid(); db.cats.push({ id, type, icon: iconFor(name, type), name, hidden: false, upd: now, own: true }); }
    if (c) { ids.splice(ids.indexOf(c.id), 1, id); for (const r of db.recs) if (r.cat === c.id && r.person === who) Object.assign(r, { cat: id, upd: now }); } else ids.push(id);
    Object.assign(db.persons.find(p => p.id === who), { cats: [...new Set(ids)], upd: now });
  });
  return id;
}
/** Nastaví osobe zoznam kategórií. */
const setCats = (who, ids) => commit(() => { Object.assign(db.persons.find(p => p.id === who), { cats: ids, upd: Date.now() }); });
function openStart() {
  openSheet(`${head('Počáteční stav')}<div class="amount"><input id="s-sum" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="Počáteční stav " value="${db.start < 0 ? '−' : ''}${centsText(Math.abs(db.start))}"><span class="seg cur" id="f-cur"></span></div>
    <p class="err" role="alert"></p><button class="btn main">Uložit</button>`, () => {
    const text = $('#s-sum').value.trim(), minus = /^[-−]/.test(text), v = text ? parseAmount(text.replace(/^[-−]/, '')) : 0;
    if (v === null) return fail('Zadejte částku, například 5000');
    commit(() => { db.start = minus ? -v : v; db.startCur = form.cur; });
    sheet.close();
  });
  form = { cur: db.startCur };
  $('#f-cur').innerHTML = seg('s-cur', Object.entries(CURRENCIES).map(([k, c]) => [k, c[0]]), form.cur);
}
function openRate() {
  openSheet(`${head('Kurz eura')}<div class="amount"><span class="sub">1 € =</span><input id="r-rate" inputmode="decimal" autocomplete="off" aria-label="Kč za 1 euro" value="${String(db.rate).replace('.', ',')}"><span>Kč</span></div>
    <p class="sub hint">Nový kurz platí pro nové záznamy. Starší si nechají ten původní.</p>
    <p class="err" role="alert"></p><button class="btn main">Uložit</button>`, () => {
    const v = Number($('#r-rate').value.replace(/\s/g, '').replace(',', '.'));
    if (!(v >= 1 && v <= 1000)) return fail('Zadejte kurz, například 24,5');
    commit(() => { db.rate = v; });
    sheet.close();
  });
}
function openPerson(p) {
  openSheet(`${head(p ? 'Upravit osobu' : 'Nová osoba')}
    <label class="f">Jméno<input type="text" id="p-name" maxlength="40" autocomplete="off" value="${esc(p?.name || '')}"></label>
    <p class="err" role="alert"></p><button class="btn main">Uložit</button>
    ${p && activePersons().length > 1 ? '<button type="button" class="btn del" data-act="person-del">Odebrat osobu</button><p class="sub hint">Její záznamy zůstanou v přehledu.</p>' : ''}`, () => {
    const name = $('#p-name').value.trim();
    if (!name) return fail('Zadejte jméno');
    if (activePersons().some(x => x.id !== p?.id && plain(x.name) === plain(name))) return fail('Taková osoba už existuje');
    commit(() => { if (p) Object.assign(db.persons.find(x => x.id === p.id), { name, upd: Date.now() }); else db.persons.push({ id: uid(), name, hidden: false, upd: Date.now() }); });
    sheet.close();
  });
  form = { personId: p?.id };
}

let toastTimer;
function toast(msg, undo) {
  const t = $('#toast');
  t.textContent = msg;
  if (undo) { const b = Object.assign(document.createElement('button'), { textContent: 'Zpět' }); b.onclick = () => { t.classList.remove('on'); undo(); }; t.append(b); }
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), undo ? 7000 : 2800);
}

/* ---------- Účet a spoločná domácnosť ---------- */
const CONF = window.FIREBASE_CONFIG || null, MODE = KEY + '-rezim', HID = KEY + '-domacnost';
const cl = { api: null, ready: false, user: null, houses: null, hid: null, parts: null, error: '', denied: new Set() };
let stopUser = null, stopHouse = null;
/** Účet je voliteľný: kto už má záznamy v zariadení, zostáva bez účtu, kým si ho sám nezapne. */
const inCloud = () => !!CONF && (localStorage.getItem(MODE) || (realRecs().length && !cl.user ? 'local' : 'cloud')) === 'cloud';
const member = () => cl.parts?.members.find(m => m.id === cl.user?.uid);
const myPerson = () => member()?.person;
function screen() {
  if (!inCloud()) return 'app';
  if (cl.error || !cl.ready) return 'wait';
  if (!cl.user) return 'login';
  if (!cl.houses) return 'wait';
  if (!cl.hid || ui.house === 'add') return 'house';
  if (!cl.parts) return 'wait';
  return db.persons.some(p => p.id === myPerson()) ? 'app' : 'who';
}
const ERR = {
  'auth/invalid-credential': 'Jméno nebo heslo nesedí.', 'auth/user-not-found': 'Jméno nebo heslo nesedí.', 'auth/wrong-password': 'Jméno nebo heslo nesedí.',
  'auth/email-already-in-use': 'Toto jméno už někdo používá.', 'auth/invalid-email': 'Jméno smí mít jen písmena, číslice, tečku a pomlčku.',
  'auth/weak-password': 'Heslo je příliš slabé.', 'auth/too-many-requests': 'Příliš mnoho pokusů, zkuste to za chvíli.',
  'auth/popup-blocked': 'Prohlížeč zablokoval okno Googlu.', 'auth/popup-closed-by-user': 'Přihlášení bylo zavřeno.', 'auth/cancelled-popup-request': 'Přihlášení bylo zavřeno.',
  'auth/network-request-failed': 'Nejste připojeni k internetu.', unavailable: 'Server neodpovídá. Zkontrolujte připojení k internetu.',
  'bad-code': 'Domácnost s tímto kódem neexistuje.', 'permission-denied': 'K tomu nemáte oprávnění.',
};
const errText = e => { console.error(e); return ERR[e?.code] || 'Něco se nepovedlo, zkuste to znovu.'; };

async function startCloud() {
  cl.error = '';
  try {
    cl.api ??= await import('./cloud.js');
    cl.api.connect(CONF, onUser);
  } catch (e) { cl.error = 'Nepodařilo se spojit se serverem.'; console.error(e); render(); }
}
function onUser(user) {
  stopUser?.(); stopHouse?.(); stopUser = stopHouse = null;
  Object.assign(cl, { ready: true, user, houses: null, hid: null, parts: null });
  if (user) stopUser = cl.api.watchUser(houses => {
    cl.houses = houses;
    const want = [cl.hid, localStorage.getItem(HID), ...Object.keys(houses)].find(h => h in houses && !cl.denied.has(h)) || null;
    if (want !== cl.hid) openHouse(want); else render();
  }, e => { cl.error = errText(e); render(); });
  render();
}
function openHouse(hid) {
  stopHouse?.(); stopHouse = null;
  Object.assign(cl, { hid, parts: null });
  ui.house = ''; ui.person = '';
  if (hid) {
    localStorage.setItem(HID, hid);
    stopHouse = cl.api.watch(hid, parts => {
      cl.parts = parts;
      db = build({ ...parts.meta, ...parts }); index();
      // počas písania neprekresľujeme hľadanie ani formuláre na obrazovke
      if (document.activeElement?.id === 'q') $('#recs').innerHTML = recList();
      else if (!document.activeElement?.closest('#view form')) { const y = scrollY; render(); scrollTo(0, y); }
    }, e => {
      if (e.code !== 'permission-denied' || cl.hid !== hid) return toast(errText(e));
      cl.denied.add(hid); // zoznam na serveri nemažeme, chyba môže byť dočasná
      openHouse(null); toast('Do této domácnosti už nemáte přístup.');
    });
  }
  render();
}
/** Spustí akciu formulára: zamkne tlačidlá a chybu ukáže pod ním. */
async function run(el, job) {
  const out = el?.querySelector('.err'), btns = el ? [...el.querySelectorAll('button')] : [];
  if (out) out.textContent = '';
  btns.forEach(b => { b.disabled = true; });
  try { return await job(); } catch (e) { const m = errText(e); if (out?.isConnected) out.textContent = m; else toast(m); } finally { btns.forEach(b => { b.disabled = false; }); }
}
const displayName = () => cl.user.displayName || (cl.user.email || '').split('@')[0] || 'Člen';

const viewWait = () => `<h1>Domácí kasa</h1><div class="card empty"><p>${esc(cl.error || 'Načítám domácnost…')}</p>
  ${cl.error ? '<button class="btn main" data-act="retry">Zkusit znovu</button>' : ''}<button class="btn" data-act="go-local">Pokračovat bez účtu</button></div>`;
function viewLogin() {
  const reg = ui.house === 'register';
  return `<h1>Domácí kasa</h1><form class="card" data-form="login"><h2>${reg ? 'Nový účet' : 'Přihlášení'}</h2>
    <label class="f" style="margin-top:12px">Jméno nebo e-mail<input type="text" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
    <label class="f">Heslo${reg ? ' (aspoň 8 znaků)' : ''}<input type="password" name="password" autocomplete="${reg ? 'new-password' : 'current-password'}" required></label>
    <label class="check"><input type="checkbox" name="keep" checked> Zůstat přihlášen na tomto zařízení</label>
    ${reg ? '<p class="sub">S e-mailem půjde zapomenuté heslo obnovit, se samotným jménem ne.</p>' : ''}
    <p class="err" role="alert"></p><button class="btn main">${reg ? 'Vytvořit účet' : 'Přihlásit se'}</button>
    <button type="button" class="btn" data-act="google">Pokračovat přes Google</button>
    <button type="button" class="btn del" style="color:var(--accent)" data-act="login-mode" data-v="${reg ? '' : 'register'}">${reg ? 'Už mám účet' : 'Nemám účet, vytvořit'}</button>
    ${reg ? '' : '<button type="button" class="btn del" style="color:var(--ink2);margin-top:0" data-act="forgot">Zapomenuté heslo</button>'}</form>
  <button class="btn del" style="color:var(--ink2)" data-act="go-local">Používat bez účtu, jen v tomto telefonu</button>`;
}
function viewHouse() {
  const own = localRecs();
  return `<h1>Domácnost</h1><form class="card" data-form="join"><h2>Připojit se kódem</h2><p class="sub">Kód vám pošle ten, kdo domácnost založil.</p>
    <label class="f" style="margin-top:10px">Kód domácnosti<input type="text" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDE-FGHJK" required></label>
    <p class="err" role="alert"></p><button class="btn main">Připojit se</button></form>
  <form class="card" data-form="create"><h2>Založit novou domácnost</h2>
    <label class="f" style="margin-top:10px">Název domácnosti<input type="text" name="name" maxlength="40" autocomplete="off" placeholder="např. Novákovi" required></label>
    <label class="f">Vaše jméno v domácnosti<input type="text" name="person" maxlength="40" autocomplete="off" value="${esc(cl.user.displayName?.split(' ')[0] || '')}" required></label>
    ${own ? `<label class="check"><input type="checkbox" name="move" checked> Přenést záznamy z tohoto telefonu (${own})</label>` : ''}
    <p class="err" role="alert"></p><button class="btn main">Založit domácnost</button></form>
  ${cl.hid ? '<button class="btn" data-act="house-back">Zpět</button>' : '<button class="btn del" style="color:var(--ink2)" data-act="logout">Odhlásit se</button>'}`;
}
const viewWho = () => `<h1>${esc(cl.parts.meta.name)}</h1><section class="card"><h2>Kdo jste?</h2><p class="sub">Vyberte svou osobu, nebo přidejte novou.</p>
  ${activePersons().filter(p => !cl.parts.members.some(m => m.person === p.id)).map(p => `<button class="btn" data-act="i-am" data-v="${esc(p.id)}">${esc(p.name)}</button>`).join('')}
  <form data-form="iam" style="margin-top:14px"><label class="f">Nová osoba<input type="text" name="person" maxlength="40" autocomplete="off" required></label>
  <p class="err" role="alert"></p><button class="btn main">Přidat a pokračovat</button></form></section>`;
const codeText = c => `${c.slice(0, 5)}-${c.slice(5)}`;
function houseCard() {
  if (!CONF) return '';
  if (!inCloud()) return `<section class="card"><h2>Společná domácnost</h2><p class="sub">S účtem uvidí záznamy celá rodina, každý na svém telefonu.</p><button class="btn main" data-act="go-cloud">Přihlásit se</button></section>`;
  const { meta, members } = cl.parts, boss = meta.owner === cl.user.uid, houses = Object.entries(cl.houses);
  return `<section class="card"><h2>Domácnost ${esc(meta.name)}</h2>
    ${houses.length > 1 ? `<select data-set="hid" aria-label="Domácnost" style="margin-top:8px">${houses.map(([h, n]) => opt(h, n, cl.hid)).join('')}</select>` : ''}
    <div class="read"><span class="sub">Kód pro připojení</span><div class="code">${codeText(meta.code)}</div><span class="sub">Kdo kód zná, uvidí všechny záznamy. Dávejte ho jen rodině.</span></div>
    <button class="btn main" data-act="code-share">Poslat kód</button>
    <details><summary>Přihlášení členové (${members.length})</summary><div class="list">${members.map(m => `<div class="rec"><span class="txt"><span>${esc(db.persons.find(p => p.id === m.person)?.name || m.name)}</span><span class="sub">${esc(m.name)}${m.id === meta.owner ? ' · správce' : ''}</span></span>
      ${boss && m.id !== cl.user.uid ? `<button class="link" data-act="kick" data-v="${esc(m.id)}">Odebrat</button>` : ''}</div>`).join('')}</div>
      ${boss ? '<button class="btn" data-act="code-new">Vytvořit nový kód</button>' : '<button class="btn del" data-act="leave">Opustit domácnost</button>'}
      <button class="btn" data-act="house-add">Další domácnost</button></details>
    <button class="btn" data-act="logout">Odhlásit se (${esc(displayName())})</button></section>`;
}
/** Záznamy uložené v zariadení bez účtu (v domácnosti sa nemenia). */
function localData() { try { const raw = JSON.parse(localStorage.getItem(KEY)); return raw && build(raw); } catch { return null; } }
const localRecs = () => localData()?.recs.filter(r => !r.demo).length || 0;

const cloudForms = {
  login: f => {
    const d = new FormData(f), name = d.get('username').trim(), pass = d.get('password'), reg = ui.house === 'register', out = f.querySelector('.err');
    if (name.length < 3) { out.textContent = 'Jméno musí mít aspoň 3 znaky'; return; }
    if (reg && pass.length < 8) { out.textContent = 'Heslo musí mít aspoň 8 znaků'; return; }
    if (!pass) { out.textContent = 'Zadejte heslo'; return; }
    localStorage.setItem(MODE, 'cloud');
    return run(f, () => cl.api[reg ? 'register' : 'login'](name, pass, !!d.get('keep')));
  },
  join: f => run(f, async () => { const hid = await cl.api.join(new FormData(f).get('code'), displayName().slice(0, 80)); cl.denied.delete(hid); cl.houses = { ...cl.houses, [hid]: cl.houses[hid] || '' }; openHouse(hid); }),
  create: f => {
    const d = new FormData(f), name = d.get('name').trim(), who = d.get('person').trim(), out = f.querySelector('.err');
    if (!name || !who) { out.textContent = 'Vyplňte název i jméno'; return; }
    return run(f, async () => {
      const src = d.get('move') ? localData() : null, base = src || build({});
      const first = { ...base.persons[0], name: who, hidden: false, upd: Date.now() }; delete first.demo;
      const hid = await cl.api.create({ name, person: first, memberName: displayName().slice(0, 80), meta: { cur: base.cur, rate: base.rate, start: base.start, startCur: base.startCur } });
      if (src) {
        const recs = src.recs.filter(r => !r.demo).map(r => r.person === 'ukazka' ? { ...r, person: first.id } : r);
        cl.api.push(hid, [...src.persons.slice(1).filter(p => !p.demo).map(p => ['persons', p.id, p]), ...src.cats.filter(c => c.upd).map(c => ['cats', c.id, c]), ...recs.map(r => ['recs', r.id, r])]).catch(e => toast(errText(e)));
      }
      cl.houses = { ...cl.houses, [hid]: name }; openHouse(hid); go('home');
    });
  },
  iam: f => {
    const name = new FormData(f).get('person').trim();
    if (!name) return;
    if (activePersons().some(p => plain(p.name) === plain(name))) { f.querySelector('.err').textContent = 'Taková osoba už existuje, vyberte ji v seznamu'; return; }
    const p = { id: uid(), name, hidden: false, upd: Date.now() };
    f.querySelector('input').blur();
    commit(() => { db.persons.push(p); });
    return run(null, () => cl.api.setMyPerson(cl.hid, p.id));
  },
};
const cloudActions = {
  retry: () => location.reload(),
  'go-local': () => { localStorage.setItem(MODE, 'local'); location.reload(); },
  'go-cloud': () => { localStorage.setItem(MODE, 'cloud'); location.reload(); },
  'login-mode': v => { ui.house = v; render(); },
  google: () => { localStorage.setItem(MODE, 'cloud'); return run($('[data-form=login]'), () => cl.api.google()); },
  forgot: () => {
    const f = $('[data-form=login]'), email = f.username.value.trim();
    if (!email.includes('@')) { f.querySelector('.err').textContent = 'Nahoru napište svůj e-mail. Účet jen se jménem obnovit nejde.'; return; }
    return run(f, async () => { await cl.api.reset(email); toast('Poslali jsme vám e-mail s odkazem.'); });
  },
  'i-am': v => run(null, () => cl.api.setMyPerson(cl.hid, v)),
  'house-add': () => { ui.house = 'add'; render(); scrollTo(0, 0); },
  'house-back': () => { ui.house = ''; render(); },
  'code-share': async () => {
    const code = codeText(cl.parts.meta.code), text = `Domácí kasa: připojte se do domácnosti ${cl.parts.meta.name} kódem ${code}\n${new URL('./', location.href).href}`;
    if (navigator.share) return navigator.share({ text }).catch(() => {});
    try { await navigator.clipboard.writeText(text); toast('Kód je zkopírovaný.'); } catch { toast(`Kód: ${code}`); }
  },
  'code-new': () => confirm('Vytvořit nový kód? Starý přestane platit, přihlášení členové zůstanou.') && run(null, () => cl.api.changeCode(cl.hid, cl.parts.meta.code)),
  kick: v => confirm('Odebrat člena? Ztratí přístup, jeho záznamy zůstanou. Kód domácnosti se změní.') && run(null, () => cl.api.removeMember(cl.hid, v, cl.parts.meta.code)),
  leave: () => confirm('Opustit domácnost? Vaše záznamy v ní zůstanou.') && run(null, () => { const hid = cl.hid; openHouse(null); return cl.api.leave(hid); }),
  logout: () => run(null, async () => {
    const user = cl.user;
    stopUser?.(); stopHouse?.();
    try { await cl.api.logout(); } catch (e) { onUser(user); throw e; } // bez internetu zostane prihlásený, aby sa nestratili zápisy
    location.reload();
  }),
};

/* ---------- Ukážkové údaje ---------- */
function demoOn() {
  const recs = [], now = today(), f = i => .75 + ((i * 37) % 50) / 100;
  const add = (cat, e, date, note = '', cur = db.cur) => { if (date <= now) recs.push({ id: uid(), cat, person: recs.length % 5 < 3 ? db.persons[0].id : 'ukazka', cents: Math.round(e * CURRENCIES[cur][2]) * 100, cur, rate: db.rate, date, note, upd: Date.now(), demo: true }); };
  for (let m = 0; m < 7; m++) {
    const k = P.m.shift(now.slice(0, 7), -m), d = n => `${k}-${pad(n)}`;
    add('vyplata', 1450, d(10)); add('vyplata', 980, d(12), 'druhá výplata'); add('pridavky', 120, d(8));
    add('byvanie', 560, d(1)); add('energie', 145 * f(m), d(5)); add('internet', 38, d(6)); add('poistky', 42, d(15));
    for (let w = 0; w < 9; w++) add('potraviny', 58 * f(m * 9 + w), d(1 + w * 3), w % 2 ? '' : 'týdenní nákup');
    add('drogeria', 32 * f(m + 3), d(9)); add('auto', 70 * f(m + 1), d(7)); add('auto', 60 * f(m + 5), d(21));
    add('deti', 65 * f(m + 2), d(17)); add('restauracie', 48 * f(m + 7), d(23)); add('oblecenie', 90 * f(m + 4), d(19), 'nákup v zahraničí', db.cur === 'CZK' ? 'EUR' : 'CZK');
    if (m % 2) add('opravy', 130 * f(m), d(14), 'pračka'); if (m % 3 === 1) add('pokuty', 30, d(20), 'parkování');
  }
  commit(() => { db.persons.push({ id: 'ukazka', name: 'Jana', hidden: false, upd: 0, demo: true }); db.recs.push(...recs); });
}

/* ---------- Udalosti ---------- */
const go = tab => { ui.tab = tab; render(); scrollTo(0, 0); };
const actions = {
  tab: v => go(v),
  month: v => { ui.month = P.m.shift(ui.month, +v); render(); },
  'show-type': v => { ui.type = v; ui.q = ''; go('recs'); },
  unit: v => { Object.assign(ui, { unit: v, count: v === 'm' ? 6 : 8, a: null, b: null, picks: {} }); render(); },
  new: () => openRecord(),
  edit: v => openRecord(db.recs.find(r => r.id === v)),
  del: deleteRecord,
  close: () => onBack ? onBack() : sheet.close(),
  'f-type': v => { if (form.type !== v) { form.type = v; form.cat = null; } drawForm(); },
  'f-cat': v => { form.cat = v; fail(''); drawForm(); },
  cat: v => openCat(catMap.get(v), catMap.get(v).type, catPerson()),
  'cat-new': () => openCat(null, ui.catType, catPerson()),
  'cat-del': () => {
    const { catId, who } = form, before = catsOf(who).map(c => c.id);
    setCats(who, before.filter(id => id !== catId));
    sheet.close();
    toast('Kategorie odstraněna.', () => setCats(who, before));
  },
  start: openStart,
  backup, restore: () => $('#file').click(),
  csv: () => saveFile(`domaci-kasa-${today()}.csv`, 'text/csv', csv()),
  install: async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; render(); },
  'demo-on': demoOn,
  'demo-off': () => commit(() => {
    db.persons = db.persons.filter(p => !p.demo);
    db.recs = realRecs().map(r => r.person === 'ukazka' ? { ...r, person: db.persons[0].id } : r);
  }),
  person: v => { ui.person = v; const y = scrollY; render(); scrollTo(0, ui.tab === 'home' ? 0 : y); },
  'person-new': () => openPerson(),
  'person-edit': v => openPerson(db.persons.find(p => p.id === v)),
  'person-del': () => { commit(() => { Object.assign(db.persons.find(p => p.id === form.personId), { hidden: true, upd: Date.now() }); }); sheet.close(); },
  rate: openRate,
  'f-cur': v => { form.cur = v; drawForm(); },
  's-cur': v => { form.cur = v; $('#f-cur').innerHTML = seg('s-cur', Object.entries(CURRENCIES).map(([k, c]) => [k, c[0]]), v); },
  'f-person': v => { form.person = v; if (!form.id && !catsOf(v).some(c => c.id === form.cat)) form.cat = null; drawForm(); },
  'f-cat-new': () => {
    const draft = { form, sum: $('#f-sum').value, date: $('#f-date').value, note: $('#f-note').value };
    const back = cat => openRecord(db.recs.find(r => r.id === draft.form.id), { ...draft, form: { ...draft.form, ...(cat ? { cat } : {}) } });
    openCat(null, form.type, form.person, back, () => back());
  },
  'cat-type': v => { ui.catType = v; const y = scrollY; render(); scrollTo(0, y); },
  ...cloudActions,
};
document.addEventListener('click', e => {
  if (e.target === sheet) return sheet.close();
  const b = e.target.closest('[data-act]');
  if (b) actions[b.dataset.act](b.dataset.v);
});
document.addEventListener('change', e => {
  const k = e.target.dataset.set;
  if (!k) return;
  if (k === 'cur') { commit(() => { db.cur = cleanCur(e.target.value); }); return toast(`Hlavní měna: ${CURRENCIES[db.cur][1]}`); }
  if (k === 'hid') return openHouse(e.target.value);
  ui[k] = k === 'count' ? +e.target.value : e.target.value;
  const y = scrollY; render(); scrollTo(0, y);
});
document.addEventListener('input', e => { if (e.target.id === 'q') { ui.q = e.target.value; $('#recs').innerHTML = recList(); } if (e.target.id === 'f-sum') drawConv(); if (e.target.id === 'c-name') $('#c-icon').textContent = iconFor(e.target.value, form.catType); });
document.addEventListener('submit', e => { const f = e.target.dataset.form; if (f) { e.preventDefault(); cloudForms[f](e.target); } });
sheet.addEventListener('submit', e => { e.preventDefault(); onSave(); });
$('#file').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (f) restore(await f.text()); });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (ui.tab === 'more') render(); });
addEventListener('storage', e => { if (e.key === KEY && !inCloud()) { load(); render(); } });
let width = innerWidth;
addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; if (ui.tab === 'charts') drawCharts(); } });

load();
render();
if (inCloud()) startCloud();
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(console.error);
