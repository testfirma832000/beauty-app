import { t, lang, setLang, locale } from './i18n.js';
import { EXPENSE_CATS } from './data.js';
import { uid, esc, parseMoney, parseCustomer, centsToInput, today, addDays, isDate, toDate, range, shift, buckets, isoWeek, inRange, sum } from './util.js';
import * as store from './store.js';
import { stamp } from './merge.js';
import * as cloud from './sync.js';
import { readReceipt, shrinkImage, pdfImages } from './receipt.js';

const $ = s => document.querySelector(s);
const sheet = $('#sheet'), viewer = $('#viewer'), main = $('#main');

// ---------- Zustand ----------
let { state, healthy } = store.load();
let prefs = {};
try { prefs = JSON.parse(localStorage.getItem(store.PREFS) || '{}') || {}; } catch { /* Standardwerte */ }
prefs = { theme: ['auto', 'light', 'dark'].includes(prefs.theme) ? prefs.theme : 'auto', lang: prefs.lang || (navigator.language?.startsWith('de') ? 'de' : 'en') };
setLang(prefs.lang);

const ui = { tab: 'overview', mode: 'day', anchor: today(), month: today(), bucket: null, cat: '', q: '' };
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
const catOf = id => state.cats.find(c => c.id === id);
const PAY = ['cash', 'paypal'];
const payName = p => PAY.includes(p) ? t(p) : '';
const expCat = id => (EXPENSE_CATS[id] ?? EXPENSE_CATS.other)[lang === 'en' ? 1 : 0];

