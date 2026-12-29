import { newGame, shuffle, giveClue, guess, pass, canPass, currentTurn, remaining, publicView, other } from './game.js';
import { loadModel, clueProblem } from './model.js';
import { rankClues, chooseClue, chooseGuess, STYLES } from './cpu.js';
import { Mind, PERSONAS } from './personas.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const Team = { red: 'Red', blue: 'Blue' };
const KIND = { red: 'red agent', blue: 'blue agent', neutral: 'bystander', assassin: 'assassin' };
const SAVE = 'codenames-cpu:v1';

const seats = (redSpy, redOps, blueSpy, blueOps) => ({ red: { spy: redSpy, ops: redOps }, blue: { spy: blueSpy, ops: blueOps } });
const PRESETS = [
  { id: 'guess', name: 'I guess', text: 'A CPU spymaster gives you clues. You play red against an all-CPU blue team.', seats: seats('cpu', 'human', 'cpu', 'cpu') },
  { id: 'spy', name: 'I give clues', text: 'You see the key and give the clues. A CPU does the guessing for red, against an all-CPU blue team.', seats: seats('human', 'cpu', 'cpu', 'cpu') },
  { id: 'partner', name: 'I guess with a CPU partner', text: 'A CPU gives the clues, and another CPU guesser marks the cards it would pick. You have the final say.', seats: seats('cpu', 'mixed', 'cpu', 'cpu') },
  { id: 'group', name: 'A group, one device', text: 'Each team has its own human spymaster and guessers, plus a CPU guesser. Pass the device around.', seats: seats('human', 'mixed', 'human', 'mixed') },
  { id: 'custom', name: 'Choose every seat', text: 'Mix people and CPUs however you like, or watch two CPU teams play.', seats: null },
];

let model = null;
let game = null;
// minds: a persona id per CPU seat, or 'any' to draw one each game. risk: 'persona' or a STYLES key.
let config = {
  preset: 'guess', seats: PRESETS[0].seats, risk: 'persona', pace: 1300, words: '', hints: false,
  minds: { red: { spy: 'any', ops: 'any' }, blue: { spy: 'any', ops: 'any' } },
};
let minds = null; // this game's CPU players, by team and role
const HINTS_SHOWN = 4;
const ui = { picked: null, keyShown: false, draft: '', number: '2', error: '', advice: null, last: null, hints: null, hintPage: 0 };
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
  const advisor = id ? new Mind(model, id, 0, { quirks: false }) : model;
  return rankClues(game, advisor, { count: HINTS_SHOWN * 4 });
}

// ---------- who acts, and who may see the key ----------
const seat = (team) => config.seats[team];
const humanGuesses = () => ['red', 'blue'].some((t) => seat(t).ops !== 'cpu');
const humanSpies = () => ['red', 'blue'].filter((t) => seat(t).spy === 'human').length;
const cpuActs = () => (game.phase === 'clue' ? seat(game.turn).spy === 'cpu' : game.phase === 'guess' && seat(game.turn).ops === 'cpu');
// A lone human spymaster can always see the key. If a person is guessing too, it shows only on request.
const keyVisible = () => game.phase === 'over' || (humanSpies() > 0 && !humanGuesses())
  || (game.phase === 'clue' && seat(game.turn).spy === 'human' && ui.keyShown);
const needsHandoff = () => game.phase === 'clue' && seat(game.turn).spy === 'human' && !keyVisible();

// ---------- moves ----------
function advance(message) {
  Object.assign(ui, { picked: null, error: '', advice: null, hints: null, hintPage: 0 });
  if (game.phase !== 'clue') ui.keyShown = false;
  if (game.phase === 'guess' && seat(game.turn).ops === 'mixed') ui.advice = chooseGuess(publicView(game), minds[game.turn].ops);
  save();
  render();
  if (message) $('live').textContent = message;
  schedule();
}

