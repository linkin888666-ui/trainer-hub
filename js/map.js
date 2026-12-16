// 回報地圖：使用 Leaflet + OpenStreetMap（免費、不需要 API 金鑰）
import { listReports, addReport, voteReport, removeReport, myReportIds, isOnline } from './storage.js';
import { KIND_LABEL, KIND_COLOR, escapeHtml, formatLeft, timeAgo, toast } from './common.js';

const DEFAULT_CENTER = [25.0330, 121.5654]; // 預設台北，可依需求修改
const REFRESH_MS = 30 * 1000;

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
  let focused = false;
  map.locate();
  map.on('locationfound', e => { if (!focused) map.setView(e.latlng, 16); });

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
        }).bindPopup(`<b>${escapeHtml(r.title)}</b><br>${KIND_LABEL[r.kind]}・${formatLeft(r)}`).addTo(layer);
      });

      list.innerHTML = reports.length ? reports
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(r => `
          <li class="card">
            <h3><span class="badge ${r.kind}">${KIND_LABEL[r.kind]}</span>${escapeHtml(r.title)}</h3>
            ${r.note ? `<p>${escapeHtml(r.note)}</p>` : ''}
            <p class="meta">${timeAgo(r)}・${formatLeft(r)}・👍 ${r.confirms}</p>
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

  return {
    invalidate: () => map.invalidateSize(),
    focus: (lat, lng) => {
      focused = true;
      map.invalidateSize();
      map.setView([lat, lng], 17);
      L.circleMarker([lat, lng], { radius: 18, color: '#2563eb', fill: false, weight: 3 })
        .addTo(map).bindPopup('搜尋結果的位置').openPopup();
    }
  };
}
