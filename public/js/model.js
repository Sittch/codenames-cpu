// Word-association model: int8 word vectors plus clue legality checks.
// Each vector has two halves, one per source: ConceptNet Numberbatch (meanings, as in a
// dictionary) and GloVe (which words turn up together in news and encyclopedia text).

/** Default share of the Numberbatch half in a similarity. */
export const MIX = 0.6;

export class Model {
  constructor(meta, buffer) {
    if (!meta) return; // a Blend fills itself in
    this.dims = meta.dims;
    this.half = meta.dims / 2;
    this.words = meta.words.split(' ');
    this.index = new Map(this.words.map((w, i) => [w, i]));
    this.clueIds = meta.clues;
    this.lemmas = new Set(meta.clues.map((i) => this.words[i]));
    this.board = meta.board;
    const raw = new Int8Array(buffer);
    if (raw.length !== this.words.length * this.dims) throw new Error('Word data is incomplete');
    this.vec = new Float32Array(raw.length);
    for (let i = 0; i < this.words.length; i++) {
      for (const o of [i * this.dims, i * this.dims + this.half]) {
        let s = 0;
        for (let d = 0; d < this.half; d++) s += raw[o + d] ** 2;
        const k = 1 / Math.sqrt(s || 1);
        for (let d = 0; d < this.half; d++) this.vec[o + d] = raw[o + d] * k;
      }
    }
    this.columns = new Map();
    this.lang = 'eng';
    this.langs = ['eng'];
  }

  /** The model's own entry for one of the English words that define a persona's interests. */
  topic(word) { return word; }

  /** The languages a word belongs to: more than one if they spell it the same way. */
  langsOf() { return ['eng']; }

  /** Map a typed word to one the model knows, trying simple singular forms. */
  resolve(word) {
    return singular(word.toLowerCase()).find((t) => this.index.has(t)) ?? null;
  }

  sim(a, b, mix = MIX) {
    const x = this.index.get(a) * this.dims, y = this.index.get(b) * this.dims;
    let m = 0, t = 0;
    for (let d = 0; d < this.half; d++) m += this.vec[x + d] * this.vec[y + d];
    for (let d = this.half; d < this.dims; d++) t += this.vec[x + d] * this.vec[y + d];
    return mix * m + (1 - mix) * t;
  }

  /** Similarity of one board word to every candidate clue (cached). */
  column(word) {
    let col = this.columns.get(word);
    if (!col) {
      col = Float32Array.from(this.clueIds, (i) => this.sim(this.words[i], word));
      this.columns.set(word, col);
    }
    return col;
  }
}

/**
 * The model for other languages, or for several at once, English among them or not. Words
 * borrow the meanings of the English words they translate, so languages can be compared with
 * each other and nothing else about the CPU has to change. Vectors are made when first needed,
 * and the CPU's clue list has a fixed size, so that more languages do not mean slower turns.
 */
export class Blend extends Model {
  /** packs: { code: language file }, in order; English needs none. */
  constructor(english, langs, packs, topics = []) {
    super();
    const { dims, half } = english;
    Object.assign(this, {
      english, langs, lang: langs.join('+'), dims, half, lemmas: english.lemmas, columns: new Map(),
      words: [], index: new Map(), means: [], from: [], rows: [], plain: new Map(),
    });
    const lists = langs.map((lang, at) => {
      if (lang === 'eng') {
        english.words.forEach((w, i) => this.add(w, [i], at));
        return { clues: english.clueIds.map((i) => english.words[i]), board: english.board };
      }
      const words = packs[lang].words.split(',');
      const means = packs[lang].means.split(' ');
      if (words.length !== means.length) throw new Error('Language data is incomplete');
      words.forEach((w, i) => this.add(w, means[i].split('.').map((id) => parseInt(id, 36)), at));
      return { clues: words, board: packs[lang].board.map((i) => words[i]) };
    });
    // Everyday words first, taking turns so that no language is favoured.
    const clues = new Set(), longest = Math.max(...lists.map((l) => l.clues.length));
    for (let i = 0; i < longest && clues.size < english.clueIds.length; i++) {
      for (let k = 0; k < lists.length; k++) {
        const w = lists[(i + k) % lists.length].clues[i];
        if (w) clues.add(this.index.get(w));
      }
    }
    this.clueIds = [...clues].slice(0, english.clueIds.length);
    this.board = lists.length === 1 ? lists[0].board : lists.map((l) => l.board.filter((w) => !this.falseFriend(w)));
    for (const t of topics) this.add(`en:${t}`, [english.index.get(t)], -1);
  }

