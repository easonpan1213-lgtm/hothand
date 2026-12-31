// 離線可用，而且重新整理一次就是最新版。
// GitHub Pages 的節點會把檔案留十分鐘，不理會「請給我新的」，網址後面加問號也沒用；但路徑的寫法不同（%61pp.js）就會去拿新的。
// 所以每次開網頁先用隨機寫法問一次發佈時間，變了就整套重新下載，下載齊了才換，不會新舊混在一起。
const LIB = 'hothand-lib', CODE = 'hothand-v', CUR = new URL('__cur', location).href, BIG = /^(mediabunny|three\.min|tf\.min)\.js$|\.(bin|json|webp|png)$/; // 大檔案很少變，大小不同才重抓
const SHELL = ['vision.js', 'charts.js', 'pose.js', 'run.js', 'moves.js', 'who.js', 'miss.js', 'aim.js', 'engine.js', 'demo.js', 'cloud.js', 'store.js', 'drive.js', 'duo.js', 'qr.js', 'film.js', 'fx.js', 'meter.js', 'stack.js', 'trim.js', 'flag.js', 'reel.js', 'form.js', 'fill.js', 'cutout.js', 'poster.js', 'cutout.bin', 'mediabunny.js', 'coach.js', 'live.js', 'report.js', 'finale.js', 'replay.js', 'card.js', 'card-r.webp', 'card-l.webp', 'three.min.js', 'player.bin', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-180.png', 'icon-512.png', 'tf.min.js', 'movenet.json'];
const ROOT = new URL('./', location).pathname, url = n => new URL(n, location).href, wait = ms => new Promise(r => setTimeout(r, ms));
const fresh = n => location.origin + ROOT + '/'.repeat(Math.random() * 24 | 0) + n.replace(/[a-z.]/g, c => Math.random() < .5 ? c : '%' + c.charCodeAt(0).toString(16));
const ask = (n, method = 'GET') => fetch(fresh(n), { method, cache: 'no-store' }), date = r => r.headers.get('last-modified'), size = r => /-([0-9a-f]+)"?$/.exec(r?.headers.get('etag') || '')?.[1];
// 短檔名的寫法不多，可能剛好問到舊的，換個寫法再問
const take = async (n, tag) => { let r; for (let i = 0; i < 6; i++) { r = await ask(n); if (r.status === 404 || r.ok && same(date(r), tag)) return r; } throw new Error('moving ' + n); }; // 一直不對就是正好在發佈中，下次再來
const put = async (c, n, r) => c.put(url(n), new Response(await r.blob(), { headers: ['content-type', 'last-modified', 'etag'].filter(k => r.headers.get(k)).map(k => [k, r.headers.get(k)]).concat([['cache-control', 'no-cache']]) })); // no-cache：瀏覽器自己不要再留一份

const same = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) < 10000; // 同一次發佈，每台主機記的時間會差一兩秒
let now = null, job = null; const seen = new Map(); // seen：每個開著的網頁用的是哪一版
const cur = async () => now ||= await (await (await caches.open(LIB)).match(CUR))?.text() || null;
const live = () => ask('index.html', 'HEAD').then(r => r.ok ? date(r) : null).catch(() => null);

const update = tag => job ||= (async () => {
  const home = await take('index.html', tag), html = await home.clone().text(), names = new Set([...html.matchAll(/<script src="([\w.-]+)"/g)].map(m => m[1]).concat(SHELL)), c = await caches.open(CODE + tag), lib = await caches.open(LIB);
  await Promise.all([put(c, 'index.html', home), ...[...names].map(async n => {
    if (!BIG.test(n)) { const r = await take(n, tag); if (r.ok) await put(c, n, r); return; }
    const have = await lib.match(url(n)) || await caches.match(url(n)), r = await ask(n, 'HEAD'); if (r.status === 404) return; if (!r.ok) throw new Error(n);
    if (have && size(have) && size(have) === size(r)) return put(lib, n, have); const g = await ask(n); if (!g.ok) throw new Error(n); return put(lib, n, g);
  })]);
  const was = await cur(); await lib.put(CUR, new Response(tag)); now = tag;
  for (const k of await caches.keys()) if (k.startsWith('hothand-') && ![LIB, CODE + tag, CODE + was].includes(k)) await caches.delete(k); // 上一版留著，還開著的網頁會用到
})().finally(() => { job = null; });

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(live().then(t => t && update(t)).catch(x => console.warn('sw', x))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), own = u.origin === location.origin && u.pathname.startsWith(ROOT); if (e.request.method !== 'GET') return;
  if (/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) return e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(LIB).then(q => q.put(e.request, c))); } return r; })));
  if (!own) return; const n = u.pathname.slice(ROOT.length) || 'index.html';
  if (e.request.mode === 'navigate') return e.respondWith((async () => {
    if (n !== 'index.html') return fetch(e.request);
    let c = await cur(); const t = await Promise.race([live(), wait(c ? 3000 : 8000)]); // 沒有網路或太慢就先用存著的
    if (t && !(c && same(t, c))) { const p = update(t).catch(x => console.warn('sw', x)); e.waitUntil(p); await Promise.race([p, wait(c ? 9000 : 20000)]); c = await cur(); }
    const hit = c && await (await caches.open(CODE + c)).match(url(n)); if (hit) seen.set(e.resultingClientId, c); return hit || fetch(e.request);
  })());
  e.respondWith((async () => {
    const c = seen.get(e.clientId) || await cur(); if (!c) return fetch(e.request);
    const box = await caches.open(BIG.test(n) ? LIB : CODE + c), hit = await box.match(url(n)) || await (await caches.open(CODE + await cur())).match(url(n)); if (hit) return hit;
    const r = await ask(n); if (r.ok) e.waitUntil(put(box, n, r.clone())); return r;
  })().catch(() => fetch(e.request)));
});
