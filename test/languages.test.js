import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Model, clueProblem, cpuMaySay, ONE_WORD, overlaps } from '../public/js/model.js';
import { Mind, TOPICS } from '../public/js/personas.js';
import { chooseClue, chooseGuess } from '../public/js/cpu.js';
import { newGame, publicView, giveClue, rng } from '../public/js/game.js';
import { MENUS, menuFor, t } from '../public/js/i18n.js';
import { menuText } from '../tools/menu-text.js';

const url = (f) => new URL(`../public/${f}`, import.meta.url);
const json = (f) => JSON.parse(readFileSync(url(f)));
const bytes = readFileSync(url('data/vectors.bin'));
const english = new Model(json('data/vocab.json'), bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
const load = (code) => Model.translated(english, json(`data/lang/${code}.json`), code, TOPICS);
const index = json('data/lang/index.json');

test('every language in the list has a sound pack, and every pack is in the list', () => {
  const files = readdirSync(url('data/lang/')).filter((f) => f !== 'index.json').map((f) => f.slice(0, -5));
  assert.deepEqual(files.sort(), index.map((l) => l[0]).sort());
  for (const [code, name, , count] of index) {
    const p = json(`data/lang/${code}.json`), words = p.words.split(',');
    assert.ok(name && /^[a-z]{3}(-[A-Z][a-z]{3,11})?$/.test(code), code);
    assert.equal(words.length, count, code);
    assert.equal(new Set(words).size, count, `${code} repeats a word`);
    assert.equal(p.means.split(' ').length, count, code);
    assert.ok(p.means.split(/[ .]/).every((x) => parseInt(x, 36) < english.words.length), code);
    assert.ok(p.board.length >= 36 && p.board.every((i) => ONE_WORD.test(words[i])), code);
  }
});

test('words in other languages mean what they should', () => {
  for (const [code, a, near, far] of [['deu', 'meer', 'schiff', 'richter'], ['spa', 'mar', 'barco', 'juez'], ['rus', 'море', 'корабль', 'судья'], ['jpn', '海', '船', '椅子'], ['swa', 'bahari', 'samaki', 'kitabu']]) {
    const m = load(code);
    for (const w of [a, near, far]) assert.ok(m.index.has(w), `${code} ${w}`);
    assert.ok(m.sim(a, near) > m.sim(a, far) + 0.1, code);
  }
});

test('clue rules hold in other languages', () => {
  const de = load('deu'), zh = load('zho-Hans'), vi = load('vie'), es = load('spa');
  assert.ok(clueProblem('Hund', ['hund'], de));
  assert.ok(clueProblem('schneemann', ['schnee'], de) || !de.index.has('schneemann'));
  assert.ok(clueProblem('zwei wörter', ['hund'], de));
  assert.equal(clueProblem('tier', ['hund', 'katze'], de), null);
  assert.equal(cpuMaySay('火车', ['车'], zh), false);
  assert.equal(clueProblem('动物', ['狗'], zh), null);
  assert.ok(vi.words.some((w) => w.includes(' ')), 'Vietnamese keeps its two-syllable words');
  assert.equal(clueProblem(vi.words.find((w) => w.includes(' ')), ['zzz'], vi), null);
  assert.equal(es.resolve('Corazon'), 'corazón');
});

test('CPUs can play in languages with few words', () => {
  for (const [code] of index.slice(-15)) {
    const m = load(code), g = newGame(m.board, rng(3), overlaps);
    const c = chooseClue(g, new Mind(m, 'kid', 1), 'bold');
    assert.equal(clueProblem(c.word, g.cards.map((x) => x.word), m), null, code);
    giveClue(g, c.word, c.number);
    assert.ok(chooseGuess(publicView(g), new Mind(m, 'cook', 2)).picks.length === 25);
  }
});

test('menus are complete in every language', () => {
  const keys = menuText().sort();
  const marks = (s) => (s.match(/\{\w+\}|<\/?\w+/g) ?? []).sort();
  for (const code of Object.keys(MENUS).filter((c) => c !== 'en')) {
    const dict = json(`i18n/${code}.json`);
    assert.deepEqual(Object.keys(dict).sort(), keys, code);
    for (const k of keys) {
      assert.ok(dict[k].trim(), `${code}: ${k}`);
      assert.deepEqual(marks(dict[k]), marks(k), `${code}: ${k}`);
    }
    assert.ok(index.some((l) => l[0] === MENUS[code][1]), code);
  }
});

test('menus follow the browser or the words', () => {
  assert.equal(menuFor('pt-BR'), 'pt');
  assert.equal(menuFor('zh-TW'), 'zh-Hant');
  assert.equal(menuFor('zh-CN'), 'zh-Hans');
  assert.equal(menuFor('spa'), 'es');
  assert.equal(menuFor('nav'), null);
  assert.equal(t('{n} words', { n: 5 }), '5 words');
});
