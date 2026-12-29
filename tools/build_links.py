"""Builds public/data/links.bin: which words people connect, beyond what the vectors know.

    python3 tools/build_links.py FOLDER [OUT] [share of the hints to leave out, for testing]

FOLDER holds conceptnet-assertions-5.7.0.csv.gz (or cn.csv.gz). Three kinds of link are used:
hints people gave each other in the word-guessing game Verbosity, facts people wrote down for
Open Mind Common Sense ("you find a fish in the sea"), and the parts of compounds (ICE CREAM).

Format: for each word, in id order, varints: gap to its id, number of links, then per link the
gap to the other word's id and a weight byte (1-255 for 0-2.7). Each link is stored once.
"""
import collections, gzip, json, os, random, re, sys

D = sys.argv[1]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "data")
OUT = sys.argv[2] if len(sys.argv) > 2 else f"{ROOT}/links.bin"
LEAVE = float(sys.argv[3]) if len(sys.argv) > 3 else 0
AGAINST = {"Antonym", "DistinctFrom", "NotDesires", "NotHasProperty", "NotCapableOf", "Desires"}

meta = json.load(open(f"{ROOT}/vocab.json"))
WORDS = meta["words"].split(" ")
ID = {w: i for i, w in enumerate(WORDS)}
USED = {WORDS[i] for i in meta["clues"]} | {w if isinstance(w, str) else WORDS[w] for w in meta["board"]}


def extract():
    """The two small tables this needs from the large file: takes a few minutes, once."""
    big = next(f for f in ("cn.csv.gz", "conceptnet-assertions-5.7.0.csv.gz") if os.path.exists(f"{D}/{f}"))
    pairs = collections.Counter()
    with gzip.open(f"{D}/{big}", "rt", encoding="utf8") as f, open(f"{D}/links.tsv", "w") as out:
        for line in f:
            _, rel, a, b, info = line.rstrip("\n").split("\t")
            for x in (a, b):
                m = re.match(r"/c/en/([a-z]+_[a-z]+)(/|$)", x)
                if m:
                    pairs[m[1]] += 1
            if a.startswith("/c/en/") and b.startswith("/c/en/") and re.search(r"/d/(verbosity|conceptnet)", info):
                i = json.loads(info)
                print(rel, a.split("/")[3], b.split("/")[3], i["dataset"], i["weight"], sep="\t", file=out)
    with open(f"{D}/bigrams.txt", "w") as out:
        for w, n in pairs.items():
            print(n, w, file=out)


if not os.path.exists(f"{D}/links.tsv") or not os.path.exists(f"{D}/bigrams.txt"):
    extract()

hint, fact, part = collections.Counter(), collections.Counter(), collections.Counter()
for line in open(f"{D}/links.tsv"):
    rel, a, b, source, w = line.rstrip("\n").split("\t")
    if a in USED and b in USED and a != b and rel.split("/")[-1] not in AGAINST:
        (hint if "verbosity" in source else fact)[tuple(sorted((ID[a], ID[b])))] += float(w)
for line in open(f"{D}/bigrams.txt"):
    n, pair = line.split()
    a, b = pair.split("_")
    if a in USED and b in USED and a != b and int(n) >= 2:
        part[tuple(sorted((ID[a], ID[b])))] += int(n)

if LEAVE:
    keys = sorted(hint)
    random.Random(1).shuffle(keys)
    out = keys[:int(len(keys) * LEAVE)]
    json.dump([(WORDS[a], WORDS[b]) for a, b in out if hint[(a, b)] >= 1], open(OUT + ".left.json", "w"))
    for k in out:
        del hint[k]

link = collections.defaultdict(float)
for source in (hint, fact):
    for k, w in source.items():
        link[k] += w / (w + 1.5)
for k, n in part.items():
    link[k] += 0.7 * min(1, 0.3 + n / 20)

by = collections.defaultdict(list)
for (a, b), w in link.items():
    by[a].append((b, max(1, min(255, round(w / 2.7 * 255)))))
out = bytearray()


def varint(n):
    while n > 127:
        out.append(n & 127 | 128)
        n >>= 7
    out.append(n)


last = 0
for a in sorted(by):
    varint(a - last)
    last = a
    varint(len(by[a]))
    at = a
    for b, w in sorted(by[a]):
        varint(b - at)
        at = b
        out.append(w)
open(OUT, "wb").write(out)
print(len(link), "links between", len({x for k in link for x in k}), "words,", len(out) // 1000, "KB")
