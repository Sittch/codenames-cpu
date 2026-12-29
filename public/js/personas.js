// CPU personalities. Each one associates words differently, so two CPUs can miss each
// other's hints the way people do.
import { MIX } from './model.js';

/**
 * mix:    1 thinks in dictionary meanings, 0 in what words turn up together in print
 * topics: words that define its interests; it over-reads links that run through them
 * lens:   how strongly those interests colour what it sees
 * quirk:  size of its private associations, the ones nobody else shares
 * vocab:  share of the clue list it uses, common words first
 * style:  risk level as a spymaster (see STYLES in cpu.js)
 */
export const PERSONAS = {
  professor: {
    name: 'Professor', blurb: 'Thinks in definitions, science and history. Careful, with a big vocabulary.',
    topics: ['science', 'history', 'physics', 'ancient', 'theory', 'literature'],
    mix: 0.9, lens: 1, quirk: 0.068, vocab: 1, style: 'cautious',
  },
  traveler: {
    name: 'Traveler', blurb: 'Thinks in places, journeys and the outdoors. Takes sensible risks.',
    topics: ['travel', 'island', 'tourist', 'mountain', 'voyage', 'wildlife'],
    mix: 0.5, lens: 1.1, quirk: 0.07, vocab: 0.7, style: 'balanced',
  },
  filmbuff: {
    name: 'Film Buff', blurb: 'Thinks in movies, music and famous stories. Bold.',
    topics: ['movie', 'actor', 'song', 'theater', 'drama', 'comedy'],
    mix: 0.2, lens: 1.2, quirk: 0.07, vocab: 0.6, style: 'bold',
  },
  cook: {
    name: 'Cook', blurb: 'Thinks in food, home and things you can hold. Careful, with plain words.',
    topics: ['food', 'recipe', 'kitchen', 'household', 'clothing', 'garden'],
    mix: 0.7, lens: 1.2, quirk: 0.068, vocab: 0.5, style: 'cautious',
  },
  coach: {
    name: 'Coach', blurb: 'Thinks in sports, contests and the day’s news. Bold, with everyday words.',
    topics: ['sport', 'team', 'championship', 'race', 'battle', 'business'],
    mix: 0.1, lens: 1.1, quirk: 0.07, vocab: 0.4, style: 'bold',
  },
  dreamer: {
    name: 'Dreamer', blurb: 'Thinks in myths, magic and moods. Hard to predict.',
    topics: ['magic', 'myth', 'dream', 'monster', 'spirit', 'poetry'],
    mix: 0.5, lens: 1.1, quirk: 0.078, vocab: 1, style: 'balanced',
  },
  naturalist: {
    name: 'Naturalist', blurb: 'Thinks in animals, plants and seasons. Patient and sensible.',
    topics: ['animal', 'forest', 'flower', 'bird', 'insect', 'farm'],
    mix: 0.7, lens: 1.1, quirk: 0.07, vocab: 0.8, style: 'balanced',
  },
  detective: {
    name: 'Detective', blurb: 'Thinks in crime, clues and secrets. Bold when it smells a lead.',
    topics: ['crime', 'police', 'evidence', 'spy', 'court', 'theft'],
    mix: 0.3, lens: 1.1, quirk: 0.07, vocab: 0.6, style: 'bold',
  },
  engineer: {
    name: 'Engineer', blurb: 'Thinks in machines, tools and buildings. Careful and exact.',
    topics: ['machine', 'engine', 'tool', 'electricity', 'steel', 'vehicle'],
    mix: 0.8, lens: 1.1, quirk: 0.066, vocab: 0.8, style: 'cautious',
  },
  stargazer: {
    name: 'Stargazer', blurb: 'Thinks in space, sky and weather. Takes sensible risks.',
    topics: ['planet', 'astronomy', 'sky', 'orbit', 'weather', 'telescope'],
    mix: 0.6, lens: 1.2, quirk: 0.072, vocab: 0.9, style: 'balanced',
  },
  medic: {
    name: 'Medic', blurb: 'Thinks in bodies, health and medicine. First, does no harm.',
    topics: ['medicine', 'disease', 'anatomy', 'surgery', 'patient', 'skin'],
    mix: 0.7, lens: 1.1, quirk: 0.066, vocab: 0.7, style: 'cautious',
  },
  sailor: {
    name: 'Sailor', blurb: 'Thinks in ships, storms and the sea. Takes sensible risks.',
    topics: ['ship', 'sea', 'harbor', 'storm', 'fishing', 'navy'],
    mix: 0.5, lens: 1.2, quirk: 0.072, vocab: 0.6, style: 'balanced',
  },
  general: {
    name: 'General', blurb: 'Thinks in war, strategy and power. Bold.',
    topics: ['army', 'war', 'weapon', 'fortress', 'king', 'attack'],
    mix: 0.2, lens: 1.1, quirk: 0.07, vocab: 0.6, style: 'bold',
  },
  banker: {
    name: 'Banker', blurb: 'Thinks in money, business and law. Careful with every bet.',
    topics: ['money', 'bank', 'market', 'trade', 'contract', 'tax'],
    mix: 0.1, lens: 1.1, quirk: 0.066, vocab: 0.6, style: 'cautious',
  },
  artist: {
    name: 'Artist', blurb: 'Thinks in color, craft and style. Hard to predict.',
    topics: ['painting', 'color', 'sculpture', 'fashion', 'design', 'fabric'],
    mix: 0.5, lens: 1.2, quirk: 0.078, vocab: 0.9, style: 'balanced',
  },
  gamer: {
    name: 'Gamer', blurb: 'Thinks in games, gadgets and cards. Bold, with everyday words.',
    topics: ['game', 'computer', 'poker', 'robot', 'internet', 'puzzle'],
    mix: 0.2, lens: 1.2, quirk: 0.07, vocab: 0.5, style: 'bold',
  },
  kid: {
    name: 'Kid', blurb: 'Thinks in toys, cartoons and school. Knows only simple words.',
    topics: ['toy', 'cartoon', 'school', 'candy', 'playground', 'pet'],
    mix: 0.6, lens: 1.2, quirk: 0.075, vocab: 0.25, style: 'bold',
  },
  literalist: {
    name: 'Literalist', blurb: 'Takes every word at face value. No hobbies, few surprises.',
    topics: [],
    mix: 1, lens: 0, quirk: 0.055, vocab: 0.7, style: 'balanced',
  },
};

