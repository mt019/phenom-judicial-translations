// 詞條閱讀流的資料層：清單、分段 JSON 與水合時共用的取段函式。
// 建置（scripts/render-static.mjs）與開發模式（src/main.jsx）走同一支，排序與字母分組沿用 term-nav.js。
import { letterOf, sortTerms } from './term-nav.js';

// 詞條的前端識別是 slug；網址與 href 一律百分比編碼（slug 只含字母、數字、-、_ 與組合記號）。
export const termHref = (slug) => `/glossary/${encodeURIComponent(slug)}/`;
// 從網址路徑取回 slug；非詞條路徑或編碼損壞回傳 null。
export function slugFromPath(pathname) {
  const m = /^\/glossary\/([^/]+)\/?$/.exec(pathname);
  if (!m) return null;
  try { return decodeURIComponent(m[1]).normalize('NFC'); } catch { return null; }
}

export const STREAM_DIR = '/glossary/stream/';
export const streamFile = (letter) => `${STREAM_DIR}${letter === '#' ? '_' : letter}.json`;
export const INDEX_FILE = `${STREAM_DIR}index.json`;

const OCC_KEYS = ['title', 'translator', 'volume', 'printedPage', 'pdfPage', 'pfid', 'pdf', 'snippet', 'hit', 'keywords', 'outline', 'narrative', 'para', 'sentence', 'sentenceHit'];

// 流渲染需要的欄位；null 與未用到的欄位不進 JSON。
export function slimTerm(term) {
  const occurrences = term.occurrences.map((o) => {
    const out = {};
    for (const k of OCC_KEYS) if (o[k] !== null && o[k] !== undefined) out[k] = o[k];
    return out;
  });
  const out = {
    id: term.slug,
    de: term.de,
    forms: term.forms,
    translations: term.translations,
    type: term.type,
    domains: term.domains,
    indexable: term.indexable !== false,
    occurrences,
  };
  if (term.occurrencesTotal != null) out.occurrencesTotal = term.occurrencesTotal;
  if (term.related) {
    out.related = Object.fromEntries(Object.entries(term.related).map(([k, list]) => [k, list.map((r) => ({ id: r.slug, de: r.de, zh: r.zh, page: r.page }))]));
  }
  return out;
}

const firstZh = (t) => t.translations[0]?.zh ?? '';

// 清單列：[slug, 德文, 首個中譯, 用例筆數]，依德文字母序。每個詞條各有單頁。
export function buildIndex(terms) {
  return sortTerms(terms).map((t) => [t.slug, t.de, firstZh(t), t.occurrencesTotal ?? t.occurrences.length]);
}

// 每個字母一段：{ letter, terms: {id: slimTerm}, paragraphs: {段落編號: 全文} }。段落在段內只存一份。
export function buildSegments(terms, paragraphsAll) {
  const segments = new Map();
  for (const term of sortTerms(terms)) {
    const letter = letterOf(term.de);
    if (!segments.has(letter)) segments.set(letter, { letter, terms: {}, paragraphs: {} });
    const seg = segments.get(letter);
    seg.terms[term.slug] = slimTerm(term);
    for (const o of term.occurrences) if (o.para && paragraphsAll[o.para]) seg.paragraphs[o.para] = paragraphsAll[o.para].text;
  }
  return segments;
}

// 段內的詞條各自帶上自己用到的段落：{ text }。
export function expandSegment(seg) {
  const out = {};
  for (const [id, term] of Object.entries(seg.terms)) {
    const paragraphs = {};
    for (const o of term.occurrences) if (o.para && seg.paragraphs[o.para] !== undefined) paragraphs[o.para] = { text: seg.paragraphs[o.para] };
    out[id] = { ...term, paragraphs };
  }
  return out;
}

export function termWithParagraphs(term, paragraphsAll) {
  const paragraphs = {};
  for (const o of term.occurrences) if (o.para && paragraphsAll[o.para]) paragraphs[o.para] = { text: paragraphsAll[o.para].text };
  return { ...slimTerm(term), paragraphs };
}

// 單項佔位高度（px）：依 2026-12 在寬 1440 與 390 的實測，完整版約為 600 加每筆用例 125（窄螢幕較高），筆數封頂 12。
const estimateOf = (n) => 650 + 140 * Math.min(n, 12);
// 單頁網址上下各這麼多項，在伺服器端輸出精簡版。
export const SSR_NEIGHBORS = 3;

// 把清單列轉成 ReadingStream 的 items。目前詞與前後各 SSR_NEIGHBORS 項自成一段（key 為 item:<slug>），
// 讓伺服器端與水合時的第一次渲染只涉及這幾項；其餘按字母分段。
export function buildItems(rows, initialId) {
  const at = rows.findIndex((r) => r[0] === initialId);
  return rows.map(([id, de, zh, n], i) => {
    const letter = letterOf(de);
    const near = at >= 0 && Math.abs(i - at) <= SSR_NEIGHBORS;
    return {
      id,
      label: de,
      zh,
      n,
      group: letter,
      segment: near ? `item:${id}` : letter,
      href: termHref(id),
      level: 3,
      estimate: estimateOf(n),
    };
  });
}

// 左欄詞表在伺服器端與水合第一次渲染時的清單：只留目前詞所在字母，且只取目前詞前後各 radius 項。
// 每個字母標題帶一個箭頭圖示約 560 位元組，24 個字母合計約 13 KB，乘上 1,722 頁超過部署上限，
// 所以其餘字母在掛載後才與完整清單一起出現。
export const NAV_WINDOW = 10;
export function windowTreeItems(treeItems, activeId, groupOf, radius = NAV_WINDOW) {
  const at = treeItems.findIndex((it) => it.id === activeId);
  if (at < 0) return treeItems;
  const group = groupOf(treeItems[at]);
  const same = treeItems.filter((it) => groupOf(it) === group);
  const pos = same.findIndex((it) => it.id === activeId);
  return same.slice(Math.max(0, pos - radius), pos + radius + 1);
}

// loadSegment：fetchLetter(letter) 回傳該字母的段內容（JSON 原樣）。同一字母只取一次。
export function createSegmentLoader(rows, fetchLetter) {
  const letterOfId = new Map(rows.map(([id, de]) => [id, letterOf(de)]));
  const cache = new Map();
  const letterData = (letter) => {
    if (!cache.has(letter)) {
      const p = fetchLetter(letter).then(expandSegment);
      p.catch(() => cache.delete(letter));
      cache.set(letter, p);
    }
    return cache.get(letter);
  };
  return async (key) => {
    if (key.startsWith('item:')) {
      const id = key.slice(5);
      const all = await letterData(letterOfId.get(id));
      return { [id]: all[id] };
    }
    return letterData(key);
  };
}

export const letterLabel = (letter) => (letter === '#' ? '其他' : letter);
