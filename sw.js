// Service Worker：快取網站外殼，讓沒網路時也能開啟
// 每次改了前端檔案，記得把版本號 +1，使用者才會拿到新版
const CACHE = 'trainerhub-v1';
const SHELL = [
  './',
  'index.html',
  'css/style.css',
  'js/app.js',
  'js/events.js',
  'js/map.js',
  'js/storage.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/leaflet.css'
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
  if (url.origin !== location.origin) return; // 地圖圖磚等外部資源不快取

  // 活動資料優先拿最新的，沒網路才用快取
  if (url.pathname.endsWith('/data/events.json')) {
    e.respondWith(
      fetch(e.request)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy));
          return res;
        })
        .catch(() => caches.match(e.request))
    );
    return;
  }

  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
});
