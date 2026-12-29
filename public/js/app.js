import { newGame, shuffle, giveClue, guess, pass, canPass, currentTurn, remaining, publicView, other } from './game.js';
import { loadModel, clueProblem } from './model.js';
import { rankClues, sortClues, chooseClue, chooseGuess, CLUE_SORTS, STYLES } from './cpu.js';
import { Mind, PERSONAS } from './personas.js';
import { icon, badge } from './emblems.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const Team = { red: 'Red', blue: 'Blue' };
const KIND = { red: 'red agent', blue: 'blue agent', neutral: 'bystander', assassin: 'assassin' };
const SEATS = [['red', 'spy'], ['red', 'ops'], ['blue', 'spy'], ['blue', 'ops']];
const SAVE = 'codenames-cpu:v1';

const seats = (redSpy, redOps, blueSpy, blueOps) => ({ red: { spy: redSpy, ops: redOps }, blue: { spy: blueSpy, ops: blueOps } });
const PRESETS = [
  { id: 'guess', name: 'I guess', text: 'A CPU spymaster gives you clues.', seats: seats('cpu', 'human', 'cpu', 'cpu') },
  { id: 'spy', name: 'I give clues', text: 'You see the key. A CPU guesses.', seats: seats('human', 'cpu', 'cpu', 'cpu') },
  { id: 'partner', name: 'I guess with a partner', text: 'A CPU teammate marks the cards it would pick. You decide.', seats: seats('cpu', 'mixed', 'cpu', 'cpu') },
  { id: 'group', name: 'A group, one device', text: 'People on both teams, with a CPU guesser on each.', seats: seats('human', 'mixed', 'human', 'mixed') },
  { id: 'custom', name: 'Choose every seat', text: 'Mix people and CPUs, or watch two CPU teams play.', seats: null },
];

let model = null;
let game = null;
// minds: a persona id per CPU seat, or 'any' to draw one each game. risk: 'persona' or a STYLES key.
let config = {
  preset: 'guess', seats: PRESETS[0].seats, risk: 'persona', pace: 1300, words: '', hints: false, hintSort: 'best',
  minds: { red: { spy: 'any', ops: 'any' }, blue: { spy: 'any', ops: 'any' } },
};
let minds = null; // this game's CPU players, by team and role
const HINTS_SHOWN = 6;
const HINT_POOL = 60;
const SORTS = { best: 'Best', risk: 'Lowest risk', words: 'Most words' };
const wide = matchMedia('(min-width: 1000px)');
const ui = { picked: null, keyShown: false, draft: '', number: '2', error: '', advice: null, last: null, hints: null, hintCount: HINTS_SHOWN };
let timer = 0;

// ---------- saved games ----------
function save() {
  try { localStorage.setItem(SAVE, JSON.stringify({ config, game })); } catch { /* private mode: play on without saving */ }
}
function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE));
    if (s?.config?.seats?.red) config = { ...config, ...s.config };
    if (s?.game?.cards?.length === 25 && s.game.cards.every((c) => model.index.has(c.word))) game = s.game;
  } catch { /* nothing usable saved */ }
}

// ---------- CPU players ----------
/** Give every CPU seat a persona, all different unless the player chose otherwise. */
function castPersonas() {
  const all = ['red', 'blue'].flatMap((t) => ['spy', 'ops'].map((r) => [t, r]))
    .filter(([t, r]) => config.seats[t][r] !== 'human');
  const picked = all.map(([t, r]) => config.minds[t][r]).filter((id) => id in PERSONAS);
  const spare = shuffle(Object.keys(PERSONAS).filter((id) => !picked.includes(id)));
  const cast = { red: {}, blue: {} };
  for (const [t, r] of all) cast[t][r] = config.minds[t][r] in PERSONAS ? config.minds[t][r] : spare.pop();
  return cast;
}

