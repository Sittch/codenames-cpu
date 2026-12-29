// A small MQTT 3.1.1 client over WebSocket: connect, subscribe, publish at QoS 0.
// Just enough for room.js, so the page needs no library.

const text = new TextEncoder();
const bytes = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const str = (s) => { const b = text.encode(s); return bytes([b.length >> 8, b.length & 255], b); };

export function packet(head, ...body) {
  const b = bytes(...body);
  const size = [];
  let n = b.length;
  do { size.push((n % 128) | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n);
  return bytes([head], size, b);
}

/** Split a stream of chunks into packets, however the relay happened to frame them. */
export function reader(onPacket) {
  let buf = new Uint8Array(0);
  return (chunk) => {
    buf = bytes(buf, new Uint8Array(chunk));
    for (;;) {
      let n = 0, i = 1;
      for (; ; i++) {
        if (i >= buf.length) return;
        if (i > 4) throw new Error('Bad packet length');
        n += (buf[i] & 127) * 128 ** (i - 1);
        if (!(buf[i] & 128)) break;
      }
      if (n > BIGGEST) throw new Error('Packet too big');
      const end = i + 1 + n;
      if (buf.length < end) return;
      const body = buf.slice(i + 1, end), head = buf[0];
      buf = buf.slice(end);
      onPacket(head, body);
    }
  };
}

const KEEPALIVE = 40; // seconds
const BIGGEST = 1 << 20; // no real message comes near this; a relay may not fill our memory

export class Mqtt {
  /** on: { ready(), message(topic, payload), down() }. Reconnects until close(). */
  constructor(url, topics, on, Socket = WebSocket) {
    Object.assign(this, { url, topics, on, Socket, ready: false, closed: false, tries: 0 });
    this.open();
  }

  open() {
    clearTimeout(this.retry);
    let ws;
    try { ws = new this.Socket(this.url, 'mqtt'); } catch { return this.again(); }
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    const read = reader((head, body) => { if (ws === this.ws) this.handle(head, body); });
    this.giveUp = setTimeout(() => this.drop(ws), 12000);
    ws.onopen = () => {
      const id = 'cn' + Math.random().toString(36).slice(2, 14);
      this.raw(packet(0x10, str('MQTT'), [4, 2, 0, KEEPALIVE], str(id)));
    };
    ws.onmessage = (e) => { try { read(e.data); } catch { this.drop(ws); } };
    ws.onclose = ws.onerror = () => this.drop(ws);
  }

  handle(head, body) {
    this.heard = Date.now();
    const type = head >> 4;
    if (type === 2) { // CONNACK
      if (body[1] !== 0) return this.drop(this.ws);
      this.raw(packet(0x82, [0, 1], ...this.topics.map((t) => bytes(str(t), [0]))));
    } else if (type === 9) { // SUBACK
      if (body.slice(2).includes(0x80)) return this.drop(this.ws);
      clearTimeout(this.giveUp);
      this.ready = true;
      this.tries = 0;
      this.ping = setInterval(() => {
        if (Date.now() - this.heard > KEEPALIVE * 1500) return this.drop(this.ws);
        this.raw(packet(0xc0));
      }, KEEPALIVE * 500);
      this.on.ready();
    } else if (type === 3) { // PUBLISH
      const n = (body[0] << 8) | body[1];
      const skip = (head >> 1) & 3 ? 2 : 0;
      this.on.message(new TextDecoder().decode(body.subarray(2, 2 + n)), body.slice(2 + n + skip));
    }
  }

  raw(data) { if (this.ws?.readyState === 1) this.ws.send(data); }

  publish(topic, payload, retain = false) {
    if (this.ready) this.raw(packet(retain ? 0x31 : 0x30, str(topic), payload));
  }

  drop(ws) {
    if (ws !== this.ws) return;
    this.ws = null;
    clearTimeout(this.giveUp);
    clearInterval(this.ping);
    const was = this.ready;
    this.ready = false;
    try { ws.close(); } catch { /* already gone */ }
    if (was) this.on.down();
    this.again();
  }

  again() {
    if (this.closed) return;
    this.retry = setTimeout(() => this.open(), Math.min(30000, 1000 * 2 ** this.tries++) * (0.7 + Math.random() * 0.6));
  }

  /** Try now rather than waiting out the delay, for example when the page is shown again. */
  wake() { if (!this.ws && !this.closed) this.open(); }

  close() {
    this.closed = true;
    clearTimeout(this.retry);
    this.raw(packet(0xe0));
    if (this.ws) this.drop(this.ws);
  }
}
