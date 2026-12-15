// 回報地圖：使用 Leaflet + OpenStreetMap（免費、不需要 API 金鑰）
import { listReports, addReport, voteReport, removeReport, myReportIds, isOnline } from './storage.js';

const KIND_LABEL = { spawn: '寶可夢', raid: '團體戰', quest: '田野任務' };
const KIND_COLOR = { spawn: '#16a34a', raid: '#dc2626', quest: '#d97706' };
const DEFAULT_CENTER = [25.0330, 121.5654]; // 預設台北，可依需求修改
const REFRESH_MS = 30 * 1000;

function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function minutesLeft(r) {
  return Math.max(0, Math.round((r.expiresAt - Date.now()) / 60000));
}

function timeAgo(r) {
  const m = Math.round((Date.now() - r.createdAt) / 60000);
  return m < 1 ? '剛剛' : `${m} 分鐘前`;
}

export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove('show'), 2500);
}

export function initMap() {
  document.getElementById('mode-hint').textContent = isOnline
    ? '點地圖選擇位置後即可回報，所有玩家都看得到。請勿回報自己或他人的住家位置。'
    : '點地圖選擇位置後即可回報。目前是測試模式，回報只存在你自己的瀏覽器。';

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
  let loading = false;

  async function render() {
    if (loading) return;
    loading = true;
    try {
      const b = map.getBounds();
      const [reports, mine] = await Promise.all([
        listReports({ north: b.getNorth(), south: b.getSouth(), east: b.getEast(), west: b.getWest() }),
        myReportIds()
      ]);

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
            <p class="meta">${timeAgo(r)}・剩 ${minutesLeft(r)} 分鐘・👍 ${r.confirms}</p>
            <div class="row">
              <button data-id="${r.id}" data-action="locate">📍 位置</button>
              ${mine.has(r.id)
                ? `<button data-id="${r.id}" data-action="remove">刪除我的回報</button>`
                : `<button data-id="${r.id}" data-action="confirm">還在！</button>
                   <button data-id="${r.id}" data-action="flag">不實回報</button>`}
            </div>
          </li>`).join('')
        : '<li class="card">這個範圍還沒有回報，成為第一個吧！</li>';
      list._reports = reports;
    } catch (err) {
      console.error(err);
      toast('載入回報失敗，請檢查網路');
    } finally {
      loading = false;
    }
  }

  map.on('click', e => {
    pending = e.latlng;
    form.reset();
    dialog.showModal();
  });

  // 移動地圖後重新抓範圍內的回報（稍微延遲，避免拖曳時一直請求）
  let moveTimer;
  map.on('moveend', () => {
    clearTimeout(moveTimer);
    moveTimer = setTimeout(render, 400);
  });

  dialog.addEventListener('close', async () => {
    if (dialog.returnValue !== 'ok' || !pending) return;
    const data = new FormData(form);
    const point = pending;
    pending = null;
    try {
      await addReport({
        kind: data.get('kind'),
        title: data.get('title').trim(),
        note: data.get('note').trim(),
        lat: point.lat,
        lng: point.lng,
        ttlMinutes: Number(data.get('ttl'))
      });
      toast('回報成功，謝謝你！');
    } catch (err) {
      toast(err.message);
    }
    render();
  });

  list.addEventListener('click', async e => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const { id, action } = btn.dataset;

    if (action === 'locate') {
      const r = (list._reports || []).find(x => x.id === id);
      if (r) map.setView([r.lat, r.lng], 17);
      document.getElementById('map').scrollIntoView({ behavior: 'smooth' });
      return;
    }

    btn.disabled = true;
    try {
      if (action === 'remove') {
        await removeReport(id);
        toast('已刪除');
      } else {
        await voteReport(id, action);
        toast(action === 'confirm' ? '已確認，謝謝！' : '已檢舉，3 人檢舉會自動隱藏');
      }
    } catch (err) {
      toast(err.message);
    }
    render();
  });

  render();
  setInterval(() => { if (!document.hidden) render(); }, REFRESH_MS);

  return { invalidate: () => map.invalidateSize() };
}
