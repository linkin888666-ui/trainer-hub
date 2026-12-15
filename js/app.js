import { initEvents } from './events.js';
import { initMap } from './map.js';

// 底部分頁切換
const tabButtons = document.querySelectorAll('.tabbtn');
let mapReady = null;

tabButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    const name = btn.dataset.tab;
    tabButtons.forEach(b => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === `tab-${name}`));
    if (name === 'map') {
      if (!mapReady) mapReady = initMap();
      else mapReady.invalidate();
    }
  });
});

initEvents();

// 註冊 Service Worker（離線可用、可加到主畫面）
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(err => console.warn('SW 註冊失敗', err));
}
