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
- PWA 安裝與離線快取。

## 開發與驗證

本專案使用原生 HTML、CSS 與 JavaScript。執行既有功能測試：

```sh
npm test
```

## Firebase 部署狀態

Firestore 同步程式、安全規則原型與 Firebase 設定已放入專案。雲端資料庫是否已建立、規則是否部署，仍須完成 Firebase CLI 登入後核實；使用 Google 登入並不代表 Firestore 已自動啟用。登入期間遇到環境的 npm 網路存取錯誤，因此尚未能查驗或部署雲端資料庫。

PWA 可安裝並快取網站資源；Service Worker 也已處理收到的推播事件。網站關閉後的定時推播尚未完成，仍需要設定推播訂閱、VAPID 金鑰與 Firebase 發送／排程服務。

`firestore.rules` 是原型規則，用 UID 限制使用者存取自己的資料，並禁止用戶端刪除帳戶資料。正式部署前應先在目標 Firestore 專案驗證資料模型與規則。