function wakeMinds() {
  // Also covers games saved before personas existed.
  game.cpus ??= castPersonas();
  game.seed ??= Math.floor(Math.random() * 2 ** 31);
  minds = { red: {}, blue: {} };
  ['red', 'blue'].forEach((t, i) => ['spy', 'ops'].forEach((r, j) => {
    if (game.cpus[t][r]) minds[t][r] = new Mind(model, game.cpus[t][r], game.seed + i * 2 + j);
  }));
}

const nameOf = (team, role) => minds[team][role].persona.name;
const riskOf = (mind) => (config.risk in STYLES ? config.risk : mind.persona.style);

/** Clue ideas for a human spymaster. Knows a CPU guesser's interests, not its private quirks. */
function findHints() {
  const id = game.cpus[game.turn].ops;
  const mine = minds[game.turn];
  mine.advisor ??= id ? new Mind(model, id, 0, { quirks: false }) : model;
  return rankClues(game, mine.advisor, { count: HINT_POOL });
}

// ---------- who acts, and who may see the key ----------
const seat = (team) => config.seats[team];
const humanGuesses = () => ['red', 'blue'].some((t) => seat(t).ops !== 'cpu');
/** One person at the table: they are 'You'. */
const solo = () => SEATS.filter(([t, r]) => seat(t)[r] !== 'cpu').length === 1;
const humanSpies = () => ['red', 'blue'].filter((t) => seat(t).spy === 'human').length;
const cpuActs = () => (game.phase === 'clue' ? seat(game.turn).spy === 'cpu' : game.phase === 'guess' && seat(game.turn).ops === 'cpu');
// A lone human spymaster can always see the key. If a person is guessing too, it shows only on request.
const keyVisible = () => game.phase === 'over' || (humanSpies() > 0 && !humanGuesses())
  || (game.phase === 'clue' && seat(game.turn).spy === 'human' && ui.keyShown);
const needsHandoff = () => game.phase === 'clue' && seat(game.turn).spy === 'human' && !keyVisible();

// ---------- moves ----------
function advance(message) {
  Object.assign(ui, { picked: null, error: '', advice: null, hints: null, hintCount: HINTS_SHOWN });
  if (game.phase !== 'clue') ui.keyShown = false;
  if (game.phase === 'guess' && seat(game.turn).ops === 'mixed') ui.advice = chooseGuess(publicView(game), minds[game.turn].ops);
  save();
  render();
  if (message) $('live').textContent = message;
  schedule();
}

function schedule() {
  clearTimeout(timer);
  if (game && cpuActs() && !$('setup').open && !$('guide').open) timer = setTimeout(cpuMove, config.pace);
}

function cpuMove() {
  const team = game.turn;
  if (game.phase === 'clue') {
    const mind = minds[team].spy;
    const c = chooseClue(game, mind, riskOf(mind));
    giveClue(game, c.word, c.number, { by: 'cpu', intended: c.intended });
    ui.last = null;
    return advance(`${Team[team]} clue: ${c.word}, ${c.number}`);
  }
  const { picks, pass: stop } = chooseGuess(publicView(game), minds[game.turn].ops);
  if (stop) return doPass();
  doGuess(picks[0].index, picks[0].confidence);
}

function doGuess(index, confidence) {
  const team = game.turn;
  const turn = currentTurn(game);
  const color = guess(game, index);
  if (confidence !== undefined) turn.guesses.at(-1).confidence = confidence;
  ui.last = index;
  advance(`${Team[team]} guessed ${game.cards[index].word}: ${KIND[color]}.${game.winner ? ` ${Team[game.winner]} wins.` : ''}`);
}

function doPass() {
  const team = game.turn;
  pass(game);
  advance(`${Team[team]} stops guessing.`);
}

function humanClue(word, number) {
  const visible = game.cards.filter((c) => !c.revealed).map((c) => c.word);
  const w = word.trim().toLowerCase();
  const said = game.turns.some((t) => t.word === w);
  ui.draft = word;
  ui.number = number;
  ui.error = clueProblem(w, visible, model)
    ?? (said ? `${w.toUpperCase()} has already been used as a clue this game.` : null)
    ?? (seat(game.turn).ops === 'cpu' && !model.resolve(w) ? `The CPU doesn’t know the word ${w.toUpperCase()}. Try another.` : '');
  if (ui.error) { renderAction(); $('clue-word').focus(); return; }
  giveClue(game, w, number === 'unlimited' ? number : Number(number), { by: 'human' });
  Object.assign(ui, { draft: '', number: '2', last: null });
  advance(`${Team[game.turn]} clue: ${w}, ${number}`);
}

