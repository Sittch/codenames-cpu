// Word-association model: int8 word vectors plus clue legality checks.
// Each vector has two halves, one per source: ConceptNet Numberbatch (meanings, as in a
// dictionary) and GloVe (which words turn up together in news and encyclopedia text).

import { Links } from './links.js';
import { unmarked } from './finder.js';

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

  /** How closely two words go together: what they mean, plus what people link. */
  sim(a, b, mix = MIX) { return this.meaning(a, b, mix) + this.linked(a, b); }

  linked(a, b) { return this.links ? this.links.row(this.index.get(b))[this.index.get(a)] : 0; }

  /** Closeness by the word vectors alone, from about 0 to 1. The rules go by this. */
  meaning(a, b, mix = MIX) {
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
      english, langs, lang: langs.join('+'), tongues: [...langs], learned: [], dims, half, lemmas: english.lemmas, columns: new Map(),
      words: [], index: new Map(), means: [], from: [], rows: [], plain: new Map(),
    });
    const lists = langs.map((lang, at) => {
      if (lang === 'eng') {
        for (const i of english.clueIds) this.add(english.words[i], [i], at);
        return { clues: english.clueIds.map((i) => english.words[i]), board: english.board };
      }
      const words = packs[lang].words.split(',');
      const means = packs[lang].means.split(' ');
      if (words.length !== means.length) throw new Error('Language data is incomplete');
      words.forEach((w, i) => this.add(w, means[i].split('.').map((id) => parseInt(id, 36)), at));
      return { clues: words, board: packs[lang].board.map((i) => words[i]) };
    });
    // The rest of the English list has plurals, but also names like AGUA and BAUM: other languages come first.
    if (langs.includes('eng')) english.words.forEach((w, i) => { if (!this.index.has(w)) this.add(w, [i], langs.indexOf('eng')); });
    // Everyday words first, taking turns so that no language is favoured.
    const clues = new Set(), longest = Math.max(...lists.map((l) => l.clues.length));
    for (let i = 0; i < longest && clues.size < english.clueIds.length; i++) {
      for (let k = 0; k < lists.length; k++) {
        const w = lists[(i + k) % lists.length].clues[i];
        if (w) clues.add(this.index.get(w));
      }
    }
    this.clueIds = [...clues].slice(0, english.clueIds.length);
    this.board = lists.length === 1 ? lists[0].board : lists.map((l) => l.board);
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

  /**
   * Take in a word from a language that is not in play, because someone used it as a clue.
   * It is no part of the CPU's own clue list. unlearn() forgets the last, or all. `near` means
   * that the ids are what the word brings to mind, not translations of it.
   */
  learn(word, lang, ids, near = false) {
    if (near) ids = Object.assign([...ids], { near });
    let at = this.tongues.indexOf(lang);
    if (at < 0) at = this.tongues.push(lang) - 1;
    const i = this.index.get(word);
    if (i !== undefined && this.from[i].includes(at) && this.means[i].some((m) => m.join() === ids.join())) return;
    const fresh = i === undefined, { size } = this.plain;
    this.add(word, ids, at);
    const k = this.index.get(word);
    delete this.rows[k];
    this.learned.push(() => {
      this.means[k].pop();
      this.from[k].pop();
      delete this.rows[k];
      if (!fresh) return;
      this.words.pop();
      this.means.pop();
      this.from.pop();
      this.index.delete(word);
      if (this.plain.size > size) this.plain.delete(unmarked(word));
    });
  }

  unlearn(count = this.learned.length) {
    while (count-- > 0) this.learned.pop()?.();
    if (!this.learned.length) this.tongues.length = this.langs.length;
  }

  /** Is this one of the words of a language in play? The English list also holds names, like AGUA, which do not count. */
  solid(word) {
    const w = this.resolve(word);
    return w !== null && this.langsOf(w).some((l) => this.langs.includes(l) && (l !== 'eng' || singular(w).some((t) => this.english.lemmas.has(t))));
  }

  topic(word) { return `en:${word}`; }

  langsOf(word) { return (this.from[this.index.get(word)] ?? []).map((at) => this.tongues[at]); }

  /**
   * A word's separate meanings, each as English word ids, with the languages it has them in.
   * Nearly always one. False friends have more: GIFT is a present in English, poison in German.
   */
  senses(word) {
    const out = [];
    const i = this.index.get(word);
    this.means[i]?.forEach((ids, k) => {
      const at = this.from[i][k], like = out.filter((s) => this.alike(s.ids, ids));
      const merged = { ids: [...new Set([...like.flatMap((s) => s.ids), ...ids])], from: [...like.flatMap((s) => s.from), at], lists: [...like.flatMap((s) => s.lists), ids] };
      if (like.length) out.splice(out.indexOf(like[0]), 1, merged); else out.push(merged);
      for (const s of like.slice(1)) out.splice(out.indexOf(s), 1);
    });
    return out;
  }

  alike(a, b) {
    if (a.some((id) => b.includes(id))) return true;
    const { words } = this.english;
    return a.some((x) => b.some((y) => this.english.meaning(words[x], words[y]) >= 0.5));
  }

  /** Do two words of different languages say the same thing? */
  translates(a, b) {
    if (this.tongues.length < 2 || !this.index.has(a) || !this.index.has(b)) return false;
    const exact = (w) => this.senses(w).filter((s) => !s.lists.every((l) => l.near));
    const y = exact(b);
    return exact(a).some((s) => y.some((t) => s.ids.some((id) => t.ids.includes(id)) && !s.from.some((at) => t.from.includes(at))))
      && this.meaning(a, b) >= 0.5;
  }

  /** What a word means, in English, or '' if it is plain English already. Unrelated meanings are parted by a slash. */
  gloss(word) {
    const senses = this.senses(word);
    if (senses.length < 2 && senses[0]?.from.some((at) => this.tongues[at] === 'eng')) return '';
    const text = senses.map((s) => s.lists.reduce((x, y) => (y.length < x.length ? y : x)).slice(0, 2).map((id) => this.english.words[id]).join(', ')).join(' / ');
    return text === word ? '' : text;
  }

  resolve(word) {
    const w = word.toLowerCase();
    if (this.index.has(w)) return w;
    return (this.langs.includes('eng') ? singular(w).find((t) => this.english.index.has(t)) : null) ?? this.plain.get(unmarked(w)) ?? null;
  }

  linked(a, b) {
    const { links } = this.english, from = this.means[this.index.get(b)], to = this.means[this.index.get(a)];
    if (!links) return 0;
    let best = 0;
    for (const x of from) for (const id of x) { const row = links.row(id); for (const y of to) for (const k of y) if (row[k] > best) best = row[k]; }
    return best;
  }

  /** One vector for each separate meaning. */
  row(i) {
    if (this.rows[i]) return this.rows[i];
    const { dims, half, english } = this;
    this.rows[i] = this.senses(this.words[i]).map(({ lists }) => {
      const v = new Float32Array(dims);
      for (const o of [0, half]) {
        for (const ids of lists) for (const id of ids) for (let d = o; d < o + half; d++) v[d] += english.vec[id * dims + d] / ids.length;
        let s = 0;
        for (let d = o; d < o + half; d++) s += v[d] ** 2;
        const k = 1 / Math.sqrt(s || 1);
        for (let d = o; d < o + half; d++) v[d] *= k;
      }
      return v;
    });
    return this.rows[i];
  }

  /** A word with separate meanings is as close as its closest one, so a clue can play on any of them. */
  meaning(a, b, mix = MIX) {
    let best = -Infinity;
    for (const x of this.row(this.index.get(a))) {
      for (const y of this.row(this.index.get(b))) {
        let m = 0, t = 0;
        for (let d = 0; d < this.half; d++) m += x[d] * y[d];
        for (let d = this.half; d < this.dims; d++) t += x[d] * y[d];
        best = Math.max(best, mix * m + (1 - mix) * t);
      }
    }
    return best;
  }
}

