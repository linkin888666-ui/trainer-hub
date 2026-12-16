// 共用的常數與小工具

export const KIND_LABEL = { spawn: '寶可夢', raid: '團體戰', quest: '田野任務', rocket: '火箭隊' };
export const KIND_COLOR = { spawn: '#16a34a', raid: '#dc2626', quest: '#d97706', rocket: '#7c3aed' };

export function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function minutesLeft(r) {
  return Math.max(0, Math.round((r.expiresAt - Date.now()) / 60000));
}

export function formatLeft(r) {
  const m = minutesLeft(r);
  if (m < 60) return `剩 ${m} 分鐘`;
  return `剩 ${Math.floor(m / 60)} 小時 ${m % 60} 分`;
}

export function timeAgo(r) {
  const m = Math.round((Date.now() - r.createdAt) / 60000);
  if (m < 1) return '剛剛';
  if (m < 60) return `${m} 分鐘前`;
  return `${Math.floor(m / 60)} 小時前`;
}

/** 兩點距離（公里） */
export function distanceKm(a, b) {
  const R = 6371;
  const rad = d => d * Math.PI / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(km) {
  return km < 1 ? `${Math.round(km * 1000)} 公尺` : `${km.toFixed(1)} 公里`;
}

/** 用 Google 地圖導航過去（實際走過去抓） */
export function navigateUrl(r) {
  return `https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}`;
}

export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2500);
}

// ---------- 使用者位置（只存在記憶體，不上傳） ----------
let myPos = null;
export const getMyPosition = () => myPos;

export function requestMyPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('這個瀏覽器不支援定位'));
    navigator.geolocation.getCurrentPosition(
      p => { myPos = { lat: p.coords.latitude, lng: p.coords.longitude }; resolve(myPos); },
      () => reject(new Error('無法取得位置，請允許定位權限')),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}
