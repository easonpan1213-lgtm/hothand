// 離線可用：網頁先抓最新版，抓不到才用存下來的；模型檔很大又不會變，存一次就好
const NAME = 'hothand-1', BIG = /(movenet\.json|tf\.min\.js)$/;
const SHELL = ['./', 'vision.js', 'charts.js', 'pose.js', 'moves.js', 'who.js', 'miss.js', 'engine.js', 'demo.js', 'store.js', 'duo.js', 'qr.js', 'film.js', 'fx.js', 'stack.js', 'trim.js', 'flag.js', 'reel.js', 'form.js', 'fill.js', 'mediabunny.js', 'coach.js', 'live.js', 'report.js', 'finale.js', 'replay.js', 'card.js', 'card-r.webp', 'card-l.webp', 'three.min.js', 'player.bin', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-180.png', 'icon-512.png', 'tf.min.js', 'movenet.json'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(NAME).then(c => c.addAll(SHELL))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('hothand-') && n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), own = u.origin === location.origin, font = /fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (e.request.method !== 'GET' || !(own || font)) return;
  const save = r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(NAME).then(q => q.put(e.request, c))); } return r; };
  const old = () => caches.match(e.request, { ignoreSearch: own });
  e.respondWith(font || BIG.test(u.pathname) ? old().then(r => r || fetch(e.request).then(save)) : fetch(e.request, { cache: 'no-cache' }).then(save).catch(() => old().then(r => r || (e.request.mode === 'navigate' ? caches.match('./') : Response.error()))));
});
