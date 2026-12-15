// 詞條單頁的左欄詞表與上下條：建置（scripts/render-static.mjs）與開發模式（src/main.jsx）共用同一支。
// terms 為 glossary-terms.json 的 terms 陣列（依編號排）；這裡以德文排序規則（大小寫、變音不分先後）重排成字母序。

// 首字母：去掉變音符號後取第一個字元的大寫；ä、ö、ü 併入 A、O、U；非拉丁字母歸 '#'。
export function letterOf(de) {
  const first = de.normalize('NFD').charAt(0).toUpperCase();
  return /^[A-Z]$/.test(first) ? first : '#';
}

const firstZh = (term) => term.translations[0]?.zh ?? '';
const hasPage = (term) => term.indexable !== false;

// 回傳 (term) => { letter, letterTerms: [{id, de, zh, page}], prev, next }。
// prev、next 為全表中前後最近的有單頁詞條 {id, de, zh}，跨字母照樣相接；沒有則為 null。
const collator = new Intl.Collator('de', { sensitivity: 'base', numeric: true });

// 全表的字母序；譯語表之外的詞條單頁、流的清單與分段 JSON 都用這同一個排序。
export function sortTerms(source) {
  return [...source].sort((a, b) => collator.compare(a.de, b.de) || a.id.localeCompare(b.id));
}

export function createTermNav(source) {
  const terms = sortTerms(source);
  const byLetter = new Map();
  terms.forEach((t) => {
    const letter = letterOf(t.de);
    if (!byLetter.has(letter)) byLetter.set(letter, []);
    byLetter.get(letter).push({ id: t.id, de: t.de, zh: firstZh(t), page: hasPage(t) });
  });
  const index = new Map(terms.map((t, i) => [t.id, i]));
  const brief = (t) => ({ id: t.id, de: t.de, zh: firstZh(t) });
  return (term) => {
    const at = index.get(term.id);
    let prev = null;
    let next = null;
    for (let i = at - 1; i >= 0; i--) if (hasPage(terms[i])) { prev = brief(terms[i]); break; }
    for (let i = at + 1; i < terms.length; i++) if (hasPage(terms[i])) { next = brief(terms[i]); break; }
    const letter = letterOf(term.de);
    return { letter, letterTerms: byLetter.get(letter) ?? [], prev, next };
  };
}
