#!/usr/bin/env python3
"""Build public/data/lang/: a word pack for every language with enough open data to play in.

  python3 tools/build_languages.py DOWNLOAD_DIR

Run tools/build_model.py first. README lists what DOWNLOAD_DIR must hold.

A pack has no vectors of its own. It links each word to the English words it translates, and
the page builds its vector from theirs, so a pack is small and every persona works in it.

Pack: { words: "w1,w2,...", means: "a.b c ..." (base-36 ids of English words, per word),
        board: [ids of words that make good board cards] }, words running from common to rare.
"""
import csv, glob, json, os, pickle, re, shutil, sys, unicodedata, zipfile
from collections import Counter, defaultdict

D = sys.argv[1]
sys.path.insert(0, f"{D}/py")  # wordfreq, python-iso639, opencc
import iso639, numpy as np, wordfreq
from opencc import OpenCC

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = f"{ROOT}/public/data/lang"
MAX_WORDS, SENSES = 5000, 4
MIN_WORDS, MIN_BOARD = 60, 36
csv.field_size_limit(10**9)

from build_words import AVOID, VAGUE

meta = json.load(open(f"{ROOT}/public/data/vocab.json"))
EN = {w: i for i, w in enumerate(meta["words"].split(" "))}
VEC = np.fromfile(f"{ROOT}/public/data/vectors.bin", dtype=np.int8).reshape(len(EN), -1).astype(np.float32)
CLUES = {meta["words"].split(" ")[i] for i in meta["clues"]}
BOARD = open(f"{ROOT}/tools/board-words.txt").read().split()
BAD_EN = {w.strip().lower() for w in open(f"{D}/bad/en")} | AVOID | {"god", "allah", "jew", "faggot", "handicapped"}
OK_EN = (CLUES | set(BOARD)) - VAGUE - BAD_EN
FUNCTION = VAGUE | set("""this that not many several few some other here there when how who what where near far
right left correct at in with and if because name thing be is one two three four five six seven eight nine
ten hundred thousand again always never same""".split())


def nouns():
    """English words whose commonest use is a thing you can picture."""
    z = zipfile.ZipFile(f"{D}/wn.zip")
    use = defaultdict(Counter)
    for line in z.read("wordnet/index.sense").decode().splitlines():
        key, _, _, n = line.split(" ")
        w, rest = key.split("%")
        use[w][rest[0]] += int(n) + 0.1
    # lexicographer files for animals, artifacts, body, food, objects, people, plants, substances...
    solid = Counter()
    for line in z.read("wordnet/index.sense").decode().splitlines():
        key, _, rank, n = line.split(" ")
        w, rest = key.split("%")
        if rest[0] == "1" and rank == "1" and rest.split(":")[1] in {"05", "06", "08", "13", "15", "17", "18", "19", "20", "27"}:
            solid[w] += 1
    return {w for w, c in use.items() if w in solid and c["1"] >= 0.5 * sum(c.values())}


NOUNS = nouns()

# ---------- cleaning ----------
WORD = re.compile(r"^[^\W\d_]([^\W\d_]|[\u0300-\u036f]|['’ʼʻ\-])*$")


def tidy(w, spaced=False):
    """One plain word, or None. Vietnamese puts a space between the syllables of a word."""
    w = unicodedata.normalize("NFC", w).strip().strip("-‐–*?!.,;:…=~\"'“”‘’ ").lower()
    w = w.replace("’", "'").replace("‘", "'").replace("`", "'").replace("i̇", "i")
    if not w or len(w) > 22 or w.count(" ") > (1 if spaced else 0):
        return None
    ok = all(unicodedata.category(c)[0] in "LM" or c in "'-·\u200c\u200d\u0f0b " for c in w) and unicodedata.category(w[0])[0] == "L"
    return w if ok and not w.endswith(("-", "'-")) else None


def script(w):
    c = Counter()
    for ch in w:
        if unicodedata.category(ch)[0] == "L":
            n = unicodedata.name(ch, "?").split(" ")[0]
            c[{"CJK": "HAN", "HIRAGANA": "KANA", "KATAKANA": "KANA", "MODIFIER": "LATIN"}.get(n, n)] += 1
    return c.most_common(1)[0][0] if c else "?"


