import { newGame, shuffle, giveClue, guess, pass, canPass, currentTurn, remaining, publicView, other } from './game.js';
import { loadModel, clueProblem } from './model.js';
import { rankClues, sortClues, chooseClue, chooseGuess, CLUE_SORTS, STYLES } from './cpu.js';
import { Mind, PERSONAS, PERSONA_LIST } from './personas.js';
import { icon, badge } from './emblems.js';
import { Room, RELAYS, newToken, isToken, validBody } from './room.js';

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
  { id: 'online', name: 'Play online', text: 'Send a friend a link and play from separate devices.', seats: null },
  { id: 'custom', name: 'Choose every seat', text: 'Mix people and CPUs, or watch two CPU teams play.', seats: null },
];

// Online, each person has their own device, so nobody has to look away from the key.
const FORMATS = [
  { id: 'coop', name: 'Same team', text: 'One of you gives clues, the other guesses, against a CPU team.', seats: seats('human', 'human', 'cpu', 'cpu') },
  { id: 'duel', name: 'Head to head', text: 'You guess for rival teams. CPUs give the clues.', seats: seats('cpu', 'human', 'cpu', 'human') },
  { id: 'spies', name: 'Rival spymasters', text: 'You each give clues to a CPU guesser.', seats: seats('human', 'cpu', 'human', 'cpu') },
  { id: 'full', name: 'Full table', text: 'A person in every seat. Best with four or more.', seats: seats('human', 'human', 'human', 'human') },
  PRESETS.at(-1),
];

let model = null;
let room = null; // the online game this device is in, if any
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
const SITE = 'https://sittch.github.io/codenames-cpu/';
const ROOM_SAVE = 'codenames-cpu:room';

