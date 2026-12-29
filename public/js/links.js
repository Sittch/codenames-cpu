// What people connect: hints they gave each other in a word-guessing game, facts they wrote
// down, and the parts of compounds. Word vectors know that SEA is like OCEAN; this knows
// that you find FISH in it. Built by tools/build_links.py.

/** Fitted on hints left out of the data: tools/check-people.js. */
export const LINK = { direct: 0.22, shared: 1.1, most: 0.6 };

export class Links {
  /** size: how many word ids there are. */
  constructor(buffer, size) {
    const b = new Uint8Array(buffer);
    let at = 0;
    const next = () => { let n = 0, s = 1, x; do { x = b[at++]; n += (x & 127) * s; s *= 128; } while (x > 127); return n; };
    const list = Array.from({ length: size }, () => null);
    const add = (x, y, w) => (list[x] ??= []).push(y, w);
    for (let id = 0; at < b.length;) {
      id += next();
      let other = id;
      for (let n = next(); n > 0; n--) {
        other += next();
        const w = b[at++] / 255 * 2.7;
        add(id, other, w);
        add(other, id, w);
      }
    }
    this.list = list;
    this.rows = new Map();
    // Sharing a rare neighbour says more than sharing one that everything is linked to.
    const used = list.filter(Boolean).length;
    this.rare = Float32Array.from(list, (l) => (l ? Math.log(used / (l.length / 2 + 1)) ** 2 : 0));
    this.length = Float32Array.from(list, (l, i) => {
      if (!l) return 0;
      let s = this.rare[i];
      for (let k = 0; k < l.length; k += 2) s += l[k + 1] ** 2 * this.rare[l[k]];
      return Math.sqrt(s);
    });
  }

  /** How strongly each word is linked to this one, from 0 to LINK.most, by id. */
  row(id) {
    let row = this.rows.get(id);
    if (row) return row;
    row = new Float32Array(this.list.length);
    const mine = this.list[id];
    if (mine) {
      const through = (n, w) => { // words that share the neighbour n
        const v = w * this.rare[n], theirs = this.list[n];
        row[n] += v;
        for (let k = 0; k < theirs.length; k += 2) row[theirs[k]] += v * theirs[k + 1];
      };
      through(id, 1);
      for (let k = 0; k < mine.length; k += 2) through(mine[k], mine[k + 1]);
      for (let i = 0; i < row.length; i++) if (row[i]) row[i] *= LINK.shared / (this.length[id] * this.length[i]);
      for (let k = 0; k < mine.length; k += 2) row[mine[k]] += LINK.direct * Math.min(1.5, mine[k + 1]);
      for (let i = 0; i < row.length; i++) if (row[i] > LINK.most) row[i] = LINK.most;
    }
    if (this.rows.size > 400) this.rows.clear();
    this.rows.set(id, row);
    return row;
  }
}
