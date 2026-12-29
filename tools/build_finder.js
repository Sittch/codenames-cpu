// Builds public/data/find/: every word of every language pack, so that a clue can be in any
// language without loading its pack. Run it after tools/build_languages.py.
// Words are shared out by fileOf(). A file has one line per spelling without accents:
// key <tab> code word means <tab> ... , where word is left empty if it is the key itself.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileOf, unmarked, FILES } from '../public/js/finder.js';

const at = (f) => new URL(`../public/data/${f}`, import.meta.url);
const files = Array.from({ length: FILES }, () => new Map());
for (const [code] of JSON.parse(readFileSync(at('lang/index.json')))) { // biggest first
  const pack = JSON.parse(readFileSync(at(`lang/${code}.json`)));
  const means = pack.means.split(' ');
  pack.words.split(',').forEach((w, i) => {
    const key = unmarked(w), file = files[fileOf(key)];
    if (!file.has(key)) file.set(key, []);
    file.get(key).push(`${code}|${w === key ? '' : w}|${means[i]}`);
  });
}
rmSync(at('find/'), { recursive: true, force: true });
mkdirSync(at('find/'));
let size = 0;
files.forEach((f, i) => {
  const text = [...f].map(([k, v]) => [k, ...v].join('\t')).join('\n');
  size += Buffer.byteLength(text);
  writeFileSync(at(`find/${i}.txt`), text);
});
console.log(`${files.reduce((n, f) => n + f.size, 0)} spellings, ${(size / 1e6).toFixed(1)} MB in ${FILES} files`);
