// A shared game. Every device holds the full state and applies its own moves, then sends the
// whole state to the others through public MQTT relays, encrypted with a key from the invite
// link. There is no server of ours, and no device whose absence stops the game.
//
// Each state has a revision. The higher one wins; if two people move at the same instant,
// the lower player id wins and the other device adopts that state.
import { Mqtt } from './mqtt.js';
import { ONE_WORD } from './model.js';

export const RELAYS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

const HEARTBEAT = 20000, AWAY = 65000, GONE = 300000;
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const newToken = (bytes = 16) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
/** A name as shown to others: one line, no invisible characters that could disguise it. */
export const cleanName = (s) => String(s ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim().slice(0, 20);
export const isToken = (t) => /^[0-9a-f]{32}$/.test(t);
const MOST_PEOPLE = 40; // so nobody with the link can flood the list
const wins = (a, b) => !b || a.rev > b.rev || (a.rev === b.rev && a.by < b.by);

export class Room {
  /**
   * me: { id, name, seat }. state: what this device last knew, or null when joining.
   * valid(body): whether a received { game, table } is well formed.
   * on: { state(body), people(), status() }.
   */
  constructor({ token, me, state = null, valid, on, relays = RELAYS, Socket, syncMs = 2500 }) {
    Object.assign(this, { token, me, state, valid, on, relayUrls: relays, Socket, syncMs, synced: false, closed: false });
    this.peers = new Map();
    this.links = [];
    this.queue = Promise.resolve();
  }

  async start() {
    const enc = new TextEncoder();
    const digest = (label) => crypto.subtle.digest('SHA-256', enc.encode(`codenames-cpu/${label}/${this.token}`));
    this.topic = `codenames-cpu/${hex(await digest('topic')).slice(0, 32)}`;
    this.key = await crypto.subtle.importKey('raw', await digest('key'), 'AES-GCM', false, ['encrypt', 'decrypt']);
    this.goodbye = await this.seal('p', { id: this.me.id, bye: true });
    if (this.closed) return;
    this.links = this.relayUrls.map((url) => new Mqtt(url, [`${this.topic}/s`, `${this.topic}/p`], {
      ready: () => this.linkReady(),
      message: (topic, payload) => this.receive(topic.slice(-1), payload),
      down: () => { if (!this.connected) this.setSynced(false); },
    }, this.Socket));
    this.beat = setInterval(() => { this.hello(); this.on.people(); }, HEARTBEAT);
  }

  get connected() { return this.links.some((l) => l.ready); }

  linkReady() {
    this.hello();
    if (this.synced) return this.sendState(); // bring a late relay up to date
    // Give a newer state time to arrive before this device may move or overwrite it.
    clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => {
      if (!this.connected || !this.state) return;
      this.setSynced(true);
      this.sendState();
    }, this.syncMs);
    this.on.status();
  }

  setSynced(v) {
    if (this.synced === v) return;
    this.synced = v;
    this.on.status();
  }

  // ---------- sealed messages ----------
  async seal(kind, body) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new TextEncoder().encode(JSON.stringify(body));
    const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(kind) }, this.key, data);
    const out = new Uint8Array(12 + box.byteLength);
    out.set(iv);
    out.set(new Uint8Array(box), 12);
    return out;
  }

  async unseal(kind, payload) {
    const data = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: payload.subarray(0, 12), additionalData: new TextEncoder().encode(kind) }, this.key, payload.subarray(12));
    return JSON.parse(new TextDecoder().decode(data));
  }

  /** Seal and send in order, so an older state never overtakes a newer one. */
  send(kind, body, retain) {
    if (!this.key || this.closed) return this.queue; // start() says hello once it is ready
    this.queue = this.queue.then(async () => {
      const box = await this.seal(kind, body());
      if (!this.closed) for (const l of this.links) l.publish(`${this.topic}/${kind}`, box, retain);
    }).catch(console.error);
    return this.queue;
  }

  hello() { return this.send('p', () => ({ ...this.me, rev: this.state?.rev ?? 0 })); }

  sendState() { return this.state ? this.send('s', () => this.state, true) : this.queue; }

  /** Several reasons to resend can arrive at once: answer them with one message. */
  resend() {
    this.resendTimer ??= setTimeout(() => { this.resendTimer = null; if (this.synced) this.sendState(); }, 150);
  }

  async receive(kind, payload) {
    let m;
    try { m = await this.unseal(kind, payload); } catch { return; } // empty, or not from this room
    if (this.closed || !m || typeof m !== 'object') return;
    if (kind === 'p') this.meet(m); else this.adopt(m);
  }

  meet(m) {
    if (typeof m.id !== 'string' || !/^[0-9a-f]{8,32}$/.test(m.id) || m.id === this.me.id) return;
    if (m.bye) {
      if (this.peers.delete(m.id)) this.on.people();
      return;
    }
    const known = this.peers.get(m.id);
    if (!known && this.peers.size >= MOST_PEOPLE) return;
    const p = { id: m.id, name: cleanName(m.name) || 'Player', seat: String(m.seat ?? ''), seen: Date.now() };
    this.peers.set(m.id, p);
    if (!known) this.hello();
    if (!known || known.name !== p.name || known.seat !== p.seat || Date.now() - known.seen > AWAY) this.on.people();
    if (this.state && !(m.rev >= this.state.rev)) this.resend();
  }

  adopt(s) {
    if (!Number.isSafeInteger(s.rev) || s.rev < 1 || typeof s.by !== 'string' || !this.valid(s.body)) return;
    if (!wins(s, this.state)) {
      if (s.rev < this.state.rev) this.resend();
      return;
    }
    const same = this.state && JSON.stringify(this.state.body) === JSON.stringify(s.body);
    this.state = s;
    if (!same) this.on.state(structuredClone(s.body));
    this.setSynced(true);
  }

  // ---------- what the app calls ----------
  /** Record this device's move and tell the others. */
  commit(body) {
    this.state = { rev: (this.state?.rev ?? 0) + 1, by: this.me.id, body: structuredClone(body) };
    return this.sendState();
  }

  update(me) {
    Object.assign(this.me, me);
    this.on.people();
    return this.hello();
  }

  /** Everyone here, this device first. Players not heard from lately are marked away. */
  people() {
    const now = Date.now();
    for (const [id, p] of this.peers) if (now - p.seen > GONE) this.peers.delete(id);
    return [{ ...this.me, me: true, away: false }, ...[...this.peers.values()].map((p) => ({ ...p, away: now - p.seen > AWAY }))];
  }

  /** One device plays the CPU moves first; the others step in only if it does not. */
  get leads() { return this.people().every((p) => p.away || p.id >= this.me.id); }

  wake() {
    for (const l of this.links) l.wake();
    if (this.connected) this.hello();
  }

  /** Say goodbye without waiting: used as the page closes. */
  bye() { for (const l of this.links) l.publish(`${this.topic}/p`, this.goodbye); }

  leave() {
    this.closed = true;
    clearInterval(this.beat);
    clearTimeout(this.syncTimer);
    clearTimeout(this.resendTimer);
    if (this.goodbye) this.bye();
    for (const l of this.links) l.close();
  }
}

