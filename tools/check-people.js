// How much does a CPU think like people? Uses hints that people gave each other, left out of the links:
//   python3 tools/build_links.py FOLDER /tmp/links.bin 0.15 && node tools/check-people.js /tmp/links.bin
// Guessing: shown a person's hint and 25 board words, how often is the word they meant the CPU's first pick?
// Clues: of the word pairs a CPU's clue relies on, how many did people link too, among those left out?
import { readFileSync } from 'node:fs';
import { Links } from '../public/js/links.js';
import { Model } from '../public/js/model.js';
import { Mind, PERSONAS } from '../public/js/personas.js';
import { chooseClue } from '../public/js/cpu.js';
import { newGame, shuffle, rng } from '../public/js/game.js';

const file = process.argv[2], at = (f) => new URL(`../public/data/${f}`, import.meta.url);
const b = readFileSync(at('vectors.bin'));
const model = new Model(JSON.parse(readFileSync(at('vocab.json'))), b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
const left = JSON.parse(readFileSync(`${file}.left.json`));
const links = new Links(new Uint8Array(readFileSync(file)), model.words.length);
const board = new Set(model.board), pairs = new Set(left.map((p) => [...p].sort().join()));
const tests = left.flatMap(([x, y]) => [[x, y], [y, x]]).filter(([, w]) => board.has(w));
const ids = Object.keys(PERSONAS);

function guessing(mind) {
  let first = 0, three = 0;
  tests.forEach(([clue, word], i) => {
    const others = shuffle(model.board.filter((w) => w !== word), rng(i)).slice(0, 24);
    const m = mind(i), s = m.sim(clue, word), above = others.filter((w) => m.sim(clue, w) >= s).length;
    first += above === 0; three += above < 3;
  });
  return `right first ${(100 * first / tests.length).toFixed(1)}%, in the top three ${(100 * three / tests.length).toFixed(1)}%`;
}
function clues(n) {
  let asked = 0, backed = 0;
  const said = [];
  for (let s = 1; s <= n; s++) {
    const g = newGame(model.board, rng(s)), c = chooseClue(g, new Mind(model, ids[s % ids.length], s), 'balanced');
    asked += c.number;
    backed += c.intended.filter((w) => pairs.has([w, c.word].sort().join())).length;
    if (s <= 14) said.push(`${c.word} ${c.number} (${c.intended.join(', ')})`);
  }
  return `${asked} words aimed at, ${(100 * backed / asked).toFixed(1)}% linked by people in the ${pairs.size} pairs left out\n  ${said.join('; ')}`;
}
console.log(`${tests.length} hints from people`);
for (const [name, l] of [['word vectors only', null], ['with links', links]]) {
  model.links = l;
  const minds = ids.map((id, k) => new Mind(model, id, k));
  console.log(`${name}: plain ${guessing(() => model)}; personas ${guessing((i) => minds[i % minds.length])}\n  clues: ${clues(120)}`);
}
