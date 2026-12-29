// The CPU player: one function to give clues, one to make guesses.
import { cpuMaySay } from './model.js';
import { other } from './game.js';

/**
 * How a teammate is expected to read a clue: they pick a card with probability
 * proportional to exp(similarity / T), or lose faith and stop with weight exp(STOP / T).
 */
export const TUNING = { T: 0.05, STOP: 0.2, FLOOR: 0.2 };
/** Spymasters with a persona allow for a teammate who sees things differently. FLOOR is high enough
 * that a clue rests on links a person could name, rather than faint ones. */
export const PERSONA_TUNING = { T: 0.06, STOP: 0.25, FLOOR: 0.35 };

const FAINT = 0.27;

/**
 * Turns the odds of a perfect read into the odds of a wrong pick. Fitted to 3,000 suggested
 * clues played out by CPU guessers: tools/evaluate.js prints the comparison ("risk check").
 */
const RISK_POWER = 1.95;

// What a wrong pick costs, measured in own words found.
export const STYLES = {
  cautious: { neutral: 0.9, opponent: 1.8, assassin: 14, depth: 0.9 },
  balanced: { neutral: 0.5, opponent: 1.2, assassin: 9, depth: 1 },
  bold: { neutral: 0.2, opponent: 0.7, assassin: 5, depth: 1.15 },
};

/**
 * Clues for the team to move, best first. Reads the key, as a spymaster does.
 * `mind` is a Model, or a Mind that sees associations its own way.
 * Returns up to `count` of { word, number, intended, risk, danger, score }, each aimed at a
 * different set of words. `risk` is how likely a teammate is to pick a wrong card, and
 * `danger` the wrong word they are most likely to pick instead: { word, color }.
 */
export function rankClues(game, mind, { style = 'balanced', count = 1, tuning = mind.persona ? PERSONA_TUNING : TUNING } = {}) {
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
  const ownCols = own.map((c) => mind.column(c.word));
  const badCols = bad.map((c) => mind.column(c.word));
  const badCost = bad.map((c) => (c.color === 'neutral' ? cost.neutral : c.color === 'assassin' ? cost.assassin : cost.opponent));
  const stop = Math.exp(STOP / T);

  const base = mind.model ?? mind;
  const found = [];
  const sims = new Float64Array(own.length);
  for (let k = 0; k < mind.clueIds.length; k++) {
    let top = -1;
    for (let i = 0; i < own.length; i++) { sims[i] = ownCols[i][k]; if (sims[i] > top) top = sims[i]; }
    if (found.length && top < FLOOR) continue;
    let badWeight = 0, badLoss = 0, worst = -1, worstSim = -Infinity;
    for (let i = 0; i < bad.length; i++) {
      const s = badCols[i][k], w = Math.exp(s / T);
      badWeight += w;
      badLoss += w * badCost[i];
      if (s > worstSim) { worstSim = s; worst = i; }
    }
    const order = [...sims.keys()].sort((a, b) => sims[b] - sims[a]);
    let ownWeight = 0;
    for (const s of sims) ownWeight += Math.exp(s / T);

    let alive = 1, value = 0, number = 1, bestValue = -Infinity, chance = 0;
    for (let n = 1; n <= Math.min(order.length, 9); n++) {
      const s = sims[order[n - 1]];
      if (n > 1 && s < FLOOR) break;
      const total = ownWeight + badWeight + stop;
      const hit = ownWeight / total;
      const gain = n === own.length ? 2 : cost.depth ** (n - 1);
      value += alive * (hit * gain - badLoss / total);
      alive *= hit;
      ownWeight -= Math.exp(s / T);
      if (value > bestValue) { bestValue = value; number = n; chance = alive; }
    }
    // Mild preference for everyday words: clue ids run from common to rare.
    const score = bestValue - 0.12 * (k / mind.clueIds.length) + (mind.taste?.(k) ?? 0);
    found.push({ k, number, score, chance, worst, targets: order.slice(0, number) });
  }
  found.sort((a, b) => b.score - a.score);

  const out = [], aims = new Set();
  for (const f of found) {
    if (out.length === count) break;
    const word = mind.words[mind.clueIds[f.k]];
    const intended = f.targets.map((i) => own[i].word);
    const aim = [...intended].sort().join();
    if (aims.has(aim) || used.has(word) || !cpuMaySay(word, words, base)) continue;
    aims.add(aim);
    const danger = bad[f.worst] ? { word: bad[f.worst].word, color: bad[f.worst].color } : null;
    out.push({ word, number: f.number, intended, risk: (1 - f.chance) ** RISK_POWER, danger, score: f.score });
  }
  // A list of suggestions may go on to fainter links once the clear ones run out.
  if (count > 1 && out.length < count && FLOOR > FAINT) {
    const more = rankClues(game, mind, { style, count: count + out.length, tuning: { ...tuning, FLOOR: FAINT } });
    const last = out.at(-1)?.score ?? Infinity; // they come after the clear ones
    out.push(...more.filter((m) => !aims.has([...m.intended].sort().join()) && !out.some((o) => o.word === m.word)).slice(0, count - out.length)
      .map((m) => ({ ...m, score: Math.min(m.score, last) })));
  }
  return out;
}

