import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Model, Blend, clashIn, clueProblem, cpuMaySay, findEnglish, ONE_WORD } from '../public/js/model.js';
import { fileOf, readFinds, unmarked, meanings, FILES } from '../public/js/finder.js';
import { Links, LINK } from '../public/js/links.js';
import { Mind, TOPICS } from '../public/js/personas.js';
import { chooseClue, chooseGuess } from '../public/js/cpu.js';
import { newGame, publicView, giveClue, rng } from '../public/js/game.js';
import { LANGS } from '../public/js/room.js';
import { MENUS, menuFor, t } from '../public/js/i18n.js';
import { menuText } from '../tools/menu-text.js';

const url = (f) => new URL(`../public/${f}`, import.meta.url);
const json = (f) => JSON.parse(readFileSync(url(f)));
const bytes = readFileSync(url('data/vectors.bin'));
const english = new Model(json('data/vocab.json'), bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
english.links = new Links(new Uint8Array(readFileSync(url('data/links.bin'))), english.words.length);
const load = (code) => new Blend(english, [code], { [code]: json(`data/lang/${code}.json`) }, TOPICS);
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
  assert.equal(clueProblem(vi.words.find((w) => w.includes(' ') && vi.sim(w, 'chó') < 0.2), ['chó'], vi), null);
  assert.equal(es.resolve('Corazon'), 'corazón');
});

