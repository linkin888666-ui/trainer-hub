// 搜尋頁與 Feeds
import { searchReports } from './storage.js';
import { enableAlert, disableAlert, enabledAlertNames, alertsUnavailableReason } from './alerts.js';
import {
  KIND_LABEL, escapeHtml, formatLeft, timeAgo, distanceKm, formatDistance,
  navigateUrl, toast, getMyPosition, requestMyPosition
} from './common.js';

const REFRESH_MS = 60 * 1000;
const FEEDS_KEY = 'trainerhub.feeds.v1';

// 推薦 Feeds（就是事先設定好的搜尋條件）
const PRESET_FEEDS = [
  { name: '附近的團體戰', icon: '⚔️', kind: 'raid', q: '', radius: 5, sort: 'distance' },
  { name: '附近的稀有寶可夢', icon: '✨', kind: 'spawn', q: '', radius: 3, sort: 'distance' },
  { name: '五星團體戰', icon: '⭐', kind: 'raid', q: '五星', radius: 0, sort: 'time' },
  { name: '田野任務', icon: '📋', kind: 'quest', q: '', radius: 5, sort: 'distance' },
  { name: '火箭隊', icon: '🚀', kind: 'rocket', q: '', radius: 5, sort: 'distance' },
  { name: '最多人確認', icon: '👍', kind: '', q: '', radius: 0, sort: 'confirms' }
];

const state = { kind: '', q: '', radius: 0, sort: 'time' };

// ---------- 篩選與排序（搜尋頁和 Feeds 共用） ----------
function applyFilters(reports, { radius, sort }) {
  const me = getMyPosition();
  let list = reports.map(r => ({ ...r, distance: me ? distanceKm(me, r) : null }));
  if (radius && me) list = list.filter(r => r.distance <= radius);

  const by = {
    time: (a, b) => a.expiresAt - b.expiresAt,
    distance: (a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity),
    newest: (a, b) => b.createdAt - a.createdAt,
    confirms: (a, b) => b.confirms - a.confirms || a.expiresAt - b.expiresAt
  };
  return list.sort(by[sort] || by.time);
}

async function runSearch(opts) {
  const reports = await searchReports({ kind: opts.kind, q: opts.q.trim() });
  return applyFilters(reports, opts);
}

function resultCard(r) {
  return `
    <li class="card result">
      <h3><span class="badge ${r.kind}">${KIND_LABEL[r.kind] || r.kind}</span>${escapeHtml(r.title)}</h3>
      ${r.note ? `<p>${escapeHtml(r.note)}</p>` : ''}
      <p class="meta">
        <span class="left">⏱ ${formatLeft(r)}</span>
        ${r.distance != null ? `・📍 ${formatDistance(r.distance)}` : ''}
        ・👍 ${r.confirms}・${timeAgo(r)}
      </p>
      <div class="row">
        <button data-action="show" data-lat="${r.lat}" data-lng="${r.lng}">🗺️ 地圖上看</button>
        <a class="btn" href="${navigateUrl(r)}" target="_blank" rel="noopener">🧭 導航過去</a>
      </div>
    </li>`;
}

// ---------- 搜尋頁 ----------
export function initSearch() {
  const form = document.getElementById('search-form');
  const results = document.getElementById('search-results');
  const summary = document.getElementById('search-summary');
  const tabs = document.querySelectorAll('#kind-tabs .chip');
  let searchTimer;

  async function render() {
    summary.textContent = '搜尋中…';
    try {
      const list = await runSearch(state);
      const needPos = (state.radius || state.sort === 'distance') && !getMyPosition();
      summary.textContent = `找到 ${list.length} 筆` + (needPos ? '（按「使用我的位置」才能依距離篩選）' : '');
      results.innerHTML = list.length
        ? list.slice(0, 100).map(resultCard).join('')
        : '<li class="card">目前沒有符合的回報。到「地圖」點一下就能回報你看到的！</li>';
    } catch (err) {
      console.error(err);
      summary.textContent = '';
      results.innerHTML = '<li class="card">載入失敗，請檢查網路後再試。</li>';
    }
  }

  function syncForm() {
    form.q.value = state.q;
    form.radius.value = String(state.radius);
    form.sort.value = state.sort;
    tabs.forEach(t => t.classList.toggle('active', t.dataset.kind === state.kind));
  }

  tabs.forEach(t => t.addEventListener('click', () => {
    state.kind = t.dataset.kind;
    syncForm();
    render();
  }));

  form.addEventListener('submit', e => { e.preventDefault(); render(); });
  form.q.addEventListener('input', () => {
    state.q = form.q.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(render, 350);
  });
  form.radius.addEventListener('change', () => { state.radius = Number(form.radius.value); render(); });
  form.sort.addEventListener('change', () => { state.sort = form.sort.value; render(); });

  document.getElementById('locate-btn').addEventListener('click', async () => {
    try {
      await requestMyPosition();
      toast('已取得位置（只用在這台裝置，不會上傳）');
      if (!state.radius) { state.radius = 3; state.sort = 'distance'; syncForm(); }
      render();
    } catch (err) {
      toast(err.message);
    }
  });

  document.getElementById('save-feed-btn').addEventListener('click', () => {
    const name = prompt('幫這個 Feed 取個名字', state.q || KIND_LABEL[state.kind] || '我的搜尋');
    if (!name) return;
    const feeds = loadFeeds();
    feeds.push({ name: name.slice(0, 20), icon: '📌', ...state });
    saveFeeds(feeds);
    toast('已存到「Feeds」');
    renderFeeds();
  });

  // 結果卡片上的「地圖上看」
  results.addEventListener('click', e => {
    const btn = e.target.closest('button[data-action="show"]');
    if (!btn) return;
    window.dispatchEvent(new CustomEvent('show-on-map', {
      detail: { lat: Number(btn.dataset.lat), lng: Number(btn.dataset.lng) }
    }));
  });

  render();
  setInterval(() => {
    if (!document.hidden && document.getElementById('tab-search').classList.contains('active')) render();
  }, REFRESH_MS);

  initFeeds(opts => {
    Object.assign(state, opts);
    syncForm();
    window.dispatchEvent(new CustomEvent('open-tab', { detail: 'search' }));
    render();
  });
}

