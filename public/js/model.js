// Word-association model: int8 word vectors plus clue legality checks.
// Each vector has two halves, one per source: ConceptNet Numberbatch (meanings, as in a
// dictionary) and GloVe (which words turn up together in news and encyclopedia text).

/** Default share of the Numberbatch half in a similarity. */
export const MIX = 0.6;

export class Model {
  constructor(meta, buffer) {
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
  }

  /** The model's own entry for one of the English words that define a persona's interests. */
  topic(word) { return this.lang === 'eng' ? word : `en:${word}`; }

  /**
   * The model for another language. Its words borrow the meanings of the English words they
   * translate, so nothing else about the CPU has to change.
   */
  static translated(english, pack, lang, topics = []) {
    const m = Object.create(Model.prototype);
    const words = pack.words.split(',');
    const means = pack.means.split(' ').map((x) => x.split('.').map((id) => parseInt(id, 36)));
    if (words.length !== means.length) throw new Error('Language data is incomplete');
    const { dims, half } = english;
    Object.assign(m, {
      lang, ling: Boolean(pack.ling), dims, half, clueIds: words.map((_, i) => i), lemmas: new Set(words),
      board: pack.board.map((i) => words[i]), columns: new Map(),
      words: [...words, ...topics.map((t) => `en:${t}`)],
      vec: new Float32Array((words.length + topics.length) * dims),
    });
    m.index = new Map(m.words.map((w, i) => [w, i]));
    [...means, ...topics.map((t) => [english.index.get(t)])].forEach((ids, i) => {
      for (const o of [0, half]) {
        const at = i * dims + o;
        for (const id of ids) for (let d = 0; d < half; d++) m.vec[at + d] += english.vec[id * dims + o + d];
        let s = 0;
        for (let d = 0; d < half; d++) s += m.vec[at + d] ** 2;
        const k = 1 / Math.sqrt(s || 1);
        for (let d = 0; d < half; d++) m.vec[at + d] *= k;
      }
    });
    // So that people can leave out accents and other marks.
    m.plain = new Map();
    for (const w of words) if (!m.plain.has(unmarked(w))) m.plain.set(unmarked(w), w);
    return m;
  }

  /** Map a typed word to one the model knows, trying simple singular forms. */
  resolve(word) {
    const w = word.toLowerCase();
    if (this.lang !== 'eng') return this.index.has(w) ? w : this.plain.get(unmarked(w)) ?? null;
    const tries = [w, w.replace(/s$/, ''), w.replace(/es$/, ''), w.replace(/ies$/, 'y')];
    return tries.find((t) => this.index.has(t)) ?? null;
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

/** Why a clue breaks the rules for the face-up words, as { text, clue, word }, or null if it is legal. */
export function clueProblem(clue, visibleWords, model) {
  const c = clue.trim().toLowerCase();
  if (!c) return { text: 'Type a one-word clue.' };
  const foreign = model.lang !== 'eng';
  if (!(foreign ? ONE_WORD : /^\p{L}+$/u).test(c) || (c.includes(' ') && model.lang !== 'vie')) return { text: 'A clue is a single word: letters only.' };
  if (foreign) {
    const said = model.resolve(c) ?? c;
    for (const w of visibleWords) {
      if (said === w || c === w) return { text: '{word} is on the board.', word: w };
      const close = model.index.has(said) ? model.sim(said, w) : 1;
      if ((overlaps(said, w) && (close >= RELATED || DENSE.test(w))) || (model.index.has(said) && kin(said, w, model))) {
        return { text: '{clue} is too close to {word}, which is on the board.', clue: c, word: w };
      }
    }
    return null;
  }
  for (const w of visibleWords) {
    if (c === w) return { text: '{word} is on the board.', word: w };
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
  if (model && model.lang !== 'eng') {
    return visibleWords.every((w) => !overlaps(clue, w) && !kin(clue, w, model)
      && !(DENSE.test(clue) && [...clue].some((ch) => /\p{Script=Han}/u.test(ch) && w.includes(ch))));
  }
  return visibleWords.every((w) => {
    if (clue.includes(w) || w.includes(clue) || sameFamily(clue, w)) return false;
    let p = 0;
    while (p < clue.length && clue[p] === w[p]) p++;
    return !(p >= 4 && p >= Math.min(clue.length, w.length) - 2);
  });
}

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

/** Fetch one language's words and build its model. */
export async function loadLanguage(english, lang, topics, base = 'data/lang/') {
  const r = await fetch(`${base}${lang}.json`);
  if (!r.ok) throw new Error(`Could not load ${lang} (${r.status})`);
  return Model.translated(english, await r.json(), lang, topics);
}
