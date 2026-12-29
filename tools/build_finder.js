// Builds public/data/find/: every word of every language pack, plus the many more words that
// tools/build_more.py collects, so that a clue can be nearly any word of any language without
// loading its pack.   node tools/build_finder.js DOWNLOAD_DIR/more.tsv
// Words are shared out by fileOf(). A file has one line per spelling without accents:
// key <tab> code word means <tab> ... , where word is left empty if it is the key itself,
// languages in which a word means the same are joined by commas, and ~ before the ids marks
// what a word brings to mind rather than a translation.
import { createReadStream, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileOf, unmarked, FILES } from '../public/js/finder.js';

if (!process.argv[2]) throw new Error('Name the more.tsv that tools/build_more.py wrote');
const at = (f) => new URL(`../public/data/${f}`, import.meta.url);
const files = Array.from({ length: FILES }, () => new Map());
const index = JSON.parse(readFileSync(at('lang/index.json'))); // biggest first
const order = new Map([['eng', -1], ...index.map(([code], i) => [code, i])]);
const add = (code, w, means) => {
  const key = unmarked(w), file = files[fileOf(key)];
  if (!key || !order.has(code)) return;
  let list = file.get(key);
  if (!list) file.set(key, list = []);
  list.push(`${code}|${w === key ? '' : w}|${means}`);
};
for (const [code] of index) {
  const pack = JSON.parse(readFileSync(at(`lang/${code}.json`)));
  const means = pack.means.split(' ');
  pack.words.split(',').forEach((w, i) => add(code, w, means[i]));
}
for await (const line of createInterface({ input: createReadStream(process.argv[2]) })) {
  const [code, w, kind, ids] = line.split('\t');
  add(code, w, (kind === '~' ? '~' : '') + ids.split('.').map((id) => Number(id).toString(36)).join('.'));
}
const shared = (list) => {
  const by = new Map();
  for (const x of list.map((x) => x.split('|')).sort((a, b) => order.get(a[0]) - order.get(b[0]))) {
    const same = by.get(`${x[1]}|${x[2]}`);
    if (same) { if (!same.includes(x[0])) same.push(x[0]); } else by.set(`${x[1]}|${x[2]}`, [x[0]]);
  }
  return [...by].map(([rest, codes]) => `${codes.join(',')}|${rest}`);
};
rmSync(at('find/'), { recursive: true, force: true });
mkdirSync(at('find/'));
let size = 0;
files.forEach((f, i) => {
  const text = [...f].map(([k, v]) => [k, ...shared(v)].join('\t')).join('\n');
  size += Buffer.byteLength(text);
  writeFileSync(at(`find/${i}.txt`), text);
});
console.log(`${files.reduce((n, f) => n + f.size, 0)} spellings, ${(size / 1e6).toFixed(1)} MB in ${FILES} files`);
