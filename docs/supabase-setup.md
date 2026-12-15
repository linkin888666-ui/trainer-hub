# 後端設定（Supabase）

設定完成後，所有玩家的回報都能互相看到。全程用手機也能完成，大約 10 分鐘。

## 1. 建立 Supabase 專案

1. 到 https://supabase.com → **Start your project** → 用 GitHub 帳號登入
2. **New project**
   - Name：`trainer-hub`
   - Database Password：按 Generate 產生一組，**自己存起來**（之後用不太到，但不要給任何人）
   - Region：選 **Northeast Asia (Tokyo)** 或 **Southeast Asia (Singapore)**，離台灣近比較快
3. 按 **Create new project**，等 1～2 分鐘

## 2. 建立資料表

1. 左邊選單 **SQL Editor** → **New query**
2. 把 `supabase/schema.sql` 整份內容貼上
3. 按 **Run**，看到 `Success` 就完成了

## 3. 開啟匿名登入

玩家不用註冊帳號，但每台裝置會有自己的匿名身分，用來防止洗版和重複投票。

左邊選單 **Authentication** → **Sign In / Providers**（或 Providers）→ 找到 **Allow anonymous sign-ins** → 打開 → **Save**

## 4. 取得連線資訊

左邊選單 **Project Settings**（齒輪）→ **API Keys** / **Data API**，找到這兩個：

- **Project URL**：像 `https://xxxxxxxx.supabase.co`
- **Publishable key**（舊版叫 `anon` `public` key）

把它們填進 `js/config.js`：

```js
export const SUPABASE_URL = 'https://xxxxxxxx.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_xxxxxxxx';
```

> ✅ Publishable / anon key 本來就是公開用的，安全由資料庫權限規則把關。
> ❌ **secret** 或 **service_role** key 絕對不能放進程式碼或給任何人。

## 已經內建的保護

| 規則 | 說明 |
|---|---|
| 匿名身分 | 不用註冊，但每台裝置有獨立身分 |
| 防洗版 | 每人每小時最多 10 則回報 |
| 有效時間 | 最長 1 天，到期自動消失 |
| 投票 | 每人每則只能投一次，不能投自己的 |
| 自動下架 | 被 3 個人檢舉不實就隱藏 |
| 隱私 | 其他人看不到是誰回報的 |
| 防竄改 | 確認數、檢舉數只能由伺服器計算 |

## 免費額度

Supabase 免費方案足夠初期使用（約 500MB 資料庫、每月 5 萬活躍使用者）。
注意：免費專案**連續一週沒人使用會被暫停**，到後台按恢復即可。
