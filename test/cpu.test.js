import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Model, sameFamily, clueProblem, cpuMaySay } from '../public/js/model.js';
import { Mind, PERSONAS } from '../public/js/personas.js';
import { rankClues, chooseClue, chooseGuess, STYLES } from '../public/js/cpu.js';
import { newGame, giveClue, guess, pass, publicView, rng } from '../public/js/game.js';

const url = (f) => new URL(`../public/data/${f}`, import.meta.url);
const bytes = readFileSync(url('vectors.bin'));
const model = new Model(JSON.parse(readFileSync(url('vocab.json'))), bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));

const view = (words, word, number, extra = {}) => ({
  team: 'red', guessesLeft: number + 1,
  cards: words.map((w) => ({ word: w, revealed: false, color: null })),
  turns: [{ team: 'red', word, number, guesses: [] }], ...extra,
});

test('the model relates words sensibly', () => {
  assert.ok(model.sim('ocean', 'beach') > model.sim('ocean', 'judge') + 0.2);
  assert.ok(model.sim('piano', 'orchestra') > model.sim('piano', 'cactus') + 0.2);
});

test('word forms are recognised, lookalikes are not', () => {
  for (const [a, b] of [['pirate', 'pirates'], ['egypt', 'egyptian'], ['tooth', 'teeth'], ['run', 'running'], ['berry', 'berries'], ['dance', 'dancing']]) {
    assert.ok(sameFamily(a, b), `${a}/${b}`);
  }
  for (const [a, b] of [['car', 'carbon'], ['pan', 'panda'], ['ring', 'spring']]) assert.ok(!sameFamily(a, b), `${a}/${b}`);
});

test('illegal human clues are explained, legal ones pass', () => {
  const board = ['snowman', 'car', 'egypt', 'spring', 'ham', 'dance', 'fair', 'pirate'];
  for (const c of ['', 'two words', 'a1', 'car', 'cars', 'snow', 'egyptian', 'dancer', 'pirates']) assert.ok(clueProblem(c, board, model), c);
  for (const c of ['carbon', 'winter', 'pyramid', 'hammer', 'fairy']) assert.equal(clueProblem(c, board, model), null, c);
});

test('the guesser picks obvious words', () => {
  const words = ['beach', 'whale', 'judge', 'piano', 'cactus', 'robot', 'cheese', 'castle'];
  const { picks, pass: stop } = chooseGuess(view(words, 'ocean', 2), model);
  assert.deepEqual(new Set(picks.slice(0, 2).map((p) => p.word)), new Set(['beach', 'whale']));
  assert.equal(stop, false);
  assert.equal(chooseGuess(view(words, 'keyboard', 1), model).picks[0].word, 'piano');
});

test('the guesser stops after its number, but uses the bonus guess on an old clue', () => {
  const words = ['beach', 'whale', 'judge', 'piano', 'cactus'];
  const done = view(words, 'ocean', 1);
  done.cards[0] = { word: 'beach', revealed: true, color: 'red' };
  done.turns[0].guesses = [{ index: 0, color: 'red' }];
  assert.equal(chooseGuess(done, model).pass, true);
  done.turns.unshift({ team: 'red', word: 'keyboard', number: 1, guesses: [] });
  const r = chooseGuess(done, model);
  assert.equal(r.pass, false);
  assert.equal(r.picks[0].word, 'piano');
});

test('the guesser survives an unknown clue word', () => {
  const r = chooseGuess(view(['beach', 'whale'], 'zzxqj', 1), model);
  assert.equal(r.picks.length, 2);
  assert.ok(r.picks.every((p) => Number.isFinite(p.confidence)));
});

