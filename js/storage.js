// 回報資料存取層。
// 有設定 Supabase（js/config.js）→ 所有人共享回報
// 沒設定 → 測試模式，只存在自己的瀏覽器

import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const COLUMNS = 'id,kind,title,note,lat,lng,created_at,expires_at,confirms,flags';
const online = Boolean(SUPABASE_URL && SUPABASE_KEY && window.supabase);
const client = online ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

export const isOnline = online;

// ---------- 匿名登入：不需要帳號密碼，但每台裝置有自己的身分，用來限制洗版與重複投票 ----------
let sessionReady = null;
function ensureSession() {
  if (!client) return Promise.resolve();
  if (!sessionReady) {
    sessionReady = (async () => {
      const { data } = await client.auth.getSession();
      if (data.session) return;
      const { error } = await client.auth.signInAnonymously();
      if (error) {
        console.error('匿名登入失敗', error);
        throw new Error('無法建立匿名身分，請確認後台已開啟匿名登入');
      }
    })().catch(err => { sessionReady = null; throw err; });
  }
  return sessionReady;
}

// 統一資料格式（時間都轉成毫秒）
function normalize(r) {
  return {
    ...r,
    createdAt: new Date(r.created_at).getTime(),
    expiresAt: new Date(r.expires_at).getTime()
  };
}

// ---------- 線上模式 ----------
const remote = {
  async list(bounds) {
    let q = client.from('reports').select(COLUMNS)
      .gt('expires_at', new Date().toISOString())
      .lt('flags', 3)
      .order('created_at', { ascending: false })
      .limit(300);
    if (bounds) {
      q = q.gte('lat', bounds.south).lte('lat', bounds.north)
           .gte('lng', bounds.west).lte('lng', bounds.east);
    }
    const { data, error } = await q;
    if (error) throw error;
    return data.map(normalize);
  },

  async search({ kind, q } = {}) {
    let query = client.from('reports').select(COLUMNS)
      .gt('expires_at', new Date().toISOString())
      .lt('flags', 3)
      .order('expires_at', { ascending: true })
      .limit(500);
    if (kind) query = query.eq('kind', kind);
    if (q) query = query.ilike('title', `%${q.replace(/[\\%_]/g, c => '\\' + c)}%`);
    const { data, error } = await query;
    if (error) throw error;
    return data.map(normalize);
  },

  async add({ kind, title, note, lat, lng, ttlMinutes }) {
    await ensureSession();
    const expires_at = new Date(Date.now() + ttlMinutes * 60000).toISOString();
    const { error } = await client.from('reports').insert({ kind, title, note, lat, lng, expires_at });
    if (error) throw friendly(error);
  },

  async vote(id, type) {
    await ensureSession();
    const { error } = await client.from('votes').insert({ report_id: id, type });
    if (error) {
      if (error.code === '23505') throw new Error('你已經投過這則回報了');
      if (error.code === '42501') throw new Error('不能對自己的回報投票');
      throw friendly(error);
    }
  },

  async remove(id) {
    await ensureSession();
    const { error } = await client.from('reports').delete().eq('id', id);
    if (error) throw friendly(error);
  },

  async mine() {
    // 只看回報不需要登入：沒有登入身分時直接回傳空集合，不影響列表顯示
    try {
      await ensureSession();
      const { data, error } = await client.rpc('my_report_ids');
      if (error) return new Set();
      return new Set(data);
    } catch {
      return new Set();
    }
  }
};

function friendly(error) {
  if (/回報太頻繁/.test(error.message)) return new Error('回報太頻繁，請稍後再試');
  return new Error('連線失敗，請稍後再試');
}

// ---------- 測試模式（localStorage） ----------
const KEY = 'trainerhub.reports.v1';
const VOTED = 'trainerhub.voted.v1';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 無痕模式可能無法寫入 */ } };

const local = {
  async search({ kind, q } = {}) {
    const all = await local.list();
    return all.filter(r => (!kind || r.kind === kind) && (!q || r.title.toLowerCase().includes(q.toLowerCase())));
  },
  async list() {
    const alive = read(KEY, []).filter(r => r.expiresAt > Date.now() && r.flags < 3);
    write(KEY, alive);
    return alive;
  },
  async add({ kind, title, note, lat, lng, ttlMinutes }) {
    const now = Date.now();
    const id = (crypto.randomUUID && crypto.randomUUID()) || String(now);
    write(KEY, [...read(KEY, []), {
      id, kind, title, note, lat, lng, createdAt: now,
      expiresAt: now + ttlMinutes * 60000, confirms: 0, flags: 0, mine: true
    }]);
  },
  async vote(id, type) {
    const voted = read(VOTED, []);
    if (voted.includes(id)) throw new Error('你已經投過這則回報了');
    write(VOTED, [...voted, id]);
    write(KEY, read(KEY, []).map(r => r.id !== id ? r
      : type === 'confirm' ? { ...r, confirms: r.confirms + 1 } : { ...r, flags: r.flags + 1 }));
  },
  async remove(id) {
    write(KEY, read(KEY, []).filter(r => r.id !== id));
  },
  async mine() {
    return new Set(read(KEY, []).filter(r => r.mine).map(r => r.id));
  }
};

const backend = online ? remote : local;

// ---------- 提醒訂閱（只有線上模式） ----------
export async function saveAlert(sub) {
  if (!client) throw new Error('測試模式不支援提醒');
  await ensureSession();
  // 同名提醒先刪掉再新增，等於更新
  await client.from('alert_subscriptions').delete().eq('endpoint', sub.endpoint).eq('name', sub.name);
  const { error } = await client.from('alert_subscriptions').insert(sub);
  if (error) {
    if (/最多 10 個/.test(error.message)) throw new Error('提醒最多 10 個');
    throw new Error('開啟提醒失敗，請稍後再試');
  }
}

export async function deleteAlert(endpoint, name) {
  if (!client) return;
  await ensureSession();
  await client.from('alert_subscriptions').delete().eq('endpoint', endpoint).eq('name', name);
}

export async function listAlertNames(endpoint) {
  if (!client || !endpoint) return new Set();
  try {
    await ensureSession();
    const { data } = await client.from('alert_subscriptions').select('name').eq('endpoint', endpoint);
    return new Set((data || []).map(r => r.name));
  } catch {
    return new Set();
  }
}

export const functionsUrl = online ? `${SUPABASE_URL}/functions/v1` : '';

/** 取得未過期的回報；bounds = { north, south, east, west }（線上模式用來只抓地圖範圍內的） */
export const listReports = bounds => backend.list(bounds);
/** 搜尋所有未過期回報：kind = 類型，q = 名稱關鍵字 */
export const searchReports = opts => backend.search(opts);
export const addReport = data => backend.add(data);
/** type: 'confirm'（還在）或 'flag'（不實）。被檢舉 3 次自動隱藏 */
export const voteReport = (id, type) => backend.vote(id, type);
export const removeReport = id => backend.remove(id);
export const myReportIds = () => backend.mine();