// ---------- checking what arrives ----------
const TEAMS = ['red', 'blue'], ROLES = ['spy', 'ops'], COLORS = ['red', 'blue', 'neutral', 'assassin'];
/** Language codes joined by +, as in eng+spa. */
export const LANGS = /^[a-z]{3}(-[A-Z][a-z]{3,11})?(\+[a-z]{3}(-[A-Z][a-z]{3,11})?){0,3999}$/;
const whole = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

/**
 * Is this a well-formed { game, table }? Peers can send anything, and parts of it are drawn
 * on the page, so every field the app uses is checked. known: { word, persona, risk } tests,
 * and `ids`, how many English words there are.
 */
export function validBody(body, known) {
  try {
    const { game: g, table: t } = body;
    const seats = TEAMS.every((a) => ['human', 'cpu'].includes(t.seats[a].spy) && ['human', 'mixed', 'cpu'].includes(t.seats[a].ops)
      && ROLES.every((r) => t.minds[a][r] === 'any' || known.persona(t.minds[a][r]))
      && ROLES.every((r) => (g.cpus[a][r] === undefined ? t.seats[a][r] === 'human' : known.persona(g.cpus[a][r]))));
    const words = new Set(g.cards.map((c) => c.word));
    return seats && known.risk(t.risk) && whole(t.pace, 100, 10000) && typeof t.preset === 'string' && /^[a-z]{1,12}$/.test(t.preset)
      && (t.lang === undefined || (LANGS.test(t.lang) && new Set(t.lang.split('+')).size === t.lang.split('+').length)) && typeof t.words === 'string' && t.words.length < 20000
      && g.cards.length === 25 && words.size === 25
      && g.cards.every((c) => known.word(c.word, t.lang ?? 'eng') && COLORS.includes(c.color) && typeof c.revealed === 'boolean')
      && TEAMS.includes(g.start) && TEAMS.includes(g.turn) && ['clue', 'guess', 'over'].includes(g.phase)
      && whole(g.guessesLeft, 0, 25) && whole(g.seed, 0, 2 ** 31)
      && (g.phase === 'over' ? TEAMS.includes(g.winner) && ['assassin', 'words'].includes(g.reason) : g.winner === null)
      && Array.isArray(g.turns) && g.turns.length <= 60 && (g.phase === 'clue' || g.turns.length > 0)
      && g.turns.every((x) => TEAMS.includes(x.team) && x.word.length <= 30 && ONE_WORD.test(x.word) && (t.lang?.split('+').includes('vie') || x.say?.lang === 'vie' || !x.word.includes(' ')) && whole(x.number, 0, 9)
        && typeof x.passed === 'boolean' && [undefined, 'cpu', 'human'].includes(x.by)
        && (x.say === undefined || (LANGS.test(x.say.lang) && !x.say.lang.includes('+') && [undefined, true].includes(x.say.near) && x.say.ids.length > 0 && x.say.ids.length <= 12 && x.say.ids.every((id) => whole(id, 0, known.ids - 1))))
        && (x.intended === undefined || x.intended.every((w) => words.has(w)))
        && x.guesses.every((y) => whole(y.index, 0, 24) && y.color === g.cards[y.index].color
          && (y.confidence === undefined || (y.confidence >= 0 && y.confidence <= 1))));
  } catch {
    return false;
  }
}
