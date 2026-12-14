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

const TAIL_PUNCT = /[。．.！!？?；;，,、：:\s…]+$/;

// 取第一筆敘述句原句，截約 120 字；句末標點只留一個。
export function termDescription(term) {
  const first = term.occurrences.find((o) => o.narrative) || null;
  if (!first) {
    const zh = term.translations.map((t) => t.zh).join('、');
    return `德文 ${term.de} 在司法院外國法裁判中譯中的譯法：${zh}。`;
  }
  let text = first.snippet.replace(/\s+/g, ' ').trim();
  // 原句常從句中截起：以命中處前後的子句邊界收窄，窄到不足 30 字就用整段。
  const [hs, he] = first.hit || [0, 0];
  const before = text.slice(0, hs).search(/[^。；，]*$/);
  const afterRel = text.slice(he).search(/。/);
  const from = hs > 0 ? before : 0;
  const to = afterRel >= 0 ? he + afterRel + 1 : text.length;
  if (to - from >= 30) text = text.slice(from, to);
  if (text.length <= 120) return `${text.replace(TAIL_PUNCT, '')}。`;
  return `${text.slice(0, 120).replace(TAIL_PUNCT, '')}…`;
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

export const termPath = (id) => `/glossary/${id}/`;