test('CPUs can play in languages with few words', () => {
  for (const [code] of index.slice(-15)) {
    const m = load(code), g = newGame(m.board, rng(3), clashIn(m));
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

const mix = (...langs) => new Blend(english, langs, Object.fromEntries(langs.filter((l) => l !== 'eng').map((l) => [l, json(`data/lang/${l}.json`)])), TOPICS);

test('a board can mix languages in equal shares, without translations of the same word', () => {
  const m = mix('eng', 'spa', 'afr');
  for (let s = 1; s <= 20; s++) {
    const words = newGame(m.board, rng(s), clashIn(m)).cards.map((c) => c.word);
    for (const l of m.langs) assert.ok(words.filter((w) => m.langsOf(w).includes(l)).length >= 7, `${l} in game ${s}`);
    for (const a of words) for (const b of words) assert.ok(a === b || !m.translates(a, b), `${a} ${b}`);
  }
});

test('clues may be in any of the languages, but not translate a board word', () => {
  const m = mix('eng', 'spa', 'afr');
  assert.equal(clueProblem('animal', ['perro', 'boom'], m), null);
  assert.equal(clueProblem('bos', ['tree'], m), null);
  assert.match(clueProblem('dog', ['perro'], m).text, /translation/);
  assert.match(clueProblem('hond', ['dog'], m).text, /translation/);
  assert.match(clueProblem('dogs', ['dog'], m).text, /form of/);
  assert.equal(cpuMaySay('hond', ['dog'], m), false);
  assert.ok(m.sim('perro', 'hond') > 0.8 && m.sim('perro', 'hond') > m.sim('perro', 'boom') + 0.3);
  assert.equal(m.resolve('dogs'), 'dogs');
});

test('CPUs give clues in every language of a mix, and more languages do not add work', () => {
  const m = mix('eng', 'spa', 'afr'), seen = { eng: 0, spa: 0, afr: 0 };
  for (let s = 1; s <= 24; s++) {
    const g = newGame(m.board, rng(s), clashIn(m));
    const c = chooseClue(g, new Mind(m, 'cook', s), 'balanced');
    assert.equal(clueProblem(c.word, g.cards.map((x) => x.word), m), null);
    for (const l of m.langsOf(c.word)) seen[l]++;
  }
  assert.ok(Object.values(seen).every((n) => n >= 2), JSON.stringify(seen));
  const many = mix('eng', ...index.slice(0, 40).map((l) => l[0]));
  assert.equal(many.clueIds.length, english.clueIds.length);
  assert.ok(newGame(many.board, rng(1), clashIn(many)).cards.length === 25);
});

test('online games accept a list of languages and nothing else', () => {
  for (const ok of ['eng', 'eng+spa+afr', 'zho-Hans+eng']) assert.ok(LANGS.test(ok), ok);
  for (const no of ['', 'eng+', '+eng', 'eng spa', '../x', 'eng+<b>']) assert.ok(!LANGS.test(no), no);
});

test('false friends keep both meanings, and clues can play on either', () => {
  const m = mix('eng', 'deu', 'spa');
  assert.equal(m.senses('gift').length, 2);
  assert.ok(m.sim('gift', 'present') > 0.25 && m.sim('gift', 'toxic') > 0.4, `${m.sim('gift', 'present')} ${m.sim('gift', 'toxic')}`);
  assert.match(clueProblem('poison', ['gift'], m).text, /translation/);
  assert.match(clueProblem('veneno', ['gift'], m).text, /translation/);
  assert.equal(clueProblem('snake', ['gift'], m), null);
  assert.match(m.gloss('gift'), /gift \/ poison/);
  assert.ok(m.board[1].includes('gift'));
  assert.equal(m.gloss('perro'), 'dog');
  assert.equal(m.gloss('piano'), '');
  assert.ok(m.board.flat().some((w) => m.senses(w).length > 1), 'they are dealt too');
});

const lookUp = (w) => readFinds(readFileSync(url(`data/find/${fileOf(unmarked(w))}.txt`), 'utf8'), w);

test('any word of any language can be looked up', () => {
  assert.equal(readdirSync(url('data/find/')).length, FILES);
  for (const [code] of index.filter((_, i) => i % 97 === 0)) {
    const p = json(`data/lang/${code}.json`), means = p.means.split(' ');
    p.words.split(',').forEach((w, i) => {
      if (i % 211) return;
      const f = lookUp(w).find((x) => x.lang === code);
      assert.equal(f?.ids.map((id) => id.toString(36)).join('.'), means[i], `${code} ${w}`);
    });
  }
  assert.ok(lookUp('corazon').some((f) => f.lang === 'spa'), 'accents can be left out');
  assert.deepEqual(lookUp('blorptang'), []);
  const leer = meanings(lookUp('leer'));
  assert.notEqual(leer.find((g) => g.langs.includes('deu')), leer.find((g) => g.langs.includes('spa')));
});

test('a clue may come from a language that is not in play', () => {
  const kin = load('kin'), was = [kin.words.length, kin.tongues.length, kin.plain.size];
  assert.equal(kin.solid('money'), false);
  const cow = findEnglish(english, 'cows');
  assert.deepEqual(cow.ids.map((i) => english.words[i]), ['cows', 'cow']);
  assert.deepEqual(findEnglish(english, 'news').ids.map((i) => english.words[i]), ['news']);
  kin.learn('cow', 'eng', cow.ids);
  assert.ok(kin.sim('cow', 'amata') > kin.sim('cow', 'amafaranga') + 0.1, 'cow goes with milk, not money');
  assert.match(clueProblem('cow', ['inka'], kin).text, /translation/);
  assert.equal(clueProblem('cow', ['amafaranga'], kin), null);
  const view = { team: 'red', guessesLeft: 2, cards: ['amafaranga', 'amata', 'igitabo'].map((word) => ({ word, revealed: false, color: null })), turns: [{ team: 'red', word: 'cow', number: 1, guesses: [] }] };
  assert.equal(chooseGuess(view, new Mind(kin, 'literalist', 1)).picks[0].word, 'amata');
  kin.unlearn();
  assert.equal(kin.resolve('cow'), null);
  assert.deepEqual([kin.words.length, kin.tongues.length, kin.plain.size], was);

  const any = new Blend(english, ['eng'], {}, TOPICS);
  any.learn('inka', 'kin', lookUp('inka').find((f) => f.lang === 'kin').ids);
  assert.ok(any.sim('inka', 'milk') > any.sim('inka', 'piano') + 0.1);
  assert.match(clueProblem('inka', ['cow'], any).text, /translation/);
  any.learn('gift', 'deu', lookUp('gift').find((f) => f.lang === 'deu').ids);
  assert.equal(any.senses('gift').length, 2);
  any.unlearn();
  assert.equal(any.senses('gift').length, 1);
});

test('links add what people connect', () => {
  const links = new Links(new Uint8Array(readFileSync(url('data/links.bin'))), english.words.length);
  const at = (a, b) => links.row(english.index.get(b))[english.index.get(a)];
  for (const [a, b, c] of [['fish', 'sea', 'piano'], ['ice', 'cream', 'judge'], ['money', 'bank', 'frog']]) {
    assert.ok(at(a, b) > at(a, c) + 0.1, `${a} ${b}`);
    assert.ok(Math.abs(at(a, b) - at(b, a)) < 1e-4, 'the same both ways');
  }
  for (const w of ['bank', 'ice', 'dog']) for (const v of links.row(english.index.get(w))) assert.ok(v >= 0 && v <= LINK.most + 1e-6);
});

test('names, brands and slang can be clues, in any script', () => {
  const gist = (w) => lookUp(w).find((f) => f.near).ids.map((i) => english.words[i]);
  for (const [w, meant] of [['poirot', 'detective'], ['supersoaker', 'water'], ['yeet', 'throw'], ['пуаро', 'detective'], ['ピカチュウ', 'lightning']]) assert.ok(gist(w).includes(meant), w);

  const m = new Blend(english, ['eng'], {}, TOPICS);
  const say = (w) => { const f = lookUp(w).find((x) => x.near); m.learn(w, f.lang, f.ids, f.near); };
  say('poirot');
  assert.equal(clueProblem('poirot', ['detective', 'spy'], m), null, 'bringing a word to mind is not translating it');
  const view = { team: 'red', guessesLeft: 2, cards: ['piano', 'mystery', 'carrot', 'beach'].map((word) => ({ word, revealed: false, color: null })), turns: [{ team: 'red', word: 'poirot', number: 1, guesses: [] }] };
  assert.equal(chooseGuess(view, new Mind(m, 'literalist', 1)).picks[0].word, 'mystery');
  m.unlearn();
  assert.equal(m.resolve('poirot'), null);
  say('spider-man');
  assert.equal(clueProblem('spider-man', ['piano'], m), null);
  assert.ok(clueProblem('spider-man', ['spider'], m), 'a hyphen hides nothing');
});

test('every word on the hand-written list has a meaning the CPU knows', () => {
  const list = readFileSync(new URL('../tools/extra-words.txt', import.meta.url), 'utf8').split('\n').filter((l) => l && l[0] !== '#');
  for (const l of list) {
    const [words, means] = l.split(': ');
    for (const x of means.split(' ')) assert.ok(english.index.has(x), `${words}: ${x}`);
    for (const w of words.split(', ')) assert.deepEqual(lookUp(w).find((f) => f.lang === 'eng' && f.near)?.ids.map((i) => english.words[i]), means.split(' '), w);
  }
});