/** Suggestion orders. Ties fall back to the next most useful thing. */
export const CLUE_SORTS = {
  best: (a, b) => b.score - a.score,
  risk: (a, b) => a.risk - b.risk || b.number - a.number,
  words: (a, b) => b.number - a.number || a.risk - b.risk,
};
export const sortClues = (list, by) => [...list].sort(CLUE_SORTS[by] ?? CLUE_SORTS.best);

/** A CPU's clue. In a language with few words it may run out of good ones, so it then takes any legal one. */
export function chooseClue(game, mind, style) {
  const best = rankClues(game, mind, { style })[0];
  if (best) return best;
  const tuning = { ...(mind.persona ? PERSONA_TUNING : TUNING), FLOOR: -1 };
  for (const m of [mind, mind.model ?? mind]) {
    const any = rankClues(game, m, { style, tuning })[0];
    if (any) return any;
  }
  // Every legal word has been said: repeat one.
  const words = game.cards.filter((c) => !c.revealed).map((c) => c.word);
  const model = mind.model ?? mind;
  const id = model.clueIds.find((i) => cpuMaySay(model.words[i], words, model)) ?? model.clueIds.find((i) => !words.includes(model.words[i]));
  return { word: model.words[id], number: 0, intended: [], risk: 1, danger: null, score: 0 };
}

/**
 * Rank the hidden cards for the current clue, using only a publicView().
 * Returns { picks: [{ index, word, sim, confidence, reason }], pass }, best pick first.
 */
export function chooseGuess(view, mind, tuning = TUNING) {
  const { T, STOP, FLOOR } = tuning;
  const turn = view.turns.at(-1);
  const clue = mind.resolve(turn.word);
  const live = view.cards.map((c, index) => ({ ...c, index })).filter((c) => !c.revealed);
  const known = (t) => mind.resolve(t.word);
  const past = view.turns.slice(0, -1).filter(known);

  // Earlier clues of ours that still have words outstanding.
  const open = past.filter((t) => t.team === view.team && t.number > 0)
    .map((t) => ({ clue: known(t), word: t.word, left: t.number - t.guesses.filter((g) => g.color === view.team).length }))
    .filter((t) => t.left > 0);
  const enemy = past.filter((t) => t.team !== view.team && t.number !== 0);

  const right = turn.guesses.filter((g) => g.color === view.team).length;
  const capped = turn.number > 0;
  const bonus = capped && right >= turn.number; // the "+1" guess
  // Clue 0 means "none of ours fit this": steer away from it and lean on older clues.
  const avoid = turn.number === 0;

  const picks = live.map((c) => {
    const now = clue ? mind.sim(clue, c.word) : 0;
    let old = 0, oldWord = null;
    for (const t of open) {
      const s = mind.sim(t.clue, c.word);
      if (s > old) { old = s; oldWord = t.word; }
    }
    const foe = Math.max(0, ...enemy.map((t) => mind.sim(known(t), c.word)));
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
