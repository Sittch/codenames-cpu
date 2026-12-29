// Self-play benchmark: node tools/evaluate.js [games per pairing] [spymaster persona]
// Every persona gives clues to every persona. One team plays alone; the other always skips.
import { readFileSync } from 'node:fs';
import { Model } from '../public/js/model.js';
import { Mind, PERSONAS } from '../public/js/personas.js';
import { PERSONA_TUNING, chooseClue, chooseGuess } from '../public/js/cpu.js';
import { newGame, giveClue, guess, pass, publicView, rng } from '../public/js/game.js';

Object.assign(PERSONA_TUNING, JSON.parse(process.env.TUNE || '{}'));
const only = process.argv[3];
const url = (f) => new URL(`../public/data/${f}`, import.meta.url);
const b = readFileSync(url('vectors.bin'));
const model = new Model(JSON.parse(readFileSync(url('vocab.json'))), b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
const games = Number(process.argv[2]) || 4;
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
    sample?.push(`  ${c.word} ${c.number} [${c.intended}] -> ${turn.guesses.map((x) => g.cards[x.index].word + (x.color === team ? '+' : `(${x.color})`)).join(' ')}`);
    if (g.phase !== 'over') g.turn = team;
  }
  t.assassin += g.reason === 'assassin';
}
const zero = () => ({ games: 0, turns: 0, asked: 0, found: 0, wrong: 0, perfect: 0, assassin: 0 });
const row = (name, t) => console.log(`${name.padEnd(22)} turns/game ${(t.turns / t.games).toFixed(2)}  asked ${(t.asked / t.turns).toFixed(2)}  found ${(t.found / t.turns).toFixed(2)}  ` +
  `wrong/turn ${(t.wrong / t.turns).toFixed(2)}  clue fully read ${(100 * t.perfect / t.turns).toFixed(0)}%  assassin ${(100 * t.assassin / t.games).toFixed(0)}%`);

const ids = Object.keys(PERSONAS);
const base = zero(), all = zero();
if (!only) {
  for (let s = 1; s <= games * 6; s++) play('none', 'none', s, base);
  row('no personas', base);
}
for (const spy of only ? [only] : ids) {
  const t = zero(), sample = [];
  for (const ops of ids) for (let s = 1; s <= games; s++) play(spy, ops, s + 1000 * ids.indexOf(ops), t, ops === ids[(ids.indexOf(spy) + 1) % 6] && s === 1 ? sample : null);
  row(`${spy} gives clues`, t);
  if (process.env.SHOW) console.log(sample.join('\n'));
  for (const k in t) all[k] += t[k];
}
if (!only) row('all pairings', all);
