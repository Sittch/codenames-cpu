// Self-play benchmark: node tools/evaluate.js [games] [guesserDataDir] [style] [spymasterDataDir]
// Point the guesser at a different embedding to see how clues land with someone who
// does not think exactly like the CPU. One team plays alone; the other always skips.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Model } from '../public/js/model.js';
import { TUNING, chooseClue, chooseGuess } from '../public/js/cpu.js';
import { newGame, giveClue, guess, pass, publicView, rng } from '../public/js/game.js';

const own = fileURLToPath(new URL('../public/data', import.meta.url));
const read = (d) => {
  const b = readFileSync(`${d}/vectors.bin`);
  return new Model(JSON.parse(readFileSync(`${d}/vocab.json`)), b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
const [games = 100, guesserDir = own, style = 'balanced', spyDir = own] = process.argv.slice(2);
const spy = read(spyDir), guesser = guesserDir === spyDir ? spy : read(guesserDir);
const spyTuning = { ...TUNING, ...JSON.parse(process.env.TUNE || '{}') };
const t = { wins: 0, assassin: 0, turns: 0, found: 0, asked: 0, intendedHit: 0, wrong: 0, ms: 0, slow: 0 };
const sample = [];
for (let s = 1; s <= games; s++) {
  const g = newGame(spy.board, rng(s));
  const team = g.turn;
  while (g.phase !== 'over') {
    const t0 = performance.now();
    const c = chooseClue(g, spy, style, spyTuning);
    const ms = performance.now() - t0;
    t.ms += ms; t.slow = Math.max(t.slow, ms); t.turns++; t.asked += c.number;
    giveClue(g, c.word, c.number, { intended: c.intended });
    const turn = g.turns.at(-1);
    while (g.phase === 'guess') {
      const r = chooseGuess(publicView(g), guesser);
      if (r.pass) pass(g); else guess(g, r.picks[0].index);
    }
    t.found += turn.guesses.filter((x) => x.color === team).length;
    t.wrong += turn.guesses.filter((x) => x.color !== team).length;
    if (s <= 4) sample.push(`${c.word} ${c.number} [${c.intended}] -> ${turn.guesses.map((x) => g.cards[x.index].word + (x.color === team ? '+' : '(' + x.color + ')'))}`);
    if (g.phase !== 'over') g.turn = team;
  }
  if (g.winner === team) t.wins++;
  if (g.reason === 'assassin') t.assassin++;
}
const f = (x) => x.toFixed(2);
console.log(`${style}: wins ${f(t.wins / games)}, assassin ${f(t.assassin / games)}, turns/game ${f(t.turns / games)}, ` +
  `clue number ${f(t.asked / t.turns)}, found/turn ${f(t.found / t.turns)}, wrong/turn ${f(t.wrong / t.turns)}, clue ms ${f(t.ms / t.turns)} (max ${f(t.slow)})`);
if (process.env.SHOW) console.log(sample.join('\n'));
