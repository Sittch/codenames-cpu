// Codenames rules. Pure state transitions: no DOM, no AI.

export const other = (team) => (team === 'red' ? 'blue' : 'red');

/** Small seedable PRNG (mulberry32), so games can be replayed in tests. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, random = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 25 words, never two where one contains the other (SNOW / SNOWMAN). The pool is a list of
 * words, or one list per language, which then get as near to equal shares as they can.
 */
export function pickWords(pool, random = Math.random, clash = (a, b) => a.includes(b) || b.includes(a)) {
  const lists = shuffle(Array.isArray(pool[0]) ? pool : [pool], random).map((l) => shuffle(l, random));
  const out = [];
  while (lists.some((l) => l.length)) {
    for (const l of lists) {
      while (l.length) {
        const w = l.pop();
        if (out.some((o) => clash(o, w))) continue;
        out.push(w);
        break;
      }
      if (out.length === 25) return shuffle(out, random);
    }
  }
  throw new Error('Need at least 25 distinct words');
}

export function newGame(pool, random = Math.random, clash) {
  const start = random() < 0.5 ? 'red' : 'blue';
  const words = pickWords(pool, random, clash);
  const colors = shuffle([
    ...Array(9).fill(start), ...Array(8).fill(other(start)),
    ...Array(7).fill('neutral'), 'assassin',
  ], random);
  return {
    cards: words.map((word, i) => ({ word, color: colors[i], revealed: false })),
    start, turn: start, phase: 'clue', guessesLeft: 0,
    turns: [], // { team, word, number, by, intended, guesses: [{ index, color }], passed }
    winner: null, reason: null,
  };
}

export const remaining = (g, team) => g.cards.filter((c) => c.color === team && !c.revealed).length;
export const currentTurn = (g) => g.turns[g.turns.length - 1];

/** number: 0-9. A clue of 0 lifts the guess cap. */
export function giveClue(g, word, number, meta = {}) {
  if (g.phase !== 'clue') throw new Error('Not waiting for a clue');
  if (!(Number.isInteger(number) && number >= 0 && number <= 9)) {
    throw new Error('Clue number must be 0-9');
  }
  g.turns.push({ team: g.turn, word, number, guesses: [], passed: false, ...meta });
  g.guessesLeft = number === 0 ? 25 : number + 1;
  g.phase = 'guess';
}

export function guess(g, index) {
  if (g.phase !== 'guess') throw new Error('Not waiting for a guess');
  const card = g.cards[index];
  if (!card || card.revealed) throw new Error('Card is not available');
  card.revealed = true;
  currentTurn(g).guesses.push({ index, color: card.color });
  if (card.color === 'assassin') return finish(g, other(g.turn), 'assassin');
  for (const team of [g.turn, other(g.turn)]) {
    if (remaining(g, team) === 0) return finish(g, team, 'words');
  }
  g.guessesLeft--;
  if (card.color !== g.turn || g.guessesLeft === 0) endTurn(g);
  return card.color;
}

export const canPass = (g) => g.phase === 'guess' && currentTurn(g).guesses.length > 0;

export function pass(g) {
  if (!canPass(g)) throw new Error('Guess at least one word before passing');
  currentTurn(g).passed = true;
  endTurn(g);
}

function endTurn(g) {
  g.turn = other(g.turn);
  g.phase = 'clue';
  g.guessesLeft = 0;
}

function finish(g, winner, reason) {
  Object.assign(g, { winner, reason, phase: 'over', guessesLeft: 0 });
  return reason === 'assassin' ? 'assassin' : currentTurn(g).guesses.at(-1).color;
}

/** What a guesser may know. Hidden colours are left out, so a CPU guesser cannot cheat. */
export function publicView(g) {
  return {
    team: g.turn,
    guessesLeft: g.guessesLeft,
    cards: g.cards.map((c) => ({ word: c.word, revealed: c.revealed, color: c.revealed ? c.color : null })),
    turns: g.turns.map(({ team, word, number, guesses }) => ({ team, word, number, guesses: guesses.map((x) => ({ ...x })) })),
  };
}