// ---------- drawing ----------
function render() {
  renderScore();
  renderAction();
  renderBoard();
  renderLog();
}

const numberText = (n) => (n === 'unlimited' ? '∞' : n);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function seatHtml(team, role) {
  const who = seat(team)[role];
  const cpu = minds[team][role]?.persona;
  const people = solo() ? 'You' : role === 'spy' ? 'Person' : 'People';
  const name = who === 'cpu' ? cpu.name : who === 'mixed' ? `${people} + ${cpu.name}` : people;
  const busy = game.turn === team && game.phase === (role === 'spy' ? 'clue' : 'guess');
  return `<li class="${busy ? 'busy' : ''}"${cpu ? ` title="${esc(cpu.blurb)}"` : ''}>${badge(cpu ? game.cpus[team][role] : 'person')}<span><small>${role === 'spy' ? 'Clues' : 'Guesses'}</small>${name}${cpu ? '<span class="sr"> (CPU)</span>' : ''}</span></li>`;
}

function renderScore() {
  $('score').innerHTML = ['red', 'blue'].map((t) => {
    const left = remaining(game, t), all = game.start === t ? 9 : 8;
    const state = game.phase === 'over' ? (game.winner === t ? 'Winner' : '') : game.turn === t ? 'Playing' : '';
    return `<div class="${t} ${state ? 'now' : ''}"><b class="left">${left}<span class="sr"> words left</span></b>
      <div class="team"><p><strong>${Team[t]}</strong>${state ? `<em>${state}</em>` : ''}</p>
      <span class="pips" aria-hidden="true">${Array.from({ length: all }, (_, i) => `<i class="${i < all - left ? 'on' : ''}"></i>`).join('')}</span></div>
      <ul>${seatHtml(t, 'spy')}${seatHtml(t, 'ops')}</ul></div>`;
  }).join('');
}

const say = (title, note) => `<div class="say"><p class="clue">${title}</p><p class="note">${note}</p></div>`;

function renderAction() {
  const box = $('action');
  const team = Team[game.turn];
  box.className = game.phase === 'over' ? `won ${game.winner}` : '';
  const clueForm = game.phase === 'clue' && seat(game.turn).spy === 'human' && !needsHandoff();
  if (game.phase === 'over') {
    const why = game.reason === 'assassin' ? `${Team[other(game.winner)]} uncovered the assassin.` : `All ${game.winner} words are found.`;
    const aims = game.turns.some((t) => t.intended) ? ' The turn list now shows what each CPU clue was aiming at.' : '';
    box.innerHTML = `${say(`${Team[game.winner]} wins`, `${why} ${plural(game.turns.length, 'clue')} given.${aims}`)}<div class="acts"><button id="again" class="go">Deal again</button></div>`;
    $('again').onclick = () => deal();
  } else if (needsHandoff()) {
    box.innerHTML = `${say(`${team} spymaster`, 'Take the device. Guessers, look away: the next screen shows the key.')}<div class="acts"><button id="show-key" class="go">Show me the key</button></div>`;
    $('show-key').onclick = () => { ui.keyShown = true; render(); $('clue-word').focus(); };
  } else if (clueForm) {
    renderClueForm(box, team);
  } else if (game.phase === 'clue') {
    box.innerHTML = say('<span class="dots" role="img" aria-label="Thinking"><i></i><i></i><i></i></span>', `${nameOf(game.turn, 'spy')} is thinking of a clue for ${game.turn}.`);
  } else {
    renderGuessing(box, team);
  }
  $('hints').hidden = !(clueForm && config.hints);
  if ($('hints').hidden) $('hints').innerHTML = ''; // they reveal the key
  else renderHints();
}