/** [id, persona] pairs in alphabetical order, for menus. */
export const PERSONA_LIST = Object.entries(PERSONAS).sort(([, a], [, b]) => a.name.localeCompare(b.name));

/** Every English word the personas are defined by. */
export const TOPICS = [...new Set(Object.values(PERSONAS).flatMap((p) => p.topics))];

/** How much a link's strength varies from one CPU to the next, so that they misread each other now and then. */
const RECALL = 0.3;

/** Repeatable noise, roughly normal, for a pair of word ids. */
function quirkOf(seed, a, b) {
  let sum = 0;
  let h = Math.imul(seed ^ Math.imul(a + 1, 0x9e3779b1), 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35);
  for (let i = 0; i < 3; i++) {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    h ^= h >>> 15;
    sum += (h >>> 0) / 4294967296 - 0.5;
  }
  return Math.max(-1.6, Math.min(1.6, sum * 2)); // no wild outliers
}

/**
 * One CPU player's view of the word model. Offers what cpu.js needs of a Model.
 * Seeds differ per seat and game, so even two Cooks do not share private associations.
 */
export class Mind {
  constructor(model, id, seed = 0, { quirks = true } = {}) {
    const p = PERSONAS[id];
    if (!p) throw new Error(`No persona called ${id}`);
    Object.assign(this, { model, persona: p, seed, quirk: quirks ? p.quirk : 0, words: model.words });
    this.clueIds = model.clueIds.slice(0, Math.max(400, Math.floor(model.clueIds.length * p.vocab)));
    this.interests = new Map();
    this.columns = new Map();
  }

  resolve(word) { return this.model.resolve(word); }

  /** How much a word belongs to this persona's interests, from 0 to about 1. */
  interest(word) {
    let v = this.interests.get(word);
    if (v === undefined) {
      const near = this.persona.topics.map((t) => this.model.meaning(word, this.model.topic(t), MIX)).sort((a, b) => b - a);
      v = near.length < 2 ? 0 : Math.max(0, (near[0] + near[1]) / 2 - 0.1);
      this.interests.set(word, v);
    }
    return v;
  }

  sim(clue, word) {
    const noise = this.quirk ? quirkOf(this.seed, this.model.index.get(clue), this.model.index.get(word)) : 0;
    // Not every link comes to everyone's mind, so each is a little stronger or weaker here.
    const link = this.model.linked(clue, word) * Math.max(0, 1 + RECALL * noise);
    const s = this.model.meaning(clue, word, this.persona.mix) + link;
    const lens = this.persona.lens * this.interest(clue) * this.interest(word);
    // Strong links are common knowledge; private ones only sway the uncertain middle.
    const doubt = Math.min(1, Math.max(0, (0.5 - s) / 0.25));
    const quirk = this.quirk * doubt * noise;
    return s + lens + quirk;
  }

  column(word) {
    let col = this.columns.get(word);
    if (!col) {
      col = Float32Array.from(this.clueIds, (i) => this.sim(this.words[i], word));
      this.columns.set(word, col);
    }
    return col;
  }

  /** As a spymaster, lean toward clues from its own world. */
  taste(k) { return 0.35 * this.interest(this.words[this.clueIds[k]]); }
}