// ---------- Feeds ----------
function loadFeeds() {
  try { return JSON.parse(localStorage.getItem(FEEDS_KEY)) || []; } catch { return []; }
}
function saveFeeds(list) {
  try { localStorage.setItem(FEEDS_KEY, JSON.stringify(list)); } catch { /* 無痕模式 */ }
}

let renderFeeds = () => {};
let alertNames = new Set();

function initFeeds(openFeed) {
  const presetEl = document.getElementById('preset-feeds');
  const mineEl = document.getElementById('my-feeds');

  const feedCard = (f, i, mine) => `
    <li class="card feed" data-index="${i}" data-mine="${mine ? 1 : ''}">
      <div class="feed-main">
        <span class="feed-icon">${escapeHtml(f.icon)}</span>
        <div>
          <h3>${escapeHtml(f.name)}</h3>
          <p class="meta">${[KIND_LABEL[f.kind] || '全部類型', f.q && `「${escapeHtml(f.q)}」`, f.radius ? `${f.radius} 公里內` : '']
            .filter(Boolean).join('・')}</p>
        </div>
        <span class="feed-count" data-count>…</span>
      </div>
      <div class="feed-actions">
        <button class="bell ${alertNames.has(f.name.slice(0, 20)) ? 'on' : ''}" data-action="alert">
          ${alertNames.has(f.name.slice(0, 20)) ? '🔔 提醒中' : '🔕 開啟提醒'}
        </button>
        ${mine ? '<button class="link-btn" data-action="delete">刪除</button>' : ''}
      </div>
    </li>`;

  async function updateCounts(el, feeds) {
    const cards = el.querySelectorAll('.feed');
    await Promise.all([...cards].map(async (card, i) => {
      try {
        const list = await runSearch(feeds[i]);
        const n = feeds[i].radius && !getMyPosition() ? '📍' : list.length;
        card.querySelector('[data-count]').textContent = n;
      } catch {
        card.querySelector('[data-count]').textContent = '—';
      }
    }));
  }

  const note = document.getElementById('alerts-note');
  const reason = alertsUnavailableReason();
  note.textContent = reason
    ? `🔔 ${reason}。`
    : '🔔 開啟提醒後，有符合條件的新回報就會推播通知你（自己的回報不會通知自己）。';

  renderFeeds = () => {
    presetEl.innerHTML = PRESET_FEEDS.map((f, i) => feedCard(f, i, false)).join('');
    const mine = loadFeeds();
    mineEl.innerHTML = mine.length
      ? mine.map((f, i) => feedCard(f, i, true)).join('')
      : '<li class="card meta">在「搜尋」設定好條件後，按「⭐ 存成 Feed」就會出現在這裡。</li>';
    updateCounts(presetEl, PRESET_FEEDS);
    if (mine.length) updateCounts(mineEl, mine);
  };

  const onClick = e => {
    const card = e.target.closest('.feed');
    if (!card) return;
    const mine = Boolean(card.dataset.mine);
    const list = mine ? loadFeeds() : PRESET_FEEDS;
    const feed = list[Number(card.dataset.index)];
    const bell = e.target.closest('[data-action="alert"]');
    if (bell) {
      const name = feed.name.slice(0, 20);
      const on = alertNames.has(name);
      bell.disabled = true;
      bell.textContent = '處理中…';
      (on ? disableAlert(feed) : enableAlert(feed))
        .then(() => {
          on ? alertNames.delete(name) : alertNames.add(name);
          toast(on ? '已關閉提醒' : '已開啟提醒，有新回報會通知你');
        })
        .catch(err => toast(err.message))
        .finally(renderFeeds);
      return;
    }
    if (e.target.closest('[data-action="delete"]')) {
      if (alertNames.has(feed.name.slice(0, 20))) disableAlert(feed).catch(() => {});
      list.splice(Number(card.dataset.index), 1);
      saveFeeds(list);
      renderFeeds();
      return;
    }
    const { kind, q, radius, sort } = feed;
    if ((radius || sort === 'distance') && !getMyPosition()) {
      requestMyPosition().catch(err => toast(err.message)).finally(() => openFeed({ kind, q, radius, sort }));
    } else {
      openFeed({ kind, q, radius, sort });
    }
  };
  presetEl.addEventListener('click', onClick);
  mineEl.addEventListener('click', onClick);

  renderFeeds();
  enabledAlertNames().then(names => { alertNames = names; renderFeeds(); });
  setInterval(() => {
    if (!document.hidden && document.getElementById('tab-feeds').classList.contains('active')) renderFeeds();
  }, REFRESH_MS);
  window.addEventListener('tab-shown', e => { if (e.detail === 'feeds') renderFeeds(); });
}
