// 推播伺服器（Supabase Edge Function）
// GET  → 回傳推播公鑰，給網頁訂閱用
// POST → 資料庫有新回報時呼叫（需帶內部密碼），找出符合條件的訂閱並發送推播
import webpush from "npm:web-push@3.6.7";
import postgres from "npm:postgres@3.4.5";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 3 });
const SITE = "https://linkin888666-ui.github.io/trainer-hub/";
const KIND_LABEL: Record<string, string> = { spawn: "寶可夢", raid: "團體戰", quest: "田野任務", rocket: "火箭隊" };

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

// 推播金鑰：第一次執行時自動產生，存在不公開的資料表裡
let keys: { publicKey: string; privateKey: string } | null = null;
async function getKeys() {
  if (keys) return keys;
  const read = async () => {
    const rows = await sql`select key, value from private.settings where key in ('vapid_public', 'vapid_private')`;
    const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return m.vapid_public && m.vapid_private ? { publicKey: m.vapid_public, privateKey: m.vapid_private } : null;
  };
  keys = await read();
  if (!keys) {
    const k = webpush.generateVAPIDKeys();
    await sql`insert into private.settings (key, value) values
      ('vapid_public', ${k.publicKey}), ('vapid_private', ${k.privateKey})
      on conflict (key) do nothing`;
    keys = await read();
  }
  webpush.setVapidDetails(SITE, keys!.publicKey, keys!.privateKey);
  return keys!;
}

function minutesLeft(expires: Date) {
  return Math.max(0, Math.round((expires.getTime() - Date.now()) / 60000));
}

async function handleNewReport(reportId: string) {
  const [r] = await sql`select * from public.reports where id = ${reportId}`;
  if (!r) return { sent: 0 };

  // 找出條件符合的訂閱（排除回報者自己、1 分鐘內剛通知過的）
  const subs = await sql`
    select id, endpoint, p256dh, auth, name from public.alert_subscriptions s
    where (s.kind is null or s.kind = ${r.kind})
      and (s.q = '' or position(lower(s.q) in lower(${r.title})) > 0)
      and (s.radius_km = 0 or (s.lat is not null and
           6371 * 2 * asin(sqrt(
             power(sin(radians(${r.lat} - s.lat) / 2), 2) +
             cos(radians(s.lat)) * cos(radians(${r.lat})) * power(sin(radians(${r.lng} - s.lng) / 2), 2)
           )) <= s.radius_km))
      and s.user_id <> ${r.user_id}
      and (s.last_notified_at is null or s.last_notified_at < now() - interval '1 minute')
    limit 1000`;
  if (!subs.length) return { sent: 0 };

  await getKeys();
  const payload = JSON.stringify({
    title: `${KIND_LABEL[r.kind] ?? ""}：${r.title}`,
    body: [r.note, `剩 ${minutesLeft(r.expires_at)} 分鐘`].filter(Boolean).join("・"),
    url: `${SITE}?tab=search&kind=${r.kind}`,
    tag: r.id,
  });

  // 同一台裝置訂了多個符合的 Feed，只通知一次
  const seen = new Set<string>();
  let sent = 0;
  const gone: string[] = [];
  const notified: string[] = [];
  await Promise.all(subs.map(async (s) => {
    notified.push(s.id);
    if (seen.has(s.endpoint)) return;
    seen.add(s.endpoint);
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 600, urgency: "high" });
      sent++;
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) gone.push(s.endpoint); // 使用者已取消通知權限
      else console.error("push failed", code, (err as Error).message);
    }
  }));
  if (notified.length) await sql`update public.alert_subscriptions set last_notified_at = now() where id = any(${notified}::uuid[])`;
  if (gone.length) await sql`delete from public.alert_subscriptions where endpoint = any(${gone}::text[])`;
  return { sent, removed: gone.length };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (req.method === "GET") return json({ publicKey: (await getKeys()).publicKey });

    if (req.method === "POST") {
      const [row] = await sql`select value from private.settings where key = 'hook_secret'`;
      if (!row || req.headers.get("x-hook-secret") !== row.value) return json({ error: "forbidden" }, 403);
      const { report_id } = await req.json();
      return json(await handleNewReport(String(report_id)));
    }
    return json({ error: "method not allowed" }, 405);
  } catch (err) {
    console.error(err);
    return json({ error: "server error" }, 500);
  }
});
