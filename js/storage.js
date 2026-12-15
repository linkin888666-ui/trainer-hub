// 回報資料存取層。
// 目前存在瀏覽器 localStorage（只有自己看得到），之後換成 Supabase/Firebase 時只要改這個檔案。

const KEY = 'trainerhub.reports.v1';

function readAll() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
}

function writeAll(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // 無痕模式等情況可能無法寫入，忽略即可
  }
}

/** 取得尚未過期的回報 */
export function listReports(now = Date.now()) {
  const alive = readAll().filter(r => r.expiresAt > now);
  writeAll(alive); // 順便清掉過期資料
  return alive;
}

export function addReport({ kind, title, note, lat, lng, ttlMinutes }) {
  const now = Date.now();
  const report = {
    id: (crypto.randomUUID && crypto.randomUUID()) || String(now),
    kind, title, note, lat, lng,
    createdAt: now,
    expiresAt: now + ttlMinutes * 60 * 1000,
    confirms: 0,
    flags: 0
  };
  writeAll([...readAll(), report]);
  return report;
}

/** 其他玩家確認（+1）或檢舉（不實）。檢舉達 3 次自動隱藏 */
export function voteReport(id, type) {
  const list = readAll().map(r => {
    if (r.id !== id) return r;
    return type === 'confirm' ? { ...r, confirms: r.confirms + 1 } : { ...r, flags: r.flags + 1 };
  }).filter(r => r.flags < 3);
  writeAll(list);
}