function schedule() {
  clearTimeout(timer);
  if (game && cpuActs() && !$('setup').open) timer = setTimeout(cpuMove, config.pace);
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

const seatText = (t) => {
  const s = seat(t);
  const spy = s.spy === 'cpu' ? `${nameOf(t, 'spy')} (CPU)` : 'Human';
  const ops = { cpu: () => `${nameOf(t, 'ops')} (CPU)`, human: () => 'humans', mixed: () => `humans and ${nameOf(t, 'ops')} (CPU)` }[s.ops]();
  return `Clues: ${spy}<br>Guesses: ${ops}`;
};

function renderScore() {
  $('score').innerHTML = ['red', 'blue'].map((t) =>
    `<div class="${t} ${game.phase !== 'over' && game.turn === t ? 'turn' : ''}"><b aria-label="${remaining(game, t)} words left">${remaining(game, t)}</b><span><strong>${Team[t]}</strong>${seatText(t)}</span></div>`).join('');
}

const numberText = (n) => (n === 'unlimited' ? '∞' : n);

function renderAction() {
  const box = $('action');
  const team = Team[game.turn];
  if (game.phase === 'over') {
    const why = game.reason === 'assassin' ? `${Team[other(game.winner)]} uncovered the assassin.` : `All ${game.winner} words are found.`;
    box.innerHTML = `<div class="say"><p class="clue">${Team[game.winner]} wins</p><small>${why} The turn list now shows what each CPU clue was aiming at.</small></div><button id="again">Deal again</button>`;
    $('again').onclick = () => deal();
    return;
  }
  if (needsHandoff()) {
    box.innerHTML = `<div class="say"><p class="clue">${team} spymaster</p><small>Take the device. Guessers, look away: the next screen shows the key.</small></div><button id="show-key">Show me the key</button>`;
    $('show-key').onclick = () => { ui.keyShown = true; render(); $('clue-word').focus(); };
    return;
  }
  if (game.phase === 'clue' && seat(game.turn).spy === 'human') {
    const nums = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'unlimited'];
    box.innerHTML = `<form id="clue-form"><div class="word"><label for="clue-word">${team} spymaster, your one-word clue</label>
      <input id="clue-word" autocomplete="off" autocapitalize="none" spellcheck="true" maxlength="30" value="${esc(ui.draft)}"></div>
      <div><label for="clue-number">For how many</label><select id="clue-number">${nums.map((n) => `<option value="${n}" ${n === ui.number ? 'selected' : ''}>${n === 'unlimited' ? 'Unlimited' : n}</option>`).join('')}</select></div>
      <button type="submit">Give clue</button><button type="button" class="quiet" id="suggest" aria-expanded="${config.hints}" aria-controls="hints">${config.hints ? 'Hide suggestions' : 'Suggest clues'}</button>
      <p class="error" role="alert">${esc(ui.error)}</p>
      ${minds[game.turn].ops ? `<small class="who">Your CPU guesser is ${nameOf(game.turn, 'ops')}. ${minds[game.turn].ops.persona.blurb}</small>` : ''}
      <div id="hints" ${config.hints ? '' : 'hidden'}></div></form>`;
    $('clue-form').onsubmit = (e) => { e.preventDefault(); humanClue($('clue-word').value, $('clue-number').value); };
    $('clue-word').oninput = (e) => { ui.draft = e.target.value; markHint(); };
    $('clue-number').onchange = (e) => { ui.number = e.target.value; markHint(); };
    $('suggest').onclick = () => { config.hints = !config.hints; save(); renderAction(); $('suggest').focus(); };
    if (config.hints) renderHints();
    return;
  }
  if (game.phase === 'clue') {
    box.innerHTML = `<div class="say"><p class="clue">…</p><small>${nameOf(game.turn, 'spy')}, the ${team} spymaster, is choosing a clue.</small></div>`;
    return;
  }
  const turn = currentTurn(game);
  const left = game.guessesLeft > 10 ? 'Any number of guesses.' : `${game.guessesLeft} ${game.guessesLeft === 1 ? 'guess' : 'guesses'} left${game.guessesLeft === 1 && turn.guesses.length ? ', the bonus one' : ''}.`;
  const people = seat(game.turn).ops !== 'cpu';
  let note = people ? `${left} Tap a card, then tap it again to guess.` : `${nameOf(game.turn, 'ops')} is guessing for ${team}. ${left}`;
  if (ui.advice) {
    note = !model.resolve(turn.word) ? `${left} ${nameOf(game.turn, 'ops')} doesn’t know this word and has no picks.`
      : ui.advice.pass ? `${left} ${nameOf(game.turn, 'ops')} would stop here.` : `${left} Percentages are ${nameOf(game.turn, 'ops')}’s picks.`;
  }
  if (people && minds[game.turn].spy) note += `<br>Clue from ${nameOf(game.turn, 'spy')}: ${minds[game.turn].spy.persona.blurb}`;
  box.innerHTML = `<div class="say"><p class="clue">${esc(turn.word)} ${numberText(turn.number)}</p><small>${note}</small></div>
    ${ui.advice && !ui.advice.pass && model.resolve(turn.word) ? '<button id="trust" class="quiet">Take its top pick</button>' : ''}
    ${people ? `<button id="stop" ${canPass(game) ? '' : 'disabled'}>Stop guessing</button>` : ''}`;
  if ($('trust')) $('trust').onclick = () => doGuess(ui.advice.picks[0].index);
  if ($('stop')) $('stop').onclick = doPass;
}

