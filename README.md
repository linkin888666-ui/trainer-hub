# 訓練家情報站 TrainerHub

由玩家社群共同維護的開源中文情報工具：活動整理、玩家回報地圖、約團（規劃中）。

> 本專案為非官方粉絲作品，與 Niantic、The Pokémon Company、任天堂無任何關聯。
> 只使用**玩家自行回報**與**公開資訊**，不讀取遊戲伺服器資料，也不支援任何定位偽造工具。詳見 [合規原則](docs/compliance.md)。

## 目前功能（v0.4）

- 🔍 **搜尋**：依類型（寶可夢／團體戰／田野任務／火箭隊）、名稱、距離範圍搜尋，可依剩餘時間、距離、最新、確認數排序，一鍵 Google 地圖導航
- ⭐ **Feeds**：推薦的常用搜尋＋自己存的搜尋，數量每分鐘自動更新
- 🔔 **提醒**：Feed 開啟提醒後，符合條件的新回報會推播通知（iPhone 需先加入主畫面）
- 📅 **活動情報**：讀取 `data/events.json`，依「進行中／即將開始」分類顯示
- 🗺️ **回報地圖**：點地圖回報稀有寶可夢、團體戰、田野任務，設定有效時間、自動過期
- 👍 **防假回報**：「還在！」確認、「不實回報」檢舉達 3 次自動隱藏，每人每則只能投一次
- ☁️ **共享回報**：接上 Supabase 後所有玩家互相看得到（設定方式見 [docs/supabase-setup.md](docs/supabase-setup.md)）
- 📱 **PWA**：可加到手機主畫面、離線開啟

> `js/config.js` 沒填 Supabase 資訊時是**測試模式**，回報只存在自己的瀏覽器。

## 本機執行

不需要安裝任何套件，只要一個靜態伺服器：

```bash
# 擇一
python3 -m http.server 8000
npx serve .
```

然後打開 http://localhost:8000

## 專案結構

```
├── index.html            主頁面
├── css/style.css         樣式（支援深色模式）
├── js/
│   ├── app.js            分頁切換、註冊 Service Worker
│   ├── search.js         搜尋與 Feeds
│   ├── common.js         共用工具（距離、時間格式、定位）
│   ├── events.js         活動情報
│   ├── map.js            回報地圖（Leaflet + OpenStreetMap）
│   ├── storage.js        回報資料存取（Supabase／測試模式）
│   └── config.js         後端連線設定
├── supabase/schema.sql   資料庫結構與權限規則
├── supabase/functions/   推播伺服器（Edge Function）
├── data/events.json      活動資料（歡迎 PR 補充）
├── sw.js                 離線快取
├── docs/                 規劃與合規文件
└── .github/              Issue 範本、自動部署
```

## 如何貢獻

最簡單的貢獻方式：**更新活動資料**。編輯 `data/events.json`、附上官方來源連結，發一個 Pull Request 就好。

其他方式請看 [CONTRIBUTING.md](CONTRIBUTING.md)，開發進度在 [docs/roadmap.md](docs/roadmap.md)。

## 授權

[MIT License](LICENSE)