function renderClueForm(box, team) {
  const nums = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'unlimited'];
  const ops = minds[game.turn].ops;
  box.innerHTML = `<form id="clue-form"><div class="word"><label for="clue-word">${solo() ? 'Your' : `${team} spymaster, your`} one-word clue</label>
      <input id="clue-word" autocomplete="off" autocapitalize="none" spellcheck="true" maxlength="30" aria-describedby="clue-error" value="${esc(ui.draft)}"></div>
    <div class="count"><label for="clue-number">Cards</label><select id="clue-number">${nums.map((n) => `<option value="${n}" ${n === ui.number ? 'selected' : ''}>${n === 'unlimited' ? '∞' : n}</option>`).join('')}</select></div>
    <button type="submit" class="go">Give clue</button><button type="button" id="suggest" aria-expanded="${config.hints}" aria-controls="hints">${config.hints ? 'Hide suggestions' : 'Suggest clues'}</button>
    <p class="error" id="clue-error" role="alert">${esc(ui.error)}</p>
    ${ops ? `<p class="note who">${badge(game.cpus[game.turn].ops)}<span><b>${ops.persona.name}</b> is guessing. ${ops.persona.blurb}</span></p>` : ''}</form>`;
  $('clue-form').onsubmit = (e) => { e.preventDefault(); humanClue($('clue-word').value, $('clue-number').value); };
  $('clue-word').oninput = (e) => { ui.draft = e.target.value; markHint(); };
  $('clue-number').onchange = (e) => { ui.number = e.target.value; markHint(); };
  $('suggest').onclick = () => { config.hints = !config.hints; save(); renderAction(); $('suggest').focus(); };
}

function renderGuessing(box, team) {
  const turn = currentTurn(game);
  const people = seat(game.turn).ops !== 'cpu';
  const spy = minds[game.turn].spy, ops = minds[game.turn].ops;
  const n = game.guessesLeft;
  const left = n > 10 ? 'Guess as often as you like.' : n === 1 && turn.guesses.length ? 'One bonus guess left.' : `${plural(n, 'guess', 'guesses')} left.`;
  let note = people ? left : `${ops.persona.name} is guessing for ${game.turn}.`;
  if (ui.advice) {
    note += !model.resolve(turn.word) ? ` ${ops.persona.name} doesn’t know this word.`
      : ui.advice.pass ? ` ${ops.persona.name} would stop here.` : ` ${ops.persona.name}’s picks are marked on the board.`;
  }
  if (people && spy) note += ` <span class="from">From <b>${spy.persona.name}</b>. ${spy.persona.blurb}</span>`;
  const top = ui.advice && !ui.advice.pass && model.resolve(turn.word) ? ui.advice.picks[0] : null;
  box.innerHTML = say(`${esc(turn.word)} <span class="num">${numberText(turn.number)}</span>`, note) + (people ? `<div class="acts">
    <button id="guess" class="go" ${ui.picked === null ? 'disabled' : ''}>${ui.picked === null ? 'Pick a card' : `Guess ${esc(game.cards[ui.picked].word)}`}</button>
    ${top ? `<button id="trust">Take ${ops.persona.name}’s pick</button>` : ''}
    <button id="stop" ${canPass(game) ? '' : 'disabled title="Make at least one guess first"'}>End turn</button></div>` : '');
  if (!people) return;
  $('guess').onclick = () => doGuess(ui.picked);
  $('stop').onclick = doPass;
  if (top) $('trust').onclick = () => doGuess(top.index);
}

