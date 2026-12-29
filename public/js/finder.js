// Finds what a word means in any language, for clues from outside the languages in play.

export const FILES = 512;
export const unmarked = (w) => w.normalize('NFD').replace(/[\p{M}'’ʼʻ-]/gu, '').normalize('NFC');

/** Which file a spelling is in. */
export function fileOf(key) {
  let h = 0x811c9dc5;
  for (const c of key) h = Math.imul(h ^ c.codePointAt(0), 0x01000193);
  return (h ^ (h >>> 15)) >>> 0 & (FILES - 1);
}

/** Every [{ lang, ids }] a word has, biggest languages first. An exact spelling beats one without its accents. */
export function readFinds(text, word) {
  const key = unmarked(word);
  const line = text.split('\n').find((l) => l.startsWith(`${key}\t`));
  if (!line) return [];
  const all = line.split('\t').slice(1).map((x) => {
    const [lang, own, means] = x.split('|');
    return { lang, word: own || key, ids: means.split('.').map((id) => parseInt(id, 36)) };
  });
  const exact = all.filter((x) => x.word === word);
  return (exact.length ? exact : all).map(({ lang, ids }) => ({ lang, ids }));
}

const files = new Map();
export async function find(word, base = 'data/find/') {
  const n = fileOf(unmarked(word));
  if (!files.has(n)) {
    const r = await fetch(`${base}${n}.txt`);
    if (!r.ok) throw new Error(`Could not look up a word (${r.status})`);
    files.set(n, await r.text());
  }
  return readFinds(files.get(n), word);
}

/** Put together the languages in which a word means the same. `first` lists the player's own languages. */
export function meanings(finds, first = []) {
  const rank = (f) => { const i = first.indexOf(f.lang); return i < 0 ? first.length : i; };
  const out = [];
  for (const f of [...finds].sort((a, b) => rank(a) - rank(b))) {
    const same = out.find((g) => g.ids.some((id) => f.ids.includes(id)));
    if (same) same.langs.push(f.lang); else out.push({ ids: f.ids, langs: [f.lang] });
  }
  return out;
}