const I = {
  overview: '<path d="M4 20V11M10 20V4M16 20v-7M21 20H3"/>',
  income: '<path d="M12 4v13M6 11l6 6 6-6M4 21h16"/>',
  expenses: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6"/>',
  treatments: '<path d="M12 3c1 5 4 8 9 9-5 1-8 4-9 9-1-5-4-8-9-9 5-1 8-4 9-9z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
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

function applyTheme() {
  document.documentElement.dataset.theme = prefs.theme;
  const dark = prefs.theme === 'dark' || (prefs.theme === 'auto' && matchMedia('(prefers-color-scheme:dark)').matches);
  $('meta[name=theme-color]').content = dark ? '#171215' : '#f5f0ed';
}

function render() {
  document.documentElement.lang = lang;
  $('#top').innerHTML = `<h1>${t(ui.tab)}</h1><span class="grow"></span><button class="icon cloud" id="cloud" data-act="sync" hidden>${icon('cloud')}<i></i></button><button class="avatar" data-act="profile" aria-label="${t('profile')}">${avatar()}</button>`;
  $('#nav').innerHTML = `<div class="brand"><img src="icons/icon.svg" width="32" height="32" alt="">Beauty Book</div>` + ['overview', 'income', 'expenses', 'treatments'].map(k =>
    `<button data-act="tab" data-v="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}>${icon(k)}<span>${t(k)}</span></button>`).join('');
  drawCloud();
  main.innerHTML = { overview, income: () => ledger('income'), expenses: () => ledger('expenses'), treatments }[ui.tab]();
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

const fab = (...acts) => `<div class="fabs">${acts.map(([act, label], i) =>
  `<button class="btn ${i === acts.length - 1 ? 'primary' : ''}" data-act="${act}">${icon('plus')}${t(label)}</button>`).join('')}</div>`;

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

function entryRow(kind, e, showDate) {
  const inc = kind === 'income';
  const title = inc ? e.items.map(treatName).join(', ') : (e.vendor || expCat(e.cat));
  const sub = [showDate && dayLabel(e.date), inc && payName(e.pay), inc && e.kid && `${t('customer')} ${e.kid}`, !inc && e.vendor && expCat(e.cat), e.note, e.receipt && t('hasReceipt')].filter(Boolean).join(' · ');
  return `<button class="row" data-act="edit-${kind}" data-id="${esc(e.id)}"><span>${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="num">${inc ? '' : '−'}${money(e.cents)}</span></button>`;
}

// ---------- Übersicht ----------
function overview() {
  const r = range(ui.mode, ui.anchor), inc = inRange(state.income, r), exp = inRange(state.expenses, r);
  const a = sum(inc), b = sum(exp);
  const treat = new Map(), cats = new Map();
  inc.forEach(e => e.items.forEach(i => { const k = i.tid || i.de, x = treat.get(k) ?? { n: 0, c: 0 }; x.n++; x.c += i.cents; x.name = treatName(i); treat.set(k, x); }));
  exp.forEach(e => cats.set(e.cat, (cats.get(e.cat) ?? 0) + e.cents));
  const list = (title, rows) => rows.length ? `<section class="card"><h2>${title}</h2><div class="rows">${rows.join('')}</div></section>` : '';
  // Bar und PayPal immer zeigen, "Ohne Angabe" nur, wenn es solche Einnahmen gibt
  const pays = [...PAY, ''].map(k => [k, inc.filter(e => (PAY.includes(e.pay) ? e.pay : '') === k)]).filter(([k, es]) => inc.length && (k || es.length));
  return `<div class="seg" role="group" aria-label="${t('period')}">${['day', 'week', 'month', 'year'].map(m => `<button data-act="mode" data-v="${m}" aria-pressed="${ui.mode === m}">${t(m)}</button>`).join('')}</div>
  ${periodNav(ui.mode, ui.anchor, 'move')}
  <div class="stack over">
    <section class="card sum ${ui.mode === 'day' ? 'wide' : ''}"><h2>${t('profit')}</h2><div class="big num">${money(a - b)}</div><small class="dim">${t('profitHint')}</small>
      <dl><div><dt class="key k-in">${t('income')}</dt><dd class="num">${money(a)}</dd></div><div><dt class="key k-out">${t('expenses')}</dt><dd class="num">${money(b)}</dd></div></dl></section>
    ${ui.mode === 'day' ? '' : chart()}
    ${list(t('byPay'), pays.map(([k, es]) => `<div class="row flat"><span>${k ? t(k) : t('noPay')}<small>${es.length} ×</small></span><span class="num">${money(sum(es))}</span></div>`))}
    ${ui.mode === 'day' ? list(t('income'), inc.map(e => entryRow('income', e))) + list(t('expenses'), exp.map(e => entryRow('expenses', e)))
      : list(t('topTreatments'), [...treat.values()].sort((x, y) => y.c - x.c).map(x => `<div class="row flat"><span>${esc(x.name)}<small>${x.n} ×</small></span><span class="num">${money(x.c)}</span></div>`))
      + list(t('byCat'), [...cats].sort((x, y) => y[1] - x[1]).map(([k, c]) => `<div class="row flat"><span>${esc(expCat(k))}</span><span class="num">${money(c)}</span></div>`))}
    ${inc.length + exp.length ? '' : `<p class="empty wide">${t('noEntries')}</p>`}
  </div>${fab(['add-expenses', 'addExpense'], ['add-income', 'addIncome'])}`;
}

function bucketData() {
  return buckets(ui.mode, ui.anchor).map(b => ({ ...b, a: sum(inRange(state.income, b)), b: sum(inRange(state.expenses, b)),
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
  return `${periodNav('month', ui.month, 'month')}
    <section class="card sum"><h2>${t('total')}</h2><div class="big num">${money(sum(list))}</div></section>
    ${[...days].map(([d, es]) => `<div class="group"><h2>${dayLabel(d)}</h2><span class="num dim">${money(sum(es))}</span></div><div class="card rows">${es.map(e => entryRow(kind, e)).join('')}</div>`).join('')
      || `<p class="empty">${t(kind === 'income' ? 'noIncome' : 'noExpenses')}</p>`}
    ${fab(kind === 'income' ? ['add-income', 'addIncome'] : ['add-expenses', 'addExpense'])}`;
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

function incomeForm(e) {
  draft = { kind: 'income', id: e?.id, pay: e?.pay ?? '', items: e ? structuredClone(e.items).map(i => ({ ...i, txt: centsToInput(i.cents, lang) })) : [], q: '', cat: '' };
  openSheet(t(e ? 'editIncome' : 'newIncome'), `${dateField(e?.date ?? defaultDate())}<div id="picked"></div>${errBox}
    <div id="pay"></div>
    ${field(`${t('customer')} 1–9999 (${t('optional')})`, input('fKid', e?.kid ?? '', 'inputmode="numeric" maxlength="4" autocomplete="off"'))}
    ${field(`${t('note')} (${t('optional')})`, input('fNote', e?.note ?? '', 'maxlength="200"'))}
    <div><h2>${t('pick')}</h2><input class="inp" type="search" id="pq" placeholder="${t('search')}" aria-label="${t('search')}"><div id="pcats"></div><div id="plist"></div></div>`, { del: !!e });
  drawPicked(); drawPay(); drawPicker();
}
const drawPay = () => { $('#pay').innerHTML = segRow(t('pay'), 'pay', PAY.map(k => [k, t(k)]), draft.pay); };
function drawPicker() { $('#pcats').innerHTML = chipRow(draft.cat, 'pcat'); $('#plist').innerHTML = treatmentList(draft.q, draft.cat, 'pick'); }
function drawPicked() {
  $('#picked').innerHTML = draft.items.length ? `<div class="card items"><h2>${t('picked')}</h2><div class="rows">${draft.items.map((i, n) =>
    `<div class="row"><span>${esc(treatName(i))}</span><input class="inp num" data-item="${n}" inputmode="decimal" value="${esc(i.txt)}" aria-label="${t('price')} ${esc(treatName(i))}"><span aria-hidden="true">€</span>${iconBtn('unpick', 'x', t('remove'), `data-v="${n}"`)}</div>`).join('')}
    <div class="row"><span>${t('total')}</span><span class="num" id="ptotal"></span></div></div></div>` : `<p class="dim">${t('pickHint')}</p>`;
  drawTotal();
}
function drawTotal() { const el = $('#ptotal'); if (el) el.textContent = money(draft.items.reduce((a, i) => a + (parseMoney(i.txt) ?? 0), 0)); }

function expenseForm(e) {
  draft = { kind: 'expenses', id: e?.id, receipt: e?.receipt ?? null, file: null, touched: new Set(e ? ['fAmount', 'fDate', 'fVendor'] : []) };
  openSheet(t(e ? 'editExpense' : 'newExpense'), `<div class="card" id="rc"></div>
    ${field(`${t('amount')} (€)`, input('fAmount', centsToInput(e?.cents, lang), `inputmode="decimal" placeholder="${lang === 'en' ? '0.00' : '0,00'}" autocomplete="off"`))}<div id="others"></div>${errBox}
    ${dateField(e?.date ?? defaultDate())}
    ${field(t('vendor'), input('fVendor', e?.vendor ?? '', 'maxlength="80"'))}
    ${field(t('category'), `<select class="inp" id="fCat">${Object.keys(EXPENSE_CATS).map(k => `<option value="${k}" ${k === (e?.cat ?? 'material') ? 'selected' : ''}>${expCat(k)}</option>`).join('')}</select>`)}
    ${field(`${t('note')} (${t('optional')})`, input('fNote', e?.note ?? '', 'maxlength="200"'))}`, { del: !!e });
  $('#fAmount').classList.add('amount');
  drawReceipt();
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
    const put = (id, v) => { if (v && !d.touched.has(id)) { $('#' + id).value = v; $('#' + id).classList.add('auto'); } };
    if (r.cents != null) { put('fAmount', centsToInput(r.cents, lang)); $('#err').textContent = ''; }
    put('fDate', r.date); put('fVendor', r.vendor);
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

const segRow = (label, act, opts, cur) => `<div><p class="dim" style="margin-bottom:4px">${label}</p><div class="seg" role="group" aria-label="${label}">${opts.map(([v, l]) => `<button type="button" data-act="${act}" data-v="${v}" aria-pressed="${cur === v}">${l}</button>`).join('')}</div></div>`;
function profileForm() {
  draft = draft?.kind === 'profile' ? draft : { kind: 'profile', p: {} };   // p enthält nur, was von Hand geändert wurde
  const p = { ...state.profile, ...draft.p };
  openSheet(t('profile'), `<div class="me"><span class="avatar" id="pa">${avatar()}</span><div class="actions">${fileBtn(t('photo'), 'cam', 'data-file="photo" accept="image/*"')}${state.profile.photo ? `<button class="btn danger" type="button" data-act="drop-photo">${t('remove')}</button>` : ''}</div></div>
    ${[['name', 'name'], ['company', 'organization'], ['street', 'address-line1'], ['city', 'address-level2']].map(([k, ac]) => field(t(k), input('p-' + k, p[k], `data-p="${k}" autocomplete="${ac}" maxlength="120"`))).join('')}${errBox}
    <p class="small dim">${t(cloud.connected() ? 'privacySync' : 'privacy')}</p>
    <h2>${t('look')}</h2>${segRow(t('theme'), 'theme', ['auto', 'light', 'dark'].map(k => [k, t(k)]), prefs.theme)}${segRow(t('language'), 'lang', [['de', 'Deutsch'], ['en', 'English']], prefs.lang)}
    <h2>${t('sync')}</h2><div class="stack" id="syncBox">${syncBox()}</div>
    <h2>${t('data')}</h2><p class="small dim">${t(cloud.connected() ? 'dataSync' : 'dataHint')}</p><div class="actions"><button class="btn" type="button" data-act="backup">${t('backup')}</button>${fileBtn(t('restore'), 'file', 'data-file="restore" accept=".json,application/json"')}<button class="btn" type="button" data-act="csv">${t('csv')}</button></div>`);
}

// ---------- Speichern ----------
async function saveSheet(btn) {
  const d = draft;
  if (d.kind === 'profile') {
    if (commit(s => Object.assign(s.profile, d.p))) done(t('saved'));
    return;
  }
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
    const bad = d.items.findIndex(i => parseMoney(i.txt) == null);
    if (bad >= 0) return fail(t('errAmount'), $(`[data-item="${bad}"]`));
    const kid = parseCustomer($('#fKid').value);
    if (!PAY.includes(d.pay)) return fail(t('errPay'));
    if (kid === undefined) return fail(t('errCustomer'), $('#fKid'));
    Object.assign(entry, { pay: d.pay, kid });
    entry.items = d.items.map(({ tid, de, en, txt }) => ({ tid, de, en, cents: parseMoney(txt) }));
    entry.cents = sum(entry.items);
  } else {
    entry.cents = parseMoney($('#fAmount').value);
    if (!entry.cents) return fail(t('errAmount'), $('#fAmount'));
    Object.assign(entry, { vendor: $('#fVendor').value.trim(), cat: $('#fCat').value, receipt: d.receipt });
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
    try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; }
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
  await deliver(new Blob([JSON.stringify({ app: 'beautybook', state, receipts })], { type: 'application/json' }), `beautybook-${today()}.json`);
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
function csv() {
  const q = s => { s = String(s ?? ''); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const n = c => (c / 100).toFixed(2).replace('.', lang === 'en' ? '.' : ',');
  const rows = [...state.income.map(e => [e.date, t('income'), e.items.map(treatName).join(', '), '', e.cents, e.note, payName(e.pay), e.kid ?? '']),
    ...state.expenses.map(e => [e.date, t('expenses'), e.vendor, expCat(e.cat), -e.cents, e.note, '', ''])].sort((a, b) => a[0].localeCompare(b[0]));
  const text = [[t('date'), t('type'), t('text'), t('category'), `${t('amount')} EUR`, t('note'), t('pay'), t('customer')].map(q).join(';'),
    ...rows.map(r => [r[0], q(r[1]), q(r[2]), q(r[3]), n(r[4]), q(r[5]), q(r[6]), r[7]].join(';'))].join('\r\n');
  return deliver(new Blob(['\ufeff' + text], { type: 'text/csv' }), `beautybook-${today()}.csv`);
}

// ---------- Ereignisse ----------
const byId = (k, id) => state[k].find(x => x.id === id);
const actions = {
  tab: v => { ui.tab = v; ui.q = ''; ui.cat = ''; render(); scrollTo(0, 0); },
  mode: v => { ui.mode = v; ui.bucket = null; render(); },
  move: v => { ui.anchor = +v ? shift(ui.mode, ui.anchor, +v) : today(); ui.bucket = null; render(); },
  month: v => { ui.month = +v ? shift('month', ui.month, +v) : today(); render(); },
  bucket: v => { ui.bucket = +v; const open = $('#chart details').open; $('#chart').outerHTML = chart(); $('#chart details').open = open; $(`#chart [data-v="${v}"]`).focus(); },
  drill: () => { const b = bucketData()[ui.bucket]; ui.anchor = b.start; ui.mode = ui.mode === 'week' ? 'day' : 'month'; ui.bucket = null; render(); },
  cat: v => { ui.cat = v; const x = $('main .chips').scrollLeft; render(); $('main .chips').scrollLeft = x; },
  pcat: v => { draft.cat = v; const x = $('#pcats .chips').scrollLeft; drawPicker(); $('#pcats .chips').scrollLeft = x; },
  pick: (_, id) => { const { de, en, cents } = byId('treatments', id); draft.items.push({ tid: id, de, en, txt: centsToInput(cents, lang) }); $('#err').textContent = ''; drawPicked(); sheet.querySelector('.sh-body').scrollTo({ top: 0, behavior: 'smooth' }); },
  pay: v => { draft.pay = v; $('#err').textContent = ''; drawPay(); $(`#pay [data-v=${v}]`).focus(); },
  unpick: v => { draft.items.splice(+v, 1); drawPicked(); },
  amount: v => { $('#fAmount').value = centsToInput(+v, lang); draft.touched.add('fAmount'); },
  'add-income': () => incomeForm(), 'add-expenses': () => expenseForm(), 'add-treatment': v => treatmentForm(null, v), 'add-topic': () => topicForm(), 'edit-topic': (_, id) => topicForm(catOf(id)),
  'edit-income': (_, id) => incomeForm(byId('income', id)), 'edit-expenses': (_, id) => expenseForm(byId('expenses', id)), 'edit-treatment': (_, id) => treatmentForm(byId('treatments', id)),
  profile: () => profileForm(), save: (_, __, b) => saveSheet(b), delete: removeEntry, close: () => sheet.close(),
  view: viewReceipt, 'close-viewer': () => viewer.close(), 'get-receipt': () => deliver(new Blob([viewer.file.buf], { type: viewer.file.type }), viewer.file.name),
  'drop-receipt': () => { Object.assign(draft, { receipt: null, file: null, job: null, thumb: '', thumbTried: false }); $('#others').innerHTML = ''; drawReceipt(); },
  'drop-photo': () => { if (commit(s => { s.profile.photo = ''; })) { render(); profileForm(); } },
  theme: v => { prefs.theme = v; savePrefs(); applyTheme(); profileForm(); },
  lang: v => { prefs.lang = v; setLang(v); savePrefs(); render(); profileForm(); },
  sync: async () => { if (!await cloud.sync() && cloud.status.state !== 'busy') toast(cloudText()); else if (!sheet.open) toast(cloudText()); },
  'sync-on': (_, __, b) => connectSync(b), 'sync-off': () => { cloud.disconnect(); profileForm(); $('#syncBox').scrollIntoView({ block: 'center' }); },
  backup: () => backup().catch(() => fail(t('errStore'))), csv,
};
document.addEventListener('click', e => {
  if (e.target === sheet && draft?.kind !== 'income' && draft?.kind !== 'expenses' && draft?.kind !== 'treatments' && draft?.kind !== 'cats') return sheet.close();
  const b = e.target.closest('[data-act]');
  if (b) actions[b.dataset.act](b.dataset.v, b.dataset.id, b);
});
document.addEventListener('keydown', e => {
  const b = e.target.closest?.('g[data-act]');
  if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); actions[b.dataset.act](b.dataset.v); }
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'q') { ui.q = el.value; $('#tlist').innerHTML = treatmentList(ui.q, ui.cat, 'edit-treatment'); }
  if (el.id === 'pq') { draft.q = el.value; $('#plist').innerHTML = treatmentList(draft.q, draft.cat, 'pick'); }
  if (el.dataset.item) { draft.items[+el.dataset.item].txt = el.value; drawTotal(); }
  if (el.dataset.keep) draft[el.dataset.keep] = el.value;
  if (el.dataset.p) draft.p[el.dataset.p] = el.value;
  if ($('#err')) $('#err').textContent = '';
  if (draft?.touched) { draft.touched.add(el.id); el.classList.remove('auto'); }
});
document.addEventListener('change', async e => {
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
cloud.init({
  get: () => state,
  set: next => {
    try { store.save(next); } catch { return false; }
    state = next;
    // Während der Eingabe nichts unter den Fingern austauschen
    if (sheet.open || document.activeElement?.id === 'q') stale = true; else render();
    return true;
  },
  changed: drawCloud,
});
applyTheme();
render();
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
