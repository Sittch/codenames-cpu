// Can two players meet through each public relay? node tools/check-relays.js [relay url ...]
// Needs Node 22 or later, for its built-in WebSocket.
import { Room, RELAYS, newToken } from '../public/js/room.js';

if (!globalThis.WebSocket) throw new Error('This check needs Node 22 or later.');
const urls = process.argv.length > 2 ? process.argv.slice(2) : RELAYS;

async function check(url) {
  const token = newToken(), t0 = Date.now();
  const make = (id, state, onState = () => {}) => new Room({
    token, relays: [url], state, me: { id, name: id, seat: 'watch' }, valid: (b) => typeof b?.n === 'number',
    on: { state: onState, people() {}, status() {} },
  });
  let guest;
  const met = new Promise((resolve) => { guest = make('bbbbbbbb', null, (b) => { if (b.n === 2) resolve(true); }); });
  const host = make('aaaaaaaa', { rev: 1, by: 'aaaaaaaa', body: { n: 1 } });
  await Promise.all([host.start(), guest.start()]);
  const poll = setInterval(() => { if (host.synced && host.state.rev === 1) host.commit({ n: 2 }); }, 100);
  const ok = await Promise.race([met, new Promise((r) => { setTimeout(r, 15000, false); })]);
  clearInterval(poll);
  host.leave();
  guest.leave();
  console.log(`${ok ? 'works ' : 'FAILED'}  ${url}${ok ? `  (${((Date.now() - t0) / 1000).toFixed(1)}s including the 2.5s wait on joining)` : ''}`);
  return ok;
}
const results = await Promise.all(urls.map(check));
process.exit(results.some(Boolean) ? 0 : 1); // one working relay is enough to play
