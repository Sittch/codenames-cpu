// Finds what a word means in any language, for clues from outside the languages in play.

export const FILES = 4096;
export const unmarked = (w) => w.normalize('NFD').replace(/[\p{M}'’ʼʻ-]/gu, '').normalize('NFC');

/** Which file a spelling is in. */
export function fileOf(key) {
  let h = 0x811c9dc5;
  for (const c of key) h = Math.imul(h ^ c.codePointAt(0), 0x01000193);
  return (h ^ (h >>> 15)) >>> 0 & (FILES - 1);
}

/**
 * Every [{ lang, ids, near, loose }] a word has, biggest languages first, after those that spell
 * it exactly so. `loose` ones differ in accents or the like. `near` marks names, slang and the like, whose ids are words they bring to
 * mind; other ids are translations.
 */
export function readFinds(text, word) {
  const key = unmarked(word);
  const line = text.split('\n').find((l) => l.startsWith(`${key}\t`));
  if (!line) return [];
  const all = line.split('\t').slice(1).flatMap((x) => {
    const [langs, own, means] = x.split('|');
    const near = means[0] === '~';
    return langs.split(',').map((lang) => ({ lang, word: own || key, ids: (near ? means.slice(1) : means).split('.').map((id) => parseInt(id, 36)), ...(near && { near }) }));
  });
  return all.map(({ word: own, ...rest }) => ({ ...rest, ...(own !== word && { loose: true }) })).sort((a, b) => (a.loose ? 1 : 0) - (b.loose ? 1 : 0));
}

const files = new Map();
export async function find(word, base = 'data/find/') {
  const all = await findExact(word, base);
  // English plurals are left out of the files: try POIROTS as POIROT.
  if (all.length || !/^[a-z]{3,}s$/.test(word)) return all;
  for (const one of [word.slice(0, -1), word.replace(/ies$/, 'y'), word.replace(/es$/, '')]) {
    const eng = one !== word && (await findExact(one, base)).filter((f) => f.lang === 'eng');
    if (eng?.length) return eng;
  }
  return [];
}
async function findExact(word, base) {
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
    if (!same) out.push({ ids: f.ids, langs: [f.lang], ...(f.near && { near: true }) });
    else if (!same.langs.includes(f.lang)) same.langs.push(f.lang);
  }
  return out;
}
