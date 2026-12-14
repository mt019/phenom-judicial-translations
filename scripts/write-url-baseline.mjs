// 由 dist 的 sitemap 產生 engineering/url-baseline.txt（排序，一行一個網址）。
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const xml = await readFile(path.join(repo, 'dist/sitemap-0.xml'), 'utf8');
const locs = [...new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]))].sort();
if (!locs.length) throw new Error('dist/sitemap-0.xml 沒有網址；請先 npm run build');
await writeFile(path.join(repo, 'engineering/url-baseline.txt'), `${locs.join('\n')}\n`);
process.stdout.write(`url-baseline.txt：${locs.length} 個網址\n`);
