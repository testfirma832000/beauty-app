// Offline-Betrieb. App-Dateien: erst Netz, sonst Zwischenspeicher (Updates kommen sofort an).
// vendor/ und fonts/: erst Zwischenspeicher. Beim Austausch dieser Dateien CACHE hochzählen.
const CACHE = 'beautybook-v1';
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'js/app.js', 'js/i18n.js', 'js/data.js', 'js/util.js',
  'js/store.js', 'js/merge.js', 'js/sync.js', 'js/cash.js', 'js/kpi.js', 'js/tax.js', 'js/check.js', 'js/xlsx.js', 'js/pdf.js', 'js/vouchers.js', 'js/receipt.js', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'fonts/jost-latin-wght-normal.woff2', 'fonts/italiana-latin-400-normal.ttf'];
// Belegerkennung (ca. 7 MB): im Hintergrund, damit die Installation nicht daran scheitert
const OCR = ['vendor/tesseract/tesseract.esm.min.js', 'vendor/tesseract/worker.min.js', 'vendor/tesseract/tesseract-core-simd-lstm.wasm.js',
  'vendor/tesseract/deu.traineddata.gz', 'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs'];

self.addEventListener('install', e => e.waitUntil((async () => {
  await (await caches.open(CACHE)).addAll(CORE.map(u => new Request(u, { cache: 'reload' })));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('beautybook-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('message', e => {
  if (e.data !== 'warm') return;
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    for (const u of OCR) if (!await c.match(u)) await c.add(u).catch(() => {});
  })());
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  const fixed = /\/(vendor|fonts)\//.test(url.pathname);
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const cached = () => c.match(e.request, { ignoreSearch: true });
    if (fixed) { const hit = await cached(); if (hit) return hit; }
    try {
      const res = await (fixed ? fetch(e.request) : fetch(e.request, { cache: 'no-cache', signal: AbortSignal.timeout(5000) }));
      if (res.status === 200) c.put(e.request, res.clone());
      return res;
    } catch (err) {
      const hit = await cached() || (e.request.mode === 'navigate' && await c.match('index.html'));
      if (hit) return hit;
      throw err;
    }
  })());
});
