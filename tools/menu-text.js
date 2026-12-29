// Lists every English string the interface can show, one per line: the keys public/i18n/ needs.
import { readFileSync } from 'node:fs';
import { PERSONAS } from '../public/js/personas.js';

const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
const tidy = (s) => s.replace(/\s+/g, ' ').trim();

export function menuText() {
  const out = new Set();
  const add = (s) => { if (/\p{L}/u.test(s)) out.add(tidy(s)); };
  // The page itself, following collect() in i18n.js.
  let html = read('index.html').replace(/[^]*<body>/, '').replace(/<svg[^]*?<\/svg>|<script[^]*?<\/script>/g, (m) => (/data-t/.test(m) ? m : '<svg/>'));
  for (const [, , v] of html.matchAll(/ (aria-label|placeholder)="([^"]*)"/g)) add(v);
  html = html.replace(/<(\w+)([^>]*) data-t(>| [^>]*>)([^]*?)<\/\1>/g, (m, a, b, c, inner) => { add(inner); return ''; });
  html = html.replace(/<footer[^]*?<\/footer>/, '').replace(/<(\w+)([^>]*) data-own([^>]*)>([^<]*)/g, '');
  for (const [, text] of html.matchAll(/>([^<>]+)</g)) add(text);
  // Code: tr('...') calls, clue problems and the option tables.
  for (const f of ['js/app.js', 'js/model.js']) {
    const js = read(f);
    for (const [, s] of js.matchAll(/\btr\('((?:[^'\\]|\\.)*)'/g)) add(s);
    for (const [, s] of js.matchAll(/\btext: '((?:[^'\\]|\\.)*)'/g)) add(s);
    for (const [, s] of js.matchAll(/\bname: '((?:[^'\\]|\\.)*)'/g)) add(s);
    for (const [, body] of js.matchAll(/tr\((\{[^}]*\})\[mode\]\)/g)) for (const [, s] of body.matchAll(/: '([^']+)'/g)) add(s);
    for (const [, body] of js.matchAll(/const (?:SORTS|SEAT_INFO) = \{([^;]*)\};/g)) for (const [, s] of body.matchAll(/(?:: |\[)'([^']+)'/g)) add(s);
  }
  add('A different persona each game.');
  for (const p of Object.values(PERSONAS)) { add(p.name); add(p.blurb); }
  return [...out];
}

if (process.argv[1]?.endsWith('menu-text.js')) console.log(menuText().join('\n'));