def linguistic(form):
    """A field linguist's transcription, reduced to one word."""
    w = re.split(r"[,;/~<>|=]", re.sub(r"[(\[{].*?[)\]}]", "", form))[0].strip()
    w = re.sub(r"[\u00b9\u00b2\u00b3\u2070-\u209f0-9ˈˌ.*+˥˦˧˨˩]", "", w)
    return None if " " in w else tidy(w)


def english(gloss):
    """'earth, land' / 'to eat' / 'fat n.' -> English words the CPU knows."""
    out = []
    for g in re.split(r"[,;/\t]| or | OR ", re.sub(r"\(.*?\)|\[.*?\]", "", gloss.lower())):
        g = re.sub(r"^(to|the|a|an|be) ", "", re.sub(r"\b(n|v|tr|intr|adj)\.$", "", g.strip()).strip())
        if g in EN and g not in out:
            out.append(g)
    return out


# ---------- reading ----------
I639 = {}
def iso3(code):
    if code not in I639:
        try:
            I639[code] = iso639.Language.match(code).part3
        except Exception:
            I639[code] = code if len(code) == 3 else None
    return I639[code]


# Codes for one variety where ConceptNet uses the code of the whole group.
GROUP = {"cmn": "zho", "arb": "ara", "pes": "fas", "swh": "swa", "ekk": "est", "lvs": "lav", "zsm": "msa", "nob": "nor",
         "als": "sqi", "npi": "nep", "ory": "ori", "khk": "mon", "azj": "aze", "uzn": "uzb", "plt": "mlg", "ydd": "yid",
         "gug": "grn", "srp": "hbs", "hrv": "hbs", "bos": "hbs", "quz": "que", "kmr": "kur", "pbt": "pus", "gaz": "orm",
         "fuc": "ful", "ayr": "aym", "ike": "iku", "tgl": "fil", "min": "min"}


def conceptnet():
    """lang -> word -> Counter of English translations, from ConceptNet's /r/Synonym edges."""
    langs = defaultdict(lambda: defaultdict(Counter))
    for line in open(f"{D}/cn_tr.tsv", encoding="utf8"):
        a, b = line.rstrip("\n").split("\t")
        a, b = a.split("/"), b.split("/")
        if b[2] == "en":
            a, b = b, a
        if b[2] in ("mul", "en"):
            continue
        langs[b[2]][b[3]][a[3]] += 1
        # The dictionary often says which sense is meant; a noun makes a better card.
        if "n" in (a + [""])[4:5] or "n" in (b + [""])[4:5]:
            langs[b[2]][b[3]]["n:" + a[3]] += 1
    return langs


def panlex():
    z = zipfile.ZipFile(f"{D}/sw.zip")
    info, words, names = {}, defaultdict(lambda: defaultdict(Counter)), {}
    for size in ("110", "207"):
        for line in z.read(f"panlex_swadesh/langs{size}.txt").decode("utf8").splitlines():
            uid, iso, kind, _, name, name_uid = (line.split("\t") + [""] * 6)[:6]
            info[uid] = iso if kind in "im" else None
            if name_uid == uid:
                names.setdefault(iso, name)
        en = [english(x) for x in z.read(f"panlex_swadesh/swadesh{size}/eng-000.txt").decode("utf8").split("\n")]
        for f in z.namelist():
            uid = os.path.basename(f)[:-4]
            if f"/swadesh{size}/" not in f or not info.get(uid) or uid.startswith(("eng", "art")):
                continue
            for k, line in enumerate(z.read(f).decode("utf8").split("\n")):
                for form in line.split("\t")[:2]:
                    w = tidy(form)
                    for e in en[k] if w and k < len(en) else ():
                        words[uid][w][e] += 1
    return info, words, names