const singular = (w) => [w, w.replace(/s$/, ''), w.replace(/es$/, ''), w.replace(/ies$/, 'y')];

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
  if (model.meaning(a, b) < 0.5) return false;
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
  if (!(bothEnglish(c, c, model) && !model.index.has(c) ? /^\p{L}+$/u : ONE_WORD).test(c) || (c.includes(' ') && !(model.tongues ?? model.langs).includes('vie'))) return { text: 'A clue is a single word: letters only.' };
  const letters = c.replace(/['’-]/g, ''); // SPIDER-MAN is SPIDERMAN
  const said = model.tongues ? model.resolve(c) ?? c : c;
  for (const w of visibleWords) {
    if (c === w || said === w) return { text: '{word} is on the board.', word: w };
    if (model.translates?.(said, w)) return { text: '{clue} is a translation of {word}, which is on the board.', clue: c, word: w };
    if (!bothEnglish(said, w, model)) {
      const close = model.index.has(said) ? model.meaning(said, w) : 1;
      if ((overlaps(said, w) && (close >= RELATED || DENSE.test(w))) || (model.index.has(said) && kin(said, w, model))) {
        return { text: '{clue} is too close to {word}, which is on the board.', clue: c, word: w };
      }
      continue;
    }
    // Spelling alone would tie HAMMER to HAM, so related forms must also be close in meaning.
    if (sameFamily(letters, w) && !(model.index.has(c) && model.meaning(c, w) < RELATED)) return { text: '{clue} is a form of {word}, which is on the board.', clue: c, word: w };
    // Compounds: SNOWMAN contains SNOW and MAN. CARBON is fine, as BON is not a word here.
    const [short, long] = letters.length < w.length ? [letters, w] : [w, letters];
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
      return !overlaps(clue, w) && !kin(clue, w, model) && !model.translates?.(clue, w)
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
  const [meta, res, links] = await Promise.all([get('vocab.json').then((r) => r.json()), get('vectors.bin'), get('links.bin').then((r) => r.arrayBuffer())]);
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
  const model = new Model(meta, data.buffer);
  model.links = new Links(links, model.words.length);
  return model;
}

/** The English word someone means, everyday words first, for clues in games without English. */
export function findEnglish(english, word) {
  const tries = singular(word);
  const w = tries.find((t) => english.lemmas.has(t)) ?? tries.find((t) => english.index.has(t));
  if (!w) return null;
  // COWS is COW as well, though NEWS is not NEW.
  const forms = singular(w).filter((t) => t === w || (english.index.has(t) && english.meaning(t, w) >= 0.5));
  return { ids: [...new Set(forms)].map((t) => english.index.get(t)), everyday: forms.some((t) => english.lemmas.has(t)) };
}

/** Fetch one language's words, for a Blend. */
export async function loadPack(lang, base = 'data/lang/') {
  const r = await fetch(`${base}${lang}.json`);
  if (!r.ok) throw new Error(`Could not load ${lang} (${r.status})`);
  return r.json();
}
