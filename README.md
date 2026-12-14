# 喻見

用你熟悉的世界，遇見新知識。

- 網站：[喻見類比 RPG](https://steven20070308-art.github.io/daily-check/)
- 操作手冊：[喻見類比 RPG 系統使用說明](喻見類比RPG系統使用說明_v2.docx)

## 功能

- 用熟悉情境建立知識類比，並檢查對應關係、限制與易混淆點。
- AI 推薦熟悉情境、批改自我檢查答案；AI 回饋是學習輔助，仍應核對知識內容。
- 已驗證類比卡支援間隔複習，依「記得／模糊／忘了」調整下次複習時間。
- 練習紀錄、技能 XP、成就、學習熱力圖與每週回顧。
- Google 使用者的資料透過 Firestore adapter 同步；示範模式與 Google 帳號各自使用獨立資料空間。
- Firestore 以每筆技能、任務、類比卡與練習紀錄分開保存，避免整份帳號資料超過單文件大小上限。偵測到本機與雲端資料衝突時會先備份並要求選擇；同一帳號同一時間只允許一個資料寫入程序完成版本提交。
- PWA 安裝與離線快取。

## 開發與驗證

本專案使用原生 HTML、CSS 與 JavaScript。執行既有功能測試：

```sh
npm test
```

需要重建 PWA 圖示時執行：

```sh
npm run generate:icons
```

大量資料的前端 render 效能檢查：

```sh
npm run perf-check
```

腳本使用 1,000 張類比卡、2,000 筆練習紀錄和 100 個任務，列出類比卡庫、紀錄、技能、成就、Boss 與任務頁的 5 次初次／重複 render 中位數，以及最慢的五個計算區段。若環境有安裝 Playwright，會以 Chromium 量測；否則會使用 Node 測量 render 字串，不能當成瀏覽器 DOM 更新時間。此 checkout 沒有 Playwright；最近一次 Node 測量中分頁後初次 render：類比卡庫 244 ms、紀錄 335 ms、技能 190 ms、成就 134 ms、Boss 145 ms、任務 122 ms；同 revision 重複 render 約 0.4–1.1 ms。最慢區段為類比卡頁 599 ms、統計計算 446 ms、紀錄頁 330 ms、週回顧 314 ms、成就目錄 101 ms。歷史 Chromium 基準（類比卡庫 1,521 ms、紀錄 1,061 ms、技能 1,062 ms、成就 789 ms、Boss 820 ms）與 Node 測量環境不同，僅供參考，不能視為同條件前後對照。

## Firebase 部署狀態

Firestore 同步程式、安全規則原型與 Firebase 設定已放入專案。雲端資料庫是否已建立、規則是否部署，仍須完成 Firebase CLI 登入後核實；使用 Google 登入並不代表 Firestore 已自動啟用。登入期間遇到環境的 npm 網路存取錯誤，因此尚未能查驗或部署雲端資料庫。

PWA 可安裝並快取網站資源；Service Worker 也已處理收到的推播事件。網站關閉後的定時推播尚未完成，仍需要設定推播訂閱、VAPID 金鑰與 Firebase 發送／排程服務。

`firestore.rules` 是尚待目標專案驗證與部署的規則，用 UID 限制使用者存取自己的資料，並禁止用戶端刪除帳戶資料。規則支援分文件結構、短期寫入鎖與舊版單文件格式遷移。Firestore CLI 尚未完成重新登入，因此不能確認線上專案已套用這版資料模型或安全規則。

## Firestore rules testing

Changes to `firestore.rules` or the Firestore profile data structure must be checked locally with `npm run test:rules` (Java and the Firebase Emulator Suite are required). `npm test` does not include Firestore rules tests; `npm run test:ci` runs both suites.