def lexibank():
    """(iso, name, words) for every word list; one speaker community per list, one spelling."""
    out = []
    for path in sorted(glob.glob(f"{D}/src/*.forms.csv")):
        src = os.path.basename(path).split(".")[0]
        langs = {r["ID"]: r for r in csv.DictReader(open(path.replace("forms", "languages"), encoding="utf8"))}
        concept = {}
        for r in csv.DictReader(open(path.replace("forms", "parameters"), encoding="utf8")):
            concept[r["ID"]] = english(r.get("Name") or "") or english((r.get("Concepticon_Gloss") or "").replace("_", " "))
        words = defaultdict(lambda: defaultdict(Counter))
        spelled = Counter()
        for r in csv.DictReader(open(path, encoding="utf8")):
            en = concept.get(r["Parameter_ID"])
            if not en:
                continue
            native = src == "northeuralex" or (r.get("Transcriptions") or "").startswith("Standard")
            w = linguistic((r["Value"] if src == "northeuralex" else r["Form"]) or "")
            if w:
                spelled[r["Language_ID"]] += native
                for e in en:
                    words[r["Language_ID"]][w][e] += 1
        for lid, ws in words.items():
            iso = langs.get(lid, {}).get("ISO639P3code")
            if iso and len(iso) == 3:
                out.append((iso, langs[lid]["Name"], ws, spelled[lid] > len(ws) * 0.5, src))
    return out


def cached(fn):
    path = f"{D}/{fn.__name__}.pickle"  # delete to read the sources again
    if not os.path.exists(path):
        plain = lambda x: {k: plain(v) for k, v in x.items()} if isinstance(x, defaultdict) else [plain(v) for v in x] if isinstance(x, (list, tuple)) else x
        data = plain(fn())
        pickle.dump(data, open(path, "wb"))
    return pickle.load(open(path, "rb"))


# ---------- choosing ----------
RANK = {w: i for w, i in EN.items()}
LDN = {}
for f in glob.glob(f"{D}/bad/*"):
    LDN[os.path.basename(f)] = {w.strip().lower() for w in open(f, encoding="utf8", errors="ignore") if os.path.isfile(f)} if os.path.isfile(f) else set()


def alike(a, b):
    """How close two English words are in meaning, as the page's CPU sees it."""
    x, y = VEC[EN[a]], VEC[EN[b]]
    h = len(x) // 2
    return sum(k * float(x[p] @ y[p]) / float(np.linalg.norm(x[p]) * np.linalg.norm(y[p]) or 1) for k, p in ((0.6, slice(h)), (0.4, slice(h, None))))


