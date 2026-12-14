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

## 原句整句與整段展開（資料倉 084e62d）

| 項目 | 檔案 | 內容 |
|---|---|---|
| 資料接入 | scripts/prepare-build.mjs | 複製 glossary-paragraphs.json；缺檔中止；各原句的 para 不在檔內也中止 |
| 嵌入 | scripts/render-static.mjs | 每頁只帶該詞用到的段落（term-data 內的 paragraphs），不載入整份檔 |
| 顯示 | src/pages/TermPage.jsx | 有 para 的原句顯示 sentence，以 rose 淡底標 sentenceHit；整段由 ui-vue 的 AccordionItem 展開，預設收合，按鈕文字「展開整段」「收起」；段內以 indexOf 找句再換算命中，找不到就不標色；para 為 null 維持 snippet |
| 開發模式 | src/main.jsx | 缺頁內 JSON 時一併動態載入段落檔，僅 DEV |
| 檢查 | scripts/validate-build.mjs | 有 para 的原句，頁面可見文字（去除 script 與標籤）須含整句；sentenceHit 範圍檢查；HTML 檔數與網址延續檢查未動 |

| 驗收 | 結果 |
|---|---|
| npm run build | 通過，1,722 詞條頁 |
| npm test | 11 項全過 |
| vue-browser | 全部 PASS |
| t0036、t0010、t0174 桌機與手機 | console 錯誤 0；點展開後整段出現且段內有標色，再點收起後移除；無橫向溢出 |
| t0036 HTML | 8,783 位元組增為 9,376 位元組 |
| 截圖 | engineering/screenshots-20261214/para-{desktop,mobile}-{open,closed}.png |

共用層 0.7.12 沒有以 reka-ui 為底的 Collapsible；AccordionItem 是原生 button 加 aria-expanded，整段文字收合時不在 HTML 內，只在頁內 term-data JSON。

## 薄詞條改在譯語表展開（資料倉 2f832bd）

indexable=false 的 642 個詞條不再開單頁，用例列在 /glossary/ 該列的開關內。可索引的 1,080 個詞條單頁不變。

| 項目 | 檔案 | 內容 |
|---|---|---|
| 精簡檔 | scripts/prepare-build.mjs | 產 glossary-thin.json：薄詞條編號對應各筆用例的顯示欄位（原句、命中範圍、篇名、譯者、輯、刊本頁、PDF、PDF 頁、是否關鍵詞表）；有 para 者取整句與 sentenceHit，否則取 snippet 與 hit；命中範圍越界即中止 |
| 靜態輸出 | scripts/render-static.mjs | 不產薄詞條頁；_redirects 每個薄詞條兩條 301（有無尾斜線）到 /glossary/?term=編號；已作廢編號指向薄詞條時同樣轉到該列；llms.txt 網址規則同步 |
| 大表 | src/pages/LegalGlossary.jsx、src/pages/_jirs-glossary/TermRow.jsx | 薄詞條列以 AccordionItem 顯示「用例 N 筆」，預設收合；沒有用例者不出現開關、不連頁；可索引詞條仍連單頁；同一詞條有多列時用例只掛第一列 |
| ?term | src/pages/LegalGlossary.jsx | onMounted 與 route.query.term 的監看讀參數；只顯示該詞條各列、清掉搜尋與篩選、該列預設展開並捲到列首；搜尋、篩選操作或「顯示全部詞條」連結會清掉參數；SSR 一律輸出完整列表 |
| 檢查 | scripts/validate-build.mjs | HTML 檔數下限為單頁數；每個詞條頁須有 h1 與敘述句原句；薄詞條不得有頁，且須有兩條指向 /glossary/?term= 的 301；轉址目標比對時去掉查詢字串；llms.txt 須含 ?term 說明 |

| 驗收 | 結果 |
|---|---|
| npm run build | 通過；HTML 1,083 檔（1,080 詞條頁加首頁、/glossary/、404）；_redirects 含 ?term 的規則 1,284 條 |
| npm test | 11 項全過 |
| vue-browser | 全部 PASS |
| glossary-thin.json | 211,434 位元組（gzip 54,888） |
| /glossary/ 的 JS | LegalGlossary chunk 由 748,425 增為 947,905 位元組（gzip 126,234 增為 179,510）；/glossary/ 的 HTML 為 371,746 位元組 |
| /glossary/?term=t1500 | 桌機與手機 console 錯誤 0、無橫向溢出；只有一列，預設展開且有標色；點開關收起、再點展開 |
| /glossary/ 列內開關 | 預設收合；點開出現用例與標色，再點收起 |
| 截圖 | engineering/screenshots-20261214/thin-{term,list}-{desktop,mobile}.png |

用例收合時不在 HTML 內，只在 LegalGlossary chunk；sitemap 不含薄詞條。
