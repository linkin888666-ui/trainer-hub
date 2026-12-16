// 推播提醒：符合 Feed 條件的新回報出現時通知
import { saveAlert, deleteAlert, listAlertNames, functionsUrl, isOnline } from './storage.js';
import { getMyPosition, requestMyPosition } from './common.js';

const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

/** 回傳 null 表示可以使用，否則回傳原因 */
export function alertsUnavailableReason() {
  if (!isOnline) return '測試模式不支援提醒';
  if (isIOS && !isStandalone) return 'iPhone 要先「加入主畫面」，從主畫面打開才能收提醒';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return '這個瀏覽器不支援推播提醒';
  }
  return null;
}

function urlBase64ToUint8Array(base64) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}

async function getSubscription(create) {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub && create) {
    const res = await fetch(`${functionsUrl}/alerts`);
    const { publicKey } = await res.json();
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey)
    });
  }
  return sub;
}

/** 這台裝置已開啟提醒的 Feed 名稱 */
export async function enabledAlertNames() {
  if (alertsUnavailableReason()) return new Set();
  try {
    const sub = await getSubscription(false);
    return sub ? listAlertNames(sub.endpoint) : new Set();
  } catch {
    return new Set();
  }
}

export async function enableAlert(feed) {
  const reason = alertsUnavailableReason();
  if (reason) throw new Error(reason);

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('需要允許通知權限才能收到提醒');

  let pos = getMyPosition();
  if (feed.radius && !pos) pos = await requestMyPosition();

  const sub = await getSubscription(true);
  const json = sub.toJSON();
  // 位置只取到小數 3 位（約 100 公尺），只用來判斷距離，別人看不到
  const round = n => Math.round(n * 1000) / 1000;
  await saveAlert({
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    name: feed.name.slice(0, 20),
    kind: feed.kind || null,
    q: (feed.q || '').trim(),
    radius_km: feed.radius || 0,
    lat: feed.radius ? round(pos.lat) : null,
    lng: feed.radius ? round(pos.lng) : null
  });
}

export async function disableAlert(feed) {
  const sub = await getSubscription(false);
  if (sub) await deleteAlert(sub.endpoint, feed.name.slice(0, 20));
}
