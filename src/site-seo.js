// 全站 SEO 身分集中在這一處：title 後綴、h1、og:site_name、JSON-LD 都從這裡取。
export const ORIGIN = 'https://judicial-translations.phenomcanvas.com';

export const SITE_SEO = {
  name: '外國法裁判中譯索引',
  url: `${ORIGIN}/`,
  description:
    '收錄司法院出版之外國法裁判中譯，包括德國聯邦憲法法院裁判選輯等，可依案件、譯者與德中法學譯語檢索。本站非司法院網站。',
  logo: `${ORIGIN}/phenom-ring.svg`,
  defaultImage: `${ORIGIN}/og-default.png`,
};

export const GLOSSARY_SET_ID = `${ORIGIN}/glossary/#set`;
export const GLOSSARY_TITLE = '德中法學關鍵詞索引';

export const mainTranslation = (term) =>
  (term.translations.find((t) => t.standard) || term.translations[0] || { zh: '' }).zh;

export const termTitle = (term) => `${term.de}｜${mainTranslation(term)}｜${SITE_SEO.name}`;

const MAX_DESC = 160;

// 篇名「案名」判決 轉成〈案名〉判決；沒有書名號包住案名時整個篇名加〈〉。
const workTitle = (title) => {
  const m = /^「([^」]+)」(.*)$/.exec(title.trim());
  return m ? `〈${m[1]}〉${m[2]}` : `〈${title.trim()}〉`;
};

// 由資料組句：全部中譯（標準譯標明）、第一筆敘述句所在篇名、譯者、輯次與涵蓋篇數。
export function termDescription(term) {
  const quoted = (t) => `「${t.zh}」${t.standard ? '（標準譯）' : ''}`;
  const first = term.occurrences.find((o) => o.narrative) || term.occurrences[0] || null;
  let source = '';
  if (first) {
    const works = new Set(term.occurrences.map((o) => o.pfid || o.title));
    const meta = [];
    const tr = (first.translator || []).filter(Boolean);
    if (tr.length) meta.push(`${tr.join('、')}譯`);
    if (first.volume) meta.push(`第 ${first.volume} 輯`);
    source = `，見於${workTitle(first.title)}${meta.length ? `（${meta.join('，')}）` : ''}${works.size > 1 ? `等 ${works.size} 篇` : ''}`;
  }
  const head = `${term.de} 譯為`;
  const items = term.translations.map(quoted);
  let out = `${head}${items.join('、')}${source}。`;
  while (out.length > MAX_DESC && items.length > 1) {
    items.pop();
    out = `${head}${items.join('、')}等${source}。`;
  }
  return out;
}

// 異寫：去掉與代表形只差空白或大小寫的寫法，以及不含字母的殘片。
export function variantForms(term) {
  const key = (f) => f.toLowerCase().replace(/\s+/g, '');
  const seen = new Set([key(term.de)]);
  const out = [];
  for (const f of term.forms || []) {
    if (!/\p{L}/u.test(f) || seen.has(key(f))) continue;
    seen.add(key(f));
    out.push(f);
  }
  return out;
}

// 詞條網址路徑，slug 百分比編碼（canonical、sitemap、JSON-LD 都用這一份）。
export const termPath = (slug) => `/glossary/${encodeURIComponent(slug)}/`;