const odds = (p) => (p >= 0.75 ? 'Safe' : p >= 0.5 ? 'Fair odds' : 'Long shot');

function renderHints() {
  ui.hints ??= findHints();
  const pages = Math.ceil(ui.hints.length / HINTS_SHOWN);
  const start = (ui.hintPage % pages) * HINTS_SHOWN;
  const shown = ui.hints.slice(start, start + HINTS_SHOWN);
  $('hints').innerHTML = shown.map((h, i) => `<button type="button" class="hint" id="hint-${i}" data-word="${esc(h.word)}" data-number="${h.number}">
      <b>${esc(h.word)} ${h.number}</b><span>For ${h.intended.map(esc).join(', ')}</span>
      <span class="odds">${odds(h.chance)}${h.danger ? `. Watch for ${esc(h.danger.word)} (${KIND[h.danger.color]})` : ''}</span></button>`).join('')
    + (pages > 1 ? '<button type="button" class="quiet" id="more-hints">Show others</button>' : '');
  shown.forEach((h, i) => {
    $(`hint-${i}`).onclick = () => {
      ui.draft = $('clue-word').value = h.word;
      ui.number = $('clue-number').value = String(h.number);
      markHint();
    };
  });
  if ($('more-hints')) $('more-hints').onclick = () => { ui.hintPage++; renderHints(); $('more-hints').focus(); };
  markHint();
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
  renderBoard();
}

function renderBoard() {
  const key = keyVisible();
  const canTap = game.phase === 'guess' && seat(game.turn).ops !== 'cpu';
  const votes = new Map();
  const turn = currentTurn(game);
  if (ui.advice && !ui.advice.pass && model.resolve(turn.word)) {
    const n = typeof turn.number === 'number' && turn.number > 0 ? Math.max(1, turn.number - turn.guesses.length) : 2;
    ui.advice.picks.slice(0, Math.min(n, 4)).forEach((p) => votes.set(p.index, Math.round(p.confidence * 100)));
  }
  [...$('board').children].forEach((b, i) => {
    const c = game.cards[i];
    const show = c.revealed || key; // hidden colours never reach the DOM otherwise
    b.className = ['card', show ? c.color : '', c.revealed ? 'open' : key ? 'key' : '',
      ui.last === i ? 'last' : '', ui.picked === i ? 'picked' : '', votes.has(i) ? 'vote' : ''].filter(Boolean).join(' ');
    b.setAttribute('aria-disabled', String(c.revealed || !canTap));
    b.querySelector('.mark use').setAttribute('href', key ? `#mark-${c.color}` : '');
    b.querySelector('.art use').setAttribute('href', c.revealed ? `#art-${c.color}` : '');
    b.querySelector('.tip').textContent = ui.picked === i ? 'Tap to guess' : votes.has(i) ? `CPU ${votes.get(i)}%` : '';
    b.setAttribute('aria-label', [c.word, c.revealed ? `revealed, ${KIND[c.color]}` : key ? KIND[c.color] : '',
      ui.picked === i ? 'selected, press again to guess' : '', votes.has(i) ? `CPU partner ${votes.get(i)} percent` : ''].filter(Boolean).join(', '));
  });
}

