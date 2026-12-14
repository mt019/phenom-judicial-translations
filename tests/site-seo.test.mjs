import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { SITE_SEO, termDescription, termTitle, variantForms } from '../src/site-seo.js';

const sample = JSON.parse(await readFile(new URL('./fixtures/glossary-terms.sample.json', import.meta.url)));

test('站名集中且不含 Phenom', () => {
  assert.equal(SITE_SEO.name, '外國法裁判中譯索引');
  assert.doesNotMatch(JSON.stringify(SITE_SEO), /Phenom/);
});

test('詞條 title 與 description', () => {
  for (const term of sample.terms) {
    assert.ok(termTitle(term).startsWith(`${term.de}｜`));
    assert.ok(termTitle(term).endsWith(`｜${SITE_SEO.name}`));
    const d = termDescription(term);
    assert.ok(d.length <= 160, d);
    assert.ok(d.startsWith(`${term.de} 譯為「`), d);
    assert.doesNotMatch(d, /[。！？]{2,}|[，、；]$/);
    assert.ok(d.endsWith('。'), d);
  }
});

test('異寫去除空白與大小寫重複', () => {
  assert.deepEqual(variantForms({ de: 'Abc def', forms: ['abc  def', '—', 'Abc-def'] }), ['Abc-def']);
});

const mk = (translations, occurrences) => ({ de: 'Allgemeine Handlungsfreiheit', translations, occurrences });
const occ = (pfid, extra = {}) => ({ title: '「巴伐利亞之廣播電視用戶費用」裁定', translator: ['陳淑芳'], volume: 13, pfid, narrative: true, snippet: '⋯x', ...extra });

test('description 由資料組句：標準譯、譯者、輯次與篇數', () => {
  const d = termDescription(mk(
    [{ zh: '一般行為自由', standard: true }, { zh: '一般之行動自由', standard: false }],
    [occ('a'), occ('b', { narrative: false })],
  ));
  assert.equal(d, 'Allgemeine Handlungsfreiheit 譯為「一般行為自由」（標準譯）、「一般之行動自由」，見於〈巴伐利亞之廣播電視用戶費用〉裁定（陳淑芳譯，第 13 輯）等 2 篇。');
});

test('description 只有一篇時不寫篇數，取第一筆敘述句', () => {
  const d = termDescription(mk([{ zh: '甲', standard: false }], [occ('a', { narrative: false, title: '「乙案」判決' }), occ('a', { title: '「丙案」判決' })]));
  assert.equal(d, 'Allgemeine Handlungsfreiheit 譯為「甲」，見於〈丙案〉判決（陳淑芳譯，第 13 輯）。');
});

test('description 超過 160 字時截中譯清單', () => {
  const tr = Array.from({ length: 40 }, (_, i) => ({ zh: `很長的譯法${i}號`, standard: i === 0 }));
  const d = termDescription(mk(tr, [occ('a')]));
  assert.ok(d.length <= 160 && d.endsWith('。') && !d.endsWith('。。'), d);
  assert.ok(d.includes('（標準譯）'));
});
