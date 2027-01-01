'use strict';
/* Domáca kasa – všetky údaje ostávajú v tomto zariadení (localStorage). Sumy sú v centoch. */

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
const CURRENCIES = { CZK: ['Kč', 'Česká koruna', 25], EUR: ['€', 'Euro', 1], PLN: ['zł', 'Polský zlotý', 4], HUF: ['Ft', 'Maďarský forint', 400], USD: ['$', 'Americký dolar', 1], GBP: ['£', 'Britská libra', 1], CHF: ['CHF', 'Švýcarský frank', 1] };
const cleanCur = c => Object.hasOwn(CURRENCIES, c) ? c : 'CZK';
const symbol = () => CURRENCIES[db.cur][0];
const fmts = {};
/** Centy (haliere) → text v zvolenej mene; celé sumy sú bez desatinných miest. */
const money = c => (fmts[db.cur + (c % 100 === 0)] ??= new Intl.NumberFormat('cs-CZ', { style: 'currency', currency: db.cur, currencyDisplay: 'narrowSymbol', minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })).format(c / 100).replace('-', '−');
const signed = c => (c > 0 ? '+' : '') + money(c);
const validDate = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && iso(toDate(s)) === s;

/** „1 234,50“, „1234.5“ aj „1.234,50“ → centy; neplatná suma → null */
function parseAmount(text) {
  let s = String(text).replace(/\s|€|\$|£|Kč|zł|Ft|CHF/gi, '');
  const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
  if (c >= 0 && d >= 0) s = s.split(c > d ? '.' : ',').join('');
  s = s.replace(',', '.');
  if (!/^(\d{1,8}(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/* ---------- Údaje ---------- */
const cleanCat = c => c && typeof c.id === 'string' && Object.hasOwn(TYPES, c.type) && typeof c.name === 'string' && c.name.trim()
  ? { id: c.id, type: c.type, icon: String(c.icon || '•').slice(0, 8), name: c.name.trim().slice(0, 40), hidden: !!c.hidden, upd: Number(c.upd) || 0 } : null;
const cleanRec = r => r && typeof r.id === 'string' && typeof r.cat === 'string' && Number.isSafeInteger(r.cents) && r.cents > 0 && validDate(r.date)
  ? { id: r.id, cat: r.cat, cents: r.cents, date: r.date, note: String(r.note || '').slice(0, 120), upd: Number(r.upd) || 0, ...(r.demo ? { demo: true } : {}) } : null;

let db, catMap, loadFailed = false;
function load() {
  db = { v: 1, cur: 'CZK', start: 0, cats: DEFAULT_CATS.map(c => ({ ...c })), recs: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw) db = { v: 1, cur: cleanCur(raw.cur), start: Number.isSafeInteger(raw.start) ? raw.start : 0, cats: raw.cats.map(cleanCat).filter(Boolean).map(c => (c.upd ? null : DEFAULT_CATS.find(d => d.id === c.id)) ? { ...DEFAULT_CATS.find(d => d.id === c.id) } : c), recs: raw.recs.map(cleanRec).filter(Boolean) };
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
/** Uloží zmenu; ak sa zápis nepodarí, vráti pôvodný stav a vyhodí chybu. */
function commit(change) {
  const before = JSON.stringify(db);
  change();
  index();
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {
    db = JSON.parse(before); index();
    toast('Nepodařilo se uložit – v zařízení není místo.');
    throw e;
  }
  render();
}
const typeOf = r => catMap.get(r.cat).type;
const net = recs => sum(recs.map(r => typeOf(r) === 'prijem' ? r.cents : -r.cents));
const byType = recs => { const t = { prijem: 0, naklad: 0, vydavok: 0, strata: 0 }; for (const r of recs) t[typeOf(r)] += r.cents; return t; };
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
const inPeriod = (unit, k) => db.recs.filter(r => P[unit].key(r.date) === k);

/* ---------- Stav obrazovky ---------- */
const ui = {
  tab: 'home', month: today().slice(0, 7), type: '', q: '',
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
  const add = '<button id="add" data-act="new"><span aria-hidden="true">+</span>Zapsat</button>';
  $('#nav').innerHTML = Object.entries(TABS).map(([k, n]) =>
    `${k === 'charts' ? add : ''}<button data-act="tab" data-v="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>${n}</button>`).join('');
  const demo = db.recs.some(r => r.demo)
    ? '<div class="note">Toto jsou <b>ukázková data</b>. <button class="link" data-act="demo-off">Smazat ukázku a začít</button></div>' : '';
  const broken = loadFailed ? '<div class="note neg">Uložená data se nepodařilo načíst. Obnovte je ze zálohy v části Více.</div>' : '';
  $('#view').innerHTML = broken + demo + { home: viewHome, recs: viewRecs, charts: viewCharts, more: viewMore }[ui.tab]();
  if (ui.tab === 'charts') drawCharts();
}

const monthBar = () => `<div class="month">
  <button data-act="month" data-v="-1" aria-label="Předchozí měsíc">‹</button><strong>${P.m.long(ui.month)}</strong>
  <button data-act="month" data-v="1" aria-label="Další měsíc" ${ui.month >= lastMonth() ? 'disabled' : ''}>›</button></div>`;
const lastMonth = () => [today().slice(0, 7), ...(db.recs[0] ? [db.recs[0].date.slice(0, 7)] : [])].sort().pop();

const recRow = r => {
  const c = catMap.get(r.cat), plus = c.type === 'prijem';
  return `<button class="rec" data-act="edit" data-v="${esc(r.id)}"><span class="ico">${esc(c.icon)}</span>
    <span class="txt"><span>${esc(c.name)}</span><span class="sub">${esc(r.note || TYPES[c.type].one)}</span></span>
    <span class="num">${plus ? '+' : '−'}${money(r.cents)}</span></button>`;
};

function viewHome() {
  if (!db.recs.length) return `<h1>Domácí kasa</h1><div class="card empty"><h2>Zatím tu nic není</h2>
    <p>Klepněte dole na „Zapsat“ a přidejte první nákup nebo výplatu.</p>
    <button class="btn" data-act="demo-on">Nejdřív si prohlédnout ukázku</button></div>`;
  const recs = inPeriod('m', ui.month), t = byType(recs), n = net(recs);
  const cats = groupCats(recs.filter(r => typeOf(r) !== 'prijem')), max = cats[0]?.cents, out = outOf(t);
  return `${monthBar()}
  <section class="card"><div class="sub">${n < 0 ? 'Tento měsíc chybí' : 'Za měsíc zůstalo'}</div>
    <div class="hero ${n < 0 ? 'neg' : ''}">${money(n)}</div>
    <div class="total"><span class="sub">V kase celkem</span><b class="num">${money(db.start + net(db.recs))}</b></div></section>
  <div class="tiles">${['prijem', ...OUT].map(k => `<button class="tile" data-act="show-type" data-v="${k}">
    <span class="sub"><i class="dot" style="background:var(--${k})"></i>${TYPES[k].many}</span><b>${money(t[k])}</b></button>`).join('')}</div>
  ${cats.length ? `<section class="card"><h2>Kam šly peníze</h2>${cats.slice(0, 6).map(({ c, cents }) => `
    <div class="hbar"><div class="row-head"><span>${esc(c.icon)} ${esc(c.name)}</span><span class="num">${money(cents)} <span class="sub">${Math.round(cents / out * 100)} %</span></span></div>
    <div class="track"><i style="width:${cents / max * 100}%;background:var(--${c.type})"></i></div></div>`).join('')}</section>` : ''}
  <div class="row-head"><h2>Poslední záznamy</h2><button class="link" data-act="show-type" data-v="">Všechny</button></div>
  ${recs.length ? `<div class="list">${recs.slice(0, 5).map(recRow).join('')}</div>` : '<p class="sub">V tomto měsíci nejsou žádné záznamy.</p>'}`;
}
function groupCats(recs) {
  const m = new Map();
  for (const r of recs) m.set(r.cat, (m.get(r.cat) || 0) + r.cents);
  return [...m].map(([id, cents]) => ({ c: catMap.get(id), cents })).sort((a, b) => b.cents - a.cents);
}

function viewRecs() {
  return `<h1>Záznamy</h1>${monthBar()}<div class="filters">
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
  const keys = Array.from({ length: 24 }, (_, i) => u.shift(now, -i));
  const pick = (name, cur, label) => `<select data-set="${name}" aria-label="${label}">${keys.map(k => opt(k, u.long(k), cur)).join('')}</select>`;
  return `<h1>Grafy</h1>
  <div class="filters"><div class="seg">${seg('unit', [['w', 'Týdny'], ['m', 'Měsíce']], ui.unit)}</div>
    <select data-set="count" aria-label="Počet období">${(ui.unit === 'm' ? [6, 12] : [8, 12]).map(n => opt(String(n), `posledních ${n}`, String(ui.count))).join('')}</select></div>
  <section class="card" style="margin-top:12px"><h2>Příjmy a výdaje</h2><p class="sub">Klepněte na sloupec a uvidíte částky.</p><div id="c-flow"></div></section>
  <section class="card"><h2>Porovnání podle kategorií</h2>
    <div class="pair"><i class="dot" style="background:var(--naklad)"></i>${pick('a', ui.a, 'První období')}<i class="dot" style="background:var(--muted-bar)"></i>${pick('b', ui.b, 'Druhé období')}</div>
    <select data-set="cmp" aria-label="Co porovnat">${[['out', 'Vše, co odešlo'], ...Object.entries(TYPES).map(([k, t]) => [k, t.many])].map(([k, n]) => opt(k, n, ui.cmp)).join('')}</select>
    ${compare()}</section>
  <section class="card"><h2>Vývoj jedné kategorie</h2>
    <select data-set="trend" aria-label="Kategorie" style="margin-top:8px">${Object.entries(TYPES).map(([k, t]) => `<optgroup label="${t.many}">${db.cats.filter(c => c.type === k && (!c.hidden || db.recs.some(r => r.cat === c.id))).map(c => opt(c.id, `${c.icon} ${c.name}`, ui.trend)).join('')}</optgroup>`).join('')}</select>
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
  for (const r of db.recs) groups.get(u.key(r.date))?.push(r);
  const flow = keys.map(k => byType(groups.get(k)));
  columns($('#c-flow'), 'flow', keys, flow.map(t => [[['prijem', t.prijem]], OUT.map(k => [k, t[k]])]),
    i => [['Příjmy', flow[i].prijem], ...OUT.map(k => [TYPES[k].many, flow[i][k]]), ['Zůstalo', flow[i].prijem - outOf(flow[i])]], ['prijem', ...OUT]);
  if (!catMap.has(ui.trend)) ui.trend = db.cats[0].id;
  const type = catMap.get(ui.trend).type, vals = keys.map(k => sum(groups.get(k).filter(r => r.cat === ui.trend).map(r => r.cents)));
  // Priemer len z ukončených období, od prvého záznamu v kase.
  const first = db.recs.length ? u.key(db.recs[db.recs.length - 1].date) : now, done = vals.filter((_, i) => keys[i] >= first && keys[i] < now);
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
  <section class="card"><h2>Měna</h2><p class="sub">Částky se nepřepočítávají, změní se jen označení měny.</p>
    <select data-set="cur" aria-label="Měna" style="margin-top:10px">${Object.entries(CURRENCIES).map(([k, [sym, n]]) => opt(k, `${n} (${sym})`, db.cur)).join('')}</select></section>
  <section class="card"><h2>Počáteční stav</h2><p class="sub">Kolik peněz máte před prvním záznamem (hotovost a účet). Přičte se k částce „V kase celkem“.</p>
    <button class="btn" data-act="start">${money(db.start)} – změnit</button></section>
  <section class="card"><h2>Kategorie</h2>${Object.entries(TYPES).map(([k, t]) => `<details><summary>${t.many}</summary><div class="list">
    ${db.cats.filter(c => c.type === k && !c.hidden).map(c => `<button class="rec" data-act="cat" data-v="${esc(c.id)}"><span class="ico">${esc(c.icon)}</span><span class="txt"><span>${esc(c.name)}</span></span><span class="sub">Upravit</span></button>`).join('')}
    </div><button class="btn" data-act="cat-new" data-v="${k}">+ Přidat kategorii</button></details>`).join('')}</section>
  <section class="card"><h2>Záloha</h2><p class="sub">Data jsou jen v tomto zařízení. Jednou za čas si uložte zálohu, třeba do e-mailu nebo na disk.<br>
    ${last ? `Poslední záloha: ${new Date(last).toLocaleDateString('cs')}` : 'Zatím bez zálohy.'}</p>
    <button class="btn main" data-act="backup">Uložit zálohu</button>
    <button class="btn" data-act="restore">Načíst zálohu</button>
    <p class="sub" style="margin-top:8px">Načtení data doplní, nic nesmaže. Tak se dají spojit i záznamy ze dvou telefonů.</p>
    <button class="btn" data-act="csv">Tabulka pro Excel (CSV)</button></section>`;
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
  if (await saveFile(`domaci-kasa-${today()}.json`, 'application/json', JSON.stringify({ app: KEY, ...db, recs: realRecs() }, null, 1))) {
    localStorage.setItem(KEY + '-zaloha', Date.now());
    render(); toast('Záloha je připravená.');
  }
}
function csv() {
  const cell = s => { s = String(s); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = realRecs().map(r => { const c = catMap.get(r.cat); return [r.date, TYPES[c.type].one, c.name, r.note].map(cell).concat(((c.type === 'prijem' ? 1 : -1) * r.cents / 100).toFixed(2).replace('.', ',')).join(';'); });
  return '\ufeff' + [`Datum;Druh;Kategorie;Poznámka;Částka (${db.cur})`, ...rows].join('\r\n');
}
/** Zlúči zálohu: pri rovnakom zázname vyhráva novšia úprava. */
function restore(text) {
  let d;
  try { d = JSON.parse(text); } catch { /* ohlási sa nižšie */ }
  if (d?.app !== KEY || !Array.isArray(d.cats) || !Array.isArray(d.recs)) return toast('Toto není záloha z Domácí kasy.');
  const merge = (mine, theirs) => { const m = new Map(mine.map(x => [x.id, x])); for (const x of theirs) if (!m.has(x.id) || x.upd > m.get(x.id).upd) m.set(x.id, x); return [...m.values()]; };
  const cur = cleanCur(d.cur);
  if (realRecs().length && cur !== db.cur) return toast(`Záloha je v jiné měně (${cur}), nelze ji spojit.`);
  const before = db.recs.length;
  commit(() => {
    db.cats = merge(db.cats, d.cats.map(cleanCat).filter(Boolean));
    db.recs = merge(db.recs, d.recs.map(cleanRec).filter(Boolean));
    db.cur = cur;
    if (!db.start && Number.isSafeInteger(d.start)) db.start = d.start;
    loadFailed = false;
  });
  toast(`Hotovo, přibylo záznamů: ${db.recs.length - before}`);
}

/* ---------- Formuláre ---------- */
const sheet = $('#sheet');
let form = null, onSave = null;
const head = t => `<div class="sheet-head"><h2>${t}</h2><button type="button" class="x" data-act="close" aria-label="Zavřít">×</button></div>`;
function openSheet(html, save) {
  onSave = save;
  sheet.innerHTML = `<form novalidate>${html}</form>`;
  if (!sheet.open) sheet.showModal();
}
const fail = msg => { sheet.querySelector('.err').textContent = msg; };
const centsText = c => c ? (c / 100).toFixed(c % 100 ? 2 : 0).replace('.', ',') : '';

function openRecord(r) {
  form = r ? { id: r.id, type: typeOf(r), cat: r.cat } : { id: null, type: TYPES[ui.type] && ui.tab === 'recs' ? ui.type : 'vydavok', cat: null };
  openSheet(`${head(r ? 'Upravit záznam' : 'Nový záznam')}
    <div class="seg types" id="f-types"></div>
    <div class="amount"><input id="f-sum" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="Částka" value="${centsText(r?.cents)}"><span>${symbol()}</span></div>
    <p class="sub hint" id="f-hint"></p><div class="cats" id="f-cats"></div>
    <div class="two"><label class="f">Datum<input type="date" id="f-date" value="${r?.date || today()}"></label>
    <label class="f">Poznámka<input type="text" id="f-note" maxlength="120" autocomplete="off" placeholder="nepovinné" value="${esc(r?.note || '')}"></label></div>
    <p class="err" role="alert"></p><button class="btn main">Uložit</button>
    ${r ? '<button type="button" class="btn del" data-act="del">Smazat záznam</button>' : ''}`, saveRecord);
  drawForm();
  if (!r) $('#f-sum').focus();
}
function drawForm() {
  $('#f-types').innerHTML = seg('f-type', Object.entries(TYPES).map(([k, t]) => [k, t.one]), form.type);
  $('#f-hint').textContent = TYPES[form.type].hint;
  $('#f-cats').innerHTML = db.cats.filter(c => c.type === form.type && (!c.hidden || c.id === form.cat)).map(c =>
    `<button type="button" data-act="f-cat" data-v="${esc(c.id)}" aria-pressed="${c.id === form.cat}"><span>${esc(c.icon)}</span>${esc(c.name)}</button>`).join('');
}
function saveRecord() {
  const cents = parseAmount($('#f-sum').value), date = $('#f-date').value;
  if (!cents) { $('#f-sum').focus(); return fail('Zadejte částku, například 250'); }
  if (!form.cat) return fail('Vyberte kategorii');
  if (!validDate(date)) return fail('Vyberte datum');
  const old = db.recs.find(r => r.id === form.id);
  const rec = { id: form.id || uid(), cat: form.cat, cents, date, note: $('#f-note').value.trim(), upd: Date.now(), ...(old?.demo ? { demo: true } : {}) };
  commit(() => { db.recs = db.recs.filter(r => r.id !== rec.id).concat(rec); });
  sheet.close();
  navigator.storage?.persist?.();
  toast(`Uloženo: ${catMap.get(rec.cat).name} ${money(cents)}`);
}
function deleteRecord() {
  const old = db.recs.find(r => r.id === form.id);
  commit(() => { db.recs = db.recs.filter(r => r !== old); });
  sheet.close();
  toast('Záznam smazán.', () => commit(() => { db.recs.push(old); }));
}
function openCat(c, type) {
  openSheet(`${head(c ? 'Upravit kategorii' : `Nová kategorie: ${TYPES[type].many}`)}
    <label class="f">Název<input type="text" id="c-name" maxlength="40" autocomplete="off" value="${esc(c?.name || '')}"></label>
    <label class="f">Obrázek (emoji z klávesnice)<input type="text" id="c-icon" maxlength="8" autocomplete="off" value="${esc(c?.icon || '⭐')}"></label>
    <p class="err" role="alert"></p><button class="btn main">Uložit</button>
    ${c ? '<button type="button" class="btn del" data-act="cat-del">Odstranit z nabídky</button><p class="sub hint">Staré záznamy v této kategorii zůstanou.</p>' : ''}`, () => {
    const name = $('#c-name').value.trim(), icon = $('#c-icon').value.trim() || '⭐';
    if (!name) return fail('Zadejte název');
    if (db.cats.some(x => x !== c && !x.hidden && x.type === (c?.type || type) && plain(x.name) === plain(name))) return fail('Taková kategorie už existuje');
    commit(() => { if (c) Object.assign(c, { name, icon, upd: Date.now() }); else db.cats.push({ id: uid(), type, icon, name, hidden: false, upd: Date.now() }); });
    sheet.close();
  });
  form = { catId: c?.id };
}
function openStart() {
  openSheet(`${head('Počáteční stav')}<div class="amount"><input id="s-sum" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="Počáteční stav " value="${centsText(db.start)}"><span>${symbol()}</span></div>
    <p class="err" role="alert"></p><button class="btn main">Uložit</button>`, () => {
    const text = $('#s-sum').value.trim(), minus = /^[-−]/.test(text), v = text ? parseAmount(text.replace(/^[-−]/, '')) : 0;
    if (v === null) return fail('Zadejte částku, například 5000');
    commit(() => { db.start = minus ? -v : v; });
    sheet.close();
  });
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

/* ---------- Ukážkové údaje ---------- */
function demoOn() {
  const recs = [], now = today(), f = i => .75 + ((i * 37) % 50) / 100;
  const add = (cat, e, date, note = '') => { if (date <= now) recs.push({ id: uid(), cat, cents: Math.round(e * CURRENCIES[db.cur][2]) * 100, date, note, upd: Date.now(), demo: true }); };
  for (let m = 0; m < 7; m++) {
    const k = P.m.shift(now.slice(0, 7), -m), d = n => `${k}-${pad(n)}`;
    add('vyplata', 1450, d(10)); add('vyplata', 980, d(12), 'druhá výplata'); add('pridavky', 120, d(8));
    add('byvanie', 560, d(1)); add('energie', 145 * f(m), d(5)); add('internet', 38, d(6)); add('poistky', 42, d(15));
    for (let w = 0; w < 9; w++) add('potraviny', 58 * f(m * 9 + w), d(1 + w * 3), w % 2 ? '' : 'týdenní nákup');
    add('drogeria', 32 * f(m + 3), d(9)); add('auto', 70 * f(m + 1), d(7)); add('auto', 60 * f(m + 5), d(21));
    add('deti', 65 * f(m + 2), d(17)); add('restauracie', 48 * f(m + 7), d(23)); add('oblecenie', 90 * f(m + 4), d(19));
    if (m % 2) add('opravy', 130 * f(m), d(14), 'pračka'); if (m % 3 === 1) add('pokuty', 30, d(20), 'parkování');
  }
  commit(() => { db.recs.push(...recs); });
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
  close: () => sheet.close(),
  'f-type': v => { if (form.type !== v) { form.type = v; form.cat = null; } drawForm(); },
  'f-cat': v => { form.cat = v; fail(''); drawForm(); },
  cat: v => openCat(catMap.get(v)),
  'cat-new': v => openCat(null, v),
  'cat-del': () => { const c = catMap.get(form.catId); commit(() => { c.hidden = true; c.upd = Date.now(); }); sheet.close(); toast('Kategorie odstraněna.', () => commit(() => { Object.assign(catMap.get(c.id), { hidden: false, upd: Date.now() }); })); },
  start: openStart,
  backup, restore: () => $('#file').click(),
  csv: () => saveFile(`domaci-kasa-${today()}.csv`, 'text/csv', csv()),
  install: async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; render(); },
  'demo-on': demoOn,
  'demo-off': () => commit(() => { db.recs = realRecs(); }),
};
document.addEventListener('click', e => {
  if (e.target === sheet) return sheet.close();
  const b = e.target.closest('[data-act]');
  if (b) actions[b.dataset.act](b.dataset.v);
});
document.addEventListener('change', e => {
  const k = e.target.dataset.set;
  if (!k) return;
  if (k === 'cur') { commit(() => { db.cur = cleanCur(e.target.value); }); return toast(`Měna: ${CURRENCIES[db.cur][1]}`); }
  ui[k] = k === 'count' ? +e.target.value : e.target.value;
  const y = scrollY; render(); scrollTo(0, y);
});
document.addEventListener('input', e => { if (e.target.id === 'q') { ui.q = e.target.value; $('#recs').innerHTML = recList(); } });
sheet.addEventListener('submit', e => { e.preventDefault(); onSave(); });
$('#file').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (f) restore(await f.text()); });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (ui.tab === 'more') render(); });
addEventListener('storage', e => { if (e.key === KEY) { load(); render(); } });
let width = innerWidth;
addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; if (ui.tab === 'charts') drawCharts(); } });

load();
render();
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(console.error);