function renderLog() {
  $('log').innerHTML = game.turns.map((t) => {
    const guesses = t.guesses.map((g) => `<span class="g ${g.color}"><svg aria-hidden="true"><use href="#mark-${g.color}"/></svg>${esc(game.cards[g.index].word)}${g.confidence ? ` ${Math.round(g.confidence * 100)}%` : ''}<span class="sr">, ${KIND[g.color]}</span></span>`).join('');
    const aim = game.phase === 'over' && t.intended ? `<br>Aimed at ${t.intended.map(esc).join(', ')}` : '';
    return `<li class="${t.team}"><div class="head"><span>${esc(t.word)}</span><span>${numberText(t.number)}</span></div><p>${guesses || 'No guesses yet'}${t.passed ? 'then stopped' : ''}${aim}</p></li>`;
  }).reverse().join('') || '<li class="none">Clues and guesses will be listed here.</li>';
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

const SEATS = [['red', 'spy'], ['red', 'ops'], ['blue', 'spy'], ['blue', 'ops']];
const parseWords = (text) => [...new Set(text.toLowerCase().split(/[\s,;]+/).filter(Boolean))];

function openSetup() {
  clearTimeout(timer);
  $('presets').innerHTML = PRESETS.map((p) => `<label><input type="radio" name="preset" id="preset-${p.id}" value="${p.id}" ${p.id === config.preset ? 'checked' : ''}><b>${p.name}</b><span>${p.text}</span></label>`).join('');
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
  for (const [t, r] of SEATS) $(`${t}-${r}-mind`).hidden = $(`${t}-${r}`).value === 'human';
}

for (const [t, r] of SEATS) {
  $(`${t}-${r}-mind`).innerHTML = '<option value="any">Surprise me</option>'
    + Object.entries(PERSONAS).map(([id, p]) => `<option value="${id}">${p.name}</option>`).join('');
}
$('cast').innerHTML = Object.values(PERSONAS).map((p) => `<li><b>${p.name}.</b> ${p.blurb}</li>`).join('');

$('presets').onchange = (e) => {
  const p = PRESETS.find((x) => x.id === e.target.value);
  if (p.seats) fillSeats(p.seats); else $('custom').open = true;
};
document.querySelector('.seats').onchange = (e) => {
  if (e.target.id.endsWith('-mind')) return; // a persona fits any setup
  $('preset-custom').checked = true;
  showMinds();
};

$('setup-form').onsubmit = (e) => {
  e.preventDefault();
  const words = parseWords($('words').value);
  const unknown = words.filter((w) => !model.index.has(w));
  let error = '';
  if (unknown.length) error = `The CPU doesn’t know: ${unknown.slice(0, 8).join(', ')}. Remove or replace ${unknown.length === 1 ? 'it' : 'them'}.`;
  const next = {
    preset: document.querySelector('[name=preset]:checked').value,
    seats: seats($('red-spy').value, $('red-ops').value, $('blue-spy').value, $('blue-ops').value),
    risk: $('risk').value, hints: config.hints,
    minds: { red: { spy: $('red-spy-mind').value, ops: $('red-ops-mind').value }, blue: { spy: $('blue-spy-mind').value, ops: $('blue-ops-mind').value } },
    pace: Number($('pace').value), words: words.join(', '),
  };
  if (!error && words.length) {
    try { newGame(words); } catch { error = 'Your list needs at least 25 words, not counting ones that contain each other, like snow and snowman.'; }
  }
  if (error) { $('custom').open = true; $('setup-error').textContent = error; return; }
  config = next;
  $('setup').close();
  deal();
};
$('cancel').onclick = () => $('setup').close();
$('setup').addEventListener('cancel', (e) => { if (!game) e.preventDefault(); });
$('setup').addEventListener('close', schedule);
$('new-game').onclick = () => { if (model) openSetup(); };

// ---------- start ----------
try {
  model = await loadModel((p) => { $('bar').value = p; });
  restore();
  if (game) { wakeMinds(); buildBoard(); advance(); } else { $('loading').textContent = 'Pick your seat to deal the first board.'; openSetup(); }
} catch (err) {
  console.error(err);
  $('action').innerHTML = '<div class="say"><p>The word data didn’t load. Check your connection, then reload the page. If you opened the file directly, start it with <code>npm start</code> instead.</p></div>';
}
