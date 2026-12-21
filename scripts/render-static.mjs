import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dist = path.join(root, 'dist');
const template = await readFile(path.join(dist, 'index.html'), 'utf8');
const day = new Date();
globalThis.__PHENOM_DAILY_SEED__ = day.getFullYear() * 372 + day.getMonth() * 31 + day.getDate();
const { render } = await import(pathToFileURL(path.join(root, '.ssr/entry-server.js')));
const seo = await import(pathToFileURL(path.join(root, 'src/site-seo.js')));
const { createTermNav } = await import(pathToFileURL(path.join(root, 'src/term-nav.js')));
const stream = await import(pathToFileURL(path.join(root, 'src/term-stream.js')));
const { SITE_SEO, ORIGIN, GLOSSARY_SET_ID, GLOSSARY_TITLE, termTitle, termDescription, termPath, mainTranslation } = seo;
const termsData = JSON.parse(await readFile(path.join(root, 'src/data/generated/glossary-terms.json'), 'utf8'));
const snapshotManifest = JSON.parse(await readFile(path.join(root, 'src/data/generated/manifest.json'), 'utf8'));
const paragraphsAll = JSON.parse(await readFile(path.join(root, 'src/data/generated/glossary-paragraphs.json'), 'utf8'));
const termNavFor = createTermNav(termsData.terms);
const streamIndex = stream.buildIndex(termsData.terms);
const streamVersion = snapshotManifest.dataCommit.slice(0, 12);
const lastmod = termsData.generated || snapshotManifest.generatedAt.slice(0, 10);

const escapeHtml = (value) => value
  .replaceAll('&', '&amp;')
  .replaceAll('"', '&quot;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;');
const jsonForHtml = (value) => JSON.stringify(value)
  .replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');

const siteNode = {
  '@type': 'WebSite',
  '@id': `${ORIGIN}/#website`,
  name: SITE_SEO.name,
  alternateName: ['外國法裁判中譯索引'],
  url: SITE_SEO.url,
  description: SITE_SEO.description,
  inLanguage: 'zh-Hant-TW',
};
const setNode = {
  '@type': 'DefinedTermSet',
  '@id': GLOSSARY_SET_ID,
  name: GLOSSARY_TITLE,
  url: `${ORIGIN}/glossary/`,
  inLanguage: ['zh-Hant-TW', 'de'],
  isPartOf: { '@id': `${ORIGIN}/#website` },
};

// 首頁摘要帶裁判件數（取自 snapshot manifest）；phenom-ops 的 smoke 以「N 件裁判譯文」核對首頁。
const homeDescription = `收錄司法院出版之外國法裁判中譯，共 ${snapshotManifest.counts.cases} 件裁判譯文，包括德國聯邦憲法法院裁判選輯等，可依案件、譯者與德中法學譯語檢索。本站非司法院網站。`;
const pages = [
  {
    route: '/',
    file: 'index.html',
    status: 200,
    title: `德國聯邦憲法法院等裁判中譯與德中法學譯語｜${SITE_SEO.name}`,
    description: homeDescription,
    graph: [siteNode, { '@type': 'CollectionPage', name: SITE_SEO.name, url: `${ORIGIN}/`, description: homeDescription, inLanguage: 'zh-Hant-TW', isPartOf: { '@id': `${ORIGIN}/#website` } }],
  },
  {
    route: '/glossary/',
    file: 'glossary/index.html',
    status: 200,
    title: `${GLOSSARY_TITLE}｜${SITE_SEO.name}`,
    description: `德國聯邦憲法法院裁判選輯第 6–18 輯的 ${termsData.terms.length.toLocaleString('en-US')} 個德文詞，附各詞的中譯與譯文中的原句，可點回 PDF 原頁。`,
    graph: [siteNode, { ...setNode, description: '德國聯邦憲法法院裁判選輯第 6–18 輯附錄之德中法學關鍵詞，每個詞各有單頁，列出譯文中的原句；內容單薄的詞不列入搜尋索引。' }],
  },
  {
    route: '/404.html',
    file: '404.html',
    status: 404,
    title: `找不到這一頁｜${SITE_SEO.name}`,
    description: '找不到指定的裁判譯文或譯語頁。',
    robots: 'noindex,nofollow',
    graph: [],
  },
];

