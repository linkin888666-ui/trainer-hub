// 後端設定
// SUPABASE_URL 和 SUPABASE_KEY（publishable / anon key）本來就是設計給前端公開使用的，
// 安全性由資料庫的權限規則（supabase/schema.sql）把關，可以放心放在這裡。
// ⚠️ 但「service_role」或「secret」開頭的金鑰絕對不能放進來！
//
// 兩個都留空 = 測試模式：回報只存在自己的瀏覽器。

export const SUPABASE_URL = 'https://kmdvnrsmvdfaljyugywy.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_zU5Axqa8IwtpdRsbac6RTA_uPro2onU';
