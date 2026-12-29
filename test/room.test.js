import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, validBody, newToken, isToken, cleanName } from '../public/js/room.js';
import { packet, reader } from '../public/js/mqtt.js';
import { newGame, giveClue, guess, rng } from '../public/js/game.js';

/** An in-memory relay that speaks just enough MQTT, with retained messages. */
function relay() {
  const hub = { clients: new Set(), kept: new Map(), log: [], down: false };
  hub.Socket = class {
    constructor() {
      this.readyState = 0;
      this.topics = [];
      this.read = reader((head, body) => this.handle(head, body));
      setTimeout(() => {
        if (hub.down) return this.onclose?.();
        this.readyState = 1; hub.clients.add(this); this.onopen();
      }, 1);
    }
    send(d) { this.read(d); }
    // Deliver one byte at a time, to prove framing does not matter.
    give(p) { for (const b of p) setTimeout(() => this.readyState === 1 && this.onmessage({ data: new Uint8Array([b]).buffer })); }
    handle(head, body) {
      const type = head >> 4;
      if (type === 1) this.give(packet(0x20, [0, 0]));
      if (type === 8) {
        for (let i = 2; i < body.length;) { const n = (body[i] << 8) | body[i + 1]; this.topics.push(new TextDecoder().decode(body.slice(i + 2, i + 2 + n))); i += n + 3; }
        this.give(packet(0x90, [0, 1, 0, 0]));
        for (const t of this.topics) if (hub.kept.has(t)) this.give(hub.kept.get(t));
      }
      if (type === 3) {
        const t = new TextDecoder().decode(body.slice(2, 2 + ((body[0] << 8) | body[1])));
        const p = packet(0x30, body);
        hub.log.push(p);
        if (head & 1) hub.kept.set(t, p);
        for (const c of hub.clients) if (c.topics.includes(t)) c.give(p);
      }
    }
    close() { this.readyState = 3; hub.clients.delete(this); }
  };
  return hub;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what) => { for (let i = 0; i < 300; i++) { if (fn()) return; await wait(10); } assert.fail(`timed out: ${what}`); };
const ids = { a: 'aaaaaaaa', b: 'bbbbbbbb', c: 'cccccccc' };

function join(hub, token, id, state = null) {
  const seen = [];
  const room = new Room({
    token, me: { id: ids[id], name: id, seat: 'watch' }, state, relays: ['x'], Socket: hub.Socket, syncMs: 60,
    valid: (b) => typeof b?.n === 'number', on: { state: (b) => seen.push(b.n), people() {}, status() {} },
  });
  room.seen = seen;
  room.start();
  return room;
}
const start = (id) => ({ rev: 1, by: ids[id], body: { n: 1 } });

test('players find each other, and moves reach everyone', async (t) => {
  const hub = relay(), token = newToken();
  assert.ok(isToken(token));
  const a = join(hub, token, 'a', start('a'));
  await until(() => a.synced, 'a synced');
  const b = join(hub, token, 'b');
  t.after(() => { a.leave(); b.leave(); });
  await until(() => b.synced && a.people().length === 2 && b.people().length === 2, 'both present');
  assert.equal(b.state.body.n, 1);
  assert.equal(a.leads, true);
  assert.equal(b.leads, false);
  b.commit({ n: 2 });
  await until(() => a.state.body.n === 2, 'move arrives');
  assert.deepEqual(a.seen, [2]);
});

test('simultaneous moves settle on the same state', async (t) => {
  const hub = relay(), token = newToken();
  const a = join(hub, token, 'a', start('a')), b = join(hub, token, 'b');
  t.after(() => { a.leave(); b.leave(); });
  await until(() => a.synced && b.synced, 'synced');
  b.commit({ n: 20 });
  a.commit({ n: 10 });
  await until(() => a.state.body.n === b.state.body.n, 'agreement');
  await wait(100);
  assert.equal(a.state.body.n, 10);
  assert.equal(b.state.body.n, 10);
});

test('a player who was away catches up and cannot undo newer moves', async (t) => {
  const hub = relay(), token = newToken();
  const a = join(hub, token, 'a', { rev: 9, by: ids.a, body: { n: 9 } });
  await until(() => a.synced, 'synced');
  hub.kept.clear(); // the relay forgot everything
  const b = join(hub, token, 'b', { rev: 3, by: ids.b, body: { n: 3 } });
  t.after(() => { a.leave(); b.leave(); });
  await until(() => b.state.body.n === 9, 'catch up');
  assert.equal(a.state.body.n, 9);
});

test('a player can come back to the game after everyone has left', async (t) => {
  const hub = relay(), token = newToken();
  const a = join(hub, token, 'a', start('a'));
  await until(() => a.synced, 'synced');
  await a.commit({ n: 5 });
  a.leave();
  const b = join(hub, token, 'b');
  t.after(() => b.leave());
  await until(() => b.synced, 'joined');
  assert.equal(b.state.body.n, 5);
});

