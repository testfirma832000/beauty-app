// Zusammenführen zweier Datenstände. Jeder Eintrag trägt seinen Änderungszeitpunkt m;
// der neuere Eintrag gewinnt. Gelöschtes wird in deleted vermerkt, damit es nicht zurückkommt.
export const LISTS = ['cats', 'treatments', 'income', 'expenses', 'closings', 'shops', 'moves', 'online', 'checks'];
const bare = x => JSON.stringify({ ...x, m: 0 });
const mod = x => x?.m || 0;

// Vergibt nach einer Änderung Zeitstempel für alles, was sich gegenüber before unterscheidet.
export function stamp(before, after, now = Date.now()) {
  const del = after.deleted = { ...before.deleted, ...after.deleted };
  for (const k of LISTS) {
    const old = new Map(before[k].map(x => [x.id, x]));
    for (const x of after[k]) {
      const o = old.get(x.id), key = `${k}|${x.id}`;
      old.delete(x.id);
      if (o && bare(o) === bare(x)) { x.m = mod(o); continue; }
      x.m = Math.max(now, mod(o) + 1, (del[key] || 0) + 1);
      delete del[key];
    }
    for (const [id, o] of old) del[`${k}|${id}`] = Math.max(now, mod(o));
  }
  const p = before.profile, q = after.profile;
  q.m = bare(p) === bare(q) ? mod(p) : Math.max(now, mod(p) + 1);
  return after;
}

// Bei gleichem Zeitstempel entscheidet der Inhalt, damit alle Geräte zum selben Ergebnis kommen.
const newer = (a, b) => mod(a) !== mod(b) ? (mod(a) > mod(b) ? a : b) : (JSON.stringify(a) >= JSON.stringify(b) ? a : b);

export function merge(a, b) {
  const out = { v: 1, profile: newer(a.profile, b.profile), deleted: { ...a.deleted } };
  for (const [k, ts] of Object.entries(b.deleted ?? {})) out.deleted[k] = Math.max(ts, out.deleted[k] || 0);
  for (const k of LISTS) {
    const all = new Map(a[k].map(x => [x.id, x]));
    for (const x of b[k]) all.set(x.id, all.has(x.id) ? newer(all.get(x.id), x) : x);
    out[k] = [...all.values()].filter(x => {
      const key = `${k}|${x.id}`, d = out.deleted[key];
      if (d && d >= mod(x)) return false;
      delete out.deleted[key];
      return true;
    });
  }
  return structuredClone(out);
}

// Fingerabdruck unabhängig von der Reihenfolge
export const digest = s => [JSON.stringify(s.profile), ...LISTS.flatMap(k => s[k].map(x => k + JSON.stringify(x))),
  ...Object.entries(s.deleted ?? {}).map(([k, v]) => `del${k}:${v}`)].sort().join('\n');
