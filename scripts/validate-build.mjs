import { readFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(repo, 'dist');
const read = (rel) => readFile(path.join(dist, rel), 'utf8');
const home = await read('index.html');
const glossary = await read('glossary/index.html');
const notFound = await read('404.html');
const sitemap = await read('sitemap-0.xml');
const manifest = JSON.parse(await read('deployment-manifest.json'));
const clientJsFiles = (await readdir(path.join(dist, 'assets'))).filter((name) => name.endsWith('.js'));
const clientJs = (await Promise.all(clientJsFiles.map((name) => read(`assets/${name}`)))).join('\n');
const executable = `${home}\n${glossary}\n${clientJs}`;
const glossaryJson = JSON.parse(await readFile(path.join(repo, 'src/data/generated/glossary.json'), 'utf8'));
const checks = [
  [/<title>[^<]*｜外國法裁判中譯索引<\/title>/.test(home), '首頁 title'],
  [!/<title>[^<]*司法院[^<]*<\/title>/.test(home), '首頁 title 不含「司法院」'],
  [/<h1[^>]*>外國法裁判中譯索引<\/h1>/.test(home), '首頁 h1 為站名'],
  [home.includes('property="og:site_name" content="外國法裁判中譯索引"'), '首頁 og:site_name'],
  [home.includes('非司法院網站') && home.includes('德國聯邦憲法法院裁判選輯'), '首頁描述寫明出處與非司法院網站'],
  // 以下兩項與 phenom-ops scripts/smoke-pages.mjs 的 judicial-translations 段相同，部署前先在本機攔下。
  [home.includes('data-search-root') && home.includes(`${manifest.counts.cases} 件裁判譯文`), '首頁含檢索根節點與「N 件裁判譯文」（ops smoke）'],
  [glossary.includes('data-glossary-root') && glossary.includes('Abwägung'), '譯語表含檢索根節點與 Abwägung（ops smoke）'],
  [/"@type":"WebSite"/.test(home), '首頁 WebSite JSON-LD'],
  [/"@type":"DefinedTermSet"/.test(glossary), 'glossary DefinedTermSet'],
  [home.includes('https://judicial-translations.phenomcanvas.com/'), '首頁 canonical'],
  [home.includes('application/ld+json'), '首頁 JSON-LD'],
  [home.includes('data-search-root'), '首頁搜尋'],
  [executable.includes('/pdf/'), '同站 PDF 路由'],
  [glossary.includes('https://judicial-translations.phenomcanvas.com/glossary/'), 'glossary canonical'],
  [glossary.includes('工作表'), 'glossary 狀態'],
  [glossary.includes('data-glossary-root'), 'glossary 搜尋'],
  [[...glossary.matchAll(/<a\b[^>]*>/g)].some(([tag])=>tag.includes('aria-label="回外國法裁判中譯索引"')&&/href="\/"/.test(tag)), 'glossary 眉標返回首頁'],
  [executable.includes('Abwägung'), '多譯裁決德文標題'],
  [executable.includes('衡量') && executable.includes('定稿標準譯'), '多譯裁決結果'],
  [notFound.includes('找不到這一頁'), '404'],
  [sitemap.includes('/glossary/'), 'sitemap glossary'],
  [manifest.counts.cases === 768, '案件數'],
  [manifest.counts.glossaryTerms === glossaryJson.術語.length && glossaryJson.術語.length > 0, '術語數與 manifest 一致'],
  [/^[a-f0-9]{64}$/.test(manifest.snapshotManifestSha256), 'snapshot manifest SHA-256'],
];
for (const [ok, label] of checks) if (!ok) throw new Error(`build 驗證失敗：${label}`);

// ---- 詞條單頁與全站 SEO ----
const termsData = JSON.parse(await readFile(path.join(repo, 'src/data/generated/glossary-terms.json'), 'utf8'));
const walk = async (dir) => (await Promise.all((await readdir(dir, { withFileTypes: true })).map(async (e) => {
  const full = path.join(dir, e.name);
  return e.isDirectory() ? walk(full) : [full];
}))).flat();
const allFiles = await walk(dist);
const htmlFiles = allFiles.filter((f) => f.endsWith('.html'));
const fail = (msg) => { throw new Error(`build 驗證失敗：${msg}`); };
if (manifest.counts.glossaryTermPages !== undefined && manifest.counts.glossaryTermPages !== termsData.terms.length) fail(`詞條數 ${termsData.terms.length} 與 manifest ${manifest.counts.glossaryTermPages} 不符`);
const pageTerms = termsData.terms.filter((t) => t.indexable !== false);
const thinTerms = termsData.terms.filter((t) => t.indexable === false);
if (htmlFiles.length < termsData.terms.length + 3) fail(`HTML 檔數 ${htmlFiles.length} 少於預期 ${termsData.terms.length + 3}`);
const ORIGIN = 'https://judicial-translations.phenomcanvas.com';
const { termPath } = await import(pathToFileURL(path.join(repo, 'src/site-seo.js')));
// 詞條網址用德文詞（slug）：slug 必須唯一（不分大小寫）、不與 dist/glossary 下的固定目錄相撞，且頁面與資料裡不得再出現編號網址。
{
  const seenSlug = new Map();
  for (const t of termsData.terms) {
    if (typeof t.slug !== 'string' || !t.slug) fail(`詞條 ${t.id} 沒有 slug`);
    if (t.slug !== t.slug.normalize('NFC')) fail(`slug 不是 NFC：${t.slug}`);
    if (/[%?#/\s]/.test(t.slug)) fail(`slug 含不允許字元：${t.slug}`);
    if (t.slug.toLowerCase() === 'stream' || t.slug.toLowerCase().startsWith('group-')) fail(`slug 與固定目錄或群組錨點相撞：${t.slug}`);
    const k = t.slug.toLowerCase();
    if (seenSlug.has(k)) fail(`slug 不分大小寫撞號：${t.slug} 與 ${seenSlug.get(k)}`);
    seenSlug.set(k, t.slug);
  }
}
const TERM_ID_LEAK = /\/glossary\/t\d{4}\b|\bid="t\d{4}\b|#t\d{4}\b/;
let indexableCount = 0;
for (const f of htmlFiles) {
  const html = await readFile(f, 'utf8');
  const rel = path.relative(dist, f);
  const title = (html.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '';
  if (!title) fail(`${rel} 沒有 title`);
  if (TERM_ID_LEAK.test(html)) fail(`${rel} 含編號網址或編號錨點`);
  if (/Phenom/i.test(title) || /og:(title|site_name)" content="[^"]*Phenom/i.test(html)) fail(`${rel} 的 title 或 og 含「Phenom」`);
}
for (const term of termsData.terms) {
  const rel = `glossary/${term.slug}/index.html`;
  if (!existsSync(path.join(dist, rel))) fail(`缺詞條頁 ${rel}`);
  const thin = term.indexable === false;
  const html = await read(rel);
  const h1 = ((html.match(/<h1[^>]*>([^<]+)<\/h1>/) || [])[1] || '').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  if (h1 !== term.de) fail(`${rel} 缺 h1 或 h1 不是德文代表形`);
  if (!thin && !term.occurrences.some((o) => o.narrative)) fail(`${rel} 沒有敘述句原句`);
  if (html.includes('無單頁')) fail(`${rel} 仍有「無單頁」標示`);
  if (term.occurrences.length && !/<ol[^>]*>(?:<!--[\s\S]*?-->|\s)*<li/.test(html)) fail(`${rel} 沒有原句`);
  if (!html.includes(`<meta property="og:url" content="${ORIGIN}${termPath(term.slug)}">`)) fail(`${rel} og:url`);
  if (!html.includes(`<link rel="canonical" href="${ORIGIN}${termPath(term.slug)}">`)) fail(`${rel} canonical`);
  if (!html.includes('"@type":"DefinedTerm"')) fail(`${rel} 缺 DefinedTerm`);
  const plain = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  for (const o of term.occurrences) {
    if (o.para) {
      if (!plain.includes(o.sentence)) fail(`${rel} 缺整句：${o.sentence.slice(0, 20)}`);
      if (!o.sentenceHit || o.sentenceHit[0] < 0 || o.sentenceHit[1] > o.sentence.length || o.sentenceHit[0] >= o.sentenceHit[1]) fail(`${rel} sentenceHit 範圍超出整句`);
    }
    if (!/^\/pdf\/[\w-]+\.pdf$/.test(o.pdf) || !html.includes(`href="${o.pdf}#page=${o.pdfPage}"`)) fail(`${rel} PDF 連結 ${o.pdf}`);
    if (!o.hit || o.hit[0] < 0 || o.hit[1] > o.snippet.length || o.hit[0] >= o.hit[1]) fail(`${rel} hit 範圍超出原句`);
  }
  const robots = (html.match(/<meta name="robots" content="([^"]*)"/) || [])[1] || '';
  if (thin) {
    if (robots !== 'noindex,follow') fail(`${rel} 應為 noindex,follow，實為 ${robots}`);
  } else {
    indexableCount += 1;
    if (/noindex/.test(robots)) fail(`${rel} 不應 noindex`);
  }
}
// ---- 閱讀流：清單、分段 JSON 與單頁的初始輸出 ----
{
  const { sortTerms, letterOf } = await import(pathToFileURL(path.join(repo, 'src/term-nav.js')));
  const { SSR_NEIGHBORS, streamFile } = await import(pathToFileURL(path.join(repo, 'src/term-stream.js')));
  const sorted = sortTerms(termsData.terms);
  const index = JSON.parse(await read('glossary/stream/index.json'));
  if (index.rows.length !== sorted.length) fail(`stream/index.json 列數 ${index.rows.length} 與詞條數 ${sorted.length} 不符`);
  sorted.forEach((t, i) => { if (index.rows[i][0] !== t.slug || index.rows[i][1] !== t.de) fail(`stream/index.json 第 ${i} 列不是 ${t.slug}`); });
  const letters = [...new Set(sorted.map((t) => letterOf(t.de)))];
  const seenLetters = [];
  for (const t of sorted) { const l = letterOf(t.de); if (seenLetters[seenLetters.length - 1] !== l) seenLetters.push(l); }
  if (seenLetters.length !== letters.length) fail('同一字母的詞條在排序後不相鄰，流的群組會重複');
  let segmentTerms = 0;
  for (const letter of letters) {
    const seg = JSON.parse(await read(streamFile(letter).replace(/^\//, '')));
    const expected = sorted.filter((t) => letterOf(t.de) === letter);
    if (Object.keys(seg.terms).length !== expected.length) fail(`分段 ${letter} 的詞條數 ${Object.keys(seg.terms).length} 與預期 ${expected.length} 不符`);
    for (const t of expected) {
      const got = seg.terms[t.slug];
      if (!got || got.de !== t.de || got.occurrences.length !== t.occurrences.length) fail(`分段 ${letter} 的 ${t.slug} 缺漏或用例筆數不符`);
      for (const o of t.occurrences) if (o.para && seg.paragraphs[o.para] === undefined) fail(`分段 ${letter} 的 ${t.slug} 缺段落 ${o.para}`);
    }
    segmentTerms += expected.length;
  }
  if (segmentTerms !== sorted.length) fail('分段詞條總數與詞條數不符');
  // 單頁：目前詞完整、前後各 SSR_NEIGHBORS 項在 HTML 裡有標題，各字母有群組標題，沒有 JavaScript 時有上下條。
  for (const term of termsData.terms) {
    const rel = `glossary/${term.slug}/index.html`;
    const html = await read(rel);
    const at = sorted.findIndex((t) => t.slug === term.slug);
    for (let i = Math.max(0, at - SSR_NEIGHBORS); i <= Math.min(sorted.length - 1, at + SSR_NEIGHBORS); i++) {
      if (!html.includes(` id="${sorted[i].slug}"`)) fail(`${rel} 缺鄰近項 ${sorted[i].slug}`);
    }
    for (const l of letters) if (!html.includes(`id="group-${l}"`)) fail(`${rel} 缺字母群組標題 ${l}`);
    if ((html.match(/<h1[\s>]/g) || []).length !== 1) fail(`${rel} 的 h1 不是一個`);
    if (!html.includes('id="stream-data"') || !html.includes('name="stream-version"')) fail(`${rel} 缺流的初始資料`);
    if (!html.includes('<noscript><style>[data-stream-group-placeholder]')) fail(`${rel} 缺無 JavaScript 時的版面規則`);
    if (!html.includes('class="phenom-article-pager')) fail(`${rel} 缺上一條、下一條`);
  }
  for (const name of allFiles.filter((f) => /glossary\/stream\/.*\.json$/.test(f))) {
    if (TERM_ID_LEAK.test(await readFile(name, 'utf8'))) fail(`${path.relative(dist, name)} 含編號網址或編號錨點`);
  }
  process.stdout.write(`閱讀流：清單 ${index.rows.length} 列，${letters.length} 個字母分段\n`);
}
const locToFile = (loc) => {
  const url = new URL(loc);
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  return path.join(dist, p);
};
for (const name of ['sitemap.xml', 'sitemap-0.xml']) {
  const xml = await read(name);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  for (const loc of locs) {
    if (!loc.startsWith(ORIGIN)) fail(`${name} 網址不在站內：${loc}`);
    if (!/^[\x21-\x7e]+$/.test(loc)) fail(`${name} 的網址未做百分比編碼：${loc}`);
    if (!existsSync(locToFile(loc))) fail(`${name} 的 ${loc} 在 dist 找不到檔`);
  }
  for (const term of termsData.terms) {
    const inSitemap = locs.includes(`${ORIGIN}${termPath(term.slug)}`);
    if (term.indexable === false && inSitemap) fail(`${name} 含 noindex 頁 ${term.slug}`);
    if (term.indexable !== false && !inSitemap) fail(`${name} 缺可索引頁 ${term.slug}`);
  }
  if (locs.length !== indexableCount + 2) fail(`${name} 網址數 ${locs.length} 與可索引頁加兩個索引頁 ${indexableCount + 2} 不符`);
  if (!/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(xml)) fail(`${name} 缺 lastmod`);
}
if (!(await read('sitemap-index.xml')).includes('/sitemap-0.xml')) fail('sitemap-index 未指向 sitemap-0');
const robotsTxt = await read('robots.txt');
if (!robotsTxt.includes(`${ORIGIN}/sitemap-index.xml`) || !robotsTxt.includes(`${ORIGIN}/sitemap.xml`)) fail('robots.txt 未宣告 sitemap');
const REDIRECT_LIMIT = 2000;
const redirectLines = (await read('_redirects')).split('\n').filter(Boolean);
if (redirectLines.length > REDIRECT_LIMIT) fail(`_redirects ${redirectLines.length} 條，超過 Cloudflare Pages 靜態規則上限 ${REDIRECT_LIMIT}`);
for (const line of redirectLines) {
  const [from, to, code] = line.split(/\s+/);
  if (!from || !to || code !== '301') fail(`_redirects 格式：${line}`);
  if (!/^[\x21-\x7e]+$/.test(from + to)) fail(`_redirects 未做百分比編碼：${line}`);
  const target = to.split('?')[0].endsWith('/') ? `${to.split('?')[0]}index.html` : to.split('?')[0];
  if (!existsSync(path.join(dist, decodeURIComponent(target)))) fail(`_redirects 目標不存在：${line}`);
  if (existsSync(path.join(dist, decodeURIComponent(from).replace(/\/?$/, '/'), 'index.html'))) fail(`_redirects 來源仍有頁面：${line}`);
  if (to.includes('?term=')) fail(`_redirects 不應再轉到譯語表列：${line}`);
}
// 舊編號網址 /glossary/tNNNN/ 的對照表：每個詞條編號都有對照，且目標頁存在。
const termIdMapPath = path.join(repo, 'functions/_term-id-map.generated.json');
if (!existsSync(termIdMapPath)) fail('functions/_term-id-map.generated.json 不存在，編號網址不會轉址');
else {
  const idMap = JSON.parse(await readFile(termIdMapPath, 'utf8'));
  const ids = Object.keys(idMap);
  if (ids.length < 1000) fail(`編號對照表只有 ${ids.length} 筆`);
  for (const [id, to] of Object.entries(idMap)) {
    if (!/^t\d{4}$/.test(id)) fail(`編號對照表的鍵格式：${id}`);
    if (!existsSync(path.join(dist, decodeURIComponent(to), 'index.html'))) fail(`編號 ${id} 的轉址目標不存在：${to}`);
  }
}
// 網址延續：baseline 內每個網址，dist 沒有對應檔就必須有轉址規則。
const baselinePath = path.join(repo, 'engineering/url-baseline.txt');
if (!existsSync(baselinePath)) {
  process.stdout.write('警告：engineering/url-baseline.txt 不存在，略過網址延續檢查（首次發布前正常）\n');
} else {
  const redirectFrom = new Set((await read('_redirects')).split('\n').filter(Boolean).map((l) => decodeURIComponent(l.split(/\s+/)[0]).normalize('NFC')));
  // 以 # 開頭的行是說明，不是網址。
  const baseline = (await readFile(baselinePath, 'utf8')).split('\n').filter((l) => l && !l.startsWith('#'));
  for (const loc of baseline) {
    if (existsSync(locToFile(loc))) continue;
    const p = decodeURIComponent(new URL(loc).pathname).normalize('NFC');
    const alt = p.endsWith('/') ? p.slice(0, -1) : `${p}/`;
    if (!redirectFrom.has(p) && !redirectFrom.has(alt)) fail(`baseline 網址 ${loc} 在 dist 沒有檔，也沒有轉址規則`);
  }
  process.stdout.write(`網址延續檢查：baseline ${baseline.length} 個網址\n`);
}
const llms = await read('llms.txt');
if (!llms.startsWith('# 外國法裁判中譯索引') || !llms.includes('/glossary/<德文詞>/') || !llms.includes('資料版本')) fail('llms.txt 內容');
const og = await readFile(path.join(dist, 'og-default.png'));
if (og.readUInt32BE(16) !== 1200 || og.readUInt32BE(20) !== 630) fail('og-default.png 不是 1200×630');
if (!home.includes('og-default.png') || !home.includes('summary_large_image')) fail('首頁 og:image 或 twitter:card');

const size = (await stat(path.join(dist, 'index.html'))).size + (await stat(path.join(dist, 'glossary/index.html'))).size;
if (size > 6_000_000) throw new Error('兩個搜尋頁 HTML 異常超過 6 MB');
process.stdout.write(`HTML ${htmlFiles.length} 檔，詞條 ${termsData.terms.length}（單頁 ${termsData.terms.length}，可索引 ${indexableCount}，noindex ${thinTerms.length}）\n`);
// 體積：部署上限 100 MB（ops 檢查 artifact content bytes），本站自訂上限 80 MB（十進位）。
let distBytes = 0;
for (const f of await walk(dist)) distBytes += (await stat(f)).size;
const htmlSizes = await Promise.all(htmlFiles.map(async (f) => (await stat(f)).size));
htmlSizes.sort((a, b) => a - b);
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
process.stdout.write(`dist ${distBytes} bytes（${(distBytes / 1048576).toFixed(1)} MiB），HTML 中位數 ${kb(htmlSizes[Math.floor(htmlSizes.length / 2)])}，最大 ${kb(htmlSizes[htmlSizes.length - 1])}\n`);
if (distBytes > 80_000_000) fail(`dist ${distBytes} bytes 超過 80 MB（80,000,000 位元組）上限`);
process.stdout.write(`build 驗證通過：${manifest.webCommit.slice(0, 12)} + ${manifest.dataCommit.slice(0, 12)}\n`);