for (const style of Object.keys(STYLES)) {
  test(`two ${style} CPU teams always finish, with legal unrepeated clues`, () => {
    let assassins = 0;
    for (let s = 1; s <= 30; s++) {
      const g = newGame(model.board, rng(s));
      for (let n = 0; g.phase !== 'over'; n++) {
        assert.ok(n < 60, 'game is stuck');
        const live = g.cards.filter((c) => !c.revealed);
        const c = chooseClue(g, model, style);
        assert.ok(c.number >= 1 && c.number === c.intended.length);
        assert.ok(cpuMaySay(c.word, live.map((x) => x.word)), c.word);
        assert.equal(clueProblem(c.word, live.map((x) => x.word), model), null, c.word);
        assert.ok(!g.turns.some((t) => t.word === c.word), 'repeated clue');
        assert.ok(c.intended.every((w) => live.find((x) => x.word === w).color === g.turn));
        giveClue(g, c.word, c.number);
        while (g.phase === 'guess') {
          const r = chooseGuess(publicView(g), model);
          if (r.pass) pass(g); else guess(g, r.picks[0].index);
        }
      }
      if (g.reason === 'assassin') assassins++;
    }
    assert.ok(assassins <= 3, `${assassins} assassin losses in 30 games`);
  });
}

test('suggestions are legal, distinct in aim, and never repeat a used clue', () => {
  const g = newGame(model.board, rng(5));
  g.turns.push({ team: 'red', word: rankClues(g, model)[0].word, number: 1, guesses: [] });
  const live = g.cards.map((c) => c.word);
  const list = rankClues(g, new Mind(model, 'coach', 0, { quirks: false }), { count: 16 });
  assert.equal(list.length, 16);
  assert.equal(new Set(list.map((h) => [...h.intended].sort().join())).size, 16);
  for (const h of list) {
    assert.notEqual(h.word, g.turns[0].word);
    assert.equal(clueProblem(h.word, live, model), null);
    assert.equal(h.number, h.intended.length);
    assert.ok(h.chance > 0 && h.chance <= 1);
    assert.notEqual(h.danger.color, g.turn);
  }
});

test('a persona is repeatable for a seed and differs between seeds', () => {
  const s = (seed) => new Mind(model, 'dreamer', seed).sim('river', 'bank');
  assert.equal(s(1), s(1));
  assert.notEqual(s(1), s(2));
});

test('personas get obvious clues at least 95% of the time', () => {
  const words = ['beach', 'judge', 'piano', 'cactus', 'robot', 'cheese', 'castle', 'tooth'];
  const ids = Object.keys(PERSONAS), seeds = 50;
  for (const [clue, want] of [['keyboard', 'piano'], ['dentist', 'tooth'], ['court', 'judge'], ['sand', 'beach']]) {
    let right = 0;
    for (const id of ids) {
      for (let seed = 0; seed < seeds; seed++) right += chooseGuess(view(words, clue, 1), new Mind(model, id, seed)).picks[0].word === want;
    }
    assert.ok(right / (ids.length * seeds) >= 0.95, `${clue}: ${right}/${ids.length * seeds}`);
  }
});

test('personas misread some of each other’s clues, but not most', () => {
  const ids = Object.keys(PERSONAS);
  let read = 0, clues = 0;
  for (let s = 1; s <= 24; s++) {
    const g = newGame(model.board, rng(s));
    const spy = new Mind(model, ids[s % 6], s), ops = new Mind(model, ids[(s + 1 + s % 5) % 6], s + 500);
    const team = g.turn;
    while (g.phase !== 'over') {
      const c = chooseClue(g, spy, spy.persona.style);
      giveClue(g, c.word, c.number);
      while (g.phase === 'guess') {
        const r = chooseGuess(publicView(g), ops);
        if (r.pass) pass(g); else guess(g, r.picks[0].index);
      }
      clues++;
      const got = g.turns.at(-1).guesses.map((x) => g.cards[x.index].word);
      read += c.intended.every((w) => got.includes(w));
      if (g.phase !== 'over') g.turn = team;
    }
  }
  assert.ok(read / clues > 0.5 && read / clues < 0.9, `fully read ${read}/${clues}`);
});
