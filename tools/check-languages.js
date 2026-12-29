// Play CPU games in the language packs: node tools/check-languages.js [games per language] [code ...]
// Join codes with + to mix languages: eng+spa+afr.
// Reports packs where a CPU breaks a rule, gets stuck, or barely understands its partner.
import { readFileSync, readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { Model, Blend, clashIn, ONE_WORD, clueProblem } from '../public/js/model.js';
import { Links } from '../public/js/links.js';
import { Mind, PERSONAS, TOPICS } from '../public/js/personas.js';
import { chooseClue, chooseGuess } from '../public/js/cpu.js';
import { newGame, giveClue, guess, pass, publicView, rng } from '../public/js/game.js';

const file = (f) => new URL(`../public/data/${f}`, import.meta.url);
const ids = Object.keys(PERSONAS);

function check(english, lang, games) {
  const m = new Blend(english, lang.split('+'), Object.fromEntries(lang.split('+').filter((l) => l !== 'eng').map((l) => [l, JSON.parse(readFileSync(file(`lang/${l}.json`)))])), TOPICS);
  const t = { lang, words: m.clueIds.length, board: m.board.flat().length, turns: 0, found: 0, wrong: 0, asked: 0, last: 0, problems: [] };
  for (const w of m.board.flat()) if (!ONE_WORD.test(w)) t.problems.push(`odd word ${w}`);
  for (let s = 1; s <= games; s++) {
    const g = newGame(m.board, rng(s), clashIn(m));
    const cast = [0, 1, 2, 3].map((k) => new Mind(m, ids[(s * 5 + k * 7) % ids.length], s * 4 + k));
    while (g.phase !== 'over') {
      const team = g.turn, side = team === 'red' ? 0 : 2;
      const c = chooseClue(g, cast[side], cast[side].persona.style);
      const open = g.cards.filter((x) => !x.revealed).map((x) => x.word);
      if (!c?.word || clueProblem(c.word, open, m)) t.problems.push(`clue ${c?.word} for ${open}`);
      t.last += c.risk === 1 && c.number === 0;
      giveClue(g, c.word, c.number);
      while (g.phase === 'guess') {
        const r = chooseGuess(publicView(g), cast[side + 1]);
        if (r.pass) pass(g); else guess(g, r.picks[0].index);
      }
      const all = g.turns.at(-1).guesses, hit = all.filter((x) => x.color === team).length;
      t.turns++; t.asked += c.number; t.found += hit; t.wrong += all.length - hit;
      if (g.turns.length > 60) { t.problems.push('never ends'); break; }
    }
  }
  return t;
}

if (isMainThread) {
  const games = Number(process.argv[2]) || 1;
  const named = process.argv.slice(3);
  const list = named.length ? named : readdirSync(file('lang/')).filter((f) => f !== 'index.json').map((f) => f.slice(0, -5));
  const n = Math.min(4, availableParallelism(), list.length);
  const out = (await Promise.all(Array.from({ length: n }, (_, k) => new Promise((ok, no) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { games, list: list.filter((_, i) => i % n === k) } });
    w.on('message', ok); w.on('error', no);
  })))).flat();
  const rate = (rows) => { const sum = (k) => rows.reduce((a, r) => a + r[k], 0); return `found ${(sum('found') / sum('turns')).toFixed(2)} of ${(sum('asked') / sum('turns')).toFixed(2)} asked, ${(sum('wrong') / sum('turns')).toFixed(2)} wrong per turn, ${sum('last')} clues of last resort`; };
  for (const [name, lo, hi] of [['2,000 words or more', 2000, 1e9], ['500 to 1,999', 500, 2000], ['150 to 499', 150, 500], ['under 150', 0, 150]]) {
    const rows = out.filter((r) => r.words >= lo && r.words < hi);
    if (rows.length) console.log(`${name}: ${rows.length} languages, ${rate(rows)}`);
  }
  if (named.length) for (const r of out) console.log(r.lang, rate([r]));
  const bad = out.filter((r) => r.problems.length);
  for (const r of bad.slice(0, 20)) console.log(`PROBLEM ${r.lang}: ${r.problems[0]} (${r.problems.length})`);
  console.log(`${out.length} languages played, ${bad.length} with problems`);
  process.exit(bad.length ? 1 : 0);
} else {
  const b = readFileSync(file('vectors.bin'));
  const english = new Model(JSON.parse(readFileSync(file('vocab.json'))), b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  english.links = new Links(new Uint8Array(readFileSync(file('links.bin'))), english.words.length);
  parentPort.postMessage(workerData.list.map((l) => {
    try { return check(english, l, workerData.games); } catch (e) { return { lang: l, words: 0, board: 0, turns: 0, found: 0, wrong: 0, asked: 0, last: 0, problems: [e.stack.split('\n').slice(0, 3).join(' ')] }; }
  }));
}