const isThin = (term) => term.indexable === false;
const pageTerms = termsData.terms.filter((term) => !isThin(term));
const thinTerms = termsData.terms.filter(isThin);
for (const term of termsData.terms) {
  const url = `${ORIGIN}${termPath(term.slug)}`;
  const description = termDescription(term);
  const alt = [...new Set([...term.translations.map((t) => t.zh), ...seo.variantForms(term)])];
  pages.push({
    route: termPath(term.slug),
    // 檔名用 slug 的 NFC 原字元；請求端的百分比編碼由主機解碼後對檔。
    file: `glossary/${term.slug}/index.html`,
    status: 200,
    title: termTitle(term),
    description,
    term: (({ prev, next }) => ({ id: term.slug, term: stream.termWithParagraphs(term, paragraphsAll), prev, next }))(termNavFor(term)),
    indexable: !isThin(term),
    robots: isThin(term) ? 'noindex,follow' : undefined,
    graph: [
      siteNode,
      {
        '@type': 'DefinedTerm',
        '@id': `${url}#term`,
        name: term.de,
        alternateName: alt,
        description,
        url,
        inLanguage: 'de',
        inDefinedTermSet: { '@type': 'DefinedTermSet', '@id': GLOSSARY_SET_ID, name: GLOSSARY_TITLE, url: `${ORIGIN}/glossary/` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: SITE_SEO.name, item: `${ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: GLOSSARY_TITLE, item: `${ORIGIN}/glossary/` },
          { '@type': 'ListItem', position: 3, name: term.de, item: url },
        ],
      },
    ],
  });
}

for (const page of pages) {
  const canonical = `${ORIGIN}${page.route}`;
  const robots = page.robots || 'index,follow,max-image-preview:large,max-snippet:-1';
  const head = [
    `<title>${escapeHtml(page.title)}</title>`,
    `<meta name="description" content="${escapeHtml(page.description)}">`,
    `<meta name="robots" content="${robots}">`,
    `<link rel="canonical" href="${canonical}">`,
    '<meta property="og:locale" content="zh_TW">',
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${escapeHtml(SITE_SEO.name)}">`,
    `<meta property="og:title" content="${escapeHtml(page.title)}">`,
    `<meta property="og:description" content="${escapeHtml(page.description)}">`,
    `<meta property="og:url" content="${canonical}">`,
    `<meta property="og:image" content="${SITE_SEO.defaultImage}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:image" content="${SITE_SEO.defaultImage}">`,
    page.term ? `<meta name="stream-version" content="${streamVersion}">` : '',
    page.term ? `<link rel="preload" as="fetch" crossorigin="anonymous" href="${stream.INDEX_FILE}?v=${streamVersion}">` : '',
    // 沒有 JavaScript 時不留各字母佔位的空白與估算高度。
    page.term ? '<noscript><style>[data-stream-group-placeholder]{display:none}[data-stream-item]{min-height:0!important}</style></noscript>' : '',
    page.graph.length ? `<script type="application/ld+json">${jsonForHtml({ '@context': 'https://schema.org', '@graph': page.graph })}</script>` : '',
  ].filter(Boolean).join('\n    ');
  const termScript = page.term ? `<script type="application/json" id="stream-data">${jsonForHtml(page.term)}</script>` : '';
  const body = await render(page.route, { streamData: page.term ? { ...page.term, index: streamIndex } : null });
  const html = template
    .replace(/<title>[\s\S]*?<\/title>/, () => head)
    .replace('</head>', () => `<script>globalThis.__PHENOM_DAILY_SEED__=${globalThis.__PHENOM_DAILY_SEED__}</script></head>`)
    .replace('<div id="root"></div>', () => `<div id="root">${body}</div>${termScript}`);
  const output = path.join(dist, page.file);
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, html);
}

// 閱讀流的清單與分段：一個字母一檔，詞條單頁水合後按需取用。
const streamOut = path.join(dist, 'glossary/stream');
await mkdir(streamOut, { recursive: true });
const streamStats = [];
const writeStream = async (name, value) => {
  const body = JSON.stringify(value);
  await writeFile(path.join(streamOut, name), body);
  streamStats.push({ name, bytes: Buffer.byteLength(body), gzip: gzipSync(body).length });
};
await writeStream('index.json', { version: streamVersion, rows: streamIndex });
for (const [letter, segment] of stream.buildSegments(termsData.terms, paragraphsAll)) await writeStream(path.basename(stream.streamFile(letter)), segment);
for (const s of streamStats) console.log(`stream/${s.name.padEnd(11)} ${String(s.bytes).padStart(8)} B  gzip ${String(s.gzip).padStart(7)} B`);

// sitemap：只收可索引的頁。
const urls = pages
  .filter((p) => p.status === 200 && p.indexable !== false)
  .map((p) => `<url><loc>${ORIGIN}${p.route}</loc><lastmod>${lastmod}</lastmod></url>`);
const urlset = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>\n`;
await writeFile(path.join(dist, 'sitemap-0.xml'), urlset);
await writeFile(path.join(dist, 'sitemap.xml'), urlset);
await writeFile(path.join(dist, 'sitemap-index.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${ORIGIN}/sitemap-0.xml</loc><lastmod>${lastmod}</lastmod></sitemap></sitemapindex>\n`);

// 德文詞拼法修正後的舊 slug：由資料倉記錄的 slugHistory 產生 301（帶斜線與不帶斜線各一條）。
// 編號網址 /glossary/tNNNN/ 於 2026-12-14 隨 sitemap 提交，2026-12-15 改為德文詞網址；Search Console 已抓到
// 約 480 個舊編號網址回 404。條數會超過 _redirects 上限，改輸出編號對照表，由 functions/_middleware.js 轉址。
const REDIRECT_LIMIT = 2000; // Cloudflare Pages _redirects 靜態規則上限
const redirects = [];
for (const term of termsData.terms) {
  for (const old of term.slugHistory ?? []) {
    const from = `/glossary/${encodeURIComponent(old)}`;
    const to = termPath(term.slug);
    redirects.push(`${from} ${to} 301`, `${from}/ ${to} 301`);
  }
}
if (redirects.length > REDIRECT_LIMIT) {
  throw new Error(`_redirects 共 ${redirects.length} 條，超過 Cloudflare Pages 靜態規則上限 ${REDIRECT_LIMIT}`);
}
const termIdMap = Object.fromEntries(termsData.terms.map((term) => [term.id, termPath(term.slug)]));
await writeFile(path.join(repo, 'functions/_term-id-map.generated.json'), `${JSON.stringify(termIdMap)}\n`);
await writeFile(path.join(dist, '_redirects'), `${redirects.join('\n')}${redirects.length ? '\n' : ''}`);

// llms.txt（llmstxt.org 格式）。
const llms = `# ${SITE_SEO.name}

> ${SITE_SEO.description}

網址規則：每個德文詞各有一頁，網址為 ${ORIGIN}/glossary/<德文詞>/（變音字母以百分比編碼表示），例如 ${ORIGIN}${termPath(pageTerms[0].slug)}。頁面列出該詞的中譯，以及譯文中實際用到這個詞的原句與 PDF 頁碼。其中 ${pageTerms.length.toLocaleString('en-US')} 個詞的頁面列入 sitemap 供搜尋引擎收錄；另 ${thinTerms.length.toLocaleString('en-US')} 個詞只在篇首關鍵詞表出現或用例過少，頁面可開啟，但標為 noindex，不在 sitemap。譯語表 ${ORIGIN}/glossary/ 另可依德文或中文檢索全部詞條。

## 主要頁面

- [首頁：案件、卷冊與譯者檢索](${ORIGIN}/)
- [${GLOSSARY_TITLE}](${ORIGIN}/glossary/): 德國聯邦憲法法院裁判選輯第 6–18 輯的德中法學關鍵詞，共 ${termsData.terms.length.toLocaleString('en-US')} 個詞

## 其他

- [sitemap](${ORIGIN}/sitemap.xml)

## 資料版本

- 詞條資料產生日期：${lastmod}
- 資料版本：${snapshotManifest.dataCommit}
`;
await writeFile(path.join(dist, 'llms.txt'), llms);

console.log(`static render complete: ${pages.length} routes (${termsData.terms.length} term pages, ${pageTerms.length} indexable, ${thinTerms.length} noindex)`);
