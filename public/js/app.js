import { newGame, shuffle, giveClue, guess, pass, canPass, currentTurn, remaining, publicView, other } from './game.js';
import { loadModel, loadPack, Blend, clueProblem, clashIn, findEnglish, ONE_WORD } from './model.js';
import { find, meanings } from './finder.js';
import { rankClues, sortClues, chooseClue, chooseGuess, CLUE_SORTS, STYLES } from './cpu.js';
import { Mind, PERSONAS, TOPICS } from './personas.js';
import { icon, badge } from './emblems.js';
import { Room, RELAYS, newToken, isToken, validBody } from './room.js';
import { t as tr, MENUS, menu, menuFor, browserMenu, setMenu, collect } from './i18n.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const Team = { get red() { return tr('Red'); }, get blue() { return tr('Blue'); } };
const KIND = {
  get red() { return tr('Red agent'); }, get blue() { return tr('Blue agent'); },
  get neutral() { return tr('Bystander'); }, get assassin() { return tr('Assassin'); },
};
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

let english = null; // the word model everything else is built on
let model = null; // the word model of the languages in play
let room = null; // the online game this device is in, if any
let game = null;
// minds: a persona id per CPU seat, or 'any' to draw one each game. risk: 'persona' or a STYLES key.
let config = {
  preset: 'guess', seats: PRESETS[0].seats, risk: 'persona', pace: 1300, words: '', lang: 'eng', /* codes joined by + */ hints: false, hintSort: 'best', gloss: false,
  minds: { red: { spy: 'any', ops: 'any' }, blue: { spy: 'any', ops: 'any' } },
};
let minds = null; // this game's CPU players, by team and role
const HINTS_SHOWN = 6;
const HINT_POOL = 60;
let home = config; // the settings a new player starts with, in their own language
let nextLang = 'eng'; // the languages chosen for the next game, joined by +
let index = null; // every language: [code, English name, own name, words, 1 if in linguists' spelling]
let switching = false; // while another language loads, nobody can move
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
    solo.config = { ...solo.config, hints: config.hints, hintSort: config.hintSort, gloss: config.gloss };
    try {
      localStorage.setItem(ROOM_SAVE, JSON.stringify({ token: room.token, seat: room.me.seat, state: room.state }));
      if (solo.config.seats) localStorage.setItem(SAVE, JSON.stringify(solo));
    } catch { /* private mode */ }
    return;
  }
  try { localStorage.setItem(SAVE, JSON.stringify({ config, game })); } catch { /* private mode: play on without saving */ }
}
async function restore() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE));
    config = s?.config?.seats?.red ? { ...home, lang: 'eng', ...s.config, ...(s.config.lang === undefined && !s.game ? { lang: home.lang } : {}) }
      : { ...home, hints: config.hints, hintSort: config.hintSort, gloss: config.gloss };
    try { speak(await modelFor(config.lang)); } catch { config.lang = 'eng'; config.words = ''; speak(english); }
    if (model.lang === config.lang && s?.game?.cards?.length === 25 && s.game.cards.every((c) => model.index.has(c.word))) game = s.game;
  } catch { /* nothing usable saved */ }
}

// ---------- languages ----------
const packs = new Map(); // language files, by code
let blends = []; // the last few word models made from them
const codes = (lang) => lang.split('+');
/** The word model for one or more languages, if their files are here. */
function modelOf(lang) {
  if (lang === 'eng') return english;
  let m = blends.find((b) => b.lang === lang);
  if (!m && codes(lang).every((c) => c === 'eng' || packs.has(c))) {
    m = new Blend(english, codes(lang), Object.fromEntries(packs), TOPICS);
    blends = [m, ...blends].slice(0, 2);
  }
  return m ?? null;
}
const loading = new Map();
function fetchPack(code) {
  if (code === 'eng' || packs.has(code)) return null;
  if (!loading.has(code)) loading.set(code, loadPack(code).then((p) => { packs.set(code, p); }).finally(() => loading.delete(code)));
  return loading.get(code);
}
/** The same, fetching what is missing. */
async function modelFor(lang) {
  const list = codes(lang);
  for (let i = 0; i < list.length; i += 20) await Promise.all(list.slice(i, i + 20).map(fetchPack));
  return modelOf(lang);
}
const locale = (lang) => { try { return Intl.getCanonicalLocales(lang)[0]; } catch { return lang.split('-')[0]; } };
/** The language to show a word in. Words spelled alike in several count as the first; unknown ones as anyone's guess. */
const langOf = (w) => model.langsOf(model.resolve(w) ?? w)[0] ?? model.langs[0];
/** Phonetic spellings and Georgian have no capitals to speak of. */
const plainCase = (lang) => lang === 'kat' || Boolean(packs.get(lang)?.ling ?? langRow(lang)?.[4]);
const up = (w) => (plainCase(langOf(w)) ? w : w.toLocaleUpperCase(locale(langOf(w))));
function speak(next) {
  model = next;
  document.body.classList.toggle('foreign', model.lang !== 'eng');
  document.body.classList.toggle('mixed', model.langs.length > 1);
  $('gloss').hidden = model.lang === 'eng';
  // The names on the cards come from the list of languages.
  if (model.langs.length > 1 && !index) loadIndex().then(() => { if (game && !switching && model === next) { buildBoard(); render(); } }, () => {});
}
/** Marks text as being in its language, for fonts, capitals and screen readers. */
const word = (w) => { const l = langOf(w); return `<span lang="${locale(l)}" dir="auto"${plainCase(l) ? ' class="as-is"' : ''}>${esc(w)}</span>`; };
/** The languages a word is from, for games that mix them. */
const origin = (w) => (model.langs.length > 1 ? model.langsOf(model.resolve(w) ?? w) : []);
const shortName = (code) => locale(code).replace('-Hans', '-S').replace('-Hant', '-T').toUpperCase();
const longName = (code) => nameIn(code, langRow(code)?.[1] ?? shortName(code));
/** What a word means in English, if the player wants to see that. */
const glossOf = (w) => { const k = config.gloss && model.lang !== 'eng' && model.resolve(w); return k ? model.gloss(k) : ''; };
const originTag = (w, say) => {
  const parts = say ? [longName(say.lang), say.near ? `≈ ${idsText(say.ids)}` : say.lang === 'eng' ? '' : idsText(say.ids)].filter(Boolean) : [origin(w).map(longName).join(', '), glossOf(w)].filter(Boolean);
  return parts.length ? `<span class="origin">${esc(parts.join(' · '))}</span>` : '';
};
const idsText = (ids) => ids.slice(0, 3).map((id) => english.words[id]).join(', ');

