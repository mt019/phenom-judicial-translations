# 詞條單頁與 SEO 施工紀錄（2026-12-14）

| 項目 | 檔案 | 內容 |
|---|---|---|
| 資料接入 | scripts/prepare-build.mjs | 複製 glossary-terms.json；snapshot 缺檔時改用 GLOSSARY_TERMS_FIXTURE，兩者皆無則中止；另產 glossary-index.json（德文寫法到編號） |
| 詞條頁 | src/pages/TermPage.jsx、src/router.js | 路由 /glossary/:id(t\d+)；資料來自 SSR 注入與頁內 term-data JSON，不進共用 bundle |
| 水合 | src/entry-server.jsx、src/main.jsx | termData 以 provide 傳入；開發模式缺頁內 JSON 時才動態載入全檔 |
| 站身分 | src/site-seo.js | SITE_SEO、詞條 title 與 description、異寫去重 |
| 靜態輸出 | scripts/render-static.mjs | 詞條頁、sitemap.xml、sitemap-0.xml、sitemap-index.xml、_redirects、llms.txt、JSON-LD |
| 檢查 | scripts/validate-build.mjs | HTML 檔數、h1、原句、PDF 連結、hit 範圍、sitemap 對應檔、_redirects 目標、title 無 Phenom、og 尺寸 |
| og 圖 | engineering/og/og-default.svg、public/og-default.png | 1200×630，待站主過目 |

## 資料面的三點

| 事實 | 處理 |
|---|---|
| 1,735 詞中 37 詞沒有原句，全為 indexable=false | 仍產頁並 noindex；驗證只要求可索引頁至少一筆原句 |
| 部分 snippet 從句中截起，description 因此以半截字開頭 | 維持資料原樣，待資料倉決定是否補全句 |
| forms 內有只差空白的重複與「—」殘片 | 頁面與 JSON-LD 異寫去重並濾掉無字母者 |

## 與 snapshot 同步的驗證改動

validate-build 原先寫死案件數 768 與術語數 1864；新 snapshot 為 1,843，改為與 manifest 比對。

## 上線前四項修補（資料倉 4bcaedd）

| 項目 | 檔案 | 結果 |
|---|---|---|
| 首頁 title | scripts/render-static.mjs、scripts/validate-build.mjs | 「德國聯邦憲法法院等裁判中譯與德中法學譯語｜外國法裁判中譯索引」；驗證加首頁 title 不含「司法院」 |
| 詞條 description | src/site-seo.js、tests/site-seo.test.mjs | 由資料組句，上限 160 字，超過時截中譯清單；測試 11 項全過 |
| 網址延續 | scripts/write-url-baseline.mjs、engineering/url-baseline.txt、scripts/validate-build.mjs、package.json（baseline:urls） | baseline 1,315 行（可索引 1,313 加首頁與 /glossary/）；缺檔且無轉址則建置失敗；檔案不存在時警告略過 |
| 瀏覽器 | tests/vue-browser.mjs、playwright | 三頁 console 錯誤 0；t0036 標色為「一般行為自由」「一般之行動自由」，t0500 為「Erziehungsrecht der Eltern」；vue-browser 在 /glossary?keep=regression&tab=about 報兩筆 Hydration mismatch，起因未判明 |