  add(word, means, at) {
    let i = this.index.get(word);
    if (i === undefined) {
      i = this.words.push(word) - 1;
      this.index.set(word, i);
      this.means.push([]);
      this.from.push([]);
      // So that people can leave out accents and other marks.
      const p = unmarked(word);
      if (!this.plain.has(p)) this.plain.set(p, word);
    }
    this.means[i].push(means);
    this.from[i].push(at);
  }

  topic(word) { return `en:${word}`; }

  langsOf(word) { return (this.from[this.index.get(word)] ?? []).map((at) => this.langs[at]); }

  /** Spelled alike in two of the languages, but with nothing in common: GIFT is poison in German. */
  falseFriend(word) {
    const [first, ...rest] = this.means[this.index.get(word)];
    return rest.some((m) => !m.some((id) => first.includes(id)));
  }

  /** Do two words of different languages say the same thing? */
  translates(a, b) {
    const x = this.index.get(a), y = this.index.get(b);
    if (x === undefined || y === undefined || this.langs.length < 2 || this.from[x].some((at) => this.from[y].includes(at))) return false;
    const ids = this.means[y].flat();
    return this.means[x].flat().some((id) => ids.includes(id)) && this.sim(a, b) >= 0.5;
  }

  resolve(word) {
    const w = word.toLowerCase();
    if (this.index.has(w)) return w;
    return (this.langs.includes('eng') ? singular(w).find((t) => this.english.index.has(t)) : null) ?? this.plain.get(unmarked(w)) ?? null;
  }

  row(i) {
    if (this.rows[i]) return this.rows[i];
    const { dims, half, english } = this, v = this.rows[i] = new Float32Array(dims);
    for (const o of [0, half]) {
      for (const means of this.means[i]) for (const id of means) for (let d = o; d < o + half; d++) v[d] += english.vec[id * dims + d] / means.length;
      let s = 0;
      for (let d = o; d < o + half; d++) s += v[d] ** 2;
      const k = 1 / Math.sqrt(s || 1);
      for (let d = o; d < o + half; d++) v[d] *= k;
    }
    return v;
  }

  sim(a, b, mix = MIX) {
    const x = this.row(this.index.get(a)), y = this.row(this.index.get(b));
    let m = 0, t = 0;
    for (let d = 0; d < this.half; d++) m += x[d] * y[d];
    for (let d = this.half; d < this.dims; d++) t += x[d] * y[d];
    return mix * m + (1 - mix) * t;
  }
}