def build(words, freq_code=None, bad_code=None):
    native = Counter(e for w, en in words.items() for e in en if w != e)
    freq = {}
    freq_code = {"no": "nb"}.get(freq_code, freq_code)
    if freq_code in wordfreq.available_languages("best"):  # it would otherwise borrow a neighbour's
        freq = wordfreq.get_frequency_dict(freq_code, wordlist="best")
    bad = LDN.get(bad_code, set())
    rows = []
    for w, en in words.items():
        if w in bad or any(t in BAD_EN for e in en for t in e.removeprefix("n:").split("_")):
            continue
        good = [e for e in en if e in OK_EN]
        if w in good and native[w]:
            # An English word listed beside the real one, unless it is a false friend: German
            # "Gift" is listed as gift, but mostly means poison.
            good = [e for e in good if e != w and en[e] >= 2 and en[e] >= en[w] and alike(e, w) < 0.35]
        if not good:
            continue
        # Of many translations keep the attested, everyday ones: the rest are often rare senses.
        good.sort(key=lambda e: (-en[e], RANK[e]))
        f = freq.get(w, 0)
        if " " in w and freq:  # Vietnamese frequencies are for single syllables
            f = min(freq.get(x, 0) for x in w.split(" ")) / 10
        if len(freq) > 5000 and f < 3e-7:
            continue
        rows.append((w, good[:SENSES], f, min(RANK[e] for e in good)))
    rows.sort(key=(lambda r: -r[2]) if len(freq) > 5000 else (lambda r: r[3]))
    rows = rows[:MAX_WORDS]

    # Board: one card per English board word, the commonest and least ambiguous translation.
    by_en = defaultdict(list)
    tagged = any(x.startswith("n:") for v in words.values() for x in v)
    for i, r in enumerate(rows):
        for k, e in enumerate(r[1]):
            en = words[r[0]]
            by_en[e].append((not en["n:" + e] and tagged, k // 2 + (len(en) > 8), -en[e], -r[2], len(r[0]), i))
    board, seen = [], set()
    def deal(source, strict):
        for e in source:
            for verb, k, _, _, _, i in sorted(by_en.get(e, []))[:3]:
                w = rows[i][0]
                if i in seen or (strict and (verb or k > 1)) or len(w) > 14:
                    continue
                if strict and rows[i][3] < 60:
                    continue
                seen.add(i)
                board.append(i)
                break
    deal(BOARD, True)
    if len(board) < 250:
        deal(sorted((e for e in by_en if e in NOUNS and e not in BOARD), key=RANK.get)[:250 - len(board)], False)
    if len(board) < 60:
        deal(sorted((e for e in by_en if e not in NOUNS and e not in FUNCTION), key=RANK.get)[:60 - len(board)], False)
    return rows, sorted(board)


def by_script(words):
    groups = defaultdict(dict)
    for w, en in words.items():
        groups[script(w)][w] = en
    for kana in ("KANA",):  # Japanese mixes scripts; Han is its main one
        if kana in groups and "HAN" in groups:
            groups["HAN"].update(groups.pop(kana))
    return sorted(groups.items(), key=lambda g: -len(g[1]))


def b36(n):
    s = ""
    while True:
        n, r = divmod(n, 36)
        s = "0123456789abcdefghijklmnopqrstuvwxyz"[r] + s
        if not n:
            return s


NAMES = {"hbs": ("Bosnian, Croatian, Serbian", "Bosanski, hrvatski, srpski"), "srp-Cyrl": ("Serbian (Cyrillic)", "Српски"),
         "zho-Hans": ("Chinese (Simplified)", "简体中文"), "zho-Hant": ("Chinese (Traditional)", "繁體中文"),
         "fil": ("Filipino (Tagalog)", "Filipino"), "ell": ("Greek", "Ελληνικά"), "fas": ("Persian (Farsi)", "فارسی"),
         "kur": ("Kurdish (Kurmanji)", "Kurdî"), "kur-Arabic": ("Kurdish (Sorani)", "کوردی"), "ori": ("Odia", "ଓଡ଼ିଆ"),
         "nep": ("Nepali", "नेपाली"), "swa": ("Swahili", "Kiswahili"), "nor": ("Norwegian", "Norsk"), "msa": ("Malay", "Bahasa Melayu"), "ind": ("Indonesian", "Bahasa Indonesia"),
         "oci": ("Occitan", "Occitan"), "grc": ("Ancient Greek", "Ἑλληνική")}


def index(packs, autonyms):
    """[code, English name, own name, words, 1 if spelled by linguists], biggest first."""
    import subprocess
    codes = {p[1]: p[2] or p[1] for p in packs}
    js = """const c=JSON.parse(require('fs').readFileSync(0));const o={};for(const [i,k] of Object.entries(c)){try{const n=new Intl.DisplayNames([k],{type:'language',fallback:'none'});
      if(n.resolvedOptions().locale.split('-')[0]===k)o[i]=n.of(k)}catch{}}console.log(JSON.stringify(o))"""
    own = json.loads(subprocess.run(["node", "-e", js], input=json.dumps(codes), capture_output=True, text=True, check=True).stdout)
    rows = []
    for code, iso, _, label, n, _, ling, tag, _ in packs:
        try:
            name = re.sub(r" \((macrolanguage|individual language)\)", "", iso639.Language.from_part3(iso).name)
        except Exception:
            name = label or iso
        mine = own.get(iso) or autonyms.get(iso) or ""
        name, mine = NAMES.get(code, (name + (f" ({tag})" if tag and "-" in code else ""), mine))
        rows.append([code, name, "" if mine.lower() == name.lower() else mine if iso == "kat" else mine[:1].upper() + mine[1:], n, ling])
    rows.sort(key=lambda r: (-r[3], r[1]))
    with open(f"{OUT}/index.json", "w", encoding="utf8") as f:
        f.write("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n")


def main():
    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(OUT)
    best = {}  # code -> (words, iso, label, spelled by linguists?)
    cn = cached(conceptnet)
    info, pl, autonyms = cached(panlex)
    pl_by = defaultdict(list)
    for uid, ws in pl.items():
        iso = GROUP.get(info[uid], info[uid])
        pl_by[iso].append((len(ws), uid, ws))
    part1 = {}
    for code, raw in cn.items():
        iso = iso3(code)
        if not iso:
            continue
        part1[iso] = code
        ws = defaultdict(Counter)
        for w, en in raw.items():
            t = tidy(w.replace("_", " "), iso == "vie")
            if t:
                ws[t] += en
        if len(ws) >= 300 and iso in pl_by:
            for w, en in max(pl_by[iso])[2].items():
                ws[w] += en
        best[iso] = (ws, None, False, "conceptnet")
    for iso, lists in pl_by.items():
        n, _, ws = max(lists, key=lambda x: x[0])
        if iso not in best or len(best[iso][0]) < max(300, n):
            if iso not in best or n > len(best[iso][0]):
                best[iso] = (ws, autonyms.get(iso), False, "panlex")
    for iso, name, ws, native, src in cached(lexibank):
        iso = GROUP.get(iso, iso)
        if iso == "eng":
            continue
        have = best.get(iso)
        if not have or (len(have[0]) < 300 and len(ws) > 1.3 * len(have[0])):
            best[iso] = (ws, name, not native, src)

    packs, used = [], Counter()
    def emit(code, iso, words, label, ling, src, tag=None, freq=None):
        rows, board = build(words, freq, part1.get(iso))
        if len(rows) < MIN_WORDS or len(board) < MIN_BOARD:
            return False
        json.dump({"words": ",".join(r[0] for r in rows), "means": " ".join(".".join(b36(EN[e]) for e in r[1]) for r in rows), "board": board, **({"ling": 1} if ling else {})},
                  open(f"{OUT}/{code}.json", "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
        packs.append([code, iso, part1.get(iso), label, len(rows), len(board), int(ling), tag, src])
        used[src] += 1
        return True

    best.pop("ind", None)
    for iso, (ws, label, ling, src) in best.items():
        p1 = part1.get(iso)
        if iso == "zho":
            for tag, conv in (("Hans", "t2s"), ("Hant", "s2t")):
                cc, out = OpenCC(conv), defaultdict(Counter)
                for w, en in ws.items():
                    if script(w) == "HAN" and len(w) <= 4:
                        out[cc.convert(w)] += en
                freq = "zh"
                if tag == "Hant":  # its frequency list is in simplified characters
                    real = wordfreq.get_frequency_dict
                    table = {cc.convert(k): v for k, v in real("zh", wordlist="best").items()}
                    wordfreq.get_frequency_dict = lambda *a, **k: table
                emit(f"zho-{tag}", iso, out, None, ling, src, tag, freq)
                if tag == "Hant":
                    wordfreq.get_frequency_dict = real
            continue
        if iso == "hbs":  # Serbian is written in both scripts; make the Cyrillic one from the Latin
            cyr = str.maketrans("abvgdđežzijklmnoprstćufhcčš", "абвгдђежзијклмнопрстћуфхцчш")
            to = lambda w: w.replace("dž", "џ").replace("lj", "љ").replace("nj", "њ").translate(cyr)
            freqs = wordfreq.get_frequency_dict("sh", wordlist="best")
            out = defaultdict(Counter)
            for w, en in ws.items():
                if script(w) == "LATIN" and freqs.get(w, 0) >= 3e-7 and not set(w) & set("qwxy"):
                    out[to(w)] += en
            emit("srp-Cyrl", "srp", out, "Serbian (Cyrillic)", ling, src)
        if iso == "msa":  # ConceptNet files Indonesian under Malay; each frequency list picks out its own
            emit("ind", "ind", ws, None, ling, src, None, "id")
        groups = by_script(ws)
        for k, (scr, sub) in enumerate(groups):
            if k and len(sub) < 400 or scr == "HAN" and iso not in ("jpn", "yue", "nan", "hak", "wuu", "gan", "lzh") and k:
                continue
            if k and scr == "LATIN" and iso in ("jpn", "zho", "rus", "ell", "kor", "tha", "ara", "heb", "hin", "fas", "bul", "ukr"):
                continue
            emit(iso if not k else f"{iso}-{scr.title()}", iso, sub, label, ling, src,
                 scr.title() if len([1 for j, g in enumerate(groups) if not j or len(g[1]) >= 400]) > 1 else None, p1)

    index(packs, autonyms)
    size = sum(os.path.getsize(f) for f in glob.glob(f"{OUT}/*.json"))
    print(len(packs), "packs", len({p[1] for p in packs}), "languages", f"{size / 1e6:.1f} MB", dict(used))
    print("words >=2000:", sum(p[4] >= 2000 for p in packs), ">=500:", sum(p[4] >= 500 for p in packs), ">=150:", sum(p[4] >= 150 for p in packs))


main()
