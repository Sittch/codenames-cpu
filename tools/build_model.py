#!/usr/bin/env python3
"""Build public/data/{vocab.json,vectors.bin} from public word embeddings.

  python3 tools/build_model.py DOWNLOAD_DIR

DOWNLOAD_DIR must hold (see README for URLs):
  nb.gz      ConceptNet Numberbatch 19.08, English
  glove.gz   GloVe wiki-gigaword 300d, gensim-data packaging
  wn.zip     WordNet 3.0, nltk_data packaging
  bad.txt    LDNOOBW English list

Each word's vector is [a*numberbatch ; b*glove] (both halves unit length, so a dot
product is a weighted sum of the two similarities), reduced with SVD, stored as int8.
"""
import gzip, json, os, re, sys, zipfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np

GLOVE_ROWS, VOCAB, CLUES, DIMS = 90_000, 36_000, 9_000, 160
NB_WEIGHT = 0.6
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
WORD = re.compile(r"^[a-z]{2,}$")
# Function words and vague words are useless as clues however they score.
VAGUE = set("""the and for with that this from have has had was were are been being will would could should
can may might must shall not but than then there here when where what which who whom whose why how all any
each every some such only own same too very just also ever never often once again more most much many few
less least other another both either neither one two three four five six seven eight nine ten into onto over
under above below after before between during about against because while until through out off down up
get got give go goes make do does did done be is am it its he she they we you me him her them us his our
thing something anything nothing someone anyone everyone everything way lot kind sort bit let put set
take see say said come use used even still well like etc per via yes no ok""".split())
# Senses LDNOOBW misses or that make for an unpleasant party game.
AVOID = set("""rape rapist nazi nazism negro genocide suicide molest incest lynch holocaust slave slavery
pedophile murder hooker whore prostitute prostitution penis vagina semen sperm erotic porn pornography sex
sexual sexy intercourse nude naked cripple retard retarded midget gypsy oriental savage terrorist terrorism
abortion torture massacre feces urine rectum breast buttocks genital masturbation orgasm condom""".split())


def load_glove(d):
    words, rows = [], []
    with gzip.open(f"{d}/glove.gz", "rt", encoding="utf8") as f:
        next(f)
        for i, line in enumerate(f):
            if i >= GLOVE_ROWS:
                break
            w, rest = line.split(" ", 1)
            if WORD.match(w):
                words.append(w)
                rows.append(np.array(rest.split(), dtype=np.float32))
    return words, np.stack(rows)


def load_nb(d):
    words, rows = [], []
    with gzip.open(f"{d}/nb.gz", "rt", encoding="utf8") as f:
        next(f)
        for line in f:
            w, rest = line.split(" ", 1)
            if WORD.match(w):
                words.append(w)
                rows.append(np.array(rest.split(), dtype=np.float32))
    return words, np.stack(rows)


def cached(name, fn, d):
    path = f"{d}/{name}.npz"
    if not os.path.exists(path):
        w, m = fn(d)
        np.savez(path, w=np.array(w), m=m)
    z = np.load(path)
    return [str(x) for x in z["w"]], z["m"]


def wordnet_lemmas(d):
    """Lower-case base forms, plus places ('egypt') that are common enough to be fair clues."""
    z = zipfile.ZipFile(f"{d}/wn.zip")
    lemmas, places = set(), set()
    for pos in ("noun", "verb", "adj"):
        for line in z.read(f"wordnet/data.{pos}").decode("utf8").splitlines():
            if line.startswith(" "):
                continue
            p = line.split(" ")
            for k in range(int(p[3], 16)):
                w = re.sub(r"\(.*\)$", "", p[4 + 2 * k])
                if w.isalpha() and w.islower():
                    lemmas.add(w)
                elif pos == "noun" and p[1] == "15" and w.isalpha() and w.istitle():
                    places.add(w.lower())
    return lemmas, places


def unit(m):
    return m / np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)


def clean(m):
    """Remove the mean and the top two components, which encode frequency, not meaning."""
    m = unit(m)
    m = m - m.mean(0)
    _, v = np.linalg.eigh(m.T @ m)
    top = v[:, -2:]
    return unit(m - (m @ top) @ top.T)


def save(folder, vocab, clue_ids, board, m):
    os.makedirs(folder, exist_ok=True)
    q = np.clip(np.round(unit(m) * 400), -127, 127).astype(np.int8)
    q.tofile(f"{folder}/vectors.bin")
    with open(f"{folder}/vocab.json", "w") as f:
        json.dump({"dims": q.shape[1], "words": " ".join(vocab), "clues": clue_ids,
                   "board": board}, f, separators=(",", ":"))
    kept = np.sum(unit(q.astype(np.float32)) * unit(m), axis=1).mean()
    print(folder, q.shape, f"quantisation cosine {kept:.4f}")


def main(d):
    with ProcessPoolExecutor(2) as ex:
        a, b = ex.submit(cached, "glove", load_glove, d), ex.submit(cached, "nb", load_nb, d)
        (gw, gm), (nw, nm) = a.result(), b.result()
    board = open(f"{ROOT}/tools/board-words.txt").read().split()
    assert len(set(board)) == len(board), "duplicate board words"
    ni = {w: i for i, w in enumerate(nw)}
    gi = {w: i for i, w in enumerate(gw)}
    missing = [w for w in board if w not in ni or w not in gi]
    assert not missing, f"no vector for {missing}"
    bad = {w.strip() for w in open(f"{d}/bad.txt")} | AVOID
    vocab = [w for w in gw if w in ni][:VOCAB]
    have = set(vocab)
    vocab += [w for w in board if w not in have]

    lemmas, places = wordnet_lemmas(d)
    clue_ids = []
    for i, w in enumerate(vocab):
        if len(clue_ids) >= CLUES:
            break
        ok = w in lemmas or (w in places and i < 8000)
        if ok and len(w) >= 3 and w not in bad and w not in VAGUE:
            clue_ids.append(i)

    n = clean(nm[[ni[w] for w in vocab]])
    g = clean(gm[[gi[w] for w in vocab]])
    x = np.hstack([n * NB_WEIGHT ** 0.5, g * (1 - NB_WEIGHT) ** 0.5])
    _, v = np.linalg.eigh(x.T @ x)
    save(f"{ROOT}/public/data", vocab, clue_ids, board, x @ v[:, ::-1][:, :DIMS])
    # Single-source models: stand-ins for a guesser who does not think like the CPU.
    for name, m in (("glove", g), ("nb", n)):
        save(f"{d}/{name}", vocab, clue_ids, board, m)


main(sys.argv[1])
