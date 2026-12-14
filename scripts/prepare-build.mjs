import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const snapshot = path.resolve(process.env.FOREIGNLAW_SNAPSHOT_DIR || path.join(repo, '.foreignlaw-snapshot'));
const manifest = JSON.parse(await readFile(path.join(snapshot, 'manifest.json'), 'utf8'));
const lock = JSON.parse(await readFile(path.join(repo, 'data.lock.json'), 'utf8'));
const expected = process.env.EXPECTED_DATA_COMMIT || lock.commit;
if (manifest.kind !== 'phenom-foreignlaw-web-snapshot' || manifest.schemaVersion !== 1) {
  throw new Error('不支援的 foreignlaw snapshot');
}
if (manifest.dataCommit !== expected) {
  throw new Error(`data revision 不符：snapshot=${manifest.dataCommit} expected=${expected}`);
}
for (const file of manifest.files) {
  const body = await readFile(path.join(snapshot, file.path));
  const digest = createHash('sha256').update(body).digest('hex');
  if (body.byteLength !== file.bytes || digest !== file.sha256) {
    throw new Error(`snapshot 完整性不符：${file.path}`);
  }
}
const target = path.join(repo, 'src/data/generated');
await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
await cp(path.join(snapshot, 'data/reports.json'), path.join(target, 'reports.json'));
await cp(path.join(snapshot, 'data/glossary.json'), path.join(target, 'glossary.json'));
await cp(path.join(snapshot, 'manifest.json'), path.join(target, 'manifest.json'));
await cp(path.join(snapshot, 'assets.json'), path.join(target, 'assets.json'));
// 詞條單頁資料：snapshot 優先；沒有時只接受明確指定的測試檔，缺檔且未指定就中止。
const termsInSnapshot = path.join(snapshot, 'data/glossary-terms.json');
const fixture = process.env.GLOSSARY_TERMS_FIXTURE;
let termsSource = termsInSnapshot;
if (!manifest.files.some((file) => file.path === 'data/glossary-terms.json')) {
  if (!fixture) throw new Error('snapshot 缺 data/glossary-terms.json，且未設定 GLOSSARY_TERMS_FIXTURE');
  termsSource = path.resolve(fixture);
}
const termsBody = await readFile(termsSource, 'utf8');
const termsData = JSON.parse(termsBody);
if (termsData.version !== 1 || !Array.isArray(termsData.terms) || !termsData.terms.length) {
  throw new Error(`glossary-terms.json 格式不符：${termsSource}`);
}
await writeFile(path.join(target, 'glossary-terms.json'), termsBody);
// 段落全文：缺檔即中止。建置時按詞條挑出用到的段落嵌進各頁，不整份載入任何頁。
if (!manifest.files.some((file) => file.path === 'data/glossary-paragraphs.json')) {
  throw new Error('snapshot 缺 data/glossary-paragraphs.json');
}
const parasBody = await readFile(path.join(snapshot, 'data/glossary-paragraphs.json'), 'utf8');
const parasData = JSON.parse(parasBody);
if (!parasData || typeof parasData !== 'object' || !Object.keys(parasData).length) {
  throw new Error('glossary-paragraphs.json 格式不符');
}
for (const term of termsData.terms) {
  for (const o of term.occurrences) {
    if (o.para && !parasData[o.para]) throw new Error(`詞條 ${term.id} 的段落 ${o.para} 不在 glossary-paragraphs.json`);
  }
}
await writeFile(path.join(target, 'glossary-paragraphs.json'), parasBody);
// /glossary/ 大表只需要德文寫法到編號的對照，不載入原句。
const formToId = {};
for (const term of termsData.terms) {
  for (const form of [term.de, ...(term.forms || [])]) if (form && !(form in formToId)) formToId[form] = term.id;
}
await writeFile(path.join(target, 'glossary-index.json'), JSON.stringify({ formToId }));
// 內容單薄的詞條（indexable=false）不開單頁，用例直接顯示在 /glossary/ 的該列。
// 精簡檔只含這些詞條的編號與每筆用例的顯示欄位：s 原句、h 命中範圍、t 篇名、r 譯者、v 輯、p 刊本頁、f PDF、g PDF 頁、k 為關鍵詞表。
const thin = {};
for (const term of termsData.terms) {
  if (term.indexable !== false) continue;
  const ordered = [...term.occurrences.filter((o) => o.narrative), ...term.occurrences.filter((o) => !o.narrative)];
  thin[term.id] = ordered.map((o) => {
    const full = Boolean(o.para && o.sentence && o.sentenceHit);
    const s = full ? o.sentence : o.snippet;
    const h = full ? o.sentenceHit : o.hit;
    if (!Array.isArray(h) || h[0] < 0 || h[1] > s.length || h[0] >= h[1]) throw new Error(`詞條 ${term.id} 的命中範圍超出原句`);
    const row = { s, h, t: o.title, v: o.volume, p: o.printedPage, f: o.pdf, g: o.pdfPage };
    const r = (o.translator || []).filter(Boolean).join('、');
    if (r) row.r = r;
    if (!o.narrative) row.k = 1;
    return row;
  });
}
await writeFile(path.join(target, 'glossary-thin.json'), JSON.stringify(thin));
process.stdout.write(`thin terms: ${Object.keys(thin).length}\n`);
process.stdout.write(`terms source: ${termsSource === termsInSnapshot ? 'snapshot' : 'fixture'} (${termsData.terms.length})\n`);
process.stdout.write(`prepared foreignlaw data ${manifest.dataCommit.slice(0, 12)}\n`);
