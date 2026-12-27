// Geräte-Abgleich über ein privates GitHub-Repository.
// data.json enthält alle Einträge, receipts/ die Belege. Der Zugangsschlüssel bleibt auf dem Gerät
// und ist weder in data.json noch in Sicherungen enthalten.
import { validate, getReceipt, putReceipts, receiptIds } from './store.js';
import { merge, digest } from './merge.js';

const KEY = 'beautybook-sync', API = 'https://api.github.com/repos/';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
let cfg = read();          // { repo, token, up: [Beleg-IDs, die schon oben sind] }
const write = () => cfg ? localStorage.setItem(KEY, JSON.stringify(cfg)) : localStorage.removeItem(KEY);

export const status = { state: 'idle', error: '', at: 0 };
export const connected = () => !!cfg;
export const repoName = () => cfg?.repo ?? '';
let host;                  // { get(), set(state), changed() }
export const init = h => { host = h; };

class SyncError extends Error { constructor(code) { super(code); this.code = code; } }

// "https://github.com/konto/repo" oder "konto/repo"
export function parseRepo(s) {
  const m = s.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/(\.git)?\/*$/i, '').match(/^([\w-]+)\/([\w.-]+)$/);
  return m ? `${m[1]}/${m[2]}` : null;
}

async function call(c, path, { accept = 'application/vnd.github+json', ...opt } = {}) {
  let res;
  try {
    res = await fetch(API + c.repo + path, { cache: 'no-store', ...opt,
      headers: { Authorization: `Bearer ${c.token}`, Accept: accept, 'X-GitHub-Api-Version': '2022-11-28' } });
  } catch { throw new SyncError('offline'); }
  if (res.ok || res.status === 404 || res.status === 409 || res.status === 422) return res;
  if (res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0')) throw new SyncError('busy');
  throw new SyncError(res.status === 401 ? 'token' : res.status === 403 ? 'access' : 'server');
}

// Niemals in ein öffentliches Repository schreiben
async function checkRepo(c) {
  const res = await call(c, '');
  if (!res.ok) throw new SyncError('access');
  if ((await res.json()).private !== true) throw new SyncError('public');
}

const b64 = blob => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1));
  r.onerror = no;
  r.readAsDataURL(blob);
});
const put = async (c, path, blob, sha) => call(c, `/contents/${path}`, { method: 'PUT',
  body: JSON.stringify({ message: 'Abgleich', content: await b64(blob), ...(sha && { sha }) }) });

async function fetchData(c) {
  const res = await call(c, '/contents/data.json');
  if (res.status === 404) return { sha: null, data: null };
  if (!res.ok) throw new SyncError('server');
  const { sha } = await res.json();
  // Über den Blob lesen: funktioniert auch über 1 MB und passt garantiert zur sha
  const raw = await call(c, `/git/blobs/${sha}`, { accept: 'application/vnd.github.raw+json' });
  if (!raw.ok) throw new SyncError('server');
  try { return { sha, data: validate(await raw.json()) }; } catch { throw new SyncError('data'); }
}

const file = r => `receipts/${encodeURIComponent(r.id)}.${r.type === 'application/pdf' ? 'pdf' : 'jpg'}`;
const refs = () => host.get().expenses.map(e => e.receipt).filter(Boolean);

async function pushReceipts(c) {
  const up = new Set(c.up);
  for (const r of refs()) {
    if (up.has(r.id)) continue;
    const f = await getReceipt(r.id);
    if (!f) continue;
    const res = await put(c, file(r), new Blob([f.buf]));
    if (res.status === 409) throw new SyncError('retry');
    if (!res.ok && res.status !== 422) throw new SyncError('server');   // 422: liegt schon dort
    up.add(r.id); c.up = [...up];
    if (cfg === c) write();
  }
}
async function pullReceipts(c) {
  const have = new Set(await receiptIds());
  for (const r of refs()) {
    if (have.has(r.id)) continue;
    const res = await call(c, `/contents/${file(r)}`, { accept: 'application/vnd.github.raw+json' });
    if (!res.ok) continue;
    await putReceipts([{ id: r.id, type: r.type, name: r.name, buf: await res.arrayBuffer() }]);
    c.up = [...new Set([...c.up, r.id])];
    if (cfg === c) write();
  }
}

let checked = null;
async function round(c) {
  if (checked !== c) { await checkRepo(c); checked = c; }
  for (let i = 0; ; i++) {
    try {
      const { sha, data } = await fetchData(c);
      if (cfg !== c) return;
      if (data) {
        const merged = merge(host.get(), data);
        if (digest(merged) !== digest(host.get())) { if (!host.set(merged)) throw new SyncError('storage'); }
      }
      await pushReceipts(c);
      const mine = host.get();
      if (!data || digest(mine) !== digest(data)) {
        const res = await put(c, 'data.json', new Blob([JSON.stringify(mine)]), sha);
        if (res.status === 409 || res.status === 422) throw new SyncError('retry');   // anderes Gerät war schneller
        if (!res.ok) throw new SyncError('access');
      }
      await pullReceipts(c);
      return;
    } catch (e) {
      if (e.code !== 'retry' || i >= 4) throw e;
      await new Promise(r => setTimeout(r, 400 * 2 ** i + Math.random() * 400));
    }
  }
}

let running = null, again = false, timer;
export function sync() {
  if (!cfg) return Promise.resolve(false);
  clearTimeout(timer);
  if (running) { again = true; return running; }
  const c = cfg;
  status.state = 'busy'; host.changed();
  return running = round(c).then(() => { status.state = 'ok'; status.error = ''; status.at = Date.now(); return true; }, e => {
    if (!e.code) console.warn(e);
    const code = typeof e.code === 'string' ? e.code : 'server';
    status.state = code === 'offline' ? 'offline' : 'error';
    status.error = code === 'retry' ? 'busy' : code;
    return false;
  }).finally(() => {
    running = null;
    if (!cfg) status.state = 'idle';
    host.changed();
    if (again) { again = false; schedule(); }
  });
}
export function schedule(ms = 2500) { if (cfg) { clearTimeout(timer); timer = setTimeout(sync, ms); } }
export const flush = () => { if (timer && cfg) { clearTimeout(timer); timer = null; sync(); } };

export async function connect(repo, token) {
  const c = { repo, token, up: [] };
  await checkRepo(c);
  cfg = c; checked = c;
  write();
  return sync();
}
export function disconnect() { cfg = null; clearTimeout(timer); write(); status.state = 'idle'; status.error = ''; host.changed(); }
