import { T, t, lang, setLang, locale } from './i18n.js';
import { EXPENSE_CATS } from './data.js';
import { uid, esc, parseMoney, parseCustomer, centsToInput, today, addDays, isDate, toDate, range, shift, buckets, isoWeek, inRange, sum, matchShop, splitVoucher } from './util.js';
import * as store from './store.js';
import { stamp } from './merge.js';
import * as cloud from './sync.js';
import { dayTotals, lastEnd, closingSums, onlineSums, voucherDay, isStale, cashDays, cashBook, takings, deposits, flows, FIELDS, ONLINE } from './cash.js';
import { sales, vendors, vendorKey, customers, byMonth } from './kpi.js';
import { euer, datev, defaultAccount, defaultRate, taxReady, taxLines, vatOn, ratesAt, rateOk, RATES, rateMissing, yearRange, ACCOUNTS } from './tax.js';
import { dayCheck, openDays, checkId, STEPS } from './check.js';
import { vouchers, voucherId, nextNo, noTaken, numberMissing } from './vouchers.js';
import { pdf } from './pdf.js';
import { workbook, zip } from './xlsx.js';
import { readReceipt, shrinkImage, pdfImages } from './receipt.js';

const $ = s => document.querySelector(s);
const sheet = $('#sheet'), viewer = $('#viewer'), main = $('#main');

// ---------- Zustand ----------
let { state, healthy } = store.load();
let prefs = {};
try { prefs = JSON.parse(localStorage.getItem(store.PREFS) || '{}') || {}; } catch { /* Standardwerte */ }
prefs = { remind: ['off', 'week', 'month'].includes(prefs.remind) ? prefs.remind : 'month', exported: String(prefs.exported ?? ''), theme: ['auto', 'light', 'dark'].includes(prefs.theme) ? prefs.theme : 'auto', lang: prefs.lang || (navigator.language?.startsWith('de') ? 'de' : 'en') };
setLang(prefs.lang);

const ui = { tab: 'overview', mode: 'day', anchor: today(), month: today(), till: today(), bucket: null, cat: '', q: '', x: { mode: 'day', anchor: today() }, k: { view: 'sales', mode: 'year', anchor: today(), q: '' } };
let draft = null;   // geöffnetes Formular

function savePrefs() { try { localStorage.setItem(store.PREFS, JSON.stringify(prefs)); } catch { /* nur Komfort */ } }

// Ändert den Zustand und speichert ihn; schlägt das Speichern fehl, bleibt alles beim Alten.
function commit(change) {
  const before = structuredClone(state);
  change(state);
  stamp(before, state);
  try { store.save(state); cloud.schedule(); return before; }
  catch { state = before; toast(t('errStore')); return null; }
}

