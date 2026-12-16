// Service Worker：快取網站外殼，讓沒網路時也能開啟
// 採「網路優先」，改了程式碼使用者下次開啟就會拿到新版
const CACHE = 'trainerhub-v2';
const SHELL = [
  './',
  'index.html',
  'css/style.css',
  'js/app.js',
  'js/events.js',
  'js/map.js',
  'js/storage.js',
  'js/config.js',
  'js/common.js',
  'js/search.js',
  'js/alerts.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/leaflet.css',
  'vendor/supabase/supabase.js'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // 地圖圖磚、後端 API 不經過快取

  // 網路優先：有網路就拿最新版（改完程式碼不用擔心使用者卡在舊版），沒網路才用快取
  e.respondWith(
    fetch(e.request)
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});

// ---------- 推播提醒 ----------
self.addEventListener('push', e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { title: '訓練家情報站', body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(data.title || '訓練家情報站：新回報', {
    body: data.body || '',
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    tag: data.tag,
    data: { url: data.url || './' }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data && e.notification.data.url || './';
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if ('focus' in w) { await w.navigate(url).catch(() => {}); return w.focus(); }
    }
    return self.clients.openWindow(url);
  })());
});