function renderHints(focusId) {
  ui.hints ??= findHints();
  const box = $('hints');
  const shown = sortClues(ui.hints, config.hintSort).slice(0, ui.hintCount);
  const level = (r) => (r < 0.1 ? 'low' : r < 0.3 ? 'mid' : 'high');
  box.innerHTML = `<div class="bar"><h2>Suggestions</h2><div class="sort" role="group" aria-label="Sort suggestions">${Object.entries(SORTS).map(([id, name]) => `<button type="button" id="sort-${id}" aria-pressed="${id === config.hintSort}">${name}</button>`).join('')}</div></div>
    <div class="list">${shown.map((h, i) => {
    const pct = Math.round(h.risk * 100);
    return `<button type="button" class="hint" id="hint-${i}" data-word="${esc(h.word)}" data-number="${h.number}">
      <span class="line"><b>${esc(h.word)}</b><span class="num">${h.number}</span></span>
      <span>${h.intended.map(esc).join(', ')}</span>
      <span class="risk ${level(h.risk)}"><i><i style="width:${Math.max(3, pct)}%"></i></i>${pct < 1 ? 'Under 1' : pct}% risk</span>
      ${h.danger && pct >= 1 ? `<span class="odds">Could be read as ${esc(h.danger.word)} (${KIND[h.danger.color]})</span>` : ''}</button>`;
  }).join('')}
    ${shown.length < ui.hints.length ? '<button type="button" id="more-hints">Show more</button>' : ''}</div>`;
  for (const id of Object.keys(SORTS)) {
    $(`sort-${id}`).onclick = () => {
      Object.assign(config, { hintSort: id });
      ui.hintCount = HINTS_SHOWN;
      save();
      renderHints(`sort-${id}`);
      box.querySelector('.list').scrollTo(0, 0);
    };
  }
  shown.forEach((h, i) => {
    $(`hint-${i}`).onclick = () => {
      ui.draft = $('clue-word').value = h.word;
      ui.number = $('clue-number').value = String(h.number);
      markHint();
    };
  });
  if ($('more-hints')) {
    $('more-hints').onclick = () => {
      const list = box.querySelector('.list'), at = [list.scrollLeft, list.scrollTop];
      const next = ui.hintCount;
      ui.hintCount += HINTS_SHOWN;
      renderHints();
      box.querySelector('.list').scrollTo(...at);
      $(`hint-${next}`)?.focus();
    };
  }
  markHint();
  if (focusId) $(focusId).focus();
}

/** Highlight the suggestion that matches what is typed. */
function markHint() {
  for (const b of document.querySelectorAll('.hint')) {
    b.setAttribute('aria-pressed', String(b.dataset.word === ui.draft && b.dataset.number === ui.number));
  }
}

function buildBoard() {
  $('board').replaceChildren(...game.cards.map((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.setProperty('--n', Math.max(4, c.word.length));
    b.innerHTML = '<svg class="mark" aria-hidden="true"><use/></svg><span class="w"></span><svg class="art" viewBox="0 0 100 60" preserveAspectRatio="xMidYMax meet" aria-hidden="true"><use/></svg><span class="tip"></span>';
    b.querySelector('.w').textContent = c.word;
    b.onclick = () => tapCard(i);
    return b;
  }));
}

function tapCard(i) {
  if (game.phase !== 'guess' || seat(game.turn).ops === 'cpu' || game.cards[i].revealed) return;
  if (ui.picked === i) return doGuess(i);
  ui.picked = i;
  renderAction();
  renderBoard();
}

function unpick() {
  if (ui.picked === null) return;
  ui.picked = null;
  renderAction();
  renderBoard();
}

/** Arrow keys move around the grid. Escape clears the selection. */
$('board').onkeydown = (e) => {
  if (e.key === 'Escape') return unpick();
  const cards = [...$('board').children], i = cards.indexOf(e.target);
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }[e.key];
  if (i < 0 || !step) return;
  e.preventDefault();
  const sameRow = Math.floor((i + step) / 5) === Math.floor(i / 5);
  if (Math.abs(step) === 5 || sameRow) cards[i + step]?.focus();
};

