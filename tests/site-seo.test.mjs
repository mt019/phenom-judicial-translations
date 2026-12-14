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
    assert.ok(d.length <= 122, d);
    assert.doesNotMatch(d, /[。！？]{2,}|[，、；]$/);
  }
});

test('異寫去除空白與大小寫重複', () => {
  assert.deepEqual(variantForms({ de: 'Abc def', forms: ['abc  def', '—', 'Abc-def'] }), ['Abc-def']);
});
