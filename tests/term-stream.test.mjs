import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { buildIndex, buildItems, buildSegments, createSegmentLoader, expandSegment, SSR_NEIGHBORS, windowTreeItems } from '../src/term-stream.js';

const sample = JSON.parse(await readFile(new URL('./fixtures/glossary-terms.sample.json', import.meta.url)));
const rows = buildIndex(sample.terms);
const paragraphs = Object.fromEntries(
  sample.terms.flatMap((t) => t.occurrences.filter((o) => o.para).map((o) => [o.para, { text: `段落 ${o.para}` }])),
);

test('清單依德文字母序排列，每列四欄', () => {
  assert.deepEqual(rows.map((r) => r[0]), ['t0001', 't0002', 't0008', 't0010', 't0036']);
  assert.ok(rows.every((r) => r.length === 4));
});

test('目前詞與前後各 3 項自成一段，其餘依字母分段', () => {
  const items = buildItems(rows, 't0008');
  const at = rows.findIndex((r) => r[0] === 't0008');
  items.forEach((it, i) => {
    if (Math.abs(i - at) <= SSR_NEIGHBORS) assert.equal(it.segment, `item:${it.id}`);
    else assert.equal(it.segment, it.group);
  });
  assert.equal(items.find((it) => it.id === 't0002').href, '/glossary/t0002/');
  assert.equal(items.find((it) => it.id === 't0001').href, '/glossary/t0001/');
});

test('分段保留每個詞的全部用例，段落在段內只存一份並分回各詞', () => {
  const segments = buildSegments(sample.terms, paragraphs);
  const total = [...segments.values()].reduce((n, s) => n + Object.keys(s.terms).length, 0);
  assert.equal(total, sample.terms.length);
  for (const seg of segments.values()) {
    const expanded = expandSegment(seg);
    for (const [id, term] of Object.entries(expanded)) {
      const source = sample.terms.find((t) => t.id === id);
      assert.equal(term.occurrences.length, source.occurrences.length);
      for (const o of source.occurrences) if (o.para) assert.equal(term.paragraphs[o.para].text, paragraphs[o.para].text);
    }
  }
});

test('取段函式：字母段與單項段回傳同一份內容，同一字母只取一次', async () => {
  const segments = buildSegments(sample.terms, paragraphs);
  let fetched = 0;
  const load = createSegmentLoader(rows, async (letter) => { fetched += 1; return segments.get(letter); });
  const letterData = await load('A');
  const one = await load('item:t0001');
  assert.deepEqual(Object.keys(one), ['t0001']);
  assert.equal(one.t0001.de, letterData.t0001.de);
  assert.equal(fetched, 1);
});

test('左欄第一次渲染的視窗：只留目前字母的前後各 radius 項', () => {
  const tree = Array.from({ length: 40 }, (_, i) => ({ id: `a${i}`, group: 'A' }))
    .concat(Array.from({ length: 5 }, (_, i) => ({ id: `b${i}`, group: 'B' })));
  const out = windowTreeItems(tree, 'a20', (it) => it.group, 3);
  assert.deepEqual(out.filter((it) => it.group === 'A').map((it) => it.id), ['a17', 'a18', 'a19', 'a20', 'a21', 'a22', 'a23']);
  assert.equal(out.length, 7);
  assert.deepEqual(windowTreeItems(tree, 'a1', (it) => it.group, 3).filter((it) => it.group === 'A').map((it) => it.id), ['a0', 'a1', 'a2', 'a3', 'a4']);
});