function renderBoard() {
  const key = keyVisible();
  const canTap = game.phase === 'guess' && seat(game.turn).ops !== 'cpu';
  const votes = new Map();
  const turn = currentTurn(game);
  if (ui.advice && !ui.advice.pass && model.resolve(turn.word)) {
    const n = typeof turn.number === 'number' && turn.number > 0 ? Math.max(1, turn.number - turn.guesses.length) : 2;
    // The favourite always shows; the rest only if they are worth a look.
    ui.advice.picks.slice(0, Math.min(n, 4)).filter((p, k) => k === 0 || p.confidence >= 0.05).forEach((p) => votes.set(p.index, Math.round(p.confidence * 100)));
  }
  [...$('board').children].forEach((b, i) => {
    const c = game.cards[i];
    const show = c.revealed || key; // hidden colours never reach the DOM otherwise
    b.className = ['card', show ? c.color : '', c.revealed ? 'open' : key ? 'key' : '',
      ui.last === i ? 'last' : '', ui.picked === i ? 'picked' : '', votes.has(i) ? 'vote' : ''].filter(Boolean).join(' ');
    b.setAttribute('aria-disabled', String(c.revealed || !canTap));
    b.querySelector('.mark use').setAttribute('href', key ? `#mark-${c.color}` : '');
    b.querySelector('.art use').setAttribute('href', c.revealed ? `#art-${c.color}` : '');
    b.querySelector('.tip').textContent = ui.picked === i ? 'Tap again' : votes.has(i) ? `${votes.get(i)}%` : '';
    b.setAttribute('aria-label', [c.word, c.revealed ? `revealed, ${KIND[c.color]}` : key ? KIND[c.color] : '',
      ui.picked === i ? 'selected, press again to guess' : '', votes.has(i) ? `CPU partner’s pick, ${votes.get(i)} percent` : ''].filter(Boolean).join(', '));
  });
}

function renderLog() {
  $('log').innerHTML = game.turns.map((t, k) => {
    const live = game.phase === 'guess' && k === game.turns.length - 1;
    const guesses = t.guesses.map((g) => `<li class="${g.color}"><svg aria-hidden="true"><use href="#mark-${g.color}"/></svg>${esc(game.cards[g.index].word)}${g.confidence ? ` <small>${Math.round(g.confidence * 100)}%</small>` : ''}<span class="sr">, ${KIND[g.color]}</span></li>`).join('');
    const aim = game.phase === 'over' && t.intended ? `<p>Aimed at ${t.intended.map(esc).join(', ')}</p>` : '';
    const by = t.by === 'cpu' && game.cpus[t.team].spy;
    return `<li class="turn ${t.team}"><div class="head">${by ? `<span title="${nameOf(t.team, 'spy')}">${icon(by)}</span>` : icon('person')}<b>${esc(t.word)}</b><span class="num">${numberText(t.number)}</span></div>
      ${guesses ? `<ul>${guesses}</ul>` : ''}${!guesses && live ? '<p>Guessing now</p>' : ''}${t.passed ? '<p>Stopped there</p>' : ''}${aim}</li>`;
  }).reverse().join('') || '<li class="none">Every clue and guess will be listed here.</li>';
}

// ---------- new game ----------
function deal() {
  const own = parseWords(config.words);
  clearTimeout(timer);
  game = newGame(own.length ? own : model.board);
  Object.assign(ui, { draft: '', number: '2', last: null, keyShown: false });
  wakeMinds();
  buildBoard();
  advance(`New game. ${Team[game.turn]} starts.`);
}

const parseWords = (text) => [...new Set(text.toLowerCase().split(/[\s,;]+/).filter(Boolean))];

function openSetup() {
  clearTimeout(timer);
  $('presets').innerHTML = PRESETS.map((p) => `<label><input type="radio" name="preset" id="preset-${p.id}" value="${p.id}" ${p.id === config.preset ? 'checked' : ''}>${icon(p.id)}<b>${p.name}</b><span>${p.text}</span></label>`).join('');
  for (const [t, r] of SEATS) $(`${t}-${r}-mind`).value = config.minds[t][r];
  fillSeats(config.seats);
  $('risk').value = config.risk;
  $('pace').value = String(config.pace);
  $('words').value = config.words;
  $('custom').open = config.preset === 'custom';
  $('setup-error').textContent = '';
  $('cancel').hidden = !game;
  $('setup').showModal();
}

function fillSeats(s) {
  for (const [t, r] of SEATS) $(`${t}-${r}`).value = s[t][r];
  showMinds();
}

