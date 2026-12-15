// 由 dist 的 sitemap 更新 engineering/url-baseline.txt（排序，一行一個網址）。
// 與既有基準取聯集：曾經公開的網址改為轉址後仍留在基準裡，日後刪掉轉址時建置會報錯。
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const xml = await readFile(path.join(repo, 'dist/sitemap-0.xml'), 'utf8');
const current = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (!current.length) throw new Error('dist/sitemap-0.xml 沒有網址；請先 npm run build');
const file = path.join(repo, 'engineering/url-baseline.txt');
const lines = (await readFile(file, 'utf8').catch(() => '')).split('\n').filter(Boolean);
const header = lines.filter((l) => l.startsWith('#'));
const previous = lines.filter((l) => !l.startsWith('#'));
const locs = [...new Set([...previous, ...current])].sort();
await writeFile(file, `${[...header, ...locs].join('\n')}\n`);
process.stdout.write(`url-baseline.txt：${locs.length} 個網址\n`);