// ---------- Darstellung ----------
const money = c => new Intl.NumberFormat(locale(), { style: 'currency', currency: 'EUR', minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(c / 100);
const fmt = (s, o) => new Intl.DateTimeFormat(locale(), o).format(toDate(s));
const dayLabel = s => s === today() ? t('today') : s === addDays(today(), -1) ? t('yesterday')
  : fmt(s, { weekday: 'short', day: 'numeric', month: 'short', ...(s.slice(0, 4) !== today().slice(0, 4) && { year: 'numeric' }) });
const tr = (o, k = '') => (lang === 'en' && (k ? o['den'] : o.en)) || (k ? o.dde : o.de) || '';
const treatName = x => tr(x);
const itemName = i => treatName(i) + (i.voucher && i.no ? ` (${t('vNo')} ${i.no})` : '');
const catOf = id => state.cats.find(c => c.id === id);
const PAY = ['cash', 'paypal'];
const PAY_IN = [...PAY, 'voucher'];
const PAY_OUT = PAY;
const payName = p => PAY_OUT.includes(p) ? t(p) : '';
const expCat = id => (EXPENSE_CATS[id] ?? EXPENSE_CATS.other)[lang === 'en' ? 1 : 0];

const I = {
  overview: '<path d="M4 20V11M10 20V4M16 20v-7M21 20H3"/>',
  income: '<path d="M12 4v13M6 11l6 6 6-6M4 21h16"/>',
  expenses: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6"/>',
  treatments: '<path d="M12 3c1 5 4 8 9 9-5 1-8 4-9 9-1-5-4-8-9-9 5-1 8-4 9-9z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
  kpi: '<path d="M3 17l6-6 4 4 8-9M15 6h6v6"/>',
  till: '<path d="M4 11h16v9H4zM6 11l1.5-6h9L18 11M4 15.5h16M11 18h2M9.5 8h5"/>',
  xport: '<path d="M12 15V4M8 8l4-4 4 4M5 13v7h14v-7"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>',
  cloud: '<path d="M7 18a4.5 4.5 0 0 1-.5-9A6 6 0 0 1 18 8.5a4.8 4.8 0 0 1-.5 9.5z"/>',
  cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', file: '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>',
};
const icon = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;
const iconBtn = (act, n, label, extra = '') => `<button class="icon" type="button" data-act="${act}" ${extra} aria-label="${label}">${icon(n)}</button>`;

function avatar() {
  const p = state.profile;
  if (/^data:image\//.test(p.photo)) return `<img src="${esc(p.photo)}" alt="">`;
  const ini = p.name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  return ini ? esc(ini) : '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/></svg>';
}

// Firmenname aus „Mein Konto“, steht als Titel in der App und in den Exporten
const firm = () => state.profile.company.trim();
// Lange Doppelnamen dürfen nach dem Schrägstrich umbrechen
const slashWrap = s => s.replace('/', '/<wbr>');
function applyTheme() {
  document.documentElement.dataset.theme = prefs.theme;
  const dark = prefs.theme === 'dark' || (prefs.theme === 'auto' && matchMedia('(prefers-color-scheme:dark)').matches);
  $('meta[name=theme-color]').content = dark ? '#120d0b' : '#4b3d35';
}

function render() {
  document.documentElement.lang = lang;
  $('#title').innerHTML = slashWrap(t(ui.tab));
  $('#title').classList.toggle('long', t(ui.tab).length > 16);
  $('#title').classList.toggle('as-is', ui.tab === 'kpi');   // „KPIs“ nicht in Großbuchstaben
  $('#top').innerHTML = `<div class="firm">${esc(firm() || 'Business')}</div><button class="icon cloud" id="cloud" data-act="sync" hidden>${icon('cloud')}<i></i></button><button class="avatar" data-act="profile" aria-label="${t('profile')}">${avatar()}</button>`;
  $('#nav').innerHTML = ['overview', 'income', 'expenses', 'till', 'kpi', 'treatments', 'xport'].map(k =>
    `<button data-act="tab" data-v="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}>${icon(k)}<span>${t(k).replace('/', '/<br>')}</span></button>`).join('');
  drawCloud();
  main.innerHTML = { overview, income: () => ledger('income'), expenses: () => ledger('expenses'), till, kpi, treatments, xport }[ui.tab]();
}

function cloudText() {
  const s = cloud.status;
  if (s.state === 'error') return t('e_' + s.error);
  return t('s_' + s.state) + (s.state === 'ok' ? ` · ${new Date(s.at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}` : '');
}
function drawCloud() {
  const b = $('#cloud'), line = $('#syncState');
  b.hidden = !cloud.connected();
  b.dataset.state = cloud.status.state;
  b.setAttribute('aria-label', `${t('sync')}: ${cloudText()}`);
  if (line) { line.textContent = cloudText(); line.classList.toggle('err', cloud.status.state === 'error'); }
}
function syncBox() {
  if (cloud.connected()) return `<p class="small dim">${t('syncWith')} <b>${esc(cloud.repoName())}</b></p><p id="syncState" role="status">${esc(cloudText())}</p>
    <div class="actions"><button class="btn" type="button" data-act="sync">${t('syncNow')}</button><button class="btn danger" type="button" data-act="sync-off">${t('syncOff')}</button></div>`;
  const steps = t('syncSteps').split('|').map(s => `<li>${esc(s).replace(/github\.com\/[\w/-]+/g, u => `<a href="https://${u}" target="_blank" rel="noopener">${u}</a>`)}</li>`).join('');
  return `<p class="small dim">${t('syncIntro')}</p><details><summary>${t('syncHow')}</summary><ol class="steps">${steps}</ol></details>
    ${field(t('syncRepo'), input('sRepo', draft.sRepo ?? '', 'data-keep="sRepo" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off"'))}
    ${field(t('syncToken'), input('sToken', draft.sToken ?? '', 'type="password" data-keep="sToken" autocomplete="off"'))}
    <p class="small dim">${t('syncTokenHint')}</p><p class="err" id="sErr" role="alert"></p><div class="actions"><button class="btn" type="button" data-act="sync-on">${t('syncOn')}</button></div>`;
}
async function connectSync(btn) {
  const repo = cloud.parseRepo($('#sRepo').value), token = $('#sToken').value.trim();
  const say = k => { const e = $('#sErr'); if (e) e.textContent = k ? t(k) : ''; };
  if (!repo) return say('e_repo');
  if (!token) return say('e_notoken');
  say(''); btn.disabled = true;
  try { await cloud.connect(repo, token); } catch (e) { btn.disabled = false; return say('e_' + (e.code || 'server')); }
  if (draft?.kind === 'profile') { delete draft.sToken; profileForm(); $('#syncBox').scrollIntoView({ block: 'center' }); }
}

const fab = (...acts) => `<div class="fabs">${acts.map(([act, label, ic = 'plus'], i) =>
  `<button class="btn ${i === acts.length - 1 ? 'primary' : ''}" data-act="${act}">${icon(ic)}<span>${slashWrap(t(label))}</span></button>`).join('')}</div>`;

function periodTitle(mode, a) {
  const { start, end } = range(mode, a);
  if (mode === 'day') return fmt(a, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (mode === 'week') return `${t('cw')} ${isoWeek(a)} · ${new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', year: 'numeric' }).formatRange(toDate(start), toDate(end))}`;
  return fmt(a, mode === 'month' ? { month: 'long', year: 'numeric' } : { year: 'numeric' });
}
function periodNav(mode, anchor, act) {
  const r = range(mode, anchor), now = today() >= r.start && today() <= r.end;
  return `<div class="period">${iconBtn(act, 'left', t('prev'), 'data-v="-1"')}<div><strong>${periodTitle(mode, anchor)}</strong>${
    now ? '' : `<button class="link" data-act="${act}" data-v="0">${t('now_' + mode)}</button>`}</div>${iconBtn(act, 'right', t('next'), 'data-v="1"')}</div>`;
}

const tipIn = e => e.tip && PAY.includes(e.tipTo) ? e.tip : 0, tipOut = e => e.tip && !PAY.includes(e.tipTo) ? e.tip : 0;
const tipsOf = (list, f) => list.reduce((n, e) => n + (f(e) || 0), 0);
const moveWay = x => t(x.pay);
const moveRow = x => { const out = x.dir === 'out'; return `<button class="row" data-act="edit-move" data-id="${esc(x.id)}"><span>${t(out ? 'take' : 'put')}<small>${esc([moveWay(x), t(out ? 'takeHint' : 'putHint'), x.note].filter(Boolean).join(' · '))}</small></span><span class="num dim">${out ? '−' : '+'}${money(x.cents)}</span></button>`; };
const voucherNo = e => e.vgid ? vouchers(state).find(v => v.gid === e.vgid)?.no ?? '' : '';
function entryRow(kind, e, showDate) {
  const inc = kind === 'income';
  const title = inc ? e.items.map(itemName).join(', ') : (e.vendor || expCat(e.cat));
  const sub = [showDate && (e.date.slice(0, 4) === today().slice(0, 4) ? dayLabel(e.date) : shortDate(e.date)), !inc && e.vendor && expCat(e.cat), payName(e.pay), e.vou && `${t('voucher')}${voucherNo(e) && ` ${t('vNo')} ${voucherNo(e)}`} ${money(e.vou)}`, e.vface > e.vou && `${t('vLeft')} ${money(e.vface - e.vou)}`, e.tip && `${t('tip')} ${money(e.tip)} (${tipIn(e) ? payName(e.tipTo) : t('tipShort')})`, inc && e.kid && `${t('customer')} ${e.kid}`, e.note, e.receipt && t('hasReceipt')].filter(Boolean).join(' · ');
  return `<button class="row" data-act="edit-${kind}" data-id="${esc(e.id)}"><span>${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="num">${inc ? '' : '−'}${money(e.cents + (inc ? tipIn(e) : 0))}</span></button>`;
}

// ---------- Übersicht ----------
// Tagesliste: hakt sich selbst ab, sobald abgeschlossen und exportiert wurde
function checkRows(c) {
  const act = { cash: `data-act="closing" data-v="${c.date}"`, online: `data-act="online" data-v="${c.date}"`, book: `data-act="book" data-v="day|${c.date}|bookpdf"`, pdf: `data-act="book" data-v="day|${c.date}|pdf"` };
  return `<div class="rows">${STEPS.map(k => { const s = c.steps[k]; return `<button class="row" type="button" data-step="${k}" ${act[k]}><span class="dot ${s}" style="flex:none">${s === 'ok' ? icon('check') : ''}</span><span class="grow">${t('ck_' + k)}<small>${t('ck_' + s)}</small></span></button>`; }).join('')}</div>
    <div class="actions" style="margin-top:8px"><button class="btn" type="button" data-act="day-done" data-v="${c.date}">${t('ck_done')}</button></div>`;
}
const checkHead = (title, c) => `<div class="head"><h2>${title}</h2><span class="dim">${t('ck_of').replace('{n}', c.n)}</span></div>`;
// In der Tagesansicht gilt die Liste für den gewählten Tag, bei Woche, Monat und Jahr immer für heute
const checkDay = () => ui.mode === 'day' ? ui.anchor : today();
function todayCard() {
  const date = checkDay();
  if (date > today()) return '';
  const c = dayCheck(state, date), now = date === today();
  if (c.done) return `<section class="card check wide" id="ckToday"><div class="row flat" style="border:0;padding:0"><span class="dot ok" style="flex:none">${icon('check')}</span><span class="grow">${now ? t('ck_all') : `${dayLabel(date)}: ${t('ck_allDay')}`}</span>${c.manual && c.n < STEPS.length ? `<button class="link" type="button" data-act="day-undo" data-v="${c.date}">${t('ck_undo')}</button>` : ''}</div></section>`;
  return `<section class="card check wide" id="ckToday">${checkHead(now ? t('ck_today') : `${t('ck_day')}: ${dayLabel(date)}`, c)}${checkRows(c)}</section>`;
}
// Ab dem nächsten Tag: Erinnerung an den ältesten offenen Tag
function lateCard() {
  const l = openDays(state, today()).filter(x => x.date !== checkDay());   // der gewählte Tag steht schon in der Liste
  if (!l.length) return '';
  return `<section class="card due check" id="ckLate" role="status">${checkHead(`${t('ck_late')}: ${dayLabel(l[0].date)}`, l[0])}${checkRows(l[0])}${l.length > 1 ? `<p class="small dim" style="margin-top:8px">${t('ck_more')} ${l.slice(1).map(x => shortDate(x.date)).join(', ')}</p>` : ''}</section>`;
}
function markCheck(date, what) {
  if (commit(s => upsert(s.checks, { id: checkId(date, what), date, what, at: Date.now() }))) render();
}
function overview() {
  const r = range(ui.mode, ui.anchor), real = inRange(state.income, r), inc = flows(real), exp = inRange(state.expenses, r);
  const a = sum(inc), b = sum(exp);
  const took = sum(takings(state, r)), gave = sum(deposits(state, r));
  const list = (title, rows) => rows.length ? `<section class="card"><h2>${title}</h2><div class="rows">${rows.join('')}</div></section>` : '';
  // Bar und PayPal immer zeigen, "Ohne Angabe" nur, wenn es solche Einnahmen gibt
  const pays = [...PAY, ''].map(k => [k, inc.filter(e => (PAY_IN.includes(e.pay) ? e.pay : '') === k)]).filter(([k, es]) => inc.length && (k || es.length));
  const used = inc.filter(e => e.vou), usedSum = used.reduce((n, e) => n + e.vou, 0);
  return `${dueBanner()}${lateCard()}<div class="seg" role="group" aria-label="${t('period')}">${['day', 'week', 'month', 'year'].map(m => `<button data-act="mode" data-v="${m}" aria-pressed="${ui.mode === m}">${t(m)}</button>`).join('')}</div>
  ${periodNav(ui.mode, ui.anchor, 'move')}
  <div class="stack over">
    <section class="card sum ${ui.mode === 'day' ? 'wide' : ''}"><h2>${t('profit')}</h2><div class="big num">${money(a - b)}</div><small class="dim">${t('profitHint')}</small>
      <dl><div><dt class="key k-in">${t('income')}</dt><dd class="num">${money(a)}</dd></div><div><dt class="key k-out">${t('expenses')}</dt><dd class="num">${money(b)}</dd></div></dl>${took || gave || tipsOf(real, e => e.tip) ? `<div class="rows" style="margin-top:10px;border-top:1px solid var(--line)">${[[tipsOf(real, tipIn), 'tipsIn', 'tipsInHint'], [tipsOf(real, tipOut), 'tipsOut', 'tipsOutHint'], [gave, 'puts', 'putHint'], [took, 'takes', 'takeHint']].filter(x => x[0]).map(([c, l, h]) => `<div class="row flat"><span>${t(l)}<small>${t(h)}</small></span><span class="num">${money(c)}</span></div>`).join('')}</div>` : ''}</section>
    ${todayCard()}
    ${ui.mode === 'day' ? '' : chart()}
    ${list(t('byPay'), pays.map(([k, es]) => `<div class="row flat"><span>${k ? t(k) : t('noPay')}<small>${es.filter(e => !e.isTip).length} ×</small></span><span class="num">${money(sum(es))}</span></div>`))}
    ${used.length ? list(t('vUsed'), [`<div class="row flat"><span>${used.length} ×<small>${t('vNote')}</small></span><span class="num">${money(usedSum)}</span></div>`]) : ''}
    ${ui.mode === 'day' ? list(t('income'), real.map(e => entryRow('income', e))) + list(t('expenses'), exp.map(e => entryRow('expenses', e))) + list(t('privat'), [...takings(state, r), ...deposits(state, r)].map(moveRow)) : ''}
    ${inc.length + exp.length || took || gave ? '' : `<p class="empty wide">${t('noEntries')}</p>`}
  </div><p class="tools"><button class="btn" data-act="export">${icon('xport')}${t('export')}</button></p>${fab(['add-expenses', 'addExpense'], ['add-income', 'addIncome'])}`;
}

// ---------- KPIs: Verkauf, Einkauf, Kunden ----------
const krange = () => ui.k.mode === 'all' ? ALL : range(ui.k.mode, ui.k.anchor);
const tiles = list => `<section class="card tiles">${list.map(([l, v]) => `<div><small class="dim">${l}</small><b class="num">${v}</b></div>`).join('')}</section>`;
// Zeile mit Balken: Länge im Verhältnis zum größten Wert der Liste
const barRow = (act, id, name, sub, cents, max, tone) => `<button class="row bar" data-act="${act}" data-id="${esc(id)}"><span>${esc(name)}<small>${esc(sub)}</small><i style="width:${Math.max(1, Math.round(100 * cents / (max || 1)))}%;background:var(--${tone})"></i></span><span class="num">${money(cents)}</span></button>`;
const topRows = (rows, n = 10) => `<div class="rows">${rows.slice(0, n).join('')}</div>${rows.length > n ? `<details><summary>${t('kp_more')} (${rows.length})</summary><div class="rows">${rows.slice(n).join('')}</div></details>` : ''}`;
const plain = (l, v, small) => `<div class="row flat"><span>${esc(l)}${small ? `<small>${esc(small)}</small>` : ''}</span><span class="num">${v}</span></div>`;
const share = (c, all) => `${new Intl.NumberFormat(locale(), { maximumFractionDigits: all && c / all < .1 ? 1 : 0 }).format(all ? 100 * c / all : 0)} %`;
const avg = (c, n) => n ? money(Math.round(c / n)) : '–';
const visitsText = n => `${n} ${t(n === 1 ? 'kp_visit' : 'kp_visits')}`;
function kpi() {
  const { view, mode, anchor } = ui.k, seg = (label, act, opts, cur) => `<div class="seg" role="group" aria-label="${label}">${opts.map(([k, l]) => `<button type="button" data-act="${act}" data-v="${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}</div>`;
  return `<div class="stack">${seg(t('kp_view'), 'kview', ['sales', 'buy', 'cust'].map(k => [k, t('kp_' + k)]), view)}
    <div class="chips">${['month', 'year', 'all'].map(m => `<button class="chip" data-act="kmode" data-v="${m}" aria-pressed="${mode === m}">${t(m === 'all' ? 'everything' : m)}</button>`).join('')}</div></div>
    ${mode === 'all' ? '<div style="height:12px"></div>' : periodNav(mode, anchor, 'kmove')}<div class="stack">${{ sales: kpiSales, buy: kpiBuy, cust: kpiCust }[view](krange())}</div>`;
}
function kpiSales(r) {
  const inc = inRange(state.income, r), { treatments: list, vouchers: vou } = sales(inc), all = sum(list), n = list.reduce((a, x) => a + x.n, 0);
  if (!inc.length) return `<p class="empty">${t('noIncome')}</p>`;
  return tiles([[t('income'), money(sum(flows(inc)))], [t('kp_count'), n], [t('vouchers'), vou?.n ?? 0]])
    + `<section class="card"><h2>${t('kp_sold')}</h2><p class="small dim">${t('kp_soldHint')}</p>${topRows([...list.map(x => barRow('kitem', x.key, treatName(x.item), `${x.n} × · ${share(x.cents, all)}`, x.cents, list[0].cents, 'in')), ...(vou ? [plain(t('x_soldV'), money(vou.cents), `${vou.n} ×`)] : [])])}</section>`;
}
function kpiBuy(r) {
  const exp = inRange(state.expenses, r), list = vendors(exp), all = sum(exp), cats = new Map();
  if (!exp.length) return `<p class="empty">${t('noExpenses')}</p>`;
  exp.forEach(e => { const x = cats.get(e.cat) ?? { n: 0, c: 0 }; x.n++; x.c += e.cents; cats.set(e.cat, x); });
  return tiles([[t('expenses'), money(all)], [t('kp_purch'), exp.length], [t('kp_avgP'), avg(all, exp.length)]])
    + `<section class="card"><h2>${t('kp_from')}</h2><p class="small dim">${t('kp_fromHint')}</p>${topRows(list.map(x => barRow('kvendor', x.key, x.name || t('kp_noVendor'), `${x.n} × · ${share(x.cents, all)}`, x.cents, list[0].cents, 'out')))}</section>`
    + `<section class="card"><h2>${t('byCat')}</h2><div class="rows">${[...cats].sort((a, b) => b[1].c - a[1].c).map(([k, x]) => plain(expCat(k), money(x.c), `${x.n} × · ${share(x.c, all)}`)).join('')}</div></section>`;
}
function custRows(r) {
  const list = customers(inRange(state.income, r)), q = ui.k.q.trim(), rows = list.filter(c => String(c.kid).startsWith(q)), max = list[0]?.visits;
  if (!rows.length) return `<p class="dim">${t('kp_none')}</p>`;
  return topRows(rows.map(c => `<button class="row bar" data-act="kcust" data-id="${c.kid}"><span>${t('kp_cu')} ${c.kid}<small>${visitsText(c.visits)} · ${t('kp_last')} ${shortDate(c.last)}</small><i style="width:${Math.round(100 * c.visits / max)}%;background:var(--accent)"></i></span><span class="num">${money(c.cents)}</span></button>`), q ? 50 : 10);
}
function kpiCust(r) {
  const inc = inRange(state.income, r), list = customers(inc), none = inc.filter(e => !e.kid).length;
  return tiles([[t('kp_cust'), list.length], [t('kp_visits'), list.reduce((n, c) => n + c.visits, 0)], [t('kp_again'), list.filter(c => c.visits > 1).length]])
    + `<section class="card"><h2>${t('kp_who')}</h2><input class="inp" type="search" id="kq" inputmode="numeric" value="${esc(ui.k.q)}" placeholder="${t('kp_search')}" aria-label="${t('kp_search')}" style="margin:8px 0"><div id="klist">${custRows(r)}</div>${none ? `<p class="small dim" style="margin-top:12px">${t('kp_noId')} ${none}</p>` : ''}</section>`;
}
const newest = (a, b) => b.date.localeCompare(a.date);
// Eine Behandlung: Verlauf nach Monaten im gewählten Zeitraum
function itemSheet(key) {
  const x = sales(inRange(state.income, krange())).treatments.find(g => g.key === key);
  if (!x) return;
  openSheet(esc(treatName(x.item)), `${tiles([[t('x_count'), `${x.n} ×`], [t('x_value'), money(x.cents)]])}<div class="card"><h2>${t('kp_months')}</h2><div class="rows">${byMonth(x.list).map(m => plain(fmt(`${m.key}-01`, { month: 'long', year: 'numeric' }), money(m.cents), `${m.n} ×`)).join('')}</div></div>`, { save: false });
}
// Ein Geschäft: wofür und jeder Einkauf im gewählten Zeitraum
function vendorSheet(key) {
  const list = inRange(state.expenses, krange()).filter(e => vendorKey(e) === key).sort(newest);
  if (!list.length) return;
  openSheet(esc(list.at(-1).vendor?.trim() || t('kp_noVendor')), `${tiles([[t('total'), money(sum(list))], [t('kp_purch'), list.length], [t('kp_avgP'), avg(sum(list), list.length)]])}<div class="card"><h2>${t('kp_hist')}</h2><div class="rows">${list.map(e => entryRow('expenses', e, true)).join('')}</div></div>`, { save: false });
}
// Ein Kunde: immer die ganze Geschichte, unabhängig vom gewählten Zeitraum
function customerSheet(id) {
  const list = state.income.filter(e => String(e.kid) === id).sort(newest), c = customers(list)[0];
  if (!c) return;
  const { treatments: fav } = sales(list), open = vouchers(state).filter(v => String(v.kid) === id && v.left > 0);
  openSheet(`${t('kp_cu')} ${c.kid}`, `${tiles([[t('kp_visits'), c.visits], [t('kp_paid'), money(c.cents)], [t('kp_avgV'), avg(c.cents, c.visits)]])}
    <div class="card rows">${plain(t('kp_first'), shortDate(c.first))}${plain(t('kp_lastL'), shortDate(c.last))}${open.length ? plain(t('kp_openV'), money(leftOf(open)), open.map(v => `${t('vNo')} ${v.no}`).join(', ')) : ''}</div>
    ${fav.length ? `<div class="card"><h2>${t('kp_fav')}</h2>${topRows([...fav].sort((a, b) => b.n - a.n || b.cents - a.cents).map(x => plain(treatName(x.item), `${x.n} ×`)), 5)}</div>` : ''}
    <div class="card"><h2>${t('kp_hist')}</h2><div class="rows">${list.map(e => entryRow('income', e, true)).join('')}</div></div>`, { save: false });
}

// ---------- Kasse: Tagesabschluss und Abschlüsse des Monats ----------
function till() {
  const days = cashDays(state, range('month', ui.till)).filter(d => d.date <= today());
  return `${periodNav('day', ui.till, 'tillday')}<div class="stack over">${ui.till > today() ? `<section class="card"><h2>${t('closing')}</h2><p class="dim">${t('tillFuture')}</p></section>` : closingCard(ui.till) + onlineCard(ui.till)}
    <section class="card wide"><h2>${t('closings')}</h2>${periodNav('month', ui.till, 'tillmonth')}${days.length ? `<div class="rows">${days.map(closingRow).join('')}</div>` : `<p class="dim">${t('xNone')}</p>`}${bookBtn('month', ui.till)}</section></div>`;
}
const signed = c => (c > 0 ? '+' : '') + money(c);
const bookBtn = (mode, a) => `<div style="margin-top:16px"><p class="dim" style="margin-bottom:6px">${t('bookX')}: ${t(mode)}</p><div class="actions"><button class="btn" type="button" data-act="book" data-v="${mode}|${a}|book">${icon('xport')}Excel</button><button class="btn" type="button" data-act="book" data-v="${mode}|${a}|bookpdf">${icon('xport')}PDF</button></div></div>`;
// Nur zur Information, ändert keinen Bestand. Eingelöste Gutscheine stehen einmal, beim Abschluss Bar/Kasse.
function voucherInfo(date, way) {
  const { sold, used } = voucherDay(state, date, way), row = (l, hint, x) => x.n ? `<div class="row flat"><span>${t(l)}<small>${x.n} × · ${t(hint)}</small></span><span class="num dim">${money(x.cents)}</span></div>` : '';
  return row('x_soldV', 'x_soldVh', sold) + (way === 'cash' ? row('x_paidV', 'vcUsed', used) : '');
}
const openInfo = (date, way) => { const x = voucherInfo(date, way); return x && `<div class="rows" style="margin-bottom:12px">${x}</div>`; };
const voucherBox = (date, way) => { const x = voucherInfo(date, way); return x && `<div class="card rows vinfo">${x}</div>`; };
function closingCard(date) {
  const c = state.closings.find(x => x.date === date);
  if (!c) return `<section class="card"><h2>${t('closing')} ${t('cash')}</h2><p class="dim" style="margin-bottom:12px">${t('closeOpen')}</p>${openInfo(date, 'cash')}<button class="btn primary" data-act="closing" data-v="${date}">${t('closeDay')}</button>${bookBtn('day', date)}</section>`;
  const s = closingSums(c), line = (l, v) => `<div class="row flat"><span>${l}</span><span class="num">${v}</span></div>`;
  return `<section class="card"><h2>${t('closing')} ${t('cash')}</h2>${isStale(state, c) ? `<p class="err" role="status">${t('stale')}</p>` : ''}<div class="rows">
    ${line(t('cCount'), money(c.counted))}${line(t('cDiff'), signed(s.diff))}${voucherInfo(date, 'cash')}</div>
    <button class="link" data-act="closing" data-v="${date}">${t('open')}</button>${bookBtn('day', date)}</section>`;
}
function onlineCard(date) {
  const c = state.online.find(x => x.date === date), head = `<h2>${t('closing')} ${t('paypal')}</h2>`;
  if (!c) return `<section class="card">${head}<p class="dim" style="margin-bottom:12px">${t('closeOpen')}</p>${openInfo(date, 'paypal')}<button class="btn primary" data-act="online" data-v="${date}">${t('closeOnline')}</button></section>`;
  const s = onlineSums(c), line = (l, v) => `<div class="row flat"><span>${l}</span><span class="num">${v}</span></div>`;
  return `<section class="card">${head}${isStale(state, c, ONLINE) ? `<p class="err" role="status">${t('stale')}</p>` : ''}<div class="rows">
    ${line(t('pNet'), money(s.net))}${c.counted == null ? '' : line(t('pCount'), money(c.counted)) + line(t('cDiff'), signed(s.diff))}${voucherInfo(date, 'paypal')}</div>
    <button class="link" data-act="online" data-v="${date}">${t('open')}</button></section>`;
}
function closingRow({ date, cash, online }) {
  const say = (way, c, fields, diff) => `${t(way)}: ${t(!c ? 'notClosed' : isStale(state, c, fields) ? 'staleShort' : 'closedOk')}${diff ? `, ${t('cDiff')} ${signed(diff)}` : ''}`;
  const c = state.closings.find(x => x.date === date), o = state.online.find(x => x.date === date);
  return `<button class="row flat" data-act="tillgo" data-v="${date}"><span>${dayLabel(date)}${cash ? `<small>${say('cash', c, FIELDS, c && closingSums(c).diff)}</small>` : ''}${online ? `<small>${say('paypal', o, ONLINE, o && onlineSums(o).diff)}</small>` : ''}</span>${icon('right')}</button>`;
}
const closingHead = (date, c, fields, noPay) => `<p><b>${fmt(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</b>${c ? `<br><small class="dim">${t('closedAt')} ${new Date(c.at).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' })}</small>` : ''}</p>
    ${c && isStale(state, c, fields) ? `<p class="err">${t('stale')}</p>` : ''}${noPay ? `<p class="err">${t('noPayWarn')} ${noPay}</p>` : ''}`;
function closingForm(date) {
  const c = state.closings.find(x => x.date === date), now = dayTotals(state, date), prev = lastEnd(state, date);
  draft = { kind: 'closings', id: c?.id, date, now, prev };
  const row = (l, v) => `<div class="row flat"><span>${l}</span><span class="num">${v}</span></div>`, out = v => (v ? '−' : '') + money(v);
  const amt = (id, v, label) => field(`${label} (€)`, input(id, v == null ? '' : centsToInput(v, lang), 'inputmode="decimal" autocomplete="off"'));
  openSheet(`${t('closing')} ${t('cash')}`, `${closingHead(date, c, FIELDS, now.noPay)}
    ${amt('kStart', c?.start ?? prev ?? 0, t('cStart'))}<p class="small dim" id="kPrev"></p>
    <div class="card rows">${row(t('cIn'), money(now.cashIn))}${row(t('cOut'), out(now.cashOut))}${now.put ? row(t('put'), money(now.put)) : ''}${now.take ? row(t('take'), out(now.take)) : ''}${row(t('cExp'), '<b id="kExp"></b>')}</div>${voucherBox(date, 'cash')}
    ${amt('kCount', c?.counted, t('cCount'))}${errBox}
    <div class="card rows">${row(t('cDiff'), '<b id="kDiff"></b>')}</div>
    ${field(`${t('note')} (${t('optional')})`, input('fNote', c?.note ?? '', 'maxlength="200"'))}`, { del: !!c });
  drawClosing();
}
function readClosing() {
  const v = id => $(id).value.trim(), d = draft;
  return { ...Object.fromEntries(FIELDS.map(k => [k, d.now[k]])), start: v('#kStart') ? parseMoney(v('#kStart')) : 0, counted: parseMoney(v('#kCount')),
    withdrawn: 0 };
}
function drawClosing() {
  const c = readClosing(), s = closingSums(c), put = (id, ok, v, f = money) => { $(id).textContent = ok ? f(v) : '–'; };
  put('#kExp', c.start != null, s.expected);
  put('#kDiff', c.start != null && c.counted != null, s.diff, signed);
  $('#kPrev').textContent = draft.prev != null && c.start !== draft.prev ? `${t('startWarn')} ${money(draft.prev)}` : '';
}
function saveClosing() {
  const d = draft, c = readClosing();
  if (c.start == null) return fail(t('errAmount'), $('#kStart'));
  if (c.counted == null) return fail(t('errCount'), $('#kCount'));
  // Feste Kennung je Tag: zwei Geräte erzeugen so nie zwei Abschlüsse für denselben Tag
  if (commit(s => upsert(s.closings, { id: `c-${d.date}`, date: d.date, at: Date.now(), ...c, note: $('#fNote').value.trim() }))) { ui.till = d.date; done(t('saved')); }
}

function onlineForm(date) {
  const c = state.online.find(x => x.date === date), now = dayTotals(state, date), s = onlineSums(now);
  draft = { kind: 'online', id: c?.id, date, now };
  const row = (l, v) => `<div class="row flat"><span>${l}</span><span class="num">${v}</span></div>`, out = v => (v ? '−' : '') + money(v);
  openSheet(`${t('closing')} ${t('paypal')}`, `${closingHead(date, c, ONLINE, now.noPay)}
    <div class="card rows">${row(t('income'), money(now.ppIn))}${now.ppPut ? row(t('put'), money(now.ppPut)) + row(t('pExp'), money(s.expected)) : ''}${row(t('expenses'), out(now.ppOut))}${now.ppTake ? row(t('take'), out(now.ppTake)) : ''}${row(t('pNet'), `<b id="oNet">${money(s.net)}</b>`)}</div>${voucherBox(date, 'paypal')}
    ${field(`${t('pCount')} (€, ${t('optional')})`, input('oCount', c?.counted == null ? '' : centsToInput(c.counted, lang), 'inputmode="decimal" autocomplete="off"'))}<p class="small dim">${t('pHint')}</p>${errBox}
    <div class="card rows">${row(t('cDiff'), '<b id="oDiff"></b>')}</div>
    ${field(`${t('note')} (${t('optional')})`, input('fNote', c?.note ?? '', 'maxlength="200"'))}`, { del: !!c });
  drawOnline();
}
const readOnline = () => { const v = $('#oCount').value.trim(); return { ...Object.fromEntries(ONLINE.map(k => [k, draft.now[k]])), counted: v ? parseMoney(v) : null }; };
function drawOnline() { const { diff } = onlineSums(readOnline()); $('#oDiff').textContent = diff == null ? '–' : signed(diff); }
function saveOnline() {
  const { date } = draft, c = readOnline();
  if (c.counted == null && $('#oCount').value.trim()) return fail(t('errAmount'), $('#oCount'));
  if (commit(s => upsert(s.online, { id: `o-${date}`, date, at: Date.now(), ...c, note: $('#fNote').value.trim() }))) { ui.till = date; done(t('saved')); }
}

// ---------- Export ----------
const ALL = { start: '0000-01-01', end: '9999-12-31' };
const xrange = () => ui.x.mode === 'all' ? ALL : range(ui.x.mode, ui.x.anchor);
const taxYear = () => +(ui.x.mode === 'all' ? today() : ui.x.anchor).slice(0, 4);
const pct = n => `${String(n).replace('.', lang === 'en' ? '.' : ',')} %`;
const noRate = () => inRange(state.expenses, yearRange(taxYear())).filter(e => rateMissing(state.profile.tax, e)).sort(byDate);
function noRateSheet() {
  draft = { kind: 'norate' };
  openSheet(t('noRate'), `<p class="small dim">${t('noRateH')}</p><div class="card rows">${noRate().map(e => entryRow('expenses', e, true)).join('')}</div>`, { save: false });
}
function taxSheets(year) {
  const tax = state.profile.tax, x = euer(state, year, tax), vat = vatOn(tax, `${year}-12-31`), full = vatOn(tax, `${year}-01-01`), redeem = tax.vouchers === 'redeem';
  const W = [46, 16, 60], head = [t('x_what'), t('amount'), t('u_form')], hint = [t('x_what'), t('amount'), t('x_hint')], how = full ? t('u_ust') : vat ? `${t('u_ku')} / ${t('u_ust')}` : t('u_ku');
  const l = taxLines(state, year, tax);
  const VW = [30, 20, 20, 20, 20], only19 = [...l.income, ...l.expenses].every(x => x.kind !== 'income' || !x.rate || x.rate === 19), vh = c => [c, t(only19 ? 'u_net' : 'u_net0'), t('u_vat'), t('u_input'), t('u_due')], vr = (c, p) => [c, M(p.net), M(p.vat), M(p.input), M(p.due)];
  const known = c => (EXPENSE_CATS[c] ? c : 'other');
  return [{ name: t('euerName'), widths: W, tables: [
    { title: t('u_in'), widths: W, head, rows: [[t('u_services'), M(x.services), how], [t('x_soldV'), M(x.vouchers), vat && redeem ? t('u_redeemH') : how], [t('tip'), M(x.tips), how], ...(vat ? [[t('u_vatIn'), M(x.vatIn), t('u_vatIn')]] : [])], total: [t('total'), M(x.income), ''] },
    { title: t('u_out'), widths: W, head, rows: [...Object.keys(EXPENSE_CATS).filter(k => k !== 'vat' || vat || x.cats.has('vat')).map(k => [expCat(k), M([...x.cats].filter(([c]) => known(c) === k).reduce((n, [, v]) => n + v, 0)), t('f_' + k)]), ...(vat ? [[t('u_vatOut'), M(x.vatOut), t('u_vatOut')]] : [])], total: [t('total'), M(x.expenses), ''] },
    { title: t('u_res'), widths: W, head: [t('x_what'), t('amount'), ''], rows: [[t('u_in'), M(x.income), ''], [t('u_out'), M(-x.expenses), '']], total: [t('u_total'), M(x.profit), ''] },
    { title: t('u_months'), widths: [46, 16, 16, 16], head: [t('u_month'), t('income'), t('expenses'), t('profit')], rows: x.months.map(m => [fmt(m.month, { month: 'long' }), M(m.income), M(m.expenses), M(m.income - m.expenses)]), total: [t('total'), M(x.income), M(x.expenses), M(x.profit)] },
    { title: t('u_info'), widths: W, head: hint, rows: [[t('puts'), M(x.puts), t('putHint')], [t('takes'), M(x.takes), t('takeHint')], [t('x_paidV'), M(x.redeemed), t('x_paidVh')], [t('tipsOut'), M(x.tipsOut), t('tipsOutHint')], [t('u_diff'), M(x.diff), t('u_diffH')]] },
    ...(x.big.length ? [{ title: t('u_big'), widths: W, head: hint, rows: x.big.map(e => [`${shortDate(e.date)} · ${expText(e)}`, M(e.cents), t('u_bigH')]) }] : []),
    { title: t('u_check'), widths: W, head: hint, rows: [...(full ? [] : [[t('u_limit'), M(x.income), t('u_limitH')]]), ...(vat ? [[`${t('noRate')}: ${x.noRate.length}`, '', ''], [t('u_ten'), '', t('u_tenH')]] : []), [`${t('u_noReceipt')}: ${x.noReceipt}`, '', ''], [`${t('u_noPay')}: ${x.noPay}`, '', '']] },
  ] }, ...(vat ? [{ name: t('vat'), widths: VW, tables: [
    { title: t('u_vatM'), widths: VW, head: vh(t('u_month')), rows: x.months.map(m => vr(fmt(m.month, { month: 'long' }), m)), total: vr(t('total'), x.all) },
    { title: t('u_vatQ'), widths: VW, head: vh(t('u_quarter')), rows: x.quarters.map((p, i) => vr(`${i + 1}. ${t('u_quarter')}`, p)), total: vr(t('total'), x.all) },
  ] }, { name: t('u_lines'), widths: [12, 14, 46, 34, 14, 10, 14, 14], head: [t('date'), t('kind'), t('text'), t('pay'), t('u_gross'), t('u_rate'), t('u_tax'), t('u_netto')],
    rows: [...l.income, ...l.expenses].sort(byDate).map(({ kind, entry: e, date, gross, rate, vat: v }) => { const inn = kind === 'income';
      return [D(date), TAGS[kind]({ entry: e }), inn ? incomeText(e) : expText(e), inn ? payText(e) : payName(e.pay), M(inn ? gross : -gross), rate ? pct(rate) : '', v ? M(inn ? v : -v) : '', M((inn ? 1 : -1) * (gross - v))]; }),
    total: [t('total'), '', '', '', M(x.income - x.expenses), '', M(x.vatIn - x.vatOut), M(x.income - x.expenses - x.vatIn + x.vatOut)] }] : [])];
}
async function runTax(kind) {
  const year = taxYear(), anchor = `${year}-01-01`, tax = state.profile.tax;
  if (tax?.vatFrom === undefined || (kind === 'datev' && !taxReady(tax))) return taxForm(kind);
  if (kind === 'datev') {
    const { noPay } = euer(state, year, tax);
    if (noPay) return toast(`${t('datevNoPay')} ${noPay}`);
    if (noRate().length) return noRateSheet();
    const { bytes, n } = datev(state, year, tax);
    if (!n) return toast(t('datevEmpty'));
    if (await deliver(new Blob([bytes], { type: 'text/csv' }), `EXTF_Buchungsstapel_${year}.csv`) !== false) toast(t('saved'));
    return;
  }
  const sheets = taxSheets(year);
  if (kind === 'euerpdf') await loadTitleFont();
  if (await deliver(kind === 'euerpdf' ? makePdf(t('euer'), 'year', anchor, sheets, [t('euerSub')]) : workbook(sheets, firm()), `steuer-${year}.${kind === 'euerpdf' ? 'pdf' : 'xlsx'}`) !== false) toast(t('saved'));
}
// Umsatzsteuer und Angaben vom Steuerbüro für DATEV
function taxForm(go = '') {
  const x = { skr: '03', berater: '', mandant: '', accounts: {}, vouchers: 'sale', ...state.profile.tax };
  draft = { kind: 'tax', skr: x.skr, go, vat: x.vatFrom === '' ? 'no' : 'yes', vouchers: x.vouchers, rates: (x.rates?.length ? x.rates : RATES).map(r => ({ from: r.from, full: pct(r.full).slice(0, -2), low: pct(r.low).slice(0, -2) })) };
  const num = (id, v, n) => input(id, v, `inputmode="numeric" autocomplete="off" maxlength="${n}"`), names = { cash: t('cash'), paypal: t('paypal'), income: t('a_income'), income19: t('a_income19'), voucher: t('a_voucher'), put: t('puts'), take: t('takes') };
  openSheet(t('taxSet'), `<div id="vatSeg"></div><div class="stack" id="vatMore">${field(t('vatFrom'), input('xVat', x.vatFrom || '', 'type="date"'))}<p class="small dim">${t('vatFromH')}</p><div><p class="dim">${t('ratesT')}</p><div class="stack" id="rates"></div><button class="link" type="button" data-act="rate-add">${t('rAdd')}</button><p class="small dim">${t('ratesH')}</p></div><div id="vVat"></div><p class="small dim">${t('vVatH')}</p></div>${errBox}
    <h2>DATEV</h2><p class="small dim">${t('taxSetHint')}</p><div id="skr"></div><div class="two">${field(t('berater'), num('xBer', x.berater, 7))}${field(t('mandant'), num('xMan', x.mandant, 5))}</div>
    <h2>${t('accountsL')}</h2>${Object.keys(ACCOUNTS['03']).map(k => field(esc(names[k] ?? expCat(k)), num('acc-' + k, x.accounts[k] ?? '', 4))).join('')}`);
  drawSkr(); drawVatSet(); drawRates();
}
function drawRates() {
  const f = (i, k, attrs) => input(`r-${i}-${k}`, draft.rates[i][k], `data-rate="${i}" data-k="${k}" ${attrs}`), num = 'inputmode="decimal" autocomplete="off" maxlength="5"';
  $('#rates').innerHTML = draft.rates.map((_, i) => `<div class="stack">${i ? `<div class="group" style="margin:4px 0 0;align-items:end"><div class="grow">${field(t('rFrom'), f(i, 'from', 'type="date"'))}</div>${iconBtn('rate-del', 'x', t('remove'), `data-v="${i}"`)}</div>` : ''}<div class="two">${field(t('rFull'), f(i, 'full', num))}${field(t('rLow'), f(i, 'low', num))}</div></div>`).join('');
}
function drawVatSet() {
  $('#vatSeg').innerHTML = segRow(t('vat'), 'vatmode', [['yes', t('vatYes')], ['no', t('vatNo')]], draft.vat);
  $('#vVat').innerHTML = segRow(t('vVat'), 'vvat', ['sale', 'redeem'].map(k => [k, t('v_' + k)]), draft.vouchers);
  $('#vatMore').hidden = draft.vat === 'no';
}
function drawSkr() {
  $('#skr').innerHTML = segRow(t('skr'), 'skr', [['03', 'SKR03'], ['04', 'SKR04']], draft.skr);
  for (const k of Object.keys(ACCOUNTS['03'])) $('#acc-' + k).placeholder = defaultAccount(draft.skr, k, taxYear());
}
function saveTax() {
  const berater = $('#xBer').value.trim(), mandant = $('#xMan').value.trim(), accounts = {}, { skr, go, vat, vouchers: when } = draft, vatFrom = vat === 'yes' ? $('#xVat').value : '', need = go === 'datev' || berater || mandant;
  if (vat === 'yes' && !isDate(vatFrom)) return fail(t('errVatFrom'), $('#xVat'));
  const rates = draft.rates.map(r => ({ from: r.from, full: +r.full.trim().replace(',', '.'), low: +r.low.trim().replace(',', '.') }));
  if (vat === 'yes') {
    const bad = rates.findIndex(r => ![r.full, r.low].every(n => n >= 1 && n < 100) || r.full === r.low), day = rates.findIndex((r, i) => i && (!isDate(r.from) || rates.some((x, n) => n < i && x.from === r.from)));
    if (bad >= 0) return fail(t('errRates'), $(`#r-${bad}-full`));
    if (day >= 0) return fail(t('errRateDate'), $(`#r-${day}-from`));
    rates.sort((a, b) => a.from.localeCompare(b.from));
  }
  if (need && (!/^\d{4,7}$/.test(berater) || +berater < 1001)) return fail(t('errBerater'), $('#xBer'));
  if (need && (!/^\d{1,5}$/.test(mandant) || !+mandant)) return fail(t('errMandant'), $('#xMan'));
  for (const k of Object.keys(ACCOUNTS['03'])) {
    const el = $('#acc-' + k), v = el.value.trim();
    if (v && !/^[1-9]\d{3}$|^0[1-9]\d\d$/.test(v)) return fail(t('errAccount'), el);
    if (v) accounts[k] = v;
  }
  if (commit(s => { s.profile.tax = { skr, berater, mandant, accounts, vatFrom, vouchers: when, rates: vat === 'yes' ? rates : state.profile.tax?.rates ?? structuredClone(RATES) }; })) { sheet.close(); render(); go ? runTax(go).catch(e => { console.warn(e); toast(t('exportFail')); }) : toast(t('saved')); }
}
function openExport(mode, anchor) { if (sheet.open) sheet.close(); ui.x = { mode, anchor }; ui.tab = 'xport'; render(); scrollTo(0, 0); }
// Auswahl des Zeitraums: Tag über Kalender, Monat und Jahr über Listen
function periodPicker() {
  const { mode, anchor } = ui.x, y = +anchor.slice(0, 4), m = anchor.slice(5, 7);
  if (mode === 'all') return '';
  if (mode === 'week') return periodNav(mode, anchor, 'xmove');
  if (mode === 'day') return field(t('chooseDay'), input('xDay', anchor, 'type="date" required'));
  const has = ['income', 'expenses', 'closings', 'moves', 'online'].flatMap(k => state[k].map(e => +e.date.slice(0, 4))), now = +today().slice(0, 4);
  const from = Math.min(now - 1, y, ...has), to = Math.max(now, y, ...has), years = Array.from({ length: to - from + 1 }, (_, i) => to - i);
  const year = field(t(mode === 'year' ? 'chooseYear' : 'yearL'), `<select class="inp" id="xYear">${years.map(v => `<option ${v === y ? 'selected' : ''}>${v}</option>`).join('')}</select>`);
  if (mode === 'year') return year;
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
  return `<div class="two">${field(t('chooseMonth'), `<select class="inp" id="xMonth">${months.map(v => `<option value="${v}" ${v === m ? 'selected' : ''}>${fmt(`2026-${v}-01`, { month: 'long' })}</option>`).join('')}</select>`)}${year}</div>`;
}
function xport() {
  const r = xrange(), inc = inRange(state.income, r), exp = inRange(state.expenses, r), clo = [...inRange(state.closings, r), ...inRange(state.online, r)], a = sum(flows(inc)), b = sum(exp);
  const row = (l, v, small) => `<div class="row flat"><span>${l}${small ? `<small>${small}</small>` : ''}</span><span class="num">${v}</span></div>`;
  return `<div class="stack">
    <div class="seg" role="group" aria-label="${t('period')}">${['day', 'week', 'month', 'year', 'all'].map(m => `<button type="button" data-act="xmode" data-v="${m}" aria-pressed="${ui.x.mode === m}">${t(m === 'all' ? 'everything' : m)}</button>`).join('')}</div>
    ${periodPicker()}
    <section class="card"><h2>${t('xAll')}</h2><p class="small dim">${t('exportHint')}</p><div class="rows">
      ${row(t('income'), money(a), `${inc.length} ×`)}${row(t('expenses'), money(b), `${exp.length} ×`)}${row(t('profit'), money(a - b))}${row(t('tipsIn'), money(tipsOf(inc, tipIn)), t('tipsInHint'))}${tipsOf(inc, tipOut) ? row(t('tipsOut'), money(tipsOf(inc, tipOut)), t('tipsOutHint')) : ''}${row(t('x_paidV'), money(vouSum(inc)), t('x_paidVs'))}${row(t('puts'), money(sum(deposits(state, r))), t('putHint'))}${row(t('takes'), money(sum(takings(state, r))), t('takeHint'))}${row(t('closings'), clo.length)}</div>
      ${inc.length + exp.length + clo.length + inRange(state.moves, r).length ? '' : `<p class="dim">${t('xNone')}</p>`}
      <div class="stack" style="margin-top:12px"><button class="btn primary" type="button" data-act="xgo" data-v="xlsx">${t('xlsx')}</button><button class="btn primary" type="button" data-act="xgo" data-v="pdf">${t('pdf')}</button><button class="btn" type="button" data-act="xgo" data-v="zip">${t('zip')}</button></div></section>
    <section class="card"><h2>${t('book')}</h2><p class="small dim">${t('bookHint')}</p><div class="rows">${row(t('bookEnd'), money(cashBook(state, r).end))}</div>
      <div class="actions" style="margin-top:12px"><button class="btn" type="button" data-act="xgo" data-v="book">${icon('xport')}Excel</button><button class="btn" type="button" data-act="xgo" data-v="bookpdf">${icon('xport')}PDF</button></div></section>
    <section class="card"><h2>${t('tax')} ${taxYear()}</h2><p class="small dim">${t('taxHint')}</p><div class="stack" style="margin-top:12px">
      <div class="actions"><button class="btn" type="button" data-act="xgo" data-v="euerpdf">${icon('xport')}${t('euerPdf')}</button><button class="btn" type="button" data-act="xgo" data-v="euerxlsx">${icon('xport')}${t('euerXlsx')}</button></div>
      <button class="btn" type="button" data-act="xgo" data-v="datev">${icon('xport')}${t('datevGo')}</button></div>${noRate().length ? `<button class="row" type="button" data-act="norate"><span>${t('noRate')}<small>${t('u_check')}</small></span><span class="num">${noRate().length}</span></button>` : ''}<button class="link" type="button" data-act="tax-set">${t('taxSet')}</button></section>
    <section class="card">${segRow(t('remind'), 'remind', ['off', 'week', 'month'].map(k => [k, t('r_' + k)]), prefs.remind)}</section></div>`;
}
const periodKey = (mode, a) => mode === 'all' ? 'all' : mode === 'year' ? a.slice(0, 4) : mode === 'month' ? a.slice(0, 7) : mode === 'week' ? range('week', a).start : a;
const slug = s => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const D = date => ({ date }), M = cents => ({ cents }), TAG = (tag, tone) => ({ tag, tone });
const vouSum = list => list.reduce((n, e) => n + (e.vou || 0), 0);
const byDate = (a, b) => a.date.localeCompare(b.date);
const incomeText = e => e.items.map(itemName).join(', ');
const expText = e => e.vendor || expCat(e.cat);
// "Wertgutschein Nr. 3 + Bar": auf einen Blick sehen, womit bezahlt wurde
const payText = e => !e.vou ? payName(e.pay) : `${t('voucher')}${voucherNo(e) ? ` ${t('vNo')} ${voucherNo(e)}` : ''}${e.pay === 'voucher' ? '' : ` + ${payName(e.pay)}`}`;
const incomeTag = e => e.isTip ? TAG(t('tip'), 'in') : e.vou ? TAG(t('x_redeem'), 'vou') : e.items.every(i => i.voucher) ? TAG(t('x_sold'), 'vou') : TAG(t('inCol'), 'in');
const TAGS = { income: x => incomeTag(x.entry), expense: () => TAG(t('outCol'), 'out'), put: () => TAG(t('x_put'), 'cash'), take: () => TAG(t('k_take'), 'cash') };

// Blatt 1: das Wichtigste auf einen Blick
function summarySheet(r, real, exp, title) {
  const inc = flows(real);
  const W = [34, 16, 16, 16, 16];
  const ways = [...PAY, ''].filter(k => k !== '' || [...inc, ...exp].some(e => !e.pay)), of = (list, k) => M(sum(list.filter(e => k ? e.pay === k : !e.pay)));
  const line = (label, list) => [label, ...ways.map(k => of(list, k)), M(sum(list))];
  const group = (list, key) => { const m = new Map(); list.forEach(([k, c]) => { const x = m.get(k) ?? [k, 0, 0]; x[1]++; x[2] += c; m.set(k, x); }); return [...m.values()].sort((a, b) => b[2] - a[2]).map(([k, n, c]) => [k, n, M(c)]); };
  return { name: t('x_sum'), widths: [...W, 16], tables: [
    { title, widths: [34, ...ways.map(k => k === 'paypal' ? 24 : 16), 16], head: ['', ...ways.map(k => k ? t(k) : t('noPay')), t('x_total')], rows: [line(t('income'), inc), line(t('expenses'), exp)], total: [t('profit'), ...ways.map(() => ''), M(sum(inc) - sum(exp))] },
    // Beim einzelnen Tag reichen die Listen der Einnahmen und Ausgaben
    ...(r.start === r.end ? [] : [
      { title: t('x_byTreat'), widths: [60, 10, 16], head: [t('name'), t('x_count'), t('x_value')], rows: group(real.flatMap(e => e.items.map(i => [i.voucher ? t('x_soldV') : treatName(i), i.cents]))) },
      { title: t('byCat'), widths: [60, 10, 16], head: [t('category'), t('x_count'), t('amount')], rows: group(exp.map(e => [expCat(e.cat), e.cents])) },
    ]),
  ] };
}
// Letztes Blatt: Gutscheine, Trinkgeld, Privates und Kassenbestand
function moreSheet(r, real) {
  const used = real.filter(e => e.vou), sold = real.flatMap(e => e.items.filter(i => i.voucher)), takes = takings(state, r), puts = deposits(state, r), open = vouchers(state).filter(v => v.left > 0);
  return { name: t('x_more'), widths: [44, 10, 16, 80], tables: [
    { title: t('x_more'), widths: [44, 10, 16, 80], head: [t('x_what'), t('x_count'), t('amount'), t('x_hint')], rows: [
      [TAG(t('x_paidV'), 'vou'), used.length, M(vouSum(used)), t('x_paidVh')],
      [TAG(t('x_soldV'), 'vou'), sold.length, M(sum(sold)), t('x_soldVh')],
      [TAG(t('x_openV'), 'vou'), open.length, M(leftOf(open)), t('x_openVh')],
      [TAG(t('tipsIn'), 'in'), real.filter(tipIn).length, M(tipsOf(real, tipIn)), t('tipsInHint')],
      [TAG(t('tipsOut'), 'cash'), real.filter(tipOut).length, M(tipsOf(real, tipOut)), t('tipsOutHint')],
      ...[[puts, 'puts', 'putHint'], [takes, 'takes', 'takeHint']].flatMap(([l, name, hint]) => PAY.map(k => { const x = l.filter(m => m.pay === k); return [TAG(`${t(name)} ${t(k)}`, 'cash'), x.length, M(sum(x)), t(hint)]; })),
      [TAG(t('bookEnd'), 'cash'), '', M(cashBook(state, r).end), ''],
    ] },
  ] };
}
function buildExport(r, title) {
  const inc = inRange(state.income, r).sort(byDate), exp = inRange(state.expenses, r).sort(byDate), takes = takings(state, r), puts = deposits(state, r);
  const files = new Map(), names = new Set();
  exp.forEach(e => {
    if (!e.receipt) return;
    const base = `${e.date}_${slug(expText(e))}_${(e.cents / 100).toFixed(2).replace('.', '-')}`, ext = e.receipt.type === 'application/pdf' ? 'pdf' : 'jpg';
    let name = `${base}.${ext}`;
    for (let i = 2; names.has(name); i++) name = `${base}_${i}.${ext}`;
    names.add(name); files.set(e.id, name);
  });
  const moves = [...flows(inc).map(e => ({ date: e.date, kind: 'income', entry: e })), ...exp.map(e => ({ date: e.date, kind: 'expense', entry: e })), ...puts.map(e => ({ date: e.date, kind: 'put', entry: e })), ...takes.map(e => ({ date: e.date, kind: 'take', entry: e }))].sort(byDate);
  const sheets = [
    summarySheet(r, inc, exp, title),
    // Alles einzeln und zeitlich sortiert
    { name: t('bookings'), widths: [12, 20, 46, 11, 34, 14, 14, 20, 20, 30], head: [t('date'), t('kind'), t('text'), t('customer'), t('pay'), t('inCol'), t('outCol'), t('x_paidV'), t('x_putTake'), t('note')],
      rows: moves.map(x => { const e = x.entry, k = x.kind, inn = k === 'income', out = k === 'expense';
        return [D(x.date), TAGS[k](x), inn ? incomeText(e) : out ? expText(e) : t(k), inn ? e.kid ?? '' : '', inn ? payText(e) : out ? payName(e.pay) : moveWay(e), inn ? M(e.cents) : '', out ? M(e.cents) : '', inn && e.vou ? M(e.vou) : '', k === 'put' ? M(e.cents) : k === 'take' ? M(-e.cents) : '', e.note]; }),
      total: [t('total'), '', '', '', '', M(sum(flows(inc))), M(sum(exp)), M(vouSum(inc)), M(sum(puts) - sum(takes))] },
    // Jede Behandlung mit Preis. Zahlung in der ersten Zeile: Preis - Gutschein = erhalten
    { name: t('income'), widths: [12, 46, 26, 11, 34, 14, 20, 14, 14, 18, 14, 30], head: [t('date'), t('x_treatV'), t('topic'), t('customer'), t('pay'), t('price'), t('x_paidV'), t('x_got'), t('tip'), t('tipIn'), t('put'), t('note')],
      rows: moves.filter(x => x.kind === 'put' || (x.kind === 'income' && !x.entry.isTip)).flatMap(({ kind, entry: e }) => kind === 'put' ? [[D(e.date), t('put'), TAG(t('x_put'), 'cash'), '', moveWay(e), '', '', '', '', '', M(e.cents), e.note]] : e.items.map((i, n) => { const x = i.tid && byId('treatments', i.tid), c = x && catOf(x.cat);
        return [D(e.date), itemName(i), i.voucher ? TAG(t('x_sold'), 'vou') : c ? tr(c) : '', e.kid ?? '', e.vou ? TAG(payText(e), 'vou') : payText(e), M(i.cents), !n && e.vou ? M(e.vou) : '', n ? '' : M(e.cents), !n && e.tip ? M(e.tip) : '', !n && e.tip ? TAG(t('tip_' + (tipIn(e) ? e.tipTo : 'none')), tipIn(e) ? 'in' : 'cash') : '', '', n ? '' : e.note]; })),
      total: [t('total'), '', '', '', '', M(inc.reduce((n, e) => n + sum(e.items), 0)), M(vouSum(inc)), M(sum(inc)), M(tipsOf(inc, e => e.tip)), '', M(sum(puts))] },
    { name: t('expenses'), widths: [12, 34, 26, 24, 14, 16, 46, 30], head: [t('date'), t('vendor'), t('category'), t('payE'), t('amount'), t('take'), t('receiptFile'), t('note')],
      rows: moves.filter(x => x.kind === 'expense' || x.kind === 'take').map(({ kind, entry: e }) => kind === 'take' ? [D(e.date), t('take'), TAG(t('k_take'), 'cash'), moveWay(e), '', M(e.cents), '', e.note]
        : [D(e.date), expText(e), expCat(e.cat), payName(e.pay), M(e.cents), '', files.get(e.id) ?? '', e.note]), total: [t('total'), '', '', '', M(sum(exp)), M(sum(takes))] },
    ...bookSheets(r),
    // Immer alle Gutscheine mit heutigem Stand, unabhängig vom Zeitraum
    { name: t('vouchers'), widths: [14, 18, 12, 40, 11, 14, 14, 14, 34], head: [t('vNoL'), t('x_state'), t('vSold'), t('name'), t('customer'), t('x_value'), t('vDone'), t('vBalance'), t('x_usedOn')],
      rows: vouchers(state).map(v => [v.no, v.left <= 0 ? TAG(t('vDone'), 'cash') : TAG(t(v.used ? 'x_part' : 'vOpenN'), v.used ? 'vou' : 'in'), D(v.date), treatName(v), v.kid ?? '', M(v.cents), M(v.used), M(v.left), v.uses.map(u => shortDate(u.date)).join(', ')]),
      total: [t('total'), '', '', '', '', ...['cents', 'used', 'left'].map(k => M(vouchers(state).reduce((n, v) => n + v[k], 0)))] },
    ...(r === ALL ? [{ name: t('x_treatments'), widths: [28, 44, 12, 12], head: [t('topic'), t('name'), t('price'), 'min'], rows: topics(false).flatMap(c => state.treatments.filter(x => topicOf(x) === c.id).map(x => [tr(c), treatName(x), M(x.cents), x.min || ''])) }] : []),
    moreSheet(r, inc),
  ];
  return { sheets: filled(sheets), exp, files };
}
const shortDate = s => fmt(s, { day: '2-digit', month: '2-digit', year: 'numeric' });
// Leere Tabellen und Blätter weglassen
const filled = sheets => sheets.map(s => s.tables ? { ...s, tables: s.tables.filter(x => x.rows.length) } : s).filter(s => (s.tables ?? s.rows).length);
// Kassenbuch (bar), PayPal/Online-Banking und Tagesabschlüsse als eigene Blätter
function bookSheets(r) {
  const pos = c => c > 0 ? M(c) : '', neg = c => c < 0 ? M(-c) : '', clo = inRange(state.closings, r).sort(byDate);
  const { open, rows, end } = cashBook(state, r), tot = f => M(rows.reduce((n, x) => n + Math.max(0, f * x.cents), 0));
  const eur = new Intl.NumberFormat(locale(), { style: 'currency', currency: 'EUR' });
  const text = x => x.kind === 'income' ? incomeText(x.entry) + (x.entry.vou ? ` (${t('x_restV')} ${eur.format(x.entry.vou / 100)})` : '') : x.kind === 'expense' ? expText(x.entry) : x.kind === 'put' || x.kind === 'take' ? t(x.kind) : t('k_' + x.kind);
  const line = x => [D(x.date), (TAGS[x.kind] ?? (() => TAG(t('x_check'), 'cash')))(x), text(x), x.entry?.kid ?? '', pos(x.cents), neg(x.cents), M(x.balance), x.entry?.note ?? ''];
  const pp = [...flows(inRange(state.income, r)).filter(e => e.pay === 'paypal' && e.cents).map(e => ({ date: e.date, kind: 'income', cents: e.cents, entry: e })),
    ...inRange(state.expenses, r).filter(e => e.pay === 'paypal' && e.cents).map(e => ({ date: e.date, kind: 'expense', cents: -e.cents, entry: e })),
    ...inRange(state.moves, r).filter(e => e.pay === 'paypal').map(e => ({ date: e.date, kind: e.dir === 'in' ? 'put' : 'take', cents: e.dir === 'in' ? e.cents : -e.cents, entry: e }))].sort(byDate);
  let run = 0; pp.forEach(x => { x.balance = run += x.cents; });
  const widths = [12, 20, 50, 11, 14, 14, 14, 30], head = last => [t('date'), t('kind'), t('text'), t('customer'), t('x_in'), t('x_out'), t(last), t('note')];
  return filled([
    { name: t('book'), widths, head: head('balance'), rows: [[r === ALL ? '' : D(r.start), '', t('k_open'), '', '', '', M(open), ''], ...rows.map(line)], total: [t('k_end'), '', '', '', tot(1), tot(-1), M(end)] },
    { name: t('paypalS'), widths, head: head('cum'), rows: pp.map(line), total: [t('total'), '', '', '', M(pp.reduce((n, x) => n + Math.max(0, x.cents), 0)), M(pp.reduce((n, x) => n + Math.max(0, -x.cents), 0)), M(run)] },
    { name: t('closings'), widths: Array(12).fill(15), tables: [
      { title: `${t('closings')}: ${t('cash')}`, widths: [12, 15, 13, 13, 14, 15, 13, 13, 13, 20, 20, 30], head: [t('date'), t('k_open'), `+ ${t('income')}`, `− ${t('expenses')}`, `+ ${t('put')}`, `− ${t('take')}`, `= ${t('x_should')}`, t('x_counted'), t('cDiff'), t('x_soldV'), t('x_paidV'), t('note')],
        rows: clo.map(c => { const s = closingSums(c), v = voucherDay(state, c.date, 'cash'); return [D(c.date), M(c.start), M(c.cashIn), M(c.cashOut), M(c.put || 0), M(c.take || 0), M(s.expected), M(c.counted), s.diff ? { cents: s.diff, tone: 'out' } : M(0), v.sold.n ? M(v.sold.cents) : '', v.used.n ? M(v.used.cents) : '', [c.note, isStale(state, c) && t('staleShort')].filter(Boolean).join(' · ')]; }) },
      { title: `${t('closings')}: ${t('paypal')}`, widths: [12, 14, 15, 14, 15, 14, 20, 13, 20, 30], head: [t('date'), `+ ${t('income')}`, `+ ${t('put')}`, `− ${t('expenses')}`, `− ${t('take')}`, `= ${t('pNet')}`, t('x_got2'), t('cDiff'), t('x_soldV'), t('note')],
        rows: inRange(state.online, r).sort(byDate).map(c => { const s = onlineSums(c), v = voucherDay(state, c.date, 'paypal'); return [D(c.date), M(c.ppIn), M(c.ppPut), M(c.ppOut), M(c.ppTake), M(s.net), c.counted == null ? '' : M(c.counted), s.diff == null ? '' : s.diff ? { cents: s.diff, tone: 'out' } : M(0), v.sold.n ? M(v.sold.cents) : '', [c.note, isStale(state, c, ONLINE) && t('staleShort')].filter(Boolean).join(' · ')]; }) },
    ] },
  ]);
}
const exportTitle = (mode, anchor) => mode === 'all' ? t('everything') : periodTitle(mode, anchor);
let titleFont;   // Titelschrift für die PDFs; ohne sie nimmt das PDF die eingebaute Schrift
async function loadTitleFont() {
  try { const res = await fetch('fonts/italiana-latin-400-normal.ttf'); if (res.ok) titleFont ??= new Uint8Array(await res.arrayBuffer()); } catch { /* geht auch ohne */ }
}
function makePdf(title, mode, anchor, sheets, extra = []) {
  const p = state.profile, eur = new Intl.NumberFormat(locale(), { style: 'currency', currency: 'EUR' }), dat = new Intl.DateTimeFormat(locale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
  return pdf({ brand: firm() || 'Business', title, font: titleFont, sheets: sheets.flatMap(s => s.tables ? s.tables.map(x => ({ ...x, name: x.title === exportTitle(mode, anchor) ? t('x_sum') : x.title })) : [s]),
    sub: [exportTitle(mode, anchor), ...extra, [p.name, p.street, p.city].filter(Boolean).join(' · '), `${t('created')} ${dat.format(new Date())}`].filter(Boolean),
    format: v => v.tag ?? (v.cents !== undefined ? eur.format(v.cents / 100) : v.date ? dat.format(toDate(v.date)) : String(v)),
    page: (n, m) => t('pageOf').replace('{n}', n).replace('{m}', m) });
}
async function runExport(kind, { mode, anchor } = ui.x) {
  if (['euerpdf', 'euerxlsx', 'datev'].includes(kind)) return runTax(kind);
  const r = mode === 'all' ? ALL : range(mode, anchor), isBook = kind === 'book' || kind === 'bookpdf';
  if (kind !== 'xlsx' && kind !== 'book' && !titleFont) await loadTitleFont();
  if (isBook) {
    if (await deliver(kind === 'book' ? workbook(bookSheets(r), firm()) : makePdf(t('book'), mode, anchor, bookSheets(r)), `${slug(t('book')).toLowerCase()}-${periodKey(mode, anchor)}.${kind === 'book' ? 'xlsx' : 'pdf'}`) !== false) { if (kind === 'bookpdf' && mode === 'day') markCheck(anchor, 'book'); toast(t('saved')); }
    return;
  }
  const { sheets, exp, files } = buildExport(r, exportTitle(mode, anchor)), name = `business-${periodKey(mode, anchor)}`;
  // Im PDF ohne die Gesamtliste, denn Einnahmen und Ausgaben stehen dort schon getrennt, und ohne Preisliste
  const doc = kind === 'xlsx' ? null : makePdf('', mode, anchor, sheets.filter(s => ![t('bookings'), t('x_treatments')].includes(s.name)));
  const book = workbook(sheets, firm());
  let blob = kind === 'pdf' ? doc : book, missing = 0;
  if (kind === 'zip') {
    const out = [{ name: `${name}.xlsx`, data: new Uint8Array(await book.arrayBuffer()) }, { name: `${name}.pdf`, data: new Uint8Array(await doc.arrayBuffer()) }];
    for (const e of exp) if (e.receipt) {
      const f = await store.getReceipt(e.receipt.id);
      f ? out.push({ name: `${slug(t('receipt'))}/${files.get(e.id)}`, data: new Uint8Array(f.buf) }) : missing++;
    }
    blob = new Blob([zip(out)], { type: 'application/zip' });
  }
  if (await deliver(blob, `${name}.${kind}`) === false) return;
  if (mode === 'day' && kind !== 'xlsx') markCheck(anchor, 'pdf');   // die ZIP-Datei enthält das PDF auch
  markExported(mode, anchor);
  if (missing) toast(`${t('missing')} ${missing}`); else toast(t('saved'));
}
// Fällig ist immer der letzte abgeschlossene Zeitraum, wenn es dort Einträge gibt
function duePeriod() {
  if (prefs.remind === 'off') return null;
  const a = shift(prefs.remind, today(), -1), r = range(prefs.remind, a);
  return prefs.exported < r.end && ['income', 'expenses', 'closings', 'moves', 'online'].some(k => inRange(state[k], r).length) ? a : null;
}
function markExported(mode, anchor) {
  const end = mode === 'all' ? today() : range(mode, anchor).end, due = duePeriod();
  if (due && end >= range(prefs.remind, due).end && (mode === 'all' || range(mode, anchor).start <= range(prefs.remind, due).start)) {
    prefs.exported = range(prefs.remind, due).end; savePrefs();
  }
}
function dueBanner() {
  const a = duePeriod();
  return a ? `<section class="card due"><p><b>${t('due')}:</b> ${periodTitle(prefs.remind, a)}</p><div class="actions"><button class="btn primary" data-act="due">${t('export')}</button><button class="link" data-act="due-done">${t('later')}</button></div></section>` : '';
}

function bucketData() {
  return buckets(ui.mode, ui.anchor).map(b => ({ ...b, a: sum(flows(inRange(state.income, b))), b: sum(inRange(state.expenses, b)),
    short: ui.mode === 'week' ? fmt(b.start, { weekday: 'short' }) : ui.mode === 'year' ? fmt(b.start, { month: 'narrow' })
      : `${+b.start.slice(8)}.${b.start === b.end ? '' : `–${+b.end.slice(8)}.`}`,
    long: ui.mode === 'week' ? fmt(b.start, { weekday: 'long', day: 'numeric', month: 'short' }) : ui.mode === 'year' ? fmt(b.start, { month: 'long' })
      : new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' }).formatRange(toDate(b.start), toDate(b.end)) }));
}

function niceMax(cents) {
  const e = Math.max(cents / 100, 10), p = 10 ** Math.floor(Math.log10(e));
  return [1, 2, 3, 4, 6, 8, 10].map(k => k * p).find(v => v >= e);
}

function chart() {
  const data = bucketData(), W = 340, H = 190, L = 40, B = 24, T = 8, h = H - B - T;
  const max = niceMax(Math.max(...data.map(d => Math.max(d.a, d.b)))), slot = (W - L) / data.length, bw = Math.min(16, (slot - 6) / 2);
  const y = v => T + h - (v / 100 / max) * h;
  const bar = (x, v, c) => {
    if (!v) return '';
    const top = Math.min(y(v), T + h - 2), r = Math.min(4, bw / 2, T + h - top);
    return `<path fill="var(--${c})" d="M${x} ${T + h}V${top + r}q0-${r} ${r}-${r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${T + h}z"/>`;
  };
  const tick = v => new Intl.NumberFormat(locale(), v >= 10000 ? { notation: 'compact' } : {}).format(v);
  if (ui.bucket == null || !data[ui.bucket]) {
    const now = data.findIndex(d => today() >= d.start && today() <= d.end);
    ui.bucket = now >= 0 ? now : 0;
  }
  const s = data[ui.bucket];
  return `<section class="card" id="chart"><h2>${t({ week: 'perDay', month: 'perWeek', year: 'perMonth' }[ui.mode])}</h2>
    <div class="legend"><span class="key k-in">${t('income')}</span><span class="key k-out">${t('expenses')}</span></div>
    <div class="chart"><svg viewBox="0 0 ${W} ${H}">
      ${data.map((d, i) => { const x = L + i * slot, m = x + slot / 2; return `<g role="button" tabindex="0" data-act="bucket" data-v="${i}" class="${i === ui.bucket ? 'sel' : ''}" aria-label="${esc(d.long)}: ${t('income')} ${money(d.a)}, ${t('expenses')} ${money(d.b)}"><title>${esc(d.long)}: ${money(d.a)} / ${money(d.b)}</title><rect class="hit" x="${x}" y="0" width="${slot}" height="${H}" rx="6"/><text x="${m}" y="${H - 7}" text-anchor="middle">${esc(d.short)}</text></g>`; }).join('')}
      <g pointer-events="none">${[0, .5, 1].map(f => `<line x1="${L}" x2="${W}" y1="${T + h - f * h}" y2="${T + h - f * h}" stroke="var(--line)"/><text x="${L - 6}" y="${T + h - f * h + 4}" text-anchor="end">${tick(max * f)}</text>`).join('')}
      ${data.map((d, i) => { const m = L + (i + .5) * slot; return bar(m - bw - 1, d.a, 'in') + bar(m + 1, d.b, 'out'); }).join('')}</g>
    </svg></div>
    <div class="readout" aria-live="polite"><b>${esc(s.long)}</b><span class="key k-in"><b class="num">${money(s.a)}</b></span><span class="key k-out"><b class="num">${money(s.b)}</b></span>
      ${ui.mode === 'month' ? '' : `<button class="link" data-act="drill">${t('open')}</button>`}</div>
    <details><summary>${t('table')}</summary><table><thead><tr><th>${t('period')}</th><th>${t('income')}</th><th>${t('expenses')}</th></tr></thead><tbody>${
      data.map(d => `<tr><th>${esc(d.long)}</th><td class="num">${money(d.a)}</td><td class="num">${money(d.b)}</td></tr>`).join('')}</tbody></table></details>
  </section>`;
}

// ---------- Einnahmen / Ausgaben ----------
function ledger(kind) {
  const list = inRange(state[kind], range('month', ui.month)).sort((a, b) => b.date.localeCompare(a.date));
  const days = new Map();
  list.forEach(e => days.set(e.date, [...(days.get(e.date) ?? []), e]));
  const tot = l => sum(kind === 'income' ? flows(l) : l);
  const out = kind === 'expenses', takes = (out ? takings : deposits)(state, range('month', ui.month));
  takes.forEach(x => { if (!days.has(x.date)) days.set(x.date, []); });
  const takeRow = d => takes.filter(x => x.date === d).map(moveRow).join('');
  return `${periodNav('month', ui.month, 'month')}
    <section class="card sum"><h2>${t('total')}</h2><div class="big num">${money(tot(list))}</div>${takes.length ? `<small class="dim">${t(out ? 'takes' : 'puts')}: ${money(sum(takes))} (${t(out ? 'takeHint' : 'putHint')})</small>` : ''}</section>
    ${kind === 'income' ? voucherCard() : ''}
    ${[...days].sort((a, b) => b[0].localeCompare(a[0])).map(([d, es]) => `<div class="group"><h2>${dayLabel(d)}</h2><span class="num dim">${money(tot(es))}</span></div><div class="card rows">${es.map(e => entryRow(kind, e)).join('')}${takeRow(d)}</div>`).join('')
      || `<p class="empty">${t(kind === 'income' ? 'noIncome' : 'noExpenses')}</p>`}
    ${kind === 'income' ? fab(['add-voucher', 'voucher'], ['add-income', 'addIncome']) : fab(['shops', 'shops', 'edit'], ['add-expenses', 'addExpense'])}`;
}

// ---------- Behandlungen ----------
// Themen; Behandlungen, deren Thema auf einem anderen Gerät gelöscht wurde, bleiben unter "Ohne Thema" sichtbar
const NONE = '?none';
const topicOf = x => catOf(x.cat) ? x.cat : NONE;
function topics(withEmpty) {
  const used = new Set(state.treatments.map(topicOf));
  return [...state.cats.filter(c => withEmpty || used.has(c.id)), ...(used.has(NONE) ? [{ id: NONE, de: t('noTopic') }] : [])];
}
const chipRow = (cur, act) => `<div class="chips"><button type="button" class="chip" data-act="${act}" data-v="" aria-pressed="${!cur}">${t('all')}</button>${
  topics(act === 'cat').map(c => `<button type="button" class="chip" data-act="${act}" data-v="${esc(c.id)}" aria-pressed="${cur === c.id}">${esc(tr(c))}</button>`).join('')}</div>`;

function treatmentList(q, cat, act) {
  const n = q.trim().toLowerCase();
  const manage = act === 'edit-treatment';
  return topics(manage).filter(c => !cat || c.id === cat).map(c => {
    const xs = state.treatments.filter(x => topicOf(x) === c.id && (!n || `${x.de} ${x.en} ${c.de} ${c.en ?? ''}`.toLowerCase().includes(n)));
    const head = `<div class="group"><h2>${esc(tr(c))}</h2>${manage && c.id !== NONE ? iconBtn('edit-topic', 'edit', `${t('editTopic')}: ${esc(tr(c))}`, `data-id="${esc(c.id)}"`) : ''}</div>`;
    if (!xs.length && !n && manage) return `${head}<div class="card"><p class="dim">${t('topicEmpty')}</p><button type="button" class="link" data-act="add-treatment" data-v="${esc(c.id)}">${t('topicAdd')}</button></div>`;
    return xs.length ? `${head}<div class="card rows">${xs.map(x => `<button type="button" class="row" data-act="${act}" data-id="${esc(x.id)}"><span>${esc(treatName(x))}${x.min ? `<small>${x.min} min</small>` : ''}</span><span class="num">${money(x.cents)}</span>${act === 'pick' ? `<span class="add">${icon('plus')}</span>` : ''}</button>`).join('')}</div>` : '';
  }).join('') || `<p class="empty">${t('noMatch')}</p>`;
}
const treatments = () => `<input class="inp" type="search" id="q" value="${esc(ui.q)}" placeholder="${t('search')}" aria-label="${t('search')}">
  ${chipRow(ui.cat, 'cat')}<div id="tlist">${treatmentList(ui.q, ui.cat, 'edit-treatment')}</div>${fab(['add-topic', 'topic'], ['add-treatment', 'addTreatment'])}`;

// ---------- Formulare ----------
function openSheet(title, body, { del = false, save = true } = {}) {
  sheet.innerHTML = `<div class="sh-head"><h2 id="shT">${title}</h2>${iconBtn('close', 'x', t('close'))}</div><div class="sh-body">${body}</div>${
    save ? `<div class="sh-foot">${del ? `<button class="btn danger" type="button" data-act="delete">${t('del')}</button>` : ''}<button class="btn primary" type="button" data-act="save">${t('save')}</button></div>` : ''}`;
  sheet.setAttribute('aria-labelledby', 'shT');
  if (!sheet.open) sheet.showModal();
  sheet.querySelector('.sh-body').scrollTop = 0;
}
const field = (label, html) => `<label class="f">${label}${html}</label>`;
const input = (id, v, attrs = '') => `<input class="inp" id="${id}" value="${esc(v)}" ${attrs}>`;
const dateField = v => field(t('date'), input('fDate', v, 'type="date" required'));
const errBox = '<p class="err" id="err" role="alert"></p>';
function fail(msg, el) { $('#err').textContent = msg; $('#err').scrollIntoView({ block: 'nearest' }); el?.focus(); }

function defaultDate() {
  if (ui.tab === 'overview') return ui.mode === 'day' ? ui.anchor : today();
  const r = range('month', ui.month);
  return today() >= r.start && today() <= r.end ? today() : r.start;
}

// Gespeichert wird in cents nur das wirklich erhaltene Geld, in vou der eingelöste Gutscheinwert.
// So zählen Kasse und Einnahmen den Gutschein nur einmal, nämlich beim Verkauf.
function incomeForm(e) {
  draft = { kind: 'income', id: e?.id, pay: e?.vou ? 'voucher' : e?.pay ?? '', tipTo: e?.tip ? (PAY.includes(e.tipTo) ? e.tipTo : 'none') : '', rest: e?.vou && PAY.includes(e.pay) ? e.pay : '', face: e?.vou ? centsToInput(e.vface ?? e.vou, lang) : null, gid: e?.vgid ?? (e?.vou ? 'x' : ''),
    what: e?.items.length && e.items.every(i => i.voucher) ? 'voucher' : 'treatment', items: e ? structuredClone(e.items).map((i, n) => ({ ...i, ...(i.voucher && { gid: voucherId(e, i, n), no: String(i.no ?? '') }), txt: centsToInput(i.cents, lang) })) : [], q: '', cat: '' };
  openSheet(t(e ? 'editIncome' : 'newIncome'), `${dateField(e?.date ?? defaultDate())}<div id="what"></div><div id="picked"></div>${errBox}
    <div id="pay"></div><div id="vou" class="stack"></div>
    ${field(`${t('tip')} (€, ${t('optional')})`, input('fTip', e?.tip ? centsToInput(e.tip, lang) : '', 'inputmode="decimal" autocomplete="off"'))}<div id="tipTo"></div>
    ${field(`${t('customer')} 1–9999 (${t('optional')})`, input('fKid', e?.kid ?? '', 'inputmode="numeric" maxlength="4" autocomplete="off"'))}
    ${field(`${t('note')} (${t('optional')})`, input('fNote', e?.note ?? '', 'maxlength="200"'))}
    <div><h2>${t('pick')}</h2><input class="inp" type="search" id="pq" placeholder="${t('search')}" aria-label="${t('search')}"><div id="pcats"></div><div id="plist"></div></div>`, { del: !!e });
  drawWhat(); drawTip(); drawPay(); drawPicked(); drawPicker();
}
// Auswahl nur zeigen, wenn Trinkgeld eingetragen ist. Sie ist Pflicht, damit nichts versehentlich mitzählt
function drawTip() {
  $('#tipTo').innerHTML = parseMoney($('#fTip').value) ? segRow(t('tipTo'), 'tipto', ['cash', 'paypal', 'none'].map(k => [k, t('tip_' + k)]), draft.tipTo) + (draft.tipTo ? `<p class="small dim" style="margin-top:6px">${t({ cash: 'tipYes', paypal: 'tipPp', none: 'tipNo' }[draft.tipTo])}</p>` : '') : '';
}
const drawWhat = () => { $('#what').innerHTML = segRow(t('what'), 'what', [['treatment', t('treatment')], ['voucher', t('voucher')], ...(draft.id ? [] : [['put', t('x_put')]])], draft.what); };
const pickedTotal = () => draft.items.reduce((a, i) => a + (parseMoney(i.txt) ?? 0), 0);
const newNo = () => nextNo(state, draft.items.map(i => i.no));
const addVoucherRow = () => { if (!draft.items.some(i => i.voucher)) draft.items.push({ gid: uid(), no: newNo(), tid: null, voucher: true, de: T.voucher[0], en: T.voucher[1], txt: '' }); };
function pickVoucher({ de, en, cents }) {
  const row = { tid: null, voucher: true, of: true, de: `${T.voucher[0]}: ${de}`, en: `${T.voucher[1]}: ${en || de}`, txt: centsToInput(cents, lang) };
  const free = draft.items.findIndex(i => i.voucher && !i.of);
  if (free < 0) draft.items.push({ ...row, gid: uid(), no: newNo() });
  else { const { gid, no } = draft.items[free]; draft.items.splice(free, 1, { ...row, gid, no }); }
}
// Felder zum Einlösen: ohne eigene Eingabe deckt der Gutschein die ganze Summe
function drawVoucher() {
  const box = $('#vou'); if (!box) return;
  if (draft.pay !== 'voucher') { box.innerHTML = ''; return; }
  const open = vouchers(state, draft.id).filter(v => v.left > 0), pick = open.find(v => v.gid === draft.gid);
  if (!pick && draft.gid !== 'x') draft.gid = open.length ? '' : 'x';
  if (!$('#vFace')) box.innerHTML = `${open.length ? field(t('vWhich'), `<select class="inp" id="vSel"><option value="">${t('vChoose')}</option>${open.map(v => `<option value="${esc(v.gid)}">${esc(voucherLabel(v))}</option>`).join('')}<option value="x">${t('vOther')}</option></select>`) : ''}${field(`${t('vFace')} (€)`, input('vFace', '', 'inputmode="decimal" autocomplete="off"'))}<div id="vInfo" class="stack"></div>`;
  if (document.activeElement !== $('#vFace')) $('#vFace').value = draft.face ?? centsToInput(pick ? pick.left : draft.gid === 'x' ? pickedTotal() || null : null, lang);
  if ($('#vSel')) $('#vSel').value = draft.gid;
  if (!draft.gid) { $('#vInfo').innerHTML = ''; return; }
  let { used, rest, left } = splitVoucher(pickedTotal(), parseMoney($('#vFace').value) ?? 0), line = (l, v) => `<div class="card rows"><div class="row flat"><span>${l}</span><span class="num">${money(v)}</span></div></div>`;
  if (pick) left = Math.max(0, pick.left - used);
  $('#vInfo').innerHTML = rest ? line(t('vOpen'), rest) + segRow(t('vRest'), 'rest', PAY.map(k => [k, t(k)]), draft.rest) : left && pickedTotal() ? line(t('vLeft'), left) : '';
}
const drawPay = () => { if (draft.kind === 'moves') { $('#pay').innerHTML = segRow(t(draft.dir === 'out' ? 'takeFrom' : 'putTo'), 'pay', PAY.map(k => [k, t(k)]), draft.pay); return; } const out = draft.kind !== 'income'; $('#pay').innerHTML = segRow(t(out ? 'payE' : 'pay'), 'pay', [...(draft.kind === 'shops' ? [['', t('none')]] : []), ...(out ? PAY_OUT : PAY_IN).map(k => [k, t(k)])], draft.pay); drawVoucher(); };
function drawPicker() { $('#pcats').innerHTML = chipRow(draft.cat, 'pcat'); $('#plist').innerHTML = treatmentList(draft.q, draft.cat, 'pick'); }
function drawPicked() {
  $('#picked').innerHTML = draft.items.length ? `<div class="card items"><h2>${t('picked')}</h2><div class="rows">${draft.items.map((i, n) =>
    `<div class="row"><span>${esc(treatName(i))}${i.voucher ? `<label class="vno">${t('vNo')} <input class="inp" data-no="${n}" maxlength="20" autocomplete="off" value="${esc(i.no ?? '')}" aria-label="${t('vNoL')}"></label>` : ''}</span><input class="inp num" data-item="${n}" inputmode="decimal" value="${esc(i.txt)}" aria-label="${t('price')} ${esc(treatName(i))}"><span aria-hidden="true">€</span>${iconBtn('unpick', 'x', t('remove'), `data-v="${n}"`)}</div>`).join('')}
    <div class="row"><span>${t('total')}</span><span class="num" id="ptotal"></span></div></div></div>` : `<p class="dim">${t('pickHint')}</p>`;
  if (draft.what === 'voucher') $('#picked').insertAdjacentHTML('afterbegin', `<p class="dim" style="margin-bottom:8px">${t('vHint')}</p>`);
  drawTotal();
}
function drawTotal() { const el = $('#ptotal'); if (el) el.textContent = money(pickedTotal()); drawVoucher(); }

// ---------- Gutscheinliste ----------
const voucherLabel = v => [v.no ? `${t('vNo')} ${v.no}` : dayLabel(v.date), money(v.left), v.kid && `${t('customer')} ${v.kid}`].filter(Boolean).join(' · ');
const leftOf = list => list.reduce((n, v) => n + Math.max(0, v.left), 0);
function voucherCard() {
  const all = vouchers(state), open = all.filter(v => v.left > 0);
  return all.length ? `<div class="card rows" style="margin-top:12px"><button class="row" data-act="vouchers"><span>${t('vouchers')}<small>${open.length} ${t('vOpenN').toLowerCase()}</small></span><span class="num">${money(leftOf(open))}</span>${icon('right')}</button></div>` : '';
}
function voucherRow(v) {
  const sub = [`${t('vSold')}: ${dayLabel(v.date)}`, v.kid && `${t('customer')} ${v.kid}`, v.used && v.left > 0 && `${t('vOf')} ${money(v.cents)}`, v.left < 0 && t('vOver')].filter(Boolean).join(' · ');
  return `<button type="button" class="row" data-act="voucher" data-id="${esc(v.gid)}"><span>${esc((v.no ? `${t('vNo')} ${v.no} · ` : '') + treatName(v))}<small>${esc(sub)}</small></span><span class="num">${money(v.left > 0 ? v.left : v.left < 0 ? v.left : v.cents)}</span></button>`;
}
function vouchersSheet() {
  const all = vouchers(state), open = all.filter(v => v.left > 0), gone = all.filter(v => v.left <= 0).reverse();
  draft = { kind: 'vouchers' };
  const part = (title, xs, total) => xs.length ? `<div><div class="group"><h2>${title}</h2><span class="num dim">${total}</span></div><div class="card rows">${xs.map(voucherRow).join('')}</div></div>` : '';
  openSheet(t('vouchers'), `${part(t('vOpenN'), open, money(leftOf(open)))}${part(t('vDone'), gone, `${gone.length} ×`)}${all.length ? '' : `<p class="empty">${t('vNone')}</p>`}
    <button class="btn primary" type="button" data-act="add-voucher">${icon('plus')}${t('vNew')}</button>`, { save: false });
}
function voucherSheet(gid) {
  const v = vouchers(state).find(x => x.gid === gid);
  if (!v) return vouchersSheet();
  draft = { kind: 'voucher', gid };
  const row = (l, c) => `<div class="row flat"><span>${l}</span><span class="num">${money(c)}</span></div>`;
  openSheet(esc(v.no ? `${t('voucher')} ${t('vNo')} ${v.no}` : t('voucher')), `<p class="dim">${esc([treatName(v), `${t('vSold')}: ${dayLabel(v.date)}`, v.kid && `${t('customer')} ${v.kid}`].filter(Boolean).join(' · '))}</p>${v.left < 0 ? `<p class="err">${t('vOver')}</p>` : ''}
    <div class="card rows">${row(t('vFace'), v.cents)}${v.uses.map(u => `<button type="button" class="row" data-act="edit-income" data-id="${esc(u.id)}"><span>${dayLabel(u.date)}<small>${esc(u.items.map(itemName).join(', '))}</small></span><span class="num">−${money(u.cents)}</span></button>`).join('')}${row(`<b>${t('vBalance')}</b>`, v.left)}</div>
    ${v.left > 0 ? `<button class="btn primary" type="button" data-act="redeem" data-id="${esc(gid)}">${t('vRedeem')}</button>` : ''}
    <button class="btn" type="button" data-act="edit-income" data-id="${esc(v.entry)}">${t('vShowSale')}</button><button class="link" type="button" data-act="vouchers">${t('vouchers')}</button>`, { save: false });
}
// Eingelöste Gutscheine dürfen nicht verschwinden oder kleiner werden als das, was schon eingelöst ist
function usedVoucherError(id, items) {
  const bad = vouchers(state).find(v => v.entry === id && v.used > (items.find(i => i.gid === v.gid)?.cents ?? 0));
  return bad ? `${t('errVUsed')} ${money(bad.used)}` : '';
}

const xkindRow = cur => segRow(t('what'), 'xkind', [['expense', t('expense')], ['take', t('take')]], cur);
// Privatentnahme (dir 'out', bei den Ausgaben) und Privateinlage (dir 'in', bei den Einnahmen)
function moveForm(dir, x, keep = {}) {
  const out = dir === 'out';
  draft = { kind: 'moves', dir, id: x?.id, pay: x?.pay ?? '', what: 'put' };
  openSheet(t((x ? 'edit' : 'new') + (out ? 'Take' : 'Put')), `${x ? '' : out ? xkindRow('take') : '<div id="what"></div>'}<p class="small dim">${t(out ? 'takeLong' : 'putLong')}</p>
    ${field(`${t('amount')} (€)`, input('fAmount', x ? centsToInput(x.cents, lang) : keep.txt ?? '', 'inputmode="decimal" autocomplete="off"'))}${errBox}<div id="pay"></div>
    ${dateField(x?.date ?? (keep.date || defaultDate()))}${field(`${t('note')} (${t('optional')})`, input('fNote', x?.note ?? '', 'maxlength="200"'))}`, { del: !!x });
  $('#fAmount').classList.add('amount');
  if ($('#what')) drawWhat();
  drawPay();
}
function expenseForm(e) {
  draft = { kind: 'expenses', id: e?.id, vat: e?.vat ?? null, isNew: !e, pay: e?.pay ?? '', receipt: e?.receipt ?? null, file: null, touched: new Set(e ? ['fAmount', 'fDate', 'fVendor', 'fCat'] : []) };
  openSheet(t(e ? 'editExpense' : 'newExpense'), `${e ? '' : xkindRow('expense')}<div class="card" id="rc"></div>
    ${field(`${t('amount')} (€)`, input('fAmount', centsToInput(e?.cents, lang), `inputmode="decimal" placeholder="${lang === 'en' ? '0.00' : '0,00'}" autocomplete="off"`))}<div id="others"></div>${errBox}
    <div><p class="dim" style="margin-bottom:6px">${t('vendor')}</p><div class="chips wrap" id="shopChips"></div>${input('fVendor', e?.vendor ?? '', `maxlength="80" aria-label="${t('vendor')}" style="margin-top:8px"`)}<button type="button" class="link" id="shopSave" data-act="shop-save" hidden>${t('shopSave')}</button></div>
    ${field(t('category'), `<select class="inp" id="fCat">${Object.keys(EXPENSE_CATS).map(k => `<option value="${k}" ${k === (e?.cat ?? 'material') ? 'selected' : ''}>${expCat(k)}</option>`).join('')}</select>`)}<div id="vat"></div>
    <div id="pay"></div>
    ${dateField(e?.date ?? defaultDate())}
    ${field(`${t('note')} (${t('optional')})`, input('fNote', e?.note ?? '', 'maxlength="200"'))}`, { del: !!e });
  $('#fAmount').classList.add('amount');
  drawPay();
  drawShops();
  drawReceipt();
  drawVat();
}
// Umsatzsteuer der Ausgabe, nur ab dem eingestellten Datum. Neue Ausgaben haben einen Vorschlag je Kategorie.
const vatNow = () => draft.vat ?? (draft.isNew ? defaultRate(state.profile.tax, $('#fDate').value, $('#fCat').value) : null);
function drawVat() {
  const show = vatOn(state.profile.tax, $('#fDate').value) && $('#fCat').value !== 'vat';
  if (!show) { $('#vat').innerHTML = ''; return; }
  const r = ratesAt(state.profile.tax, $('#fDate').value);
  if (draft.vat != null && !rateOk(state.profile.tax, $('#fDate').value, draft.vat)) draft.vat = null;   // anderer Tag, andere Sätze
  $('#vat').innerHTML = segRow(t('vatRate'), 'vat', [[r.full, pct(r.full)], [r.low, pct(r.low)], [0, t('vat_0')]], vatNow());
}
// ---------- Vorlagen ----------
const shopList = () => [...state.shops].sort((a, b) => a.name.localeCompare(b.name, locale(), { sensitivity: 'base' }));
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
function drawShops() {
  const v = $('#fVendor').value;
  $('#shopChips').innerHTML = shopList().map(s => `<button type="button" class="chip" data-act="shop" data-id="${esc(s.id)}" aria-pressed="${sameName(s.name, v)}">${esc(s.name)}</button>`).join('');
  $('#shopSave').hidden = !v.trim() || state.shops.some(s => sameName(s.name, v));
}
function useShop(s) {
  $('#fVendor').value = s.name;
  if (EXPENSE_CATS[s.cat]) $('#fCat').value = s.cat;
  if (PAY_OUT.includes(s.pay)) { draft.pay = s.pay; drawPay(); }
  drawShops();
  drawVat();
}
function shopsSheet() {
  draft = { kind: 'shoplist' };
  openSheet(t('shops'), `<p class="small dim">${t('shopsHint')}</p>${state.shops.length ? `<div class="card rows">${shopList().map(s => `<button type="button" class="row" data-act="edit-shop" data-id="${esc(s.id)}"><span>${esc(s.name)}<small>${[expCat(s.cat), payName(s.pay)].filter(Boolean).map(esc).join(' · ')}</small></span>${icon('edit')}</button>`).join('')}</div>` : `<p class="empty">${t('noShops')}</p>`}
    <button class="btn primary" type="button" data-act="edit-shop">${icon('plus')}${t('newShop')}</button>`, { save: false });
}
function shopForm(s) {
  draft = { kind: 'shops', id: s?.id, pay: s?.pay ?? '' };
  openSheet(t(s ? 'editShop' : 'newShop'), `${field(t('shopName'), input('fName', s?.name ?? '', 'maxlength="60"'))}${errBox}
    ${field(t('category'), `<select class="inp" id="fCat">${Object.keys(EXPENSE_CATS).map(k => `<option value="${k}" ${k === (s?.cat ?? 'material') ? 'selected' : ''}>${expCat(k)}</option>`).join('')}</select>`)}<div id="pay"></div>`, { del: !!s });
  drawPay();
}
function saveShop() {
  const { id, pay } = draft, name = $('#fName').value.trim();
  if (!name) return fail(t('errName'), $('#fName'));
  if (state.shops.some(s => s.id !== id && sameName(s.name, name))) return fail(t('errShop'), $('#fName'));
  const cat = $('#fCat').value;
  if (commit(s => upsert(s.shops, { id: id ?? uid(), name, cat, pay }))) { shopsSheet(); toast(t('saved')); }
}
function removeShop() {
  const idx = state.shops.findIndex(s => s.id === draft.id), old = state.shops[idx];
  if (idx >= 0 && !commit(s => s.shops.splice(idx, 1))) return;
  shopsSheet();
  if (old) toast(t('deleted'), () => { if (commit(s => s.shops.splice(idx, 0, old)) && draft?.kind === 'shoplist') shopsSheet(); });
}

const fileBtn = (label, ic, attrs) => `<label class="btn file">${icon(ic)}${label}<input type="file" ${attrs}></label>`;
function drawReceipt(status = '', progress = null) {
  const d = draft, box = $('#rc');
  if (!d.receipt) {
    box.innerHTML = `<h2>${t('receipt')}</h2><p class="small dim" style="margin-bottom:12px">${t('receiptHint')}</p><div class="actions">
      ${fileBtn(t('takePhoto'), 'cam', 'data-file="receipt" accept="image/*" capture="environment"')}${fileBtn(t('chooseFile'), 'file', 'data-file="receipt" accept="image/*,application/pdf"')}</div>${status ? `<p class="err" role="alert">${status}</p>` : ''}`;
    return;
  }
  box.innerHTML = `<div class="receipt"><button type="button" class="thumb" data-act="view" aria-label="${t('receipt')}: ${t('open')}">${d.thumb ? `<img src="${esc(d.thumb)}" alt="">` : icon('file')}</button>
    <div style="flex:1;min-width:0"><div role="status">${status || t('receipt')}</div>${progress != null ? `<progress max="1" value="${progress}"></progress>` : ''}
    <button type="button" class="link" data-act="view">${t('open')}</button> &nbsp; <button type="button" class="link" data-act="drop-receipt">${t('remove')}</button></div></div>`;
  if (!d.thumb && !d.thumbTried) {
    d.thumbTried = true;
    receiptImages(d.receipt, d.file, 300, 1).then(p => { if (draft === d && p[0]) { d.thumb = p[0]; const b = box.querySelector('.thumb'); if (b) b.innerHTML = `<img src="${esc(p[0])}" alt="">`; } }).catch(() => {});
  }
}
async function receiptImages(meta, file, width, max) {
  const f = file ?? await store.getReceipt(meta.id);
  if (!f) throw new Error('missing');
  return f.type === 'application/pdf' ? pdfImages(f.buf, width, max) : [URL.createObjectURL(new Blob([f.buf], { type: f.type }))];
}

async function takeReceipt(blob) {
  const d = draft;
  d.job = uid();
  const job = d.job, live = () => draft === d && d.job === job;
  const pdf = blob.type === 'application/pdf' || /\.pdf$/i.test(blob.name);
  let file;
  try {
    const out = pdf ? blob : await shrinkImage(blob);
    file = { id: uid(), type: pdf ? 'application/pdf' : 'image/jpeg', name: blob.name || 'beleg.jpg', buf: await out.arrayBuffer() };
  } catch { if (live()) drawReceipt(t('badFile')); return; }
  if (!live()) return;
  Object.assign(d, { file, receipt: { id: file.id, type: file.type, name: file.name }, thumb: '', thumbTried: false });
  drawReceipt(t('reading'), 0);
  $('#others').innerHTML = '';
  let msg;
  try {
    const r = await readReceipt(file, p => { const el = live() && $('#rc progress'); if (el) el.value = p; });
    if (!live()) return;
    // Nur Felder füllen, die nicht schon von Hand geändert wurden
    const put = (id, v) => { if (v && !d.touched.has(id)) { $('#' + id).value = v; $('#' + id).classList.add('auto'); if (id === 'fDate' || id === 'fCat') drawVat(); } };
    if (r.cents != null) { put('fAmount', centsToInput(r.cents, lang)); $('#err').textContent = ''; }
    put('fDate', r.date);
    const shop = matchShop(state.shops, r.vendor);
    if (shop && !d.touched.has('fVendor')) {
      put('fVendor', shop.name);
      if (EXPENSE_CATS[shop.cat]) put('fCat', shop.cat);
      if (PAY_OUT.includes(shop.pay) && !d.pay) { d.pay = shop.pay; drawPay(); }
    } else put('fVendor', r.vendor);
    drawShops();
    if (r.others.length) $('#others').innerHTML = `<p class="small dim" style="margin-bottom:6px">${t('otherAmounts')}</p><div class="chips wrap">${r.others.map(c => `<button type="button" class="chip num" data-act="amount" data-v="${c}">${money(c)}</button>`).join('')}</div>`;
    msg = t(r.cents == null ? 'readNone' : r.sure ? 'readOk' : 'readUnsure');
  } catch (err) { console.warn(err); msg = t('readFail'); }
  if (live()) drawReceipt(msg);
}

function topicForm(c) {
  draft = { kind: 'cats', id: c?.id };
  openSheet(t(c ? 'editTopic' : 'newTopic'), `${field(t('catName'), input('fName', c?.de ?? '', 'maxlength="60"'))}${errBox}<div id="moveTo"></div>
    <details ${lang === 'en' && c ? 'open' : ''}><summary>${t('english')} (${t('optional')})</summary>${field(t('nameEn'), input('fNameEn', c && c.en !== c.de ? c.en ?? '' : '', 'maxlength="60"'))}</details>`, { del: !!c });
}
function removeTopic() {
  const { id } = draft, idx = state.cats.findIndex(c => c.id === id), old = state.cats[idx];
  if (idx < 0) { sheet.close(); return render(); }
  const moved = state.treatments.filter(x => x.cat === id).map(x => x.id), others = state.cats.filter(c => c.id !== id);
  if (moved.length && !others.length) return fail(t('topicLast'));
  if (moved.length && !$('#fMove')) {
    $('#moveTo').innerHTML = field(t('topicMove'), `<select class="inp" id="fMove">${others.map(c => `<option value="${esc(c.id)}">${esc(tr(c))}</option>`).join('')}</select>`);
    return fail(t('topicHasItems'));
  }
  const to = $('#fMove')?.value, ids = new Set(moved);
  if (!commit(s => { s.cats.splice(idx, 1); s.treatments.forEach(x => { if (ids.has(x.id)) x.cat = to; }); })) return;
  if (ui.cat === id) ui.cat = '';
  sheet.close(); render();
  toast(t('deleted'), () => { if (commit(s => { s.cats.splice(idx, 0, old); s.treatments.forEach(x => { if (ids.has(x.id) && x.cat === to) x.cat = id; }); })) render(); });
}

function treatmentForm(x, cat) {
  draft = { kind: 'treatments', id: x?.id };
  openSheet(t(x ? 'editTreatment' : 'newTreatment'), `${field(t('name'), input('fName', x?.de ?? '', 'maxlength="100"'))}
    <div class="two">${field(`${t('price')} (€)`, input('fAmount', centsToInput(x?.cents, lang), 'inputmode="decimal" autocomplete="off"'))}${field(t('minutes'), input('fMin', x?.min || '', 'inputmode="numeric" maxlength="3"'))}</div>${errBox}
    ${field(t('topic'), `<select class="inp" id="fCat">${state.cats.map(c => `<option value="${esc(c.id)}" ${c.id === (x?.cat ?? (cat || ui.cat || state.cats[0]?.id)) ? 'selected' : ''}>${esc(tr(c))}</option>`).join('')}<option value="+">${t('newCat')}</option></select>`)}
    <div id="newCat" ${state.cats.length ? 'hidden' : ''}>${field(t('catName'), input('fNewCat', '', 'maxlength="60"'))}</div>
    ${field(`${t('desc')} (${t('optional')})`, `<textarea class="inp" id="fDesc" maxlength="1000">${esc(x?.dde ?? '')}</textarea>`)}
    <details ${lang === 'en' && x ? 'open' : ''}><summary>${t('english')} (${t('optional')})</summary><div class="stack">${field(t('nameEn'), input('fNameEn', x?.en ?? '', 'maxlength="100"'))}${field(t('descEn'), `<textarea class="inp" id="fDescEn" maxlength="1000">${esc(x?.den ?? '')}</textarea>`)}</div></details>`, { del: !!x });
}

const segRow = (label, act, opts, cur) => `<div><p class="dim" style="margin-bottom:4px">${label}</p><div class="seg" role="group" aria-label="${label}">${opts.map(([v, l]) => `<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${cur === v}">${String(l).replace(/\/(?=[OoPp])/, '/<wbr>')}</button>`).join('')}</div></div>`;
function profileForm() {
  draft = draft?.kind === 'profile' ? draft : { kind: 'profile', p: {} };   // p enthält nur, was von Hand geändert wurde
  const p = { ...state.profile, ...draft.p };
  openSheet(t('profile'), `<div class="me"><span class="avatar" id="pa">${avatar()}</span><div class="actions">${fileBtn(t('photo'), 'cam', 'data-file="photo" accept="image/*"')}${state.profile.photo ? `<button class="btn danger" type="button" data-act="drop-photo">${t('remove')}</button>` : ''}</div></div>
    ${[['name', 'name'], ['company', 'organization', 'companyHint'], ['street', 'address-line1'], ['city', 'address-level2']].map(([k, ac, hint]) => field(t(k) + (hint ? ` (${t(hint)})` : ''), input('p-' + k, p[k], `data-p="${k}" autocomplete="${ac}" maxlength="${hint ? 40 : 120}"`))).join('')}${errBox}
    <p class="small dim">${t(cloud.connected() ? 'privacySync' : 'privacy')}</p>
    <h2>${t('look')}</h2>${segRow(t('theme'), 'theme', ['auto', 'light', 'dark'].map(k => [k, t(k)]), prefs.theme)}${segRow(t('language'), 'lang', [['de', 'Deutsch'], ['en', 'English']], prefs.lang)}
    <h2>${t('sync')}</h2><div class="stack" id="syncBox">${syncBox()}</div>
    <h2>${t('data')}</h2><p class="small dim">${t(cloud.connected() ? 'dataSync' : 'dataHint')}</p><div class="actions"><button class="btn" type="button" data-act="backup">${t('backup')}</button>${fileBtn(t('restore'), 'file', 'data-file="restore" accept=".json,application/json"')}<button class="btn" type="button" data-act="export-profile">${t('export')}</button></div>`);
}

// ---------- Speichern ----------
async function saveSheet(btn) {
  const d = draft;
  if (d.kind === 'profile') {
    if (commit(s => Object.assign(s.profile, d.p))) done(t('saved'));
    return;
  }
  if (d.kind === 'closings') return saveClosing();
  if (d.kind === 'online') return saveOnline();
  if (d.kind === 'tax') return saveTax();
  if (d.kind === 'shops') return saveShop();
  if (d.kind === 'cats') {
    const de = $('#fName').value.trim();
    if (!de) return fail(t('errName'), $('#fName'));
    if (state.cats.some(c => c.id !== d.id && c.de.toLowerCase() === de.toLowerCase())) return fail(t('errTopic'), $('#fName'));
    const id = d.id ?? uid();
    if (commit(s => upsert(s.cats, { id, de, en: $('#fNameEn').value.trim() }))) {
      ui.q = ''; if (!d.id) ui.cat = '';
      done(t('saved'));
      if (!d.id) main.querySelector(`[data-act="edit-topic"][data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center' });
    }
    return;
  }
  if (d.kind === 'treatments') {
    const de = $('#fName').value.trim(), cents = parseMoney($('#fAmount').value), nc = $('#fNewCat').value.trim();
    let cat = $('#fCat').value;
    if (!de) return fail(t('errName'), $('#fName'));
    if (cents == null) return fail(t('errAmount'), $('#fAmount'));
    if (cat === '+' && !nc) return fail(t('errName'), $('#fNewCat'));
    if (commit(s => {
      if (cat === '+') { const known = s.cats.find(c => c.de.toLowerCase() === nc.toLowerCase()); cat = known?.id ?? uid(); if (!known) s.cats.push({ id: cat, de: nc, en: '' }); }
      const x = { id: d.id ?? uid(), cat, cents, min: parseInt($('#fMin').value, 10) || 0, de, en: $('#fNameEn').value.trim(), dde: $('#fDesc').value.trim(), den: $('#fDescEn').value.trim() };
      upsert(s.treatments, x);
      ui.cat = ui.cat && cat; ui.q = '';
    })) done(t('saved'));
    return;
  }
  const date = $('#fDate').value;
  if (!isDate(date)) return fail(t('errDate'), $('#fDate'));
  const entry = { id: d.id ?? uid(), date, note: $('#fNote').value.trim() };
  if (d.kind === 'income') {
    if (!d.items.length) return fail(t('errPick'));
    const bad = d.items.findIndex(i => parseMoney(i.txt) == null || (i.voucher && !parseMoney(i.txt)));
    if (bad >= 0) return fail(t('errAmount'), $(`[data-item="${bad}"]`));
    const kid = parseCustomer($('#fKid').value);
    if (!PAY_IN.includes(d.pay)) return fail(t('errPay'));
    if (kid === undefined) return fail(t('errCustomer'), $('#fKid'));
    const tipTxt = $('#fTip').value.trim(), tip = tipTxt ? parseMoney(tipTxt) : 0;
    if (tip == null) return fail(t('errAmount'), $('#fTip'));
    if (tip && !d.tipTo) return fail(t('errTip'), $('#tipTo button'));
    Object.assign(entry, { pay: d.pay, kid, ...(tip && { tip, tipTo: d.tipTo }) });
    entry.items = d.items.map(({ tid, de, en, txt, voucher, of, gid, no }) => ({ tid, de, en, cents: parseMoney(txt), ...(voucher && { voucher, gid, no: no.trim() }), ...(of && { of }) }));
    for (const [n, i] of entry.items.entries()) if (i.voucher) {
      i.no ||= nextNo(state, entry.items.map(x => x.no));
      if (noTaken(state, i.no, i.gid) || entry.items.some((x, m) => m < n && x.voucher && x.no.toLowerCase() === i.no.toLowerCase())) return fail(t('errVNo'), $(`[data-no="${n}"]`));
    }
    const usedMsg = d.id && usedVoucherError(d.id, entry.items);
    if (usedMsg) return fail(usedMsg);
    entry.cents = sum(entry.items);
    if (d.pay === 'voucher') {
      if (entry.items.some(i => i.voucher)) return fail(t('errVoucherPay'));
      if (!d.gid) return fail(t('errVWhich'), $('#vSel'));
      const from = vouchers(state, d.id).find(v => v.gid === d.gid), face = parseMoney($('#vFace').value);
      if (!face) return fail(t('errAmount'), $('#vFace'));
      if (from && face > from.left) return fail(`${t('errVMax')} ${money(from.left)}`, $('#vFace'));
      const { used, rest } = splitVoucher(entry.cents, face);
      if (rest && !PAY.includes(d.rest)) return fail(t('errRest'));
      Object.assign(entry, { cents: rest, vou: used, vface: from ? used : face, ...(from && { vgid: from.gid }), pay: rest ? d.rest : 'voucher' });
    }
  } else if (d.kind === 'moves') {
    const cents = parseMoney($('#fAmount').value);
    if (!cents) return fail(t('errAmount'), $('#fAmount'));
    if (!PAY.includes(d.pay)) return fail(t('errMove'), $('#pay button'));
    Object.assign(entry, { dir: d.dir, pay: d.pay, cents });
  } else {
    entry.cents = parseMoney($('#fAmount').value);
    if (!entry.cents) return fail(t('errAmount'), $('#fAmount'));
    if (!PAY_OUT.includes(d.pay)) return fail(t('errPay'));
    Object.assign(entry, { pay: d.pay, vendor: $('#fVendor').value.trim(), cat: $('#fCat').value, receipt: d.receipt });
    if (vatOn(state.profile.tax, date)) { entry.vat = entry.cat === 'vat' ? 0 : vatNow(); if (entry.vat == null) return fail(t('errVat'), $('#vat button')); }
    if (d.file) {
      btn.disabled = true;
      try { await store.putReceipts([d.file]); } catch { btn.disabled = false; return fail(t('errStore')); }
      if (draft !== d) return;
    }
  }
  if (commit(s => upsert(s[d.kind], entry))) { ui.month = date; if (ui.tab === 'overview' && ui.mode === 'day') ui.anchor = date; done(t('saved')); }
  else btn.disabled = false;
}
function upsert(list, x) { const i = list.findIndex(o => o.id === x.id); i < 0 ? list.push(x) : list.splice(i, 1, x); }
function done(msg) { sheet.close(); render(); toast(msg); navigator.storage?.persist?.().catch(() => {}); }

function removeEntry() {
  if (draft.kind === 'cats') return removeTopic();
  if (draft.kind === 'shops') return removeShop();
  if (draft.kind === 'income') { const msg = usedVoucherError(draft.id, []); if (msg) return fail(msg); }
  const { kind, id } = draft, idx = state[kind].findIndex(x => x.id === id), old = state[kind][idx];
  if (idx < 0) { sheet.close(); return render(); }   // inzwischen auf einem anderen Gerät gelöscht
  if (!commit(s => s[kind].splice(idx, 1))) return;
  sheet.close(); render();
  toast(t('deleted'), () => { if (commit(s => s[kind].splice(idx, 0, old))) render(); });
}

let toastTimer;
const toastEl = $('#toast');
function toast(msg, undo) {
  const el = toastEl;
  (sheet.open ? sheet : document.body).append(el);   // ein offenes Formular liegt sonst darüber
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button>${t('undo')}</button>` : ''}`;
  if (undo) el.querySelector('button').onclick = () => { el.classList.remove('on'); undo(); };
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), undo ? 8000 : 2600);
}

// ---------- Ansicht, Sicherung, Export ----------
async function viewReceipt() {
  const { receipt, file } = draft;
  try {
    const pages = await receiptImages(receipt, file, 1400, 20), f = file ?? await store.getReceipt(receipt.id);
    viewer.innerHTML = `<div class="sh-head"><button class="btn" type="button" data-act="get-receipt">${t('download')}</button>${iconBtn('close-viewer', 'x', t('close'))}</div><div class="pages">${pages.map(p => `<img src="${esc(p)}" alt="${t('receipt')}">`).join('')}</div>`;
    viewer.file = f;
    viewer.showModal();
  } catch { toast(t('receiptGone')); }
}

async function deliver(blob, name) {
  const f = new File([blob], name, { type: blob.type });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

const b64 = buf => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(new Blob([buf])); });
async function backup() {
  const receipts = [];
  for (const e of state.expenses) if (e.receipt) {
    const r = await store.getReceipt(e.receipt.id);
    if (r) receipts.push({ id: r.id, type: r.type, name: r.name, data: await b64(r.buf) });
  }
  await deliver(new Blob([JSON.stringify({ app: 'beautybook', state, receipts })], { type: 'application/json' }), `business-${today()}.json`);
}
async function restore(file) {
  let next, receipts;
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'beautybook') throw 0;
    next = store.validate(j.state);
    receipts = await Promise.all(j.receipts.map(async ({ id, type, name, data }) => ({ id, type, name, buf: await (await fetch(data)).arrayBuffer() })));
  } catch { return fail(t('restoreBad')); }
  if (!confirm(t('restoreAsk'))) return;
  try { await store.putReceipts(receipts); } catch { return fail(t('errStore')); }
  if (commit(() => { state = next; })) { ui.cat = ''; done(t('restored')); }
}
// ---------- Ereignisse ----------
const byId = (k, id) => state[k].find(x => x.id === id);
const actions = {
  tab: v => { ui.tab = v; ui.q = ''; ui.cat = ''; render(); scrollTo(0, 0); },
  mode: v => { ui.mode = v; ui.bucket = null; render(); },
  move: v => { ui.anchor = +v ? shift(ui.mode, ui.anchor, +v) : today(); ui.bucket = null; render(); },
  kview: v => { ui.k.view = v; ui.k.q = ''; render(); $(`[data-act=kview][data-v=${v}]`).focus(); }, kmode: v => { ui.k.mode = v; render(); $(`[data-act=kmode][data-v=${v}]`).focus(); }, kmove: v => { ui.k.anchor = +v ? shift(ui.k.mode, ui.k.anchor, +v) : today(); render(); },
  kitem: (_, id) => itemSheet(id), kvendor: (_, id) => vendorSheet(id), kcust: (_, id) => customerSheet(id),
  tillday: v => { ui.till = +v ? shift('day', ui.till, +v) : today(); render(); }, tillmonth: v => { ui.till = +v ? shift('month', ui.till, +v) : today(); render(); },
  month: v => { ui.month = +v ? shift('month', ui.month, +v) : today(); render(); },
  bucket: v => { ui.bucket = +v; const open = $('#chart details').open; $('#chart').outerHTML = chart(); $('#chart details').open = open; $(`#chart [data-v="${v}"]`).focus(); },
  drill: () => { const b = bucketData()[ui.bucket]; ui.anchor = b.start; ui.mode = ui.mode === 'week' ? 'day' : 'month'; ui.bucket = null; render(); },
  cat: v => { ui.cat = v; const x = $('main .chips').scrollLeft; render(); $('main .chips').scrollLeft = x; },
  pcat: v => { draft.cat = v; const x = $('#pcats .chips').scrollLeft; drawPicker(); $('#pcats .chips').scrollLeft = x; },
  pick: (_, id) => { const x = byId('treatments', id), { de, en, cents } = x; if (draft.what === 'voucher') pickVoucher(x); else draft.items.push({ tid: id, de, en, txt: centsToInput(cents, lang) }); $('#err').textContent = ''; drawPicked(); sheet.querySelector('.sh-body').scrollTo({ top: 0, behavior: 'smooth' }); },
  pay: v => { draft.pay = v; $('#err').textContent = ''; drawPay(); $(`#pay [data-v="${v}"]`).focus(); },
  unpick: v => { draft.items.splice(+v, 1); if (draft.what === 'voucher') addVoucherRow(); drawPicked(); },
  what: v => {
    if (v === 'put') { if (draft.kind !== 'moves') moveForm('in', null, { date: $('#fDate').value }); return; }
    if (draft.kind === 'moves') { const date = $('#fDate').value; incomeForm(); $('#fDate').value = date; }
    draft.what = v; $('#err').textContent = '';
    if (v === 'voucher') addVoucherRow(); else draft.items = draft.items.filter(i => !i.voucher || i.txt.trim());
    drawWhat(); drawPicked(); $(`#what [data-v="${v}"]`).focus();
  },
  xkind: v => {
    if (v === (draft.kind === 'moves' ? 'take' : 'expense')) return;
    const keep = { date: $('#fDate').value, txt: $('#fAmount').value };
    if (v === 'take') moveForm('out', null, keep);
    else { expenseForm(); $('#fDate').value = keep.date; drawVat(); if (keep.txt) { $('#fAmount').value = keep.txt; draft.touched.add('fAmount'); } }
    $(`[data-act=xkind][data-v="${v}"]`).focus();
  },
  'edit-move': (_, id) => { const x = byId('moves', id); if (x) moveForm(x.dir, x); },
  tipto: v => { draft.tipTo = v; $('#err').textContent = ''; drawTip(); $(`#tipTo [data-v="${v}"]`).focus(); },
  rest: v => { draft.rest = v; $('#err').textContent = ''; drawVoucher(); $(`#vou [data-v="${v}"]`).focus(); },
  amount: v => { $('#fAmount').value = centsToInput(+v, lang); draft.touched.add('fAmount'); },
  'add-income': () => incomeForm(), 'add-voucher': () => { incomeForm(); actions.what('voucher'); }, 'add-expenses': () => expenseForm(), 'add-treatment': v => treatmentForm(null, v), 'add-topic': () => topicForm(), 'edit-topic': (_, id) => topicForm(catOf(id)),
  vouchers: () => vouchersSheet(), voucher: (_, id) => voucherSheet(id),
  redeem: (_, id) => { incomeForm(); draft.gid = id; draft.pay = 'voucher'; drawPay(); },
  shops: () => shopsSheet(), 'edit-shop': (_, id) => shopForm(id && byId('shops', id)),
  shop: (_, id) => { const s = byId('shops', id); if (!s) return; ['fVendor', 'fCat'].forEach(k => { draft.touched.add(k); $('#' + k).classList.remove('auto'); }); useShop(s); },
  'shop-save': () => { const name = $('#fVendor').value.trim(); if (commit(s => s.shops.push({ id: uid(), name, cat: $('#fCat').value, pay: draft.pay }))) { drawShops(); toast(t('saved')); } },
  closing: v => closingForm(v), online: v => onlineForm(v), tillgo: v => { ui.till = v; render(); scrollTo(0, 0); }, export: () => openExport(ui.mode, ui.anchor),
  book: async (v, _, b) => { const [mode, anchor, kind] = v.split('|'); b.disabled = true; try { await runExport(kind, { mode, anchor }); } catch (e) { console.warn(e); toast(t('exportFail')); } b.disabled = false; },
  'export-profile': () => { const p = draft.p; if (Object.keys(p).length && !commit(s => Object.assign(s.profile, p))) return; openExport('month', today()); },
  xmode: v => { ui.x.mode = v; render(); $(`[data-act=xmode][data-v=${v}]`).focus(); }, xmove: v => { ui.x.anchor = +v ? shift(ui.x.mode, ui.x.anchor, +v) : today(); render(); },
  xgo: async (v, _, b) => { b.disabled = true; try { await runExport(v); } catch (e) { console.warn(e); toast(t('exportFail')); } b.disabled = false; },
  'day-done': v => { markCheck(v, 'done'); toast(t('ck_done'), () => actions['day-undo'](v)); },
  'day-undo': v => { if (commit(s => { s.checks = s.checks.filter(x => x.id !== checkId(v, 'done')); })) render(); },
  'rate-add': () => { const l = draft.rates.at(-1); draft.rates.push({ ...l, from: '' }); drawRates(); $(`#r-${draft.rates.length - 1}-from`).focus(); }, 'rate-del': v => { draft.rates.splice(+v, 1); drawRates(); },
  'tax-set': () => taxForm(), norate: () => noRateSheet(), vatmode: v => { draft.vat = v; drawVatSet(); $(`#vatSeg [data-v="${v}"]`).focus(); }, vvat: v => { draft.vouchers = v; drawVatSet(); $(`#vVat [data-v="${v}"]`).focus(); },
  vat: v => { draft.vat = +v; $('#err').textContent = ''; drawVat(); $(`#vat [data-v="${v}"]`).focus(); }, skr: v => { draft.skr = v; drawSkr(); $(`#skr [data-v="${v}"]`).focus(); },
  remind: v => { prefs.remind = v; savePrefs(); render(); $(`[data-act=remind][data-v=${v}]`).focus(); },
  due: () => openExport(prefs.remind, duePeriod()), 'due-done': () => { prefs.exported = range(prefs.remind, duePeriod()).end; savePrefs(); render(); },
  'edit-income': (_, id) => incomeForm(byId('income', id)), 'edit-expenses': (_, id) => expenseForm(byId('expenses', id)), 'edit-treatment': (_, id) => treatmentForm(byId('treatments', id)),
  profile: () => profileForm(), save: (_, __, b) => saveSheet(b), delete: removeEntry, close: () => sheet.close(),
  view: viewReceipt, 'close-viewer': () => viewer.close(), 'get-receipt': () => deliver(new Blob([viewer.file.buf], { type: viewer.file.type }), viewer.file.name),
  'drop-receipt': () => { Object.assign(draft, { receipt: null, file: null, job: null, thumb: '', thumbTried: false }); $('#others').innerHTML = ''; drawReceipt(); },
  'drop-photo': () => { if (commit(s => { s.profile.photo = ''; })) { render(); profileForm(); } },
  theme: v => { prefs.theme = v; savePrefs(); applyTheme(); profileForm(); },
  lang: v => { prefs.lang = v; setLang(v); savePrefs(); render(); profileForm(); },
  sync: async () => { if (!await cloud.sync() && cloud.status.state !== 'busy') toast(cloudText()); else if (!sheet.open) toast(cloudText()); },
  'sync-on': (_, __, b) => connectSync(b), 'sync-off': () => { cloud.disconnect(); profileForm(); $('#syncBox').scrollIntoView({ block: 'center' }); },
  backup: () => backup().catch(() => fail(t('errStore'))),
};
document.addEventListener('click', e => {
  if (e.target === sheet && draft?.kind !== 'income' && draft?.kind !== 'expenses' && draft?.kind !== 'moves' && draft?.kind !== 'treatments' && draft?.kind !== 'cats') return sheet.close();
  const b = e.target.closest('[data-act]');
  if (b) actions[b.dataset.act](b.dataset.v, b.dataset.id, b);
});
document.addEventListener('keydown', e => {
  const b = e.target.closest?.('g[data-act]');
  if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); actions[b.dataset.act](b.dataset.v); }
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'kq') { ui.k.q = el.value; $('#klist').innerHTML = custRows(krange()); }
  if (el.id === 'q') { ui.q = el.value; $('#tlist').innerHTML = treatmentList(ui.q, ui.cat, 'edit-treatment'); }
  if (el.id === 'pq') { draft.q = el.value; $('#plist').innerHTML = treatmentList(draft.q, draft.cat, 'pick'); }
  if (el.id === 'fTip') drawTip();
  if (el.dataset.no) draft.items[+el.dataset.no].no = el.value;
  if (el.id === 'vSel') { draft.gid = el.value; draft.face = null; drawVoucher(); }
  if (el.id === 'vFace') { draft.face = el.value.trim() ? el.value : null; drawVoucher(); }
  if (el.dataset.item) { draft.items[+el.dataset.item].txt = el.value; drawTotal(); }
  if (draft?.kind === 'closings') drawClosing();
  if (draft?.kind === 'online') drawOnline();
  if (el.id === 'fVendor') drawShops();
  if (draft?.kind === 'expenses' && ['fCat', 'fDate'].includes(el.id)) drawVat();
  if (el.dataset.rate) draft.rates[+el.dataset.rate][el.dataset.k] = el.value;
  if (el.dataset.keep) draft[el.dataset.keep] = el.value;
  if (el.dataset.p) draft.p[el.dataset.p] = el.value;
  if ($('#err')) $('#err').textContent = '';
  if (draft?.touched) { draft.touched.add(el.id); el.classList.remove('auto'); }
});
document.addEventListener('change', async e => {
  const pick = { xDay: v => isDate(v) && v, xMonth: v => `${ui.x.anchor.slice(0, 4)}-${v}-01`, xYear: v => `${v}-${ui.x.anchor.slice(5, 7)}-01` }[e.target.id]?.(e.target.value);
  if (pick) { ui.x.anchor = pick; const id = e.target.id; render(); $('#' + id)?.focus(); return; }
  const el = e.target;
  if (el.id === 'fCat' && $('#newCat')) { $('#newCat').hidden = el.value !== '+'; if (el.value === '+') $('#fNewCat').focus(); }
  const f = el.dataset.file && el.files[0];
  if (!f) return;
  el.value = '';
  if (el.dataset.file === 'receipt') takeReceipt(f);
  if (el.dataset.file === 'restore') restore(f);
  if (el.dataset.file === 'photo') {
    try { const url = await shrinkImage(f, 320, true); if (commit(s => { s.profile.photo = url; })) { render(); profileForm(); } }
    catch { fail(t('badFile')); }
  }
});
let stale = false;
sheet.addEventListener('close', () => { draft = null; sheet.innerHTML = ''; if (stale) { stale = false; render(); } });
viewer.addEventListener('close', () => { viewer.innerHTML = ''; viewer.file = null; });
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', applyTheme);
// In einem zweiten Fenster geändert
addEventListener('storage', e => { if (e.key === store.KEY && e.newValue) { state = store.load().state; if (!sheet.open) render(); } });

// ---------- Start ----------
// Mit Abgleich erst nach dem Zusammenführen nummerieren, damit kein neuerer Stand überschrieben und keine Nummer doppelt wird
function numberOld() {
  if (sheet.open || !numberMissing(structuredClone(state))) return;
  if (commit(s => { numberMissing(s); })) render();
}
cloud.init({
  get: () => state,
  set: next => {
    try { store.save(next); } catch { return false; }
    state = next;
    // Während der Eingabe nichts unter den Fingern austauschen
    if (sheet.open || document.activeElement?.id === 'q') stale = true; else render();
    return true;
  },
  changed: () => { drawCloud(); if (cloud.status.state === 'ok') numberOld(); },
});
applyTheme();
render();
if (healthy && !localStorage.getItem('beautybook-sync')) numberOld();
// Kurz nach dem Start abgleichen
cloud.schedule(300);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') cloud.flush();
  else if (Date.now() - cloud.status.at > 20000) cloud.schedule(200);
});
addEventListener('online', () => cloud.schedule(500));
if (!healthy) toast(t('broken'));
// Belege ohne zugehörige Ausgabe entfernen. Nur wenn die Daten sicher gelesen wurden.
if (healthy && localStorage.getItem(store.KEY)) {
  store.receiptIds().then(ids => {
    const used = new Set(state.expenses.map(x => x.receipt?.id)), old = ids.filter(id => !used.has(id));
    if (old.length) return store.dropReceipts(old);
  }).catch(() => {});
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready)
    .then(r => setTimeout(() => r.active?.postMessage('warm'), 4000)).catch(() => {});
}