const singular = (w) => [w, w.replace(/s$/, ''), w.replace(/es$/, ''), w.replace(/ies$/, 'y')];
const unmarked = (w) => w.normalize('NFD').replace(/[\p{M}'’ʼʻ-]/gu, '').normalize('NFC');

/** One word: letters, with any marks, apostrophes or hyphens inside. Vietnamese words may hold a space. */
export const ONE_WORD = /^\p{L}[\p{L}\p{M}'’ʼʻ·་\u200c\u200d-]*( \p{L}[\p{L}\p{M}]*)?$/u;
const DENSE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** Does one word contain the other? Very short words turn up inside others by chance. */
export function overlaps(a, b) {
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return a === b || ((short.length > 2 || DENSE.test(short)) && long.includes(short));
}

/** Longest run of letters two words share. */
function sharedRun(a, b) {
  let best = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      let n = 0;
      while (i + n < a.length && a[i + n] === b[j + n]) n++;
      if (n > best) best = n;
    }
  }
  return best;
}

/**
 * Forms of the same word, in a language whose grammar we have no rules for: they share
 * most of their letters, at either end, and mean nearly the same.
 */
function kin(a, b, model) {
  if (model.sim(a, b) < 0.5) return false;
  const run = sharedRun(a, b);
  return run >= 3 && run >= 0.6 * Math.min(a.length, b.length);
}

const IRREGULAR = {
  teeth: 'tooth', mice: 'mouse', feet: 'foot', geese: 'goose', men: 'man', wolves: 'wolf', leaves: 'leaf',
  knives: 'knife', thieves: 'thief', dwarves: 'dwarf', elves: 'elf', hooves: 'hoof', dice: 'die',
  fell: 'fall', flew: 'fly', struck: 'strike', swung: 'swing', dealt: 'deal', slept: 'sleep', drew: 'draw',
  french: 'france', greek: 'greece', english: 'england', dutch: 'holland',
};
const SUFFIX = new Set(['', 's', 'es', 'd', 'ed', 'r', 'er', 'ers', 'or', 'ing', 'ings', 'y', 'ly', 'n', 'en',
  'an', 'ian', 'ese', 'ish', 'ful', 'less', 'ist', 'ic', 'al', 'ness', 'let', 'ery', 'ry', 'ies', 'ied', 'ier']);

const RELATED = 0.25;
const base = (w) => IRREGULAR[w] ?? w;

/** True when two words are forms of the same word: PIRATE / PIRATES, EGYPT / EGYPTIAN. */
export function sameFamily(a, b) {
  a = base(a); b = base(b);
  if (a.length > b.length) [a, b] = [b, a];
  if (a.length < 3) return a === b;
  const roots = [a];
  if (/[ey]$/.test(a) && a.length > 3) roots.push(a.slice(0, -1));
  roots.push(a + a.at(-1)); // RUN / RUNNING
  return roots.some((r) => b.startsWith(r) && SUFFIX.has(b.slice(r.length)));
}

/** Should two words be judged by the rules of English? Otherwise only letters and meanings can tell. */
const bothEnglish = (a, b, model) => [a, b].every((w) => (model.index.has(w) ? model.langsOf(w).includes('eng') : model.lang === 'eng'));

/** Why a clue breaks the rules for the face-up words, as { text, clue, word }, or null if it is legal. */
export function clueProblem(clue, visibleWords, model) {
  const c = clue.trim().toLowerCase();
  if (!c) return { text: 'Type a one-word clue.' };
  if (!(model.lang === 'eng' ? /^\p{L}+$/u : ONE_WORD).test(c) || (c.includes(' ') && !model.langs.includes('vie'))) return { text: 'A clue is a single word: letters only.' };
  const said = model.lang === 'eng' ? c : model.resolve(c) ?? c;
  for (const w of visibleWords) {
    if (c === w || said === w) return { text: '{word} is on the board.', word: w };
    if (model.lang !== 'eng' && model.translates(said, w)) return { text: '{clue} is a translation of {word}, which is on the board.', clue: c, word: w };
    if (!bothEnglish(said, w, model)) {
      const close = model.index.has(said) ? model.sim(said, w) : 1;
      if ((overlaps(said, w) && (close >= RELATED || DENSE.test(w))) || (model.index.has(said) && kin(said, w, model))) {
        return { text: '{clue} is too close to {word}, which is on the board.', clue: c, word: w };
      }
      continue;
    }
    // Spelling alone would tie HAMMER to HAM, so related forms must also be close in meaning.
    if (sameFamily(c, w) && !(model.index.has(c) && model.sim(c, w) < RELATED)) return { text: '{clue} is a form of {word}, which is on the board.', clue: c, word: w };
    // Compounds: SNOWMAN contains SNOW and MAN. CARBON is fine, as BON is not a word here.
    const [short, long] = c.length < w.length ? [c, w] : [w, c];
    if (short.length < 3) continue;
    const rest = long.startsWith(short) ? long.slice(short.length) : long.endsWith(short) ? long.slice(0, -short.length) : '';
    if (rest.length >= 3 && model.lemmas.has(rest)) return { text: '{clue} is too close to {word}, which is on the board.', clue: c, word: w };
  }
  return null;
}

/** Stricter test for the CPU's own clues, so nobody ever has to argue about one. */
export function cpuMaySay(clue, visibleWords, model) {
  return visibleWords.every((w) => {
    if (model && !bothEnglish(clue, w, model)) {
      return !overlaps(clue, w) && !kin(clue, w, model) && !model.translates(clue, w)
        && !(DENSE.test(clue) && [...clue].some((ch) => /\p{Script=Han}/u.test(ch) && w.includes(ch)));
    }
    if (clue.includes(w) || w.includes(clue) || sameFamily(clue, w)) return false;
    let p = 0;
    while (p < clue.length && clue[p] === w[p]) p++;
    return !(p >= 4 && p >= Math.min(clue.length, w.length) - 2);
  });
}

/** Which two words should not share a board: parts of each other, or translations. */
export const clashIn = (model) => (model.lang === 'eng' ? undefined : (a, b) => overlaps(a, b) || model.translates(a, b));

/** Fetch the model, reporting progress from 0 to 1. */
export async function loadModel(onProgress = () => {}, base = 'data/') {
  const get = async (name) => {
    const r = await fetch(base + name);
    if (!r.ok) throw new Error(`Could not load ${name} (${r.status})`);
    return r;
  };
  const [meta, res] = await Promise.all([get('vocab.json').then((r) => r.json()), get('vectors.bin')]);
  const total = meta.words.split(' ').length * meta.dims;
  const data = new Uint8Array(total);
  let n = 0;
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (n + value.length > total) throw new Error('Word data does not match the vocabulary');
    data.set(value, n);
    n += value.length;
    onProgress(n / total);
  }
  if (n !== total) throw new Error('Word data is incomplete');
  return new Model(meta, data.buffer);
}

/** Fetch one language's words, for a Blend. */
export async function loadPack(lang, base = 'data/lang/') {
  const r = await fetch(`${base}${lang}.json`);
  if (!r.ok) throw new Error(`Could not load ${lang} (${r.status})`);
  return r.json();
}
