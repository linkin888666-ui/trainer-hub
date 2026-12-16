import { initEvents } from './events.js';
import { initMap } from './map.js';
import { initSearch } from './search.js';

// 底部分頁切換
const tabButtons = document.querySelectorAll('.tabbtn');
let mapReady = null;

function showTab(name) {
  tabButtons.forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === `tab-${name}`));
  if (name === 'map') {
    if (!mapReady) mapReady = initMap();
    else mapReady.invalidate();
  }
  window.scrollTo({ top: 0 });
  window.dispatchEvent(new CustomEvent('tab-shown', { detail: name }));
}

tabButtons.forEach(btn => btn.addEventListener('click', () => showTab(btn.dataset.tab)));

// 其他頁面要求切換分頁（例如從 Feeds 打開搜尋）
window.addEventListener('open-tab', e => showTab(e.detail));

// 搜尋結果的「地圖上看」
window.addEventListener('show-on-map', e => {
  showTab('map');
  mapReady.focus(e.detail.lat, e.detail.lng);
});

initSearch();
initEvents();

// 從通知點進來：?tab=search&kind=raid
const params = new URLSearchParams(location.search);
const startKind = params.get('kind');
if (startKind) document.querySelector(`#kind-tabs .chip[data-kind="${CSS.escape(startKind)}"]`)?.click();
const startTab = params.get('tab');
if (startTab && document.getElementById(`tab-${startTab}`)) showTab(startTab);

// 註冊 Service Worker（離線可用、可加到主畫面）
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW 註冊失敗', err));
}
