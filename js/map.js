// 回報地圖：使用 Leaflet + OpenStreetMap（免費、不需要 API 金鑰）
import { listReports, addReport, voteReport } from './storage.js';

const KIND_LABEL = { spawn: '寶可夢', raid: '團體戰', quest: '田野任務' };
const KIND_COLOR = { spawn: '#16a34a', raid: '#dc2626', quest: '#d97706' };
const DEFAULT_CENTER = [25.0330, 121.5654]; // 預設台北，可依需求修改

function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function minutesLeft(r) {
  return Math.max(0, Math.round((r.expiresAt - Date.now()) / 60000));
}

export function initMap() {
  const map = L.map('map').setView(DEFAULT_CENTER, 15);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);

  // 嘗試定位到使用者附近（只用來移動地圖，不會上傳）
  map.locate({ setView: true, maxZoom: 16 });

  const layer = L.layerGroup().addTo(map);
  const list = document.getElementById('report-list');
  const dialog = document.getElementById('report-dialog');
  const form = document.getElementById('report-form');
  let pending = null;

  function render() {
    const reports = listReports();
    layer.clearLayers();
    reports.forEach(r => {
      L.circleMarker([r.lat, r.lng], {
        radius: 10, color: KIND_COLOR[r.kind], fillOpacity: 0.7
      }).bindPopup(`<b>${escapeHtml(r.title)}</b><br>${KIND_LABEL[r.kind]}・剩 ${minutesLeft(r)} 分鐘`).addTo(layer);
    });

    list.innerHTML = reports.length ? reports
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(r => `
        <li class="card">
          <h3><span class="badge ${r.kind}">${KIND_LABEL[r.kind]}</span>${escapeHtml(r.title)}</h3>
          ${r.note ? `<p>${escapeHtml(r.note)}</p>` : ''}
          <p class="meta">剩 ${minutesLeft(r)} 分鐘・👍 ${r.confirms}</p>
          <div class="row">
            <button data-id="${r.id}" data-vote="confirm">還在！</button>
            <button data-id="${r.id}" data-vote="flag">不實回報</button>
          </div>
        </li>`).join('')
      : '<li class="card">附近還沒有回報，成為第一個吧！</li>';
  }

  map.on('click', e => {
    pending = e.latlng;
    form.reset();
    dialog.showModal();
  });

  dialog.addEventListener('close', () => {
    if (dialog.returnValue !== 'ok' || !pending) return;
    const data = new FormData(form);
    addReport({
      kind: data.get('kind'),
      title: data.get('title').trim(),
      note: data.get('note').trim(),
      lat: pending.lat,
      lng: pending.lng,
      ttlMinutes: Number(data.get('ttl'))
    });
    pending = null;
    render();
  });

  list.addEventListener('click', e => {
    const btn = e.target.closest('button[data-vote]');
    if (!btn) return;
    voteReport(btn.dataset.id, btn.dataset.vote);
    render();
  });

  render();
  setInterval(render, 60 * 1000); // 每分鐘更新剩餘時間、清掉過期回報

  return { invalidate: () => map.invalidateSize() };
}