// ---------- saved games ----------
function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
/** Online games are kept apart, so a solo game is still there after leaving. */
function save() {
  if (room) {
    const solo = read(SAVE) ?? {};
    solo.config = { ...solo.config, hints: config.hints, hintSort: config.hintSort };
    try {
      localStorage.setItem(ROOM_SAVE, JSON.stringify({ token: room.token, seat: room.me.seat, state: room.state }));
      if (solo.config.seats) localStorage.setItem(SAVE, JSON.stringify(solo));
    } catch { /* private mode */ }
    return;
  }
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
const solo = () => !room && SEATS.filter(([t, r]) => seat(t)[r] !== 'cpu').length === 1;
const humanSpies = () => ['red', 'blue'].filter((t) => seat(t).spy === 'human').length;
const cpuActs = () => (game.phase === 'clue' ? seat(game.turn).spy === 'cpu' : game.phase === 'guess' && seat(game.turn).ops === 'cpu');
/** Does this device play that seat? Online, only its own, and only while connected. */
const mine = (team, role) => seat(team)[role] !== 'cpu' && (!room || (room.synced && room.me.seat === `${team}-${role}`));
const guessing = () => game.phase === 'guess' && mine(game.turn, 'ops');
// Offline, a lone human spymaster always sees the key. If a person is guessing on the same
// device, it shows only on request. Online, spymasters see it and nobody else does.
const keyVisible = () => game.phase === 'over'
  || (room ? ['red', 'blue'].some((t) => room.me.seat === `${t}-spy` && seat(t).spy === 'human')
    : (humanSpies() > 0 && !humanGuesses()) || (game.phase === 'clue' && seat(game.turn).spy === 'human' && ui.keyShown));
const needsHandoff = () => !room && game.phase === 'clue' && seat(game.turn).spy === 'human' && !keyVisible();
/** Names of the people in an online seat. */
const sitting = (team, role) => room.people().filter((p) => p.seat === `${team}-${role}`);

// ---------- moves ----------
function advance(message) {
  Object.assign(ui, { picked: null, error: '', advice: null, hints: null, hintCount: HINTS_SHOWN });
  if (game.phase !== 'clue') ui.keyShown = false;
  takeAdvice();
  if (room) room.commit({ game, table: tableOf() });
  save();
  render();
  if (message) $('live').textContent = message;
  schedule();
}

function takeAdvice() {
  ui.advice = game.phase === 'guess' && seat(game.turn).ops === 'mixed' ? chooseGuess(publicView(game), minds[game.turn].ops) : null;
}

function schedule() {
  clearTimeout(timer);
  if (!game || !cpuActs()) return;
  if (room ? !room.synced : $('setup').open || $('guide').open || $('online').open) return;
  // Online, one device plays the CPUs. The others wait a little longer, in case it is gone.
  timer = setTimeout(cpuMove, config.pace + (room && !room.leads ? 3000 : 0));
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
  giveClue(game, w, Number(number), { by: 'human' });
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

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function seatHtml(team, role) {
  const who = seat(team)[role];
  const cpu = minds[team][role]?.persona;
  const here = room && who !== 'cpu' ? sitting(team, role) : [];
  const people = room ? here.map((p) => (p.me ? 'You' : esc(p.name) + (p.away ? ' (away)' : ''))).join(', ') || 'Open seat'
    : solo() ? 'You' : role === 'spy' ? 'Person' : 'People';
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
  const clueForm = game.phase === 'clue' && mine(game.turn, 'spy') && !needsHandoff();
  renderNet();
  if (game.phase === 'over') {
    const why = game.reason === 'assassin' ? `${Team[other(game.winner)]} uncovered the assassin.` : `All ${game.winner} words are found.`;
    const aims = game.turns.some((t) => t.intended) ? ' The turn list now shows what each CPU clue was aiming at.' : '';
    box.innerHTML = `${say(`${Team[game.winner]} wins`, `${why} ${plural(game.turns.length, 'clue')} given.${aims}`)}<div class="acts"><button id="again" class="go">Deal again</button></div>`;
    $('again').disabled = room && !room.synced;
    $('again').onclick = () => deal();
  } else if (needsHandoff()) {
    box.innerHTML = `${say(`${team} spymaster`, 'Take the device. Guessers, look away: the next screen shows the key.')}<div class="acts"><button id="show-key" class="go">Show me the key</button></div>`;
    $('show-key').onclick = () => { ui.keyShown = true; render(); $('clue-word').focus(); };
  } else if (clueForm) {
    renderClueForm(box, team);
  } else if (game.phase === 'clue') {
    const note = seat(game.turn).spy === 'cpu' ? `${nameOf(game.turn, 'spy')} is thinking of a clue for ${game.turn}.` : waitingOn(game.turn, 'spy', 'thinking of a clue');
    box.innerHTML = say('<span class="dots" role="img" aria-label="Thinking"><i></i><i></i><i></i></span>', note);
  } else {
    renderGuessing(box, team);
  }
  $('hints').hidden = !(clueForm && config.hints);
  if ($('hints').hidden) $('hints').innerHTML = ''; // they reveal the key
  else renderHints();
}

/** What the other devices show while a person takes their turn online. */
function waitingOn(team, role, doing) {
  if (!room.synced) return 'Your turn waits until you’re connected again.';
  const here = sitting(team, role).filter((p) => !p.away);
  if (!here.length) return `Waiting for a ${SEAT_INFO[`${team}-${role}`][0].toLowerCase()} to join.`;
  return `${here.map((p) => esc(p.name)).join(' and ')} ${here.length > 1 ? 'are' : 'is'} ${doing} for ${team}.`;
}

function renderClueForm(box, team) {
  const nums = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  const ops = minds[game.turn].ops;
  box.innerHTML = `<form id="clue-form"><div class="word"><label for="clue-word">${solo() || room ? 'Your' : `${team} spymaster, your`} one-word clue</label>
      <input id="clue-word" autocomplete="off" autocapitalize="none" spellcheck="true" maxlength="30" aria-describedby="clue-error" value="${esc(ui.draft)}"></div>
    <div class="count"><label for="clue-number">Cards</label><select id="clue-number">${nums.map((n) => `<option value="${n}" ${n === ui.number ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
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
  const people = guessing();
  const spy = minds[game.turn].spy, ops = minds[game.turn].ops;
  const n = game.guessesLeft;
  const left = n > 10 ? 'Guess as often as you like.' : n === 1 && turn.guesses.length ? 'One bonus guess left.' : `${plural(n, 'guess', 'guesses')} left.`;
  let note = people ? left : seat(game.turn).ops === 'cpu' ? `${ops.persona.name} is guessing for ${game.turn}.` : waitingOn(game.turn, 'ops', 'guessing');
  if (ui.advice && people) {
    note += !model.resolve(turn.word) ? ` ${ops.persona.name} doesn’t know this word.`
      : ui.advice.pass ? ` ${ops.persona.name} would stop here.` : ` ${ops.persona.name}’s picks are marked on the board.`;
  }
  if (people && spy) note += ` <span class="from">From <b>${spy.persona.name}</b>. ${spy.persona.blurb}</span>`;
  const top = ui.advice && !ui.advice.pass && model.resolve(turn.word) ? ui.advice.picks[0] : null;
  box.innerHTML = say(`${esc(turn.word)} <span class="num">${turn.number}</span>`, note) + (people ? `<div class="acts">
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
  if (!guessing() || game.cards[i].revealed) return;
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
  const canTap = guessing();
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
    return `<li class="turn ${t.team}"><div class="head">${by ? `<span title="${nameOf(t.team, 'spy')}">${icon(by)}</span>` : icon('person')}<b>${esc(t.word)}</b><span class="num">${t.number}</span></div>
      ${guesses ? `<ul>${guesses}</ul>` : ''}${!guesses && live ? '<p>Guessing now</p>' : ''}${t.passed ? '<p>Stopped there</p>' : ''}${aim}</li>`;
  }).reverse().join('') || '<li class="none">Every clue and guess will be listed here.</li>';
}

// ---------- new game ----------
function freshGame() {
  const own = parseWords(config.words);
  clearTimeout(timer);
  game = newGame(own.length ? own : model.board);
  Object.assign(ui, { draft: '', number: '2', last: null, keyShown: false });
  wakeMinds();
  buildBoard();
}

function deal() {
  freshGame();
  if (room) takeSeat(); // the new game may not have this player's old seat
  advance(`New game. ${Team[game.turn]} starts.`);
}

const parseWords = (text) => [...new Set(text.toLowerCase().split(/[\s,;]+/).filter(Boolean))];

const choices = (list, name, chosen) => list.map((p) => `<label><input type="radio" name="${name}" id="${name}-${p.id}" value="${p.id}" ${p.id === chosen ? 'checked' : ''}>${icon(p.icon ?? p.id)}<b>${p.name}</b><span>${p.text}</span></label>`).join('');

function openSetup() {
  const list = room ? FORMATS : PRESETS;
  $('presets').innerHTML = choices(list, 'preset', list.some((p) => p.id === config.preset) ? config.preset : 'custom');
  for (const [t, r] of SEATS) $(`${t}-${r}-mind`).value = config.minds[t][r];
  fillSeats(config.seats);
  $('risk').value = config.risk;
  $('pace').value = String(config.pace);
  $('words').value = config.words;
  $('custom').open = config.preset === 'custom';
  showSetupStep();
  $('setup-error').textContent = '';
  $('cancel').hidden = !game;
  $('setup').showModal();
  schedule(); // pauses a solo game
}

function fillSeats(s) {
  for (const [t, r] of SEATS) $(`${t}-${r}`).value = s[t][r];
  showMinds();
}

/** Online play has its own dialog, so choosing it here only leads there. */
function showSetupStep() {
  const online = $('preset-online')?.checked ?? false;
  $('custom').hidden = online;
  $('deal').textContent = online ? 'Continue' : 'Deal the cards';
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
    + PERSONA_LIST.map(([id, p]) => `<option value="${id}">${p.name}</option>`).join('');
}
$('cast').innerHTML = PERSONA_LIST.map(([id, p]) => `<li>${badge(id)}<span><b>${p.name}</b>${p.blurb}</span></li>`).join('');

$('presets').onchange = (e) => {
  const p = (room ? FORMATS : PRESETS).find((x) => x.id === e.target.value);
  if (p.seats) fillSeats(p.seats); else if (p.id === 'custom') $('custom').open = true;
  $('setup-error').textContent = '';
  showSetupStep();
};
document.querySelector('.seats').onchange = (e) => {
  if (!e.target.id.endsWith('-mind')) $('preset-custom').checked = true; // a persona fits any setup
  showMinds();
};

$('setup-form').onsubmit = (e) => {
  e.preventDefault();
  if ($('preset-online')?.checked) {
    openOnline(); // first, so a solo game stays paused
    $('setup').close();
    return;
  }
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
  if (room && !room.synced) { $('setup-error').textContent = 'You’re offline right now. Try again once you’re reconnected.'; return; }
  config = next;
  $('setup').close();
  deal();
};
$('cancel').onclick = () => $('setup').close();
$('setup').addEventListener('cancel', (e) => { if (!game) e.preventDefault(); });
$('setup').addEventListener('close', schedule);
$('new-game').onclick = () => { if (model) openSetup(); };

$('help').onclick = () => { $('guide').showModal(); schedule(); };
$('guide-close').onclick = () => $('guide').close();
$('guide').addEventListener('close', schedule);
for (const d of [$('setup'), $('guide'), $('online')]) {
  // A click on the dimmed page closes the dialog, unless there is no game to go back to.
  d.addEventListener('pointerdown', (e) => {
    const r = d.getBoundingClientRect();
    const outside = e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
    if (outside && (game || d.id === 'guide')) d.close();
  });
}

// ---------- online ----------
const SEAT_INFO = {
  'red-spy': ['Red spymaster', 'person'], 'red-ops': ['Red guesser', 'guess'],
  'blue-spy': ['Blue spymaster', 'person'], 'blue-ops': ['Blue guesser', 'guess'],
};
const known = { word: (w) => model.index.has(w), persona: (id) => Object.hasOwn(PERSONAS, id), risk: (r) => r === 'persona' || Object.hasOwn(STYLES, r) };
const tableOf = () => ({ preset: config.preset, seats: config.seats, minds: config.minds, risk: config.risk, pace: config.pace, words: config.words });
const openSeats = (table) => SEATS.filter(([t, r]) => table.seats[t][r] !== 'cpu').map(([t, r]) => `${t}-${r}`);
const roomInHash = () => { const t = location.hash.replace('#room-', ''); return isToken(t) ? t : null; };
const inviteLink = () => `${location.href.split('#')[0]}#room-${room.token}`;
const inClaude = /claude/.test(location.hostname); // that page may not open connections
let invited = null; // the token of an invite not yet accepted
let chosen = false; // whether this player picked a seat, or should be given one

/** A stable id per tab: reloading keeps it, and a second tab is a second player. */
function playerId() {
  try {
    let id = sessionStorage.getItem('codenames-cpu:id');
    if (!id) sessionStorage.setItem('codenames-cpu:id', id = newToken(8));
    return id;
  } catch { return newToken(8); }
}
function savedName() { return read('codenames-cpu:name') || ''; }

/** Start or join a room. Without a state, it waits for one from the other players. */
async function enterRoom(token, seatId, state = null) {
  const name = $('player-name').value.trim() || savedName() || 'Player';
  try { localStorage.setItem('codenames-cpu:name', JSON.stringify(name)); } catch { /* fine */ }
  clearTimeout(timer);
  room?.leave();
  invited = null;
  chosen = Boolean(seatId);
  const mineRoom = new Room({
    token, me: { id: playerId(), name, seat: seatId ?? '' }, state, relays: read('codenames-cpu:relays') ?? RELAYS,
    valid: (b) => validBody(b, known),
    on: {
      state: (body) => { if (room === mineRoom) receive(body); },
      people: () => { if (room === mineRoom) peopleChanged(); },
      status: () => { if (room === mineRoom) statusChanged(); },
    },
  });
  room = mineRoom;
  mineRoom.since = Date.now();
  if (state) receive(structuredClone(state.body));
  history.replaceState(null, '', `#room-${token}`);
  setTimeout(() => { if (room === mineRoom) renderNet(); }, 9000);
  await mineRoom.start();
}

/** Another device moved, or dealt a new game. */
function receive(body) {
  const before = game;
  game = body.game;
  Object.assign(config, body.table);
  const fresh = !minds || !before || before.seed !== game.seed || before.cards.some((c, i) => c.word !== game.cards[i].word)
    || JSON.stringify(before.cpus) !== JSON.stringify(game.cpus);
  if (fresh) {
    Object.assign(ui, { draft: '', number: '2' });
    wakeMinds();
    buildBoard();
  }
  const last = currentTurn(game);
  Object.assign(ui, { picked: null, error: '', hints: null, hintCount: HINTS_SHOWN, keyShown: false, last: last?.guesses.at(-1)?.index ?? null });
  if (room.me.seat) takeSeat();
  else setTimeout(seatNewcomer, 1500, room); // first hear who is sitting where
  takeAdvice();
  save();
  render();
  if ($('online').open) renderOnline();
  if (last) {
    const g = last.guesses.at(-1);
    $('live').textContent = game.phase === 'over' ? `${Team[game.winner]} wins.`
      : g ? `${Team[last.team]} guessed ${game.cards[g.index].word}: ${KIND[g.color]}.` : `${Team[last.team]} clue: ${last.word}, ${last.number}`;
  }
  schedule();
}

/**
 * Keep this player in a seat that people play. Anyone left without one takes the open seats
 * in order of player id, so every device reaches the same answer on its own.
 */
function takeSeat() {
  const seatsOpen = openSeats(config), me = room.me;
  if (seatsOpen.includes(me.seat) || (me.seat === 'watch' && chosen)) return;
  const people = room.people().filter((p) => !p.away);
  const free = seatsOpen.filter((s) => !people.some((p) => p.seat === s));
  const lost = people.filter((p) => p.me || (p.seat !== 'watch' && !seatsOpen.includes(p.seat))).map((p) => p.id).sort();
  room.update({ seat: free[lost.indexOf(me.id)] ?? 'watch' });
}

function seatNewcomer(from) {
  if (room !== from || room.me.seat || !game) return;
  takeSeat();
  save();
  render();
  const s = SEAT_INFO[room.me.seat];
  $('live').textContent = s ? `You are the ${s[0].toLowerCase()}.` : 'Every seat is taken, so you are watching.';
}

let lastPeople = '';
function peopleChanged() {
  const now = JSON.stringify(room.people().map((p) => [p.id, p.name, p.seat, p.away]));
  if (now === lastPeople) return;
  lastPeople = now;
  if (game) {
    renderScore();
    // Redrawing the form would interrupt someone typing a clue.
    if ($('clue-form')) renderNet(); else renderAction();
    if (cpuActs()) schedule();
  } else renderNet();
  if ($('online').open) renderOnline();
}

function statusChanged() {
  if (game) { render(); schedule(); } else renderNet();
  if ($('online').open) renderOnline();
}

/** The strip above the scoreboard: connection trouble, or a seat still to fill. */
function renderNet() {
  const button = $('online-open'), strip = $('net');
  const here = room ? room.people().filter((p) => !p.away).length : 0;
  button.className = room ? (room.synced ? 'live' : 'wait') : '';
  button.innerHTML = room ? `${here} online` : '<span class="roomy">Play </span>online';
  document.title = `${room && game && document.hidden && myMove() ? 'Your turn: ' : ''}Codenames with a CPU`;
  let text = '', invite = false;
  if (room && !room.synced) {
    text = Date.now() - room.since < 8000 ? 'Connecting…'
      : room.connected && !game ? 'Waiting for the other player. The game loads as soon as one of them has it open.'
        : 'Still trying to connect. Check your internet; some work and school networks block online play.';
  } else if (room && game && game.phase !== 'over') {
    const empty = openSeats(config).filter((s) => !room.people().some((p) => p.seat === s));
    if (empty.length) {
      text = `Open: ${empty.map((s) => SEAT_INFO[s][0].toLowerCase()).join(', ')}. Send a friend the link.`;
      invite = true;
    }
  }
  strip.hidden = !text;
  const html = `<span>${text}</span>${invite ? '<button type="button" id="net-copy">Copy link</button>' : ''}`;
  if (strip.dataset.html !== html) { strip.dataset.html = html; strip.innerHTML = html; }
  if ($('net-copy')) $('net-copy').onclick = () => copyLink($('net-copy'));
}
const myMove = () => (game.phase === 'clue' ? mine(game.turn, 'spy') : guessing());

async function copyLink(button) {
  try {
    await navigator.clipboard.writeText(inviteLink());
    const was = button.textContent;
    if (was === 'Copied') return;
    button.textContent = 'Copied';
    $('live').textContent = 'Invite link copied.';
    setTimeout(() => { button.textContent = was; }, 1600);
  } catch {
    if (!$('online').open) openOnline();
    $('invite-link').select();
    $('online-error').textContent = 'Copy the selected link by hand.';
  }
}

function openOnline() {
  $('player-name').value = room?.me.name ?? savedName();
  $('online-error').textContent = '';
  $('formats').innerHTML = choices(FORMATS.slice(0, -1), 'format', 'coop');
  renderOnline();
  if (!$('online').open) $('online').showModal();
  schedule();
}

/** One dialog, three uses: start a room, accept an invite, or manage the room you are in. */
function renderOnline() {
  const mode = room ? 'room' : invited ? 'invited' : 'new';
  $('online-title').textContent = { room: 'Online game', invited: 'You’re invited', new: 'Play online' }[mode];
  $('online-intro').innerHTML = inClaude ? `Online play can’t run inside Claude. It works on <a href="${SITE}">the public site</a>.`
    : { room: '', invited: 'A friend wants to play Codenames with you.', new: 'Create a game, then send a friend the link. They can join from any device.' }[mode];
  $('online-intro').hidden = mode === 'room';
  $('invite').hidden = mode !== 'room';
  $('formats').hidden = mode !== 'new' || inClaude;
  $('name-field').hidden = inClaude;
  $('leave-room').hidden = mode !== 'room';
  $('online-go').hidden = inClaude;
  $('online-go').textContent = { room: 'Play', invited: 'Join game', new: 'Create game' }[mode];
  $('online-close').hidden = mode === 'invited' && !game;
  $('seat-field').hidden = mode !== 'room' || !game;
  if (mode !== 'room') return;
  $('invite-link').value = inviteLink();
  $('invite-share').hidden = !navigator.share;
  if (!game) return;
  const people = room.people();
  const names = (id) => people.filter((p) => p.seat === id).map((p) => (p.me ? 'You' : esc(p.name) + (p.away ? ' (away)' : ''))).join(', ');
  const list = openSeats(config).map((id) => ({ id, name: SEAT_INFO[id][0], icon: SEAT_INFO[id][1], text: names(id) || 'Open' }));
  list.push({ id: 'watch', name: 'Just watch', text: names('watch') || 'See the board, but not the key' });
  const focused = document.activeElement?.name === 'seat';
  $('seat-list').innerHTML = choices(list, 'seat', room.me.seat);
  if (focused) $(`seat-${room.me.seat}`)?.focus();
}

$('online-open').onclick = () => { if (model) openOnline(); };
$('online-close').onclick = () => $('online').close();
$('online').addEventListener('cancel', (e) => { if (!game && !room) e.preventDefault(); });
$('online').addEventListener('close', () => {
  if (invited && !room) { // declined
    invited = null;
    history.replaceState(null, '', location.pathname + location.search);
  }
  if (!game && !room) openSetup(); else schedule();
});
$('invite-copy').onclick = () => copyLink($('invite-copy'));
$('invite-share').onclick = () => navigator.share({ title: 'Codenames', text: 'Play Codenames with me', url: inviteLink() }).catch(() => {});
$('seat-list').onchange = (e) => {
  const id = e.target.value;
  chosen = true;
  room.update({ seat: id });
  Object.assign(ui, { picked: null, hints: null, keyShown: false });
  save();
  render();
};
$('player-name').onchange = (e) => {
  if (!room) return;
  const name = e.target.value.trim() || 'Player';
  try { localStorage.setItem('codenames-cpu:name', JSON.stringify(name)); } catch { /* fine */ }
  room.update({ name });
};
$('online-form').onsubmit = async (e) => {
  e.preventDefault();
  if (room) return $('online').close();
  if (inClaude) return;
  if (!globalThis.crypto?.subtle) { $('online-error').textContent = 'Online play needs a secure (https) page.'; return; }
  if (invited) {
    const token = invited;
    game = minds = null;
    $('board').innerHTML = BLANK;
    $('score').innerHTML = $('log').innerHTML = $('hints').innerHTML = '';
    $('hints').hidden = true;
    $('action').className = '';
    $('action').innerHTML = say('Joining', 'Looking for your friend’s game.');
    const joined = enterRoom(token, null);
    $('online').close();
    renderNet();
    return joined;
  }
  const format = FORMATS.find((f) => f.id === document.querySelector('[name=format]:checked').value);
  save(); // keep the solo game for later
  config = { ...config, preset: format.id, seats: format.seats };
  freshGame();
  const state = { rev: 1, by: playerId(), body: { game, table: tableOf() } };
  const entered = enterRoom(newToken(), openSeats(config)[0], structuredClone(state));
  renderOnline();
  $('invite-copy').focus();
  return entered;
};

function leaveRoom() {
  clearTimeout(timer);
  room?.leave();
  room = null;
  game = minds = null;
  try { localStorage.removeItem(ROOM_SAVE); } catch { /* fine */ }
  history.replaceState(null, '', location.pathname + location.search);
  Object.assign(ui, { draft: '', number: '2', last: null, keyShown: false });
  renderNet();
}
$('leave-room').onclick = () => {
  leaveRoom();
  startSolo();
  $('online').close();
};

window.addEventListener('hashchange', () => {
  const token = roomInHash();
  if (!model || !token || token === room?.token) return;
  if (room) leaveRoom();
  history.replaceState(null, '', `#room-${token}`);
  invited = token;
  if (!game) restore();
  openOnline();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) room?.wake();
  if (room) renderNet();
});
window.addEventListener('online', () => room?.wake());
window.addEventListener('pageshow', (e) => { if (e.persisted) room?.wake(); });
window.addEventListener('pagehide', () => room?.bye());

/** Suggestions sit beside the board on wide screens, and above it on narrow ones. */
function placeHints() {
  if (wide.matches) $('side').prepend($('hints')); else $('board').before($('hints'));
}
wide.addEventListener('change', placeHints);
placeHints();

// ---------- start ----------
const BLANK = '<span class="card blank"></span>'.repeat(25);

/** Pick up the saved solo game, or ask how to play. */
function startSolo() {
  restore();
  if (game) {
    wakeMinds(); buildBoard(); advance();
  } else {
    $('board').innerHTML = BLANK;
    $('score').innerHTML = $('log').innerHTML = '';
    $('action').className = '';
    $('action').innerHTML = say('Ready to play', 'Choose New game to deal the first board.');
    if (!$('online').open) openSetup();
  }
}

$('board').innerHTML = BLANK;
try {
  model = await loadModel((p) => { $('bar').value = p; });
  const token = roomInHash(), last = read(ROOM_SAVE);
  if (token && last?.token === token && last.seat && (!last.state || validBody(last.state.body, known))) {
    restore(); // for this player's own preferences
    game = null;
    enterRoom(token, last.seat, last.state);
  } else if (token) {
    restore();
    if (game) { wakeMinds(); buildBoard(); render(); } else $('action').innerHTML = say('You’re invited', 'Join the game to see the board.');
    invited = token;
    openOnline();
  } else startSolo();
} catch (err) {
  console.error(err);
  $('action').innerHTML = say('Couldn’t load', 'The word data didn’t arrive. Check your connection and reload. If you opened the file directly, start it with <code>npm start</code>.');
}
