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
  }

  /** Map a typed word to one the model knows, trying simple singular forms. */
  resolve(word) {
    const w = word.toLowerCase();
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

/** Why a clue breaks the rules for the face-up words, or null if it is legal. */
export function clueProblem(clue, visibleWords, model) {
  const c = clue.trim().toLowerCase();
  if (!c) return 'Type a one-word clue.';
  if (!/^\p{L}+$/u.test(c)) return 'A clue is a single word: letters only.';
  for (const w of visibleWords) {
    if (c === w) return `${w.toUpperCase()} is on the board.`;
    // Spelling alone would tie HAMMER to HAM, so related forms must also be close in meaning.
    if (sameFamily(c, w) && !(model.index.has(c) && model.sim(c, w) < RELATED)) return `${c.toUpperCase()} is a form of ${w.toUpperCase()}, which is on the board.`;
    // Compounds: SNOWMAN contains SNOW and MAN. CARBON is fine, as BON is not a word here.
    const [short, long] = c.length < w.length ? [c, w] : [w, c];
    if (short.length < 3) continue;
    const rest = long.startsWith(short) ? long.slice(short.length) : long.endsWith(short) ? long.slice(0, -short.length) : '';
    if (rest.length >= 3 && model.lemmas.has(rest)) return `${c.toUpperCase()} shares a part with ${w.toUpperCase()}, which is on the board.`;
  }
  return null;
}

/** Stricter test for the CPU's own clues, so nobody ever has to argue about one. */
export function cpuMaySay(clue, visibleWords) {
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
