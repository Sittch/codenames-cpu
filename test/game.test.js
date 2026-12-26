import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, giveClue, guess, pass, canPass, publicView, remaining, other, pickWords, rng } from '../public/js/game.js';

const pool = Array.from({ length: 60 }, (_, i) => `w${String.fromCharCode(97 + i % 26, 97 + Math.floor(i / 26))}`);
const fresh = (seed = 1) => newGame(pool, rng(seed));
const find = (g, color) => g.cards.findIndex((c) => c.color === color && !c.revealed);

test('deals 9/8/7/1 with the starting team on 9', () => {
  for (let s = 0; s < 20; s++) {
    const g = fresh(s);
    const n = (c) => g.cards.filter((x) => x.color === c).length;
    assert.deepEqual([n(g.start), n(other(g.start)), n('neutral'), n('assassin')], [9, 8, 7, 1]);
    assert.equal(new Set(g.cards.map((c) => c.word)).size, 25);
  }
});

test('never deals words that contain each other, and rejects short lists', () => {
  const words = pickWords(['snow', 'snowman', ...pool], rng(3));
  assert.ok(!(words.includes('snow') && words.includes('snowman')));
  assert.throws(() => pickWords(pool.slice(0, 24)));
});

test('a clue allows number + 1 guesses, then the turn passes', () => {
  const g = fresh(); const t = g.turn;
  giveClue(g, 'x', 1);
  guess(g, find(g, t)); assert.equal(g.turn, t);
  guess(g, find(g, t)); assert.equal(g.turn, other(t)); assert.equal(g.phase, 'clue');
});

test('zero and unlimited have no guess cap', () => {
  for (const n of [0, 'unlimited']) {
    const g = fresh(); const t = g.turn;
    giveClue(g, 'x', n);
    for (let i = 0; i < 8; i++) guess(g, find(g, t));
    assert.equal(g.turn, t);
    guess(g, find(g, t));
    assert.equal(g.winner, t);
  }
});

test('a wrong guess ends the turn; passing needs one guess first', () => {
  const g = fresh(); const t = g.turn;
  giveClue(g, 'x', 3);
  assert.equal(canPass(g), false);
  assert.throws(() => pass(g));
  guess(g, find(g, 'neutral'));
  assert.equal(g.turn, other(t));
  giveClue(g, 'y', 2);
  guess(g, find(g, other(t)));
  pass(g);
  assert.equal(g.turn, t);
});

test('the assassin loses the game at once', () => {
  const g = fresh(); const t = g.turn;
  giveClue(g, 'x', 1);
  assert.equal(guess(g, find(g, 'assassin')), 'assassin');
  assert.equal(g.winner, other(t));
  assert.throws(() => guess(g, 0));
});

test('uncovering the other team’s last word hands them the win', () => {
  const g = fresh(); const t = g.turn, foe = other(t);
  while (remaining(g, foe) > 1) g.cards[find(g, foe)].revealed = true;
  giveClue(g, 'x', 1);
  assert.equal(guess(g, find(g, foe)), foe);
  assert.equal(g.winner, foe);
});

test('the public view leaks no hidden colour and no intended words', () => {
  const g = fresh();
  giveClue(g, 'x', 2, { intended: ['secret'] });
  guess(g, find(g, g.turn));
  const v = publicView(g);
  assert.ok(v.cards.every((c) => c.revealed || c.color === null));
  assert.ok(!JSON.stringify(v).includes('secret'));
});

test('rejects bad clue numbers and repeated guesses', () => {
  const g = fresh();
  for (const n of [-1, 10, 1.5, '2', NaN]) assert.throws(() => giveClue(g, 'x', n));
  giveClue(g, 'x', 2);
  const i = find(g, g.turn);
  guess(g, i);
  assert.throws(() => guess(g, i));
});