// ---------- clues in any language ----------
let anyWords = null; // English again, but able to take in words from other languages
/**
 * Teach the model the clues people gave in languages that are not in play. Every device does
 * this from the turn list. True if the CPU players now need waking with a different model.
 */
function hear(trying) {
  const said = [...game.turns, trying].filter((t) => t?.say);
  const swap = model === english && said.length > 0;
  if (swap) model = anyWords ??= new Blend(english, ['eng'], {}, TOPICS);
  model.unlearn?.();
  for (const t of said) model.learn(t.word, t.say.lang, t.say.ids, t.say.near);
  if (said.length && !index) loadIndex().then(() => { if (game) render(); }, () => {});
  return swap;
}

/**
 * What a typed clue could mean, likeliest first: [{ ids, langs, own }]. `own` marks a word of
 * a language in play. Those come first, then everyday English, then every other language.
 */
async function readingsOf(w) {
  const english1 = findEnglish(english, w), own = model.solid ? model.solid(w) : english1?.everyday;
  const eng = english1 && { ids: english1.ids, langs: ['eng'] };
  if (own) {
    const k = model.resolve(w), mine = { ids: model.senses ? model.senses(k).flatMap((s) => s.ids) : english1.ids, langs: model.langsOf(k), own: true };
    return english1?.everyday && !mine.langs.includes('eng') && !mine.ids.includes(eng.ids[0]) ? [mine, eng] : [mine];
  }
  if (!ONE_WORD.test(w)) return [];
  const [finds] = await Promise.all([find(w), loadIndex()]);
  // Languages with a written tradition before those known from linguists' word lists, then by size.
  // English names and slang go first, as they are known the world over; other loose matches last.
  const weight = ({ lang, near, loose }) => { const l = langRow(lang); return (loose ? -2e4 : 0) + (near ? (lang === 'eng' ? 1e6 : (l?.[3] ?? 0) - 1e5) : (l?.[4] ? 0 : 1e5) + (l?.[2] ? 1e4 : 0) + (l?.[3] ?? 0)); };
  const list = meanings(finds.sort((a, b) => weight(b) - weight(a)), model.langs);
  if (eng) {
    // A name like AGUA is in the English list too, but a large language that has the word is likelier.
    const same = list.find((g) => g.ids.includes(eng.ids[0]));
    if (same) { list.splice(list.indexOf(same), 1); eng.langs.push(...same.langs); }
    const big = english1.everyday ? -1 : list.findLastIndex((g) => g.langs.some((l) => langRow(l)?.[3] >= 2000));
    list.splice(big + 1, 0, eng);
  }
  return list.slice(0, 9);
}

const reading = { word: '', list: null, pick: 0, wait: null, timer: 0 };
const typedClue = () => ui.draft.trim().toLowerCase().normalize('NFC');
/** Look up the clue being typed, once per word. */
function readClue() {
  const w = typedClue();
  if (reading.word === w && reading.wait && reading.model === model) return reading.wait;
  Object.assign(reading, { word: w, list: null, pick: 0, model });
  const mine = reading.wait = readingsOf(w).then((list) => {
    if (reading.wait === mine) { reading.list = list; showReading(); }
    return list;
  });
  mine.catch(() => { if (reading.wait === mine) reading.wait = null; }); // try again next time
  return mine;
}
function clueTyped() {
  clearTimeout(reading.timer);
  if (reading.word !== typedClue()) {
    reading.list = null;
    showReading();
    ui.error = $('clue-error').textContent = ''; // it was about the last word
  }
  if (typedClue().length > 1) reading.timer = setTimeout(() => readClue().catch(() => {}), 250);
}
/** Under the clue box: how a word from another language will be understood, with a choice if it has several meanings. */
function showReading() {
  const box = $('reading');
  if (!box) return;
  const list = reading.word === typedClue() ? reading.list ?? [] : [];
  const label = (g) => (g.langs[0] === 'eng' && !g.near ? longName('eng') : `${g.langs.slice(0, 2).map(longName).join(', ')}${g.langs.length > 2 ? ` +${g.langs.length - 2}` : ''} · ${g.near ? '≈ ' : ''}${idsText(g.ids)}`);
  box.hidden = !list.length || (list.length === 1 && list[0].own);
  box.innerHTML = box.hidden ? '' : list.length === 1 ? `<span>${esc(label(list[0]))}</span>`
    : `<label for="reading-pick">${tr('Meaning')}</label><select id="reading-pick">${list.map((g, i) => `<option value="${i}" ${i === reading.pick ? 'selected' : ''}>${esc(label(g))}</option>`).join('')}</select>`;
  if ($('reading-pick')) $('reading-pick').onchange = (e) => { reading.pick = Number(e.target.value); };
}