test('losing the relay blocks moves until it returns', async (t) => {
  const hub = relay(), token = newToken();
  const a = join(hub, token, 'a', start('a'));
  t.after(() => a.leave());
  await until(() => a.synced, 'synced');
  hub.down = true;
  for (const c of [...hub.clients]) { c.readyState = 3; c.onclose(); }
  assert.equal(a.synced, false);
  hub.down = false;
  a.wake();
  await until(() => a.synced, 'back');
});

test('leaving removes a player', async (t) => {
  const hub = relay(), token = newToken();
  const a = join(hub, token, 'a', start('a')), b = join(hub, token, 'b');
  t.after(() => a.leave());
  await until(() => a.people().length === 2, 'both');
  b.leave();
  await until(() => a.people().length === 1, 'gone');
});

test('relays see no game data, and strangers cannot join in', async (t) => {
  const hub = relay(), token = newToken();
  const a = join(hub, token, 'a', start('a'));
  await until(() => a.synced, 'synced');
  await a.commit({ n: 7, secret: 'elephant' });
  const all = hub.log.map((p) => new TextDecoder('latin1').decode(p)).join('');
  assert.ok(!all.includes('elephant') && !all.includes(token));
  const x = join(hub, newToken(), 'b', { rev: 99, by: ids.b, body: { n: 99 } });
  t.after(() => { a.leave(); x.leave(); });
  await until(() => x.synced, 'stranger ready');
  const sent = hub.log.length;
  x.topic = a.topic; // knows the topic, but not the key
  await x.sendState();
  await wait(80);
  assert.ok(hub.log.length > sent, 'the stranger did send something');
  assert.equal(a.state.body.n, 7);
});

test('only well-formed games are accepted', () => {
  const pool = Array.from({ length: 30 }, (_, i) => 'w' + String.fromCharCode(97 + i % 26) + 'abcd'[Math.floor(i / 26)]);
  const known = { ids: 1000, word: (w) => pool.includes(w), persona: (p) => p === 'cook', risk: (r) => r === 'persona' };
  const make = () => {
    const game = newGame(pool, rng(2));
    Object.assign(game, { seed: 5, cpus: { red: { spy: 'cook' }, blue: { spy: 'cook', ops: 'cook' } } });
    giveClue(game, 'hello', 2, { by: 'cpu', intended: [game.cards[0].word] });
    guess(game, game.cards.findIndex((c) => c.color === game.turn));
    const any = { spy: 'any', ops: 'any' };
    return { game, table: { preset: 'coop', seats: { red: { spy: 'cpu', ops: 'human' }, blue: { spy: 'cpu', ops: 'cpu' } }, minds: { red: any, blue: any }, risk: 'persona', pace: 1300, words: '' } };
  };
  assert.equal(validBody(JSON.parse(JSON.stringify(make())), known), true);
  const html = '<img src=x onerror=alert(1)>';
  for (const spoil of [
    (b) => { b.game.cards[0].word = html; }, (b) => { b.game.cards[0].color = html; },
    (b) => { b.game.turns[0].word = html; }, (b) => { b.game.turns[0].number = html; },
    (b) => { b.game.turns[0].team = html; }, (b) => { b.game.turns[0].guesses[0].color = html; },
    (b) => { b.game.turns[0].guesses[0].confidence = html; }, (b) => { b.game.turns[0].intended = [html]; },
    (b) => { b.game.cpus.red.spy = html; }, (b) => { delete b.game.cpus.red.spy; }, (b) => { b.game.phase = 'x'; },
    (b) => { b.game.winner = html; }, (b) => { b.table.seats.red.ops = html; }, (b) => { b.table.minds.red.spy = html; },
    (b) => { b.table.risk = html; }, (b) => { b.table.pace = 0; }, (b) => { b.game.cards.pop(); }, (b) => { delete b.table; },
  ]) {
    const b = make();
    spoil(b);
    assert.equal(validBody(b, known), false, spoil.toString());
  }
  assert.equal(validBody(null, known), false);
});

test('names cannot hide anything, and the people list cannot be flooded', () => {
  assert.equal(cleanName('  A\u202Enna\u200B\n '), 'Anna');
  assert.equal(cleanName(null), '');
  assert.equal(cleanName('x'.repeat(50)).length, 20);
  const r = new Room({ token: '0'.repeat(32), me: { id: 'ffffffff', name: 'Me', seat: '' }, valid: () => true, on: { state() {}, people() {}, status() {} } });
  for (let i = 0; i < 200; i++) r.meet({ id: i.toString(16).padStart(8, '0'), name: 'x', seat: '' });
  assert.ok(r.people().length <= 41);
});

test('an oversized packet is refused before it is stored', () => {
  assert.throws(() => reader(() => {})(new Uint8Array([0x30, 0xff, 0xff, 0xff, 0x7f, 0])), /too big/);
});
