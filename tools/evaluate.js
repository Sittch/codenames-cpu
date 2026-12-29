// Self-play benchmark: node tools/evaluate.js [games per spymaster] [persona ... | risk]
// Each persona gives clues to every other in rotation. One team plays alone; the other always skips.
import { readFileSync } from 'node:fs';
import { Links } from '../public/js/links.js';
import { Model } from '../public/js/model.js';
import { Mind, PERSONAS } from '../public/js/personas.js';
import { PERSONA_TUNING, rankClues, chooseClue, chooseGuess } from '../public/js/cpu.js';
import { newGame, giveClue, guess, pass, publicView, rng } from '../public/js/game.js';

Object.assign(PERSONA_TUNING, JSON.parse(process.env.TUNE || '{}'));
const only = process.argv.slice(3);
const url = (f) => new URL(`../public/data/${f}`, import.meta.url);
const b = readFileSync(url('vectors.bin'));
const model = new Model(JSON.parse(readFileSync(url('vocab.json'))), b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
if (!process.env.NO_LINKS) model.links = new Links(new Uint8Array(readFileSync(url('links.bin'))), model.words.length);
const games = Number(process.argv[2]) || 17;
const mind = (id, seed) => (id === 'none' ? model : new Mind(model, id, seed));

function play(spyId, opsId, s, t, sample) {
  const g = newGame(model.board, rng(s));
  const team = g.turn, spy = mind(spyId, s * 2), ops = mind(opsId, s * 2 + 1);
  t.games++;
  while (g.phase !== 'over') {
    const c = chooseClue(g, spy, spy.persona?.style);
    giveClue(g, c.word, c.number);
    const turn = g.turns.at(-1);
    while (g.phase === 'guess') {
      const r = chooseGuess(publicView(g), ops);
      if (r.pass) pass(g); else guess(g, r.picks[0].index);
    }
    t.turns++; t.asked += c.number;
    const hits = turn.guesses.filter((x) => c.intended.includes(g.cards[x.index].word)).length;
    t.found += turn.guesses.filter((x) => x.color === team).length;
    t.wrong += turn.guesses.filter((x) => x.color !== team).length;
    t.perfect += hits === c.number;
    for (const w of c.intended) { const v = model.linked(c.word, w); t.aims++; t.weak += v < 0.1; }
    sample?.push(`  ${c.word} ${c.number} [${c.intended}] -> ${turn.guesses.map((x) => g.cards[x.index].word + (x.color === team ? '+' : `(${x.color})`)).join(' ')}`);
    if (g.phase !== 'over') g.turn = team;
  }
  t.assassin += g.reason === 'assassin';
}
const zero = () => ({ games: 0, turns: 0, asked: 0, found: 0, wrong: 0, perfect: 0, assassin: 0, aims: 0, weak: 0 });
const row = (name, t) => console.log(`${name.padEnd(22)} turns/game ${(t.turns / t.games).toFixed(2)}  asked ${(t.asked / t.turns).toFixed(2)}  found ${(t.found / t.turns).toFixed(2)}  ` +
  `wrong/turn ${(t.wrong / t.turns).toFixed(2)}  clue fully read ${(100 * t.perfect / t.turns).toFixed(0)}%  hardly linked ${(100 * t.weak / t.aims).toFixed(0)}%  assassin ${(100 * t.assassin / t.games).toFixed(0)}%`);

const ids = Object.keys(PERSONAS);

/** Does the risk shown to a human spymaster match how often CPU guessers slip? */
function riskCheck(n) {
  const bins = Array.from({ length: 10 }, () => ({ n: 0, said: 0, wrong: 0 }));
  for (let s = 1; s <= n; s++) {
    const id = ids[s % ids.length];
    const g = newGame(model.board, rng(s + 9000));
    const ops = mind(id, s + 9000);
    for (const h of rankClues(g, new Mind(model, id, 0, { quirks: false }), { count: 40 })) {
      const c = structuredClone(g), team = c.turn;
      giveClue(c, h.word, h.number);
      while (c.phase === 'guess') {
        const r = chooseGuess(publicView(c), ops);
        if (r.pass) pass(c); else guess(c, r.picks[0].index);
      }
      const b = bins[Math.min(9, Math.floor(h.risk * 10))];
      b.n++; b.said += h.risk; b.wrong += c.turns[0].guesses.some((x) => x.color !== team);
    }
  }
  for (const b of bins) if (b.n) console.log(`risk check: shown ${(100 * b.said / b.n).toFixed(0).padStart(3)}%  actual ${(100 * b.wrong / b.n).toFixed(0).padStart(3)}%  (${b.n} clues)`);
}

const base = zero(), all = zero();
if (!only.length) {
  for (let s = 1; s <= games; s++) play('none', 'none', s, base);
  row('no personas', base);
}
for (const spy of only.length ? only.filter((x) => x in PERSONAS) : ids) {
  const t = zero(), sample = [], rivals = ids.filter((x) => x !== spy);
  for (let s = 1; s <= games; s++) play(spy, rivals[s % rivals.length], s + 1000 * ids.indexOf(spy), t, s === 1 ? sample : null);
  row(`${spy} gives clues`, t);
  if (process.env.SHOW) console.log(sample.join('\n'));
  for (const k in t) all[k] += t[k];
}
if (!only.length) row('all personas', all);
if (!only.length || only.includes('risk')) riskCheck(90);