/** Roughly how wide a word is, in Latin letters, so that it can be made to fit its card. */
const widthOf = (w) => [...w].reduce((n, c) => n + (/\p{M}/u.test(c) ? 0 : /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(c) ? 2.3
  : /[a-z' -]/i.test(c) ? 1 : /[\p{Script=Latin}\p{Script=Hebrew}\p{Script=Thai}]/u.test(c) ? 1.25 : /\p{Script=Arabic}/u.test(c) ? 1.8 : 1.6), 0);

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

function wakeMinds(trying) {
  // Also covers games saved before personas existed.
  game.cpus ??= castPersonas();
  game.seed ??= Math.floor(Math.random() * 2 ** 31);
  hear(trying);
  minds = { red: {}, blue: {} };
  ['red', 'blue'].forEach((t, i) => ['spy', 'ops'].forEach((r, j) => {
    if (game.cpus[t][r]) minds[t][r] = new Mind(model, game.cpus[t][r], game.seed + i * 2 + j);
  }));
}

const nameOf = (team, role) => tr(minds[team][role].persona.name);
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
const mine = (team, role) => seat(team)[role] !== 'cpu' && !switching && (!room || (room.synced && room.me.seat === `${team}-${role}`));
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
  if (!game || switching || !cpuActs()) return;
  if (room ? !room.synced : document.querySelector('dialog[open]')) return;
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
    return advance(`${Team[team]}: ${c.word}, ${c.number}`);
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
  advance(`${Team[team]}: ${game.cards[index].word}. ${KIND[color]}.${game.winner ? ` ${wins(game.winner)}.` : ''}`);
}

const wins = (team) => (team === 'red' ? tr('Red wins') : tr('Blue wins'));

function doPass() {
  const team = game.turn;
  pass(game);
  advance(`${Team[team]}: ${tr('Stopped there')}`);
}

async function humanClue(typed, number) {
  ui.draft = typed;
  ui.number = number;
  const from = game, turns = game.turns.length;
  let g = null, lost = false;
  try { g = (await readClue())[reading.pick]; } catch (err) { console.error(err); lost = true; }
  if (game !== from || game.turns.length !== turns || game.phase !== 'clue' || !mine(game.turn, 'spy')) return; // something came in meanwhile
  const visible = game.cards.filter((c) => !c.revealed).map((c) => c.word);
  const w = typed.trim().toLowerCase().normalize('NFC');
  const same = (x) => model.resolve(x) ?? x; // CORAZON is CORAZÓN
  const said = game.turns.some((t) => t.word === w || (model.lang !== 'eng' && same(t.word) === same(w)));
  // A word from a language that is not in play: learn it first, so that the rules apply to it as well.
  const say = g && !g.own ? { lang: g.langs[0], ids: g.ids.slice(0, 12), ...(g.near && { near: true }) } : undefined;
  if (say && hear({ word: w, say })) wakeMinds({ word: w, say });
  const problem = clueProblem(w, visible, model)
    ?? (said ? { text: '{clue} has already been used as a clue this game.', clue: w } : null)
    ?? (seat(game.turn).ops === 'cpu' && !model.resolve(w)
      ? lost ? { text: 'The word data didn’t arrive. Check your connection and reload.' }
        : { text: 'The word {clue} isn’t in any of the languages here. Check the spelling, or try another word.', clue: w } : null);
  ui.error = problem ? tr(problem.text, { clue: up(problem.clue ?? ''), word: up(problem.word ?? '') }) : '';
  if (ui.error) { hear(); renderAction(); $('clue-word').focus(); return; }
  giveClue(game, w, Number(number), { by: 'human', ...(say && { say }) });
  Object.assign(ui, { draft: '', number: '2', last: null });
  advance(`${Team[game.turn]}: ${w}, ${number}`);
}

// ---------- drawing ----------
function render() {
  // Redrawing replaces the box someone may be typing in, when the connection drops, say.
  const at = document.activeElement, id = at?.closest('#action, #hints') ? at.id : '', range = id === 'clue-word' ? [at.selectionStart, at.selectionEnd] : null;
  $('gloss').setAttribute('aria-pressed', String(config.gloss));
  renderScore();
  renderAction();
  if (id && $(id) && document.activeElement !== $(id)) {
    $(id).focus({ preventScroll: true });
    if (range) $(id).setSelectionRange(...range);
  }
  renderBoard();
  renderLog();
}

/** How a player in the room is shown. */
const called = (p) => (p.me ? tr('You') : p.away ? tr('{name} (away)', { name: esc(p.name) }) : esc(p.name));

function seatHtml(team, role) {
  const who = seat(team)[role];
  const cpu = minds[team][role]?.persona;
  const here = room && who !== 'cpu' ? sitting(team, role) : [];
  const people = room ? here.map((p) => called(p)).join(', ') || tr('Open seat')
    : solo() ? tr('You') : role === 'spy' ? tr('Person') : tr('People');
  const name = who === 'cpu' ? tr(cpu.name) : who === 'mixed' ? `${people} + ${tr(cpu.name)}` : people;
  const busy = game.turn === team && game.phase === (role === 'spy' ? 'clue' : 'guess');
  return `<li class="${busy ? 'busy' : ''}"${cpu ? ` title="${esc(tr(cpu.blurb))}"` : ''}>${badge(cpu ? game.cpus[team][role] : 'person', team)}<span><small>${role === 'spy' ? tr('Clues') : tr('Guesses')}</small>${name}${cpu ? ` <span class="sr">(${tr('CPU')})</span>` : ''}</span></li>`;
}

function renderScore() {
  $('score').innerHTML = ['red', 'blue'].map((t) => {
    const left = remaining(game, t), all = game.start === t ? 9 : 8;
    const state = game.phase === 'over' ? (game.winner === t ? tr('Winner') : '') : game.turn === t ? tr('Playing') : '';
    return `<div class="${t} ${state ? 'now' : ''}"><b class="left">${left} <span class="sr">${tr('words left')}</span></b>
      <div class="team"><p><strong>${Team[t]}</strong>${state ? `<em>${state}</em>` : ''}</p>
      <span class="pips" aria-hidden="true">${Array.from({ length: all }, (_, i) => `<i class="${i < all - left ? 'on' : ''}"></i>`).join('')}</span></div>
      <ul>${seatHtml(t, 'spy')}${seatHtml(t, 'ops')}</ul></div>`;
  }).join('');
}

const say = (title, note) => `<div class="say"><p class="clue">${title}</p><p class="note">${note}</p></div>`;

function renderAction() {
  const box = $('action');
  box.className = game.phase === 'over' ? `won ${game.winner}` : '';
  const clueForm = game.phase === 'clue' && mine(game.turn, 'spy') && !needsHandoff();
  renderNet();
  if (game.phase === 'over') {
    const why = game.reason === 'assassin' ? tr('The other team uncovered the assassin.') : tr('All their words are found.');
    const aims = game.turns.some((t) => t.intended) ? ` ${tr('The turn list now shows what each CPU clue was aiming at.')}` : '';
    box.innerHTML = `${say(wins(game.winner), `${why} ${tr('Clues given: {n}.', { n: game.turns.length })}${aims}`)}<div class="acts"><button id="again" class="go">${tr('Deal again')}</button></div>`;
    $('again').disabled = room && !room.synced;
    $('again').onclick = () => deal();
  } else if (needsHandoff()) {
    box.innerHTML = `${say(seatName(`${game.turn}-spy`), tr('Take the device. Guessers, look away: the next screen shows the key.'))}<div class="acts"><button id="show-key" class="go">${tr('Show me the key')}</button></div>`;
    $('show-key').onclick = () => { ui.keyShown = true; render(); $('clue-word').focus(); };
  } else if (clueForm) {
    renderClueForm(box);
  } else if (game.phase === 'clue') {
    const note = seat(game.turn).spy === 'cpu' ? tr('{name} is thinking of a clue.', { name: nameOf(game.turn, 'spy') }) : waitingOn(game.turn, 'spy');
    box.innerHTML = say(`<span class="dots" role="img" aria-label="${tr('Thinking')}"><i></i><i></i><i></i></span>`, note);
  } else {
    renderGuessing(box);
  }
  $('hints').hidden = !(clueForm && config.hints);
  if ($('hints').hidden) $('hints').innerHTML = ''; // they reveal the key
  else renderHints();
}

/** What the other devices show while a person takes their turn online. */
function waitingOn(team, role) {
  if (!room.synced) return tr('Your turn waits until you’re connected again.');
  const name = sitting(team, role).filter((p) => !p.away).map((p) => esc(p.name)).join(', ');
  if (!name) return tr('Waiting for someone to take this seat: {seat}.', { seat: seatName(`${team}-${role}`) });
  return role === 'spy' ? tr('{name} is thinking of a clue.', { name }) : tr('{name} is guessing.', { name });
}

function renderClueForm(box) {
  const nums = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
  const ops = minds[game.turn].ops;
  box.innerHTML = `<form id="clue-form"><div class="word"><label for="clue-word">${tr('Your one-word clue')}</label>
      <input id="clue-word" ${model.langs.length > 1 ? '' : `lang="${locale(model.lang)}"`} dir="auto" autocomplete="off" autocapitalize="none" spellcheck="true" maxlength="30" aria-describedby="clue-error reading" value="${esc(ui.draft)}"></div>
    <div class="count"><label for="clue-number">${tr('Cards')}</label><select id="clue-number">${nums.map((n) => `<option value="${n}" ${n === ui.number ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <button type="submit" class="go">${tr('Give clue')}</button><button type="button" id="suggest" aria-expanded="${config.hints}" aria-controls="hints">${config.hints ? tr('Hide suggestions') : tr('Suggest clues')}</button>
    <div id="reading" role="status" hidden></div>
    <p class="error" id="clue-error" role="alert">${esc(ui.error)}</p>
    ${ops ? `<p class="note who">${badge(game.cpus[game.turn].ops, game.turn)}<span>${tr('{name} is guessing.', { name: `<b>${tr(ops.persona.name)}</b>` })} ${tr(ops.persona.blurb)}</span></p>` : ''}</form>`;
  $('clue-form').onsubmit = (e) => { e.preventDefault(); humanClue($('clue-word').value, $('clue-number').value); };
  $('clue-word').oninput = (e) => { ui.draft = e.target.value; markHint(); clueTyped(); };
  showReading();
  $('clue-number').onchange = (e) => { ui.number = e.target.value; markHint(); };
  $('suggest').onclick = () => { config.hints = !config.hints; save(); renderAction(); $('suggest').focus(); };
}

function renderGuessing(box) {
  const turn = currentTurn(game);
  const people = guessing();
  const spy = minds[game.turn].spy, ops = minds[game.turn].ops;
  const n = game.guessesLeft;
  const left = n > 10 ? tr('Guess as often as you like.') : n === 1 && turn.guesses.length ? tr('One bonus guess left.') : tr('Guesses left: {n}.', { n });
  const name = ops ? tr(ops.persona.name) : '';
  let note = people ? left : seat(game.turn).ops === 'cpu' ? tr('{name} is guessing.', { name }) : waitingOn(game.turn, 'ops');
  if (ui.advice && people) {
    note += ` ${!model.resolve(turn.word) ? tr('{name} doesn’t know this word.', { name })
      : ui.advice.pass ? tr('{name} would stop here.', { name }) : tr('The CPU’s picks are marked on the board.')}`;
  }
  if (people && spy) note += ` <span class="from">${tr('Clue from {name}.', { name: `<b>${tr(spy.persona.name)}</b>` })} ${tr(spy.persona.blurb)}</span>`;
  const top = ui.advice && !ui.advice.pass && model.resolve(turn.word) ? ui.advice.picks[0] : null;
  box.innerHTML = say(`${word(turn.word)} <span class="num">${turn.number}</span>${originTag(turn.word, turn.say)}`, note) + (people ? `<div class="acts">
    <button id="guess" class="go" ${ui.picked === null ? 'disabled' : ''}>${ui.picked === null ? tr('Pick a card') : tr('Guess {word}', { word: word(game.cards[ui.picked].word) })}</button>
    ${top ? `<button id="trust">${tr('Take the CPU’s pick')}</button>` : ''}
    <button id="stop" ${canPass(game) ? '' : `disabled title="${tr('Make at least one guess first')}"`}>${tr('End turn')}</button></div>` : '');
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
  box.innerHTML = `<div class="bar"><h2>${tr('Suggestions')}</h2><div class="sort" role="group" aria-label="${tr('Sort suggestions')}">${Object.entries(SORTS).map(([id, name]) => `<button type="button" id="sort-${id}" aria-pressed="${id === config.hintSort}">${tr(name)}</button>`).join('')}</div></div>
    <div class="list">${shown.map((h, i) => {
    const pct = Math.round(h.risk * 100);
    return `<button type="button" class="hint" id="hint-${i}" data-word="${esc(h.word)}" data-number="${h.number}">
      <span class="line"><b>${word(h.word)}</b><span class="num">${h.number}</span></span>${originTag(h.word)}
      <span>${h.intended.map(word).join(', ')}</span>
      <span class="risk ${level(h.risk)}"><i><i style="width:${Math.max(3, pct)}%"></i></i>${tr('Risk: {n}%', { n: pct < 1 ? '<1'.replace('<', '&lt;') : pct })}</span>
      ${h.danger && pct >= 1 ? `<span class="odds">${tr('Could be read as {word} ({kind})', { word: word(h.danger.word), kind: KIND[h.danger.color] })}</span>` : ''}</button>`;
  }).join('')}
    ${shown.length < ui.hints.length ? `<button type="button" id="more-hints">${tr('Show more')}</button>` : ''}</div>`;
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
      clueTyped();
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

/** Agents, by colour. tools/art/agents.py draws them. */
const AGENTS = { red: ['red-fedora', 'red-cloche'], blue: ['blue-bob', 'blue-bowler'], neutral: ['by-bellhop', 'by-bun', 'by-cap'], assassin: ['assassin'] };
const agentFile = (name) => `art/${name}.svg`;
/** The same card shows the same agent on every device, and the agents of a colour take turns. */
function agentOf(i) {
  const { color } = game.cards[i], cast = AGENTS[color];
  return agentFile(cast[game.cards.slice(0, i).filter((c) => c.color === color).length % cast.length]);
}
let agentsReady = null;

function buildBoard() {
  agentsReady ??= Object.values(AGENTS).flat().map((name) => Object.assign(new Image(), { src: agentFile(name) })); // so they appear at once
  $('board').replaceChildren(...game.cards.map((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.setProperty('--n', Math.max(4, widthOf(c.word)));
    b.innerHTML = '<svg class="mark" aria-hidden="true"><use/></svg><span class="w"></span><img class="art" alt="" width="480" height="400" draggable="false"><span class="tip"></span>'
      + (model.langs.length > 1 ? '<span class="tag" aria-hidden="true"><span class="roomy"></span><span class="compact"></span></span>' : '');
    const w = b.querySelector('.w');
    w.textContent = c.word;
    w.lang = locale(langOf(c.word));
    w.classList.toggle('as-is', plainCase(langOf(c.word)));
    const from = origin(c.word);
    if (from.length) {
      b.querySelector('.tag .roomy').textContent = from.length > 2 ? from.map(shortName).join(' ') : from.map(longName).join(', ');
      b.querySelector('.tag .compact').textContent = from.length > 2 ? `${shortName(from[0])}+${from.length - 1}` : from.map(shortName).join(' ');
    }
    w.dir = 'auto';
    const gloss = glossOf(c.word);
    if (gloss) b.insertAdjacentHTML('beforeend', `<span class="gloss" lang="en" dir="ltr">${esc(gloss)}</span>`);
    b.onclick = () => tapCard(i);
    return b;
  }));
}

$('gloss').onclick = () => {
  config.gloss = !config.gloss;
  save();
  if (game && !switching) { buildBoard(); render(); }
};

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
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }[e.key] * (document.dir === 'rtl' && /Left|Right/.test(e.key) ? -1 : 1);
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
    const art = b.querySelector('.art');
    if (c.revealed && !art.src) art.src = agentOf(i);
    b.querySelector('.tip').textContent = ui.picked === i ? tr('Tap again') : votes.has(i) ? `${votes.get(i)}%` : '';
    b.setAttribute('aria-label', [c.word, ...origin(c.word).map(longName), glossOf(c.word), c.revealed || key ? KIND[c.color] : '',
      ui.picked === i ? tr('Tap again') : '', votes.has(i) ? `${tr('CPU')} ${votes.get(i)}%` : ''].filter(Boolean).join(', '));
  });
}

function renderLog() {
  $('log').innerHTML = game.turns.map((t, k) => {
    const live = game.phase === 'guess' && k === game.turns.length - 1;
    const guesses = t.guesses.map((g) => `<li class="${g.color}"><svg aria-hidden="true"><use href="#mark-${g.color}"/></svg>${word(game.cards[g.index].word)}${g.confidence ? ` <small>${Math.round(g.confidence * 100)}%</small>` : ''}<span class="sr">, ${KIND[g.color]}</span></li>`).join('');
    const aim = game.phase === 'over' && t.intended ? `<p>${tr('Aimed at: {words}', { words: t.intended.map(word).join(', ') })}</p>` : '';
    const by = t.by === 'cpu' && game.cpus[t.team].spy;
    return `<li class="turn ${t.team}"><div class="head">${by ? `<span title="${nameOf(t.team, 'spy')}">${icon(by)}</span>` : icon('person')}<b>${word(t.word)}</b><span class="num">${t.number}</span></div>
      ${guesses ? `<ul>${guesses}</ul>` : ''}${!guesses && live ? `<p>${tr('Guessing now')}</p>` : ''}${t.passed ? `<p>${tr('Stopped there')}</p>` : ''}${aim}</li>`;
  }).reverse().join('') || `<li class="none">${tr('Every clue and guess will be listed here.')}</li>`;
}

// ---------- new game ----------
function freshGame() {
  const own = parseWords(config.words);
  clearTimeout(timer);
  game = newGame(own.length ? own : model.board, Math.random, clashIn(model));
  Object.assign(ui, { draft: '', number: '2', last: null, keyShown: false });
  wakeMinds();
  buildBoard();
}

function deal() {
  freshGame();
  if (room) takeSeat(); // the new game may not have this player's old seat
  advance(`${tr('New game')}. ${Team[game.turn]}: ${tr('Playing')}`);
}

const parseWords = (text, lang = config.lang) => [...new Set(text.toLowerCase().normalize('NFC').split(codes(lang).includes('vie') ? /\s*[\n,;，、]\s*/ : /[\s,;，、،]+/).map((w) => w.trim()).filter(Boolean))];

const choices = (list, name, chosen) => list.map((p) => `<label><input type="radio" name="${name}" id="${name}-${p.id}" value="${p.id}" ${p.id === chosen ? 'checked' : ''}>${icon(p.icon ?? p.id)}<b>${p.raw ? p.name : tr(p.name)}</b><span>${p.raw ? p.text : tr(p.text)}</span></label>`).join('');

function openSetup(lang) {
  nextLang = lang ?? config.lang;
  showLang();
  const list = room ? FORMATS : PRESETS;
  $('presets').innerHTML = choices(list, 'preset', list.some((p) => p.id === config.preset) ? config.preset : 'custom');
  for (const [t, r] of SEATS) $(`${t}-${r}-mind`).value = config.minds[t][r];
  fillSeats(config.seats);
  $('risk').value = config.risk;
  $('pace').value = String(config.pace);
  $('words').value = nextLang === config.lang ? config.words : '';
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
  $('deal').textContent = online ? tr('Continue') : tr('Deal the cards');
}

/** Only seats with a CPU in them offer a persona. */
function showMinds() {
  for (const [t, r] of SEATS) {
    const human = $(`${t}-${r}`).value === 'human';
    const id = $(`${t}-${r}-mind`).value;
    $(`${t}-${r}-mind`).hidden = human;
    $(`${t}-${r}-about`).innerHTML = human ? '' : `${badge(id, t)}<span>${tr(PERSONAS[id]?.blurb ?? 'A different persona each game.')}</span>`;
  }
}

/** Menus that list the personas, in the order of the alphabet in use. */
function fillPersonas() {
  const list = Object.keys(PERSONAS).map((id) => [id, tr(PERSONAS[id].name), tr(PERSONAS[id].blurb)]).sort((a, b) => a[1].localeCompare(b[1], menu));
  for (const [t, r] of SEATS) {
    const box = $(`${t}-${r}-mind`), was = box.value || 'any';
    box.innerHTML = `<option value="any">${tr('Surprise me')}</option>` + list.map(([id, name]) => `<option value="${id}">${name}</option>`).join('');
    box.value = was;
  }
  $('cast').innerHTML = list.map(([id, name, blurb]) => `<li>${badge(id)}<span><b>${name}</b>${blurb}</span></li>`).join('');
}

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
  const speech = modelOf(nextLang);
  if (!speech) return;
  const words = parseWords($('words').value, nextLang);
  const unknown = words.filter((w) => !speech.index.has(w));
  let error = '';
  if (unknown.length) error = tr('The CPU doesn’t know: {words}. Remove or replace.', { words: unknown.slice(0, 8).join(', ') });
  const next = {
    ...config,
    preset: document.querySelector('[name=preset]:checked').value,
    seats: seats($('red-spy').value, $('red-ops').value, $('blue-spy').value, $('blue-ops').value),
    risk: $('risk').value,
    minds: { red: { spy: $('red-spy-mind').value, ops: $('red-ops-mind').value }, blue: { spy: $('blue-spy-mind').value, ops: $('blue-ops-mind').value } },
    pace: Number($('pace').value), words: words.join(', '), lang: nextLang,
  };
  if (!error && words.length) {
    try { newGame(words, Math.random, clashIn(speech)); } catch { error = tr('Your list needs at least 25 words, not counting ones that contain each other, like snow and snowman.'); }
  }
  if (error) { $('custom').open = true; $('setup-error').textContent = error; $('words').focus(); return; }
  if (room && !room.synced) { $('setup-error').textContent = tr('You’re offline right now. Try again once you’re reconnected.'); return; }
  config = next;
  speak(speech);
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
for (const d of [$('setup'), $('guide'), $('online'), $('langs')]) {
  // A click on the dimmed page closes the dialog, unless there is no game to go back to.
  d.addEventListener('pointerdown', (e) => {
    const r = d.getBoundingClientRect();
    const outside = e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
    if (outside && (game || d.id === 'guide' || d.id === 'langs')) d.close();
  });
}

// ---------- choosing a language ----------
const MENU_SAVE = 'codenames-cpu:menus';
const LISTED = 60;
const plain = (x) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** A language's name in the menu language, where the browser knows it. */
function nameIn(code, fallback) {
  if (menu === 'en' || /-(?!Han)/.test(code)) return fallback;
  try { return new Intl.DisplayNames([menu], { type: 'language', fallback: 'none' }).of(locale(code)) ?? fallback; } catch { return fallback; }
}
const langRow = (code) => (code === 'eng' ? ['eng', 'English', '', 9000, 0] : index?.find((l) => l[0] === code));
/** What a language calls itself, if known. */
const ownName = (code) => Object.values(MENUS).find((m) => m[1] === code)?.[0] ?? (langRow(code) ? langRow(code)[2] || langRow(code)[1] : null);
function showLang() {
  const list = codes(nextLang), names = list.slice(0, 3).map((c) => ownName(c) ?? c);
  for (const b of document.querySelectorAll('.lang-name')) b.textContent = names.join(', ') + (list.length > 3 ? ` +${list.length - 3}` : '');
  if (!index && list.some((c) => !ownName(c))) loadIndex().then(showLang, () => {});
}
async function loadIndex() {
  if (index) return;
  const r = await fetch('data/lang/index.json');
  if (!r.ok) throw new Error(`Could not load the languages (${r.status})`);
  const list = await r.json();
  index = [['eng', 'English', '', 9000, 0], ...list].map((l) => [...l, plain(`${l[1]} ${l[2]} ${l[0]}`)]);
}

let langsBefore = null; // the choice when the dialog opened outside another one
async function openLangs() {
  langsBefore = null;
  if (!$('setup').open && !$('online').open) langsBefore = nextLang = config.lang;
  $('chosen').innerHTML = '';
  $('langs-error').textContent = '';
  $('lang-find').value = '';
  $('menus').value = read(MENU_SAVE) ?? 'auto';
  $('langs').showModal();
  try { await loadIndex(); listLangs(); } catch (err) {
    console.error(err);
    $('langs-error').textContent = tr('The word data didn’t arrive. Check your connection and reload.');
  }
}

function listLangs() {
  const q = plain($('lang-find').value.trim());
  let rows = index;
  if (q) {
    const named = (l) => (menu === 'en' || l[3] < 150 ? '' : plain(nameIn(l[0], '')));
    rows = index.map((l) => [l, `${l[5]} ${named(l)}`]).filter(([, x]) => x.includes(q))
      .sort(([, a], [, b]) => Number(` ${b}`.includes(` ${q}`)) - Number(` ${a}`.includes(` ${q}`))).map(([l]) => l);
  } else {
    // Languages with translated menus first, and this browser's before those.
    const mine = (navigator.languages ?? []).map((x) => MENUS[menuFor(x)]?.[1]);
    const rank = (l) => (codes(nextLang).includes(l[0]) ? 0 : mine.includes(l[0]) ? 1 : menuFor(l[0]) ? 2 : 3);
    rows = [...index].sort((a, b) => rank(a) - rank(b));
  }
  const shown = rows.slice(0, LISTED);
  $('lang-list').innerHTML = shown.map((l) => {
    const name = esc(nameIn(l[0], l[1])), own = l[2] && l[2] !== name ? `<span lang="${locale(l[0])}" dir="auto">${esc(l[2])}</span>` : '';
    return `<li><button type="button" data-lang="${l[0]}" aria-pressed="${codes(nextLang).includes(l[0])}"><b>${name}</b>${own}<small>${tr('{n} words', { n: l[3].toLocaleString(menu) })}${l[4] ? ` · ${tr('phonetic spelling')}` : ''}</small></button></li>`;
  }).join('');
  showChosen();
  $('lang-count').textContent = shown.length ? tr('Languages: {n}', { n: rows.length.toLocaleString(menu) }) + (rows.length > LISTED ? `. ${tr('Search to find more.')}` : '')
    : tr('No language found. Try its English name or its three-letter code.');
}
/** The languages picked so far, and which rows of the list they are. */
function showChosen() {
  const list = codes(nextLang);
  $('chosen').innerHTML = list.map((c) => `<li><button type="button" data-lang="${c}" ${list.length > 1 ? '' : 'disabled'} aria-label="${esc(tr('Remove {name}', { name: longName(c) }))}">${esc(longName(c))}${list.length > 1 ? '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>' : ''}</button></li>`).join('');
  for (const b of $('lang-list').querySelectorAll('button')) b.setAttribute('aria-pressed', String(list.includes(b.dataset.lang)));
}
/** Menus follow the words, unless the player set them: this browser's language if it is among them. */
function autoMenu(lang) {
  const list = codes(lang).map(menuFor).filter(Boolean);
  return list.includes(browserMenu()) ? browserMenu() : list[0] ?? browserMenu();
}
$('lang-find').oninput = () => { if (index) listLangs(); };
$('lang-find').onkeydown = (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  if (!$('lang-find').value.trim()) return;
  $('lang-list').querySelector('button')?.click();
  $('lang-find').select();
};
/** Add a language to the mix, or take it out. One always stays. */
async function toggleLang(code, b) {
  $('langs-error').textContent = '';
  if (!codes(nextLang).includes(code)) {
    b.setAttribute('aria-busy', 'true');
    try { await fetchPack(code); } catch (err) {
      console.error(err);
      $('langs-error').textContent = tr('The word data didn’t arrive. Check your connection and reload.');
      return;
    } finally { b.removeAttribute('aria-busy'); }
    if (!$('langs').open || codes(nextLang).includes(code)) return;
    nextLang += `+${code}`;
  } else {
    if (codes(nextLang).length === 1) return;
    nextLang = codes(nextLang).filter((c) => c !== code).join('+');
  }
  $('words').value = nextLang === config.lang ? config.words : ''; // a word list belongs to its languages
  if (read(MENU_SAVE) === null) await changeMenu(autoMenu(nextLang));
  showChosen();
  showLang();
}
$('lang-list').onclick = (e) => { const b = e.target.closest('button'); if (b) toggleLang(b.dataset.lang, b); };
$('chosen').onclick = async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const at = [...$('chosen').querySelectorAll('button')].indexOf(b);
  await toggleLang(b.dataset.lang, b);
  const rest = $('chosen').querySelectorAll('button:enabled');
  (rest[Math.min(at, rest.length - 1)] ?? $('lang-find')).focus();
};
$('menus').innerHTML = `<option value="auto"></option>${Object.entries(MENUS).map(([id, [name]]) => `<option value="${id}">${name}</option>`).join('')}`;
$('menus').onchange = async (e) => {
  const code = e.target.value;
  try {
    if (code === 'auto') localStorage.removeItem(MENU_SAVE); else localStorage.setItem(MENU_SAVE, JSON.stringify(code));
  } catch { /* private mode */ }
  await changeMenu(code === 'auto' ? autoMenu(nextLang) : code);
  listLangs();
};

/** Switch the interface and redraw whatever is showing. */
async function changeMenu(code) {
  if (code === menu) return;
  try { await setMenu(code); } catch (err) { console.error(err); return; }
  relabel();
  if (game && !switching) render();
  if ($('setup').open) {
    const at = document.querySelector('[name=preset]:checked')?.value;
    $('presets').innerHTML = choices(room ? FORMATS : PRESETS, 'preset', at);
    showSetupStep();
    showMinds();
  }
  if ($('online').open) {
    if (!room) $('formats').innerHTML = choices(FORMATS.slice(0, -1), 'format', document.querySelector('[name=format]:checked')?.value ?? 'coop');
    renderOnline();
  }
}
function relabel() {
  fillPersonas();
  $('menus').options[0].textContent = tr('Same as the words, if available');
  $('langs-close').textContent = tr('Done');
  renderNet();
}
for (const b of document.querySelectorAll('.lang-open')) b.onclick = () => { if (english) openLangs(); };
$('langs-close').onclick = () => $('langs').close();
$('langs').addEventListener('close', () => {
  // Changed from the table itself: go on to deal a game with it.
  if (langsBefore !== null && langsBefore !== nextLang && english) {
    const lang = nextLang;
    openSetup(lang);
  } else schedule();
});

// ---------- online ----------
const SEAT_INFO = {
  'red-spy': ['Red spymaster', 'person'], 'red-ops': ['Red guesser', 'guess'],
  'blue-spy': ['Blue spymaster', 'person'], 'blue-ops': ['Blue guesser', 'guess'],
};
const seatName = (id) => tr(SEAT_INFO[id][0]);
const known = {
  // A language not loaded yet is checked again once it is.
  word: (w, lang) => { const m = lang === 'eng' ? english : blends.find((b) => b.lang === lang); return m ? m.index.has(w) : typeof w === 'string' && w.length <= 30 && ONE_WORD.test(w); },
  get ids() { return english.words.length; },
  persona: (id) => Object.hasOwn(PERSONAS, id), risk: (r) => r === 'persona' || Object.hasOwn(STYLES, r) };
const tableOf = () => ({ preset: config.preset, seats: config.seats, minds: config.minds, risk: config.risk, pace: config.pace, words: config.words, lang: config.lang });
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
  const name = $('player-name').value.trim() || savedName() || tr('Player');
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
async function receive(body) {
  const lang = body.table.lang ?? 'eng', from = room;
  if (lang !== model.lang) {
    // Hold everything until the words are here, or this device might act on the old game.
    clearTimeout(timer);
    switching = body;
    let next = null;
    try { next = await modelFor(lang); } catch (err) { console.error(err); }
    if (room !== from || switching !== body) return; // left, or something newer came
    if (!next || !body.game.cards.every((c) => next.index.has(c.word))) {
      switching = false;
      $('live').textContent = '';
      $('action').innerHTML = say(tr('Couldn’t load'), tr('The word data didn’t arrive. Check your connection and reload.'));
      return;
    }
    speak(next);
  }
  switching = false;
  const before = game;
  game = body.game;
  Object.assign(config, { lang }, body.table);
  const fresh = !minds || !before || before.seed !== game.seed || before.cards.some((c, i) => c.word !== game.cards[i].word)
    || JSON.stringify(before.cpus) !== JSON.stringify(game.cpus);
  if (fresh) {
    Object.assign(ui, { draft: '', number: '2' });
    wakeMinds();
    buildBoard();
  }
  else if (hear()) wakeMinds();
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
    $('live').textContent = game.phase === 'over' ? wins(game.winner)
      : g ? `${Team[last.team]}: ${game.cards[g.index].word}. ${KIND[g.color]}.` : `${Team[last.team]}: ${last.word}, ${last.number}`;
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
  $('live').textContent = room.me.seat in SEAT_INFO ? `${tr('Your seat')}: ${seatName(room.me.seat)}` : tr('Every seat is taken, so you are watching.');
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
  button.innerHTML = room ? tr('{n} online', { n: here }) : `<span class="roomy">${tr('Play online')}</span><span class="compact">${tr('Online')}</span>`;
  document.title = `${room && game && document.hidden && myMove() ? `${tr('Your turn')}: ` : ''}Codenames: World Expo`;
  let text = '', invite = false;
  if (room && !room.synced) {
    text = Date.now() - room.since < 8000 ? tr('Connecting…')
      : room.connected && !game ? tr('Waiting for the other player. The game loads as soon as one of them has it open.')
        : tr('Still trying to connect. Check your internet; some work and school networks block online play.');
  } else if (room && game && game.phase !== 'over') {
    const empty = openSeats(config).filter((s) => !room.people().some((p) => p.seat === s));
    if (empty.length) {
      text = tr('Open seats: {seats}. Send a friend the link.', { seats: empty.map(seatName).join(', ') });
      invite = true;
    }
  }
  strip.hidden = !text;
  const html = `<span>${text}</span>${invite ? `<button type="button" id="net-copy">${tr('Copy link')}</button>` : ''}`;
  if (strip.dataset.html !== html) { strip.dataset.html = html; strip.innerHTML = html; }
  if ($('net-copy')) $('net-copy').onclick = () => copyLink($('net-copy'));
}
const myMove = () => (game.phase === 'clue' ? mine(game.turn, 'spy') : guessing());

async function copyLink(button) {
  try {
    await navigator.clipboard.writeText(inviteLink());
    const was = button.textContent;
    if (was === tr('Copied')) return;
    button.textContent = $('live').textContent = tr('Copied');
    setTimeout(() => { button.textContent = was; }, 1600);
  } catch {
    if (!$('online').open) openOnline();
    $('invite-link').select();
    $('online-error').textContent = tr('Copy the selected link by hand.');
  }
}

function openOnline() {
  if (!$('setup').open) nextLang = config.lang;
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
  $('online-title').textContent = tr({ room: 'Online game', invited: 'You’re invited', new: 'Play online' }[mode]);
  $('online-intro').innerHTML = inClaude ? `Online play can’t run inside Claude. It works on <a href="${SITE}">the public site</a>.`
    : tr({ room: '', invited: 'A friend wants to play Codenames with you.', new: 'Create a game, then send a friend the link. They can join from any device.' }[mode]);
  $('online-intro').hidden = mode === 'room';
  $('invite').hidden = mode !== 'room';
  $('formats').hidden = mode !== 'new' || inClaude;
  $('name-field').hidden = inClaude;
  $('leave-room').hidden = mode !== 'room';
  $('online-go').hidden = inClaude;
  $('online-go').textContent = tr({ room: 'Play', invited: 'Join game', new: 'Create game' }[mode]);
  $('online-lang').hidden = mode !== 'new' || inClaude;
  showLang();
  $('online-close').hidden = mode === 'invited' && !game;
  $('seat-field').hidden = mode !== 'room' || !game;
  if (mode !== 'room') return;
  $('invite-link').value = inviteLink();
  $('invite-share').hidden = !navigator.share;
  if (!game) return;
  const people = room.people();
  const names = (id) => people.filter((p) => p.seat === id).map(called).join(', ');
  const list = openSeats(config).map((id) => ({ id, raw: true, name: seatName(id), icon: SEAT_INFO[id][1], text: names(id) || tr('Open seat') }));
  list.push({ id: 'watch', raw: true, name: tr('Just watch'), text: names('watch') || tr('See the board, but not the key') });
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
$('invite-share').onclick = () => navigator.share({ title: 'Codenames: World Expo', text: tr('Play Codenames with me'), url: inviteLink() }).catch(() => {});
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
  const name = e.target.value.trim() || tr('Player');
  try { localStorage.setItem('codenames-cpu:name', JSON.stringify(name)); } catch { /* fine */ }
  room.update({ name });
};
$('online-form').onsubmit = async (e) => {
  e.preventDefault();
  if (room) return $('online').close();
  if (inClaude) return;
  if (!globalThis.crypto?.subtle) { $('online-error').textContent = tr('Online play needs a secure (https) page.'); return; }
  if (invited) {
    const token = invited;
    game = minds = null;
    $('board').innerHTML = BLANK;
    $('score').innerHTML = $('log').innerHTML = $('hints').innerHTML = '';
    $('hints').hidden = true;
    $('action').className = '';
    $('action').innerHTML = say(tr('Joining'), tr('Looking for your friend’s game.'));
    const joined = enterRoom(token, null);
    $('online').close();
    renderNet();
    return joined;
  }
  const format = FORMATS.find((f) => f.id === document.querySelector('[name=format]:checked').value);
  const speech = modelOf(nextLang);
  if (!speech) return;
  save(); // keep the solo game for later
  config = { ...config, preset: format.id, seats: format.seats, words: nextLang === config.lang ? config.words : '', lang: nextLang };
  speak(speech);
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
  switching = false;
  game = minds = null;
  try { localStorage.removeItem(ROOM_SAVE); } catch { /* fine */ }
  history.replaceState(null, '', location.pathname + location.search);
  Object.assign(ui, { draft: '', number: '2', last: null, keyShown: false });
  renderNet();
}
$('leave-room').onclick = async () => {
  leaveRoom();
  await startSolo();
  $('online').close();
};

window.addEventListener('hashchange', async () => {
  const token = roomInHash();
  if (!model || !token || token === room?.token) return;
  if (room) leaveRoom();
  history.replaceState(null, '', `#room-${token}`);
  invited = token;
  if (!game) await restore();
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
async function startSolo() {
  await restore();
  if (game) {
    wakeMinds(); buildBoard(); advance();
  } else {
    $('board').innerHTML = BLANK;
    $('score').innerHTML = $('log').innerHTML = '';
    $('action').className = '';
    $('action').innerHTML = say(tr('Ready to play'), tr('Choose New game to deal the first board.'));
    if (!$('online').open) openSetup();
  }
}

$('board').innerHTML = BLANK;
collect(document.body);
try {
  const saved = read(SAVE)?.config, preferred = read(MENU_SAVE);
  const first = preferred in MENUS ? preferred : (saved && autoMenu(saved.lang ?? 'eng')) || browserMenu();
  await setMenu(first).catch(console.error);
  relabel();
  english = model = await loadModel((p) => { $('bar').value = p; });
  if (!saved?.lang && !read(SAVE)?.game) { // a first visit: start in the visitor's language
    const lang = MENUS[first][1];
    try { speak(await modelFor(lang)); config.lang = lang; } catch (err) { console.error(err); }
  }
  home = structuredClone(config);
  const token = roomInHash(), last = read(ROOM_SAVE);
  if (token && last?.token === token && last.seat && (!last.state || validBody(last.state.body, known))) {
    await restore(); // for this player's own preferences
    game = null;
    enterRoom(token, last.seat, last.state);
  } else if (token) {
    await restore();
    if (game) { wakeMinds(); buildBoard(); render(); } else $('action').innerHTML = say(tr('You’re invited'), tr('Join the game to see the board.'));
    invited = token;
    openOnline();
  } else await startSolo();
} catch (err) {
  console.error(err);
  $('action').innerHTML = say(tr('Couldn’t load'), `${tr('The word data didn’t arrive. Check your connection and reload.')}`);
}
