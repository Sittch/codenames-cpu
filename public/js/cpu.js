// The CPU player: one function to give clues, one to make guesses.
import { cpuMaySay } from './model.js';
import { other } from './game.js';

/**
 * How a teammate is expected to read a clue: they pick a card with probability
 * proportional to exp(similarity / T), or lose faith and stop with weight exp(STOP / T).
 */
export const TUNING = { T: 0.05, STOP: 0.2, FLOOR: 0.2 };

// What a wrong pick costs, measured in own words found.
export const STYLES = {
  cautious: { neutral: 0.9, opponent: 1.8, assassin: 14, depth: 0.9 },
  balanced: { neutral: 0.5, opponent: 1.2, assassin: 9, depth: 1 },
  bold: { neutral: 0.2, opponent: 0.7, assassin: 5, depth: 1.15 },
};

/**
 * Best clue for the team to move. Reads the key, as a spymaster does.
 * Returns { word, number, intended: [board words], score }.
 */
export function chooseClue(game, model, style = 'balanced', tuning = TUNING) {
  const { T, STOP, FLOOR } = tuning;
  const cost = { ...STYLES[style] };
  const team = game.turn;
  const live = game.cards.filter((c) => !c.revealed);
  const words = live.map((c) => c.word);
  const own = live.filter((c) => c.color === team);
  const bad = live.filter((c) => c.color !== team);
  const foes = bad.filter((c) => c.color === other(team)).length;
  // About to lose: ending the turn costs as much as a mistake, so reach further.
  if (foes <= 2) { cost.neutral *= 0.5; cost.depth *= 1.3; }
  const used = new Set(game.turns.map((t) => t.word.toLowerCase()));
  const ownCols = own.map((c) => model.column(c.word));
  const badCols = bad.map((c) => model.column(c.word));
  const badCost = bad.map((c) => (c.color === 'neutral' ? cost.neutral : c.color === 'assassin' ? cost.assassin : cost.opponent));
  const stop = Math.exp(STOP / T);

  let best = null;
  const sims = new Float64Array(own.length);
  for (let k = 0; k < model.clueIds.length; k++) {
    let top = -1;
    for (let i = 0; i < own.length; i++) { sims[i] = ownCols[i][k]; if (sims[i] > top) top = sims[i]; }
    if (best && top < FLOOR) continue;
    let badWeight = 0, badLoss = 0;
    for (let i = 0; i < bad.length; i++) {
      const w = Math.exp(badCols[i][k] / T);
      badWeight += w;
      badLoss += w * badCost[i];
    }
    const order = [...sims.keys()].sort((a, b) => sims[b] - sims[a]);
    let ownWeight = 0;
    for (const s of sims) ownWeight += Math.exp(s / T);

    let alive = 1, value = 0, bestN = 1, bestValue = -Infinity;
    for (let n = 1; n <= Math.min(order.length, 9); n++) {
      const s = sims[order[n - 1]];
      if (n > 1 && s < FLOOR) break;
      const total = ownWeight + badWeight + stop;
      const hit = ownWeight / total;
      const gain = n === own.length ? 2 : cost.depth ** (n - 1);
      value += alive * (hit * gain - badLoss / total);
      alive *= hit;
      ownWeight -= Math.exp(s / T);
      if (value > bestValue) { bestValue = value; bestN = n; }
    }
    // Mild preference for everyday words: clue ids run from common to rare.
    const score = bestValue - 0.12 * (k / model.clueIds.length);
    if (best && score <= best.score) continue;
    const word = model.words[model.clueIds[k]];
    if (used.has(word) || !cpuMaySay(word, words)) continue;
    best = { word, number: bestN, score, intended: order.slice(0, bestN).map((i) => own[i].word) };
  }
  return best;
}

/**
 * Rank the hidden cards for the current clue, using only a publicView().
 * Returns { picks: [{ index, word, sim, confidence, reason }], pass }, best pick first.
 */
export function chooseGuess(view, model, tuning = TUNING) {
  const { T, STOP, FLOOR } = tuning;
  const turn = view.turns.at(-1);
  const clue = model.resolve(turn.word);
  const live = view.cards.map((c, index) => ({ ...c, index })).filter((c) => !c.revealed);
  const known = (t) => model.resolve(t.word);
  const past = view.turns.slice(0, -1).filter(known);

  // Earlier clues of ours that still have words outstanding.
  const open = past.filter((t) => t.team === view.team && t.number !== 'unlimited' && t.number > 0)
    .map((t) => ({ clue: known(t), word: t.word, left: t.number - t.guesses.filter((g) => g.color === view.team).length }))
    .filter((t) => t.left > 0);
  const enemy = past.filter((t) => t.team !== view.team && t.number !== 0);

  const right = turn.guesses.filter((g) => g.color === view.team).length;
  const capped = turn.number !== 'unlimited' && turn.number > 0;
  const bonus = capped && right >= turn.number; // the "+1" guess
  // Clue 0 means "none of ours fit this": steer away from it and lean on older clues.
  const avoid = turn.number === 0;

  const picks = live.map((c) => {
    const now = clue ? model.sim(clue, c.word) : 0;
    let old = 0, oldWord = null;
    for (const t of open) {
      const s = model.sim(t.clue, c.word);
      if (s > old) { old = s; oldWord = t.word; }
    }
    const foe = Math.max(0, ...enemy.map((t) => model.sim(known(t), c.word)));
    let score, reason = turn.word;
    if (avoid || bonus) {
      score = old - (avoid ? now : 0);
      reason = oldWord;
    } else {
      score = now + 0.15 * Math.max(0, old - FLOOR);
    }
    score -= 0.2 * Math.max(0, foe - 0.3);
    return { index: c.index, word: c.word, sim: score, reason };
  }).sort((a, b) => b.sim - a.sim);

  const total = Math.exp(STOP / T) + picks.reduce((s, p) => s + Math.exp(p.sim / T), 0);
  for (const p of picks) p.confidence = Math.exp(p.sim / T) / total;

  const top = picks[0];
  const mayPass = turn.guesses.length > 0;
  const pass = mayPass && (
    bonus || avoid ? !(top.sim > 0.3 && top.confidence > 0.5)
      : top.sim < FLOOR * 0.5);
  return { picks, pass };
}