/** Only seats with a CPU in them offer a persona. */
function showMinds() {
  for (const [t, r] of SEATS) {
    const human = $(`${t}-${r}`).value === 'human';
    const id = $(`${t}-${r}-mind`).value;
    $(`${t}-${r}-mind`).hidden = human;
    $(`${t}-${r}-about`).innerHTML = human ? '' : `${badge(id)}<span>${PERSONAS[id]?.blurb ?? 'A different persona each game.'}</span>`;
  }
}

for (const [t, r] of SEATS) {
  $(`${t}-${r}-mind`).innerHTML = '<option value="any">Surprise me</option>'
    + Object.entries(PERSONAS).map(([id, p]) => `<option value="${id}">${p.name}</option>`).join('');
}
$('cast').innerHTML = Object.entries(PERSONAS).map(([id, p]) => `<li>${badge(id)}<span><b>${p.name}</b>${p.blurb}</span></li>`).join('');

$('presets').onchange = (e) => {
  const p = PRESETS.find((x) => x.id === e.target.value);
  if (p.seats) fillSeats(p.seats); else $('custom').open = true;
};
document.querySelector('.seats').onchange = (e) => {
  if (!e.target.id.endsWith('-mind')) $('preset-custom').checked = true; // a persona fits any setup
  showMinds();
};

$('setup-form').onsubmit = (e) => {
  e.preventDefault();
  const words = parseWords($('words').value);
  const unknown = words.filter((w) => !model.index.has(w));
  let error = '';
  if (unknown.length) error = `The CPU doesn’t know: ${unknown.slice(0, 8).join(', ')}. Remove or replace ${unknown.length === 1 ? 'it' : 'them'}.`;
  const next = {
    ...config,
    preset: document.querySelector('[name=preset]:checked').value,
    seats: seats($('red-spy').value, $('red-ops').value, $('blue-spy').value, $('blue-ops').value),
    risk: $('risk').value,
    minds: { red: { spy: $('red-spy-mind').value, ops: $('red-ops-mind').value }, blue: { spy: $('blue-spy-mind').value, ops: $('blue-ops-mind').value } },
    pace: Number($('pace').value), words: words.join(', '),
  };
  if (!error && words.length) {
    try { newGame(words); } catch { error = 'Your list needs at least 25 words, not counting ones that contain each other, like snow and snowman.'; }
  }
  if (error) { $('custom').open = true; $('setup-error').textContent = error; $('words').focus(); return; }
  config = next;
  $('setup').close();
  deal();
};
$('cancel').onclick = () => $('setup').close();
$('setup').addEventListener('cancel', (e) => { if (!game) e.preventDefault(); });
$('setup').addEventListener('close', schedule);
$('new-game').onclick = () => { if (model) openSetup(); };

$('help').onclick = () => { clearTimeout(timer); $('guide').showModal(); };
$('guide-close').onclick = () => $('guide').close();
$('guide').addEventListener('close', schedule);
for (const d of [$('setup'), $('guide')]) {
  // A click on the dimmed page closes the dialog, unless there is no game to go back to.
  d.addEventListener('pointerdown', (e) => {
    const r = d.getBoundingClientRect();
    const outside = e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
    if (outside && (game || d.id === 'guide')) d.close();
  });
}

/** Suggestions sit beside the board on wide screens, and above it on narrow ones. */
function placeHints() {
  if (wide.matches) $('side').prepend($('hints')); else $('board').before($('hints'));
}
wide.addEventListener('change', placeHints);
placeHints();

// ---------- start ----------
$('board').innerHTML = '<span class="card blank"></span>'.repeat(25);
try {
  model = await loadModel((p) => { $('bar').value = p; });
  restore();
  if (game) {
    wakeMinds(); buildBoard(); advance();
  } else {
    $('action').innerHTML = say('Ready to play', 'Choose New game to deal the first board.');
    openSetup();
  }
} catch (err) {
  console.error(err);
  $('action').innerHTML = say('Couldn’t load', 'The word data didn’t arrive. Check your connection and reload. If you opened the file directly, start it with <code>npm start</code>.');
}
