// 活動情報：讀取 data/events.json，依時間分類顯示

export function eventStatus(ev, now = new Date()) {
  const start = new Date(ev.start);
  const end = new Date(ev.end);
  if (now < start) return 'upcoming';
  if (now > end) return 'ended';
  return 'ongoing';
}

const STATUS_LABEL = { ongoing: '進行中', upcoming: '即將開始', ended: '已結束' };

function formatTime(iso) {
  return new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit'
  });
}

function escapeHtml(s = '') {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export async function initEvents() {
  const list = document.getElementById('event-list');
  let events = [];
  try {
    const res = await fetch('data/events.json', { cache: 'no-cache' });
    events = (await res.json()).events || [];
  } catch (err) {
    list.innerHTML = '<li class="card">活動資料載入失敗，請稍後再試。</li>';
    return;
  }

  let filter = 'all';
  const render = () => {
    const now = new Date();
    const items = events
      .map(ev => ({ ...ev, status: eventStatus(ev, now) }))
      .filter(ev => ev.status !== 'ended')
      .filter(ev => filter === 'all' || ev.status === filter)
      .sort((a, b) => new Date(a.start) - new Date(b.start));

    if (!items.length) {
      list.innerHTML = '<li class="card">目前沒有符合的活動。</li>';
      return;
    }
    list.innerHTML = items.map(ev => `
      <li class="card">
        <h3><span class="badge ${ev.status}">${STATUS_LABEL[ev.status]}</span>${escapeHtml(ev.title)}</h3>
        <p class="meta">${formatTime(ev.start)} － ${formatTime(ev.end)}</p>
        ${ev.summary ? `<p>${escapeHtml(ev.summary)}</p>` : ''}
        ${ev.source ? `<p class="small"><a href="${encodeURI(ev.source)}" target="_blank" rel="noopener">官方來源</a></p>` : ''}
      </li>`).join('');
  };

  document.querySelectorAll('#tab-events .chip').forEach(chip => {
    chip.addEventListener('click', () => {
      filter = chip.dataset.filter;
      document.querySelectorAll('#tab-events .chip').forEach(c => c.classList.toggle('active', c === chip));
      render();
    });
  });

  render();
}
