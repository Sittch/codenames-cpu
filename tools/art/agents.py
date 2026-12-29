"""Draws the agents on the cards and the CPU players: flat art deco figures.

    python3 tools/art/agents.py

Writes the agents to public/art, one .svg file each, which open in Inkscape, and the CPU players
to public/js/portraits.js, with their colours left as CSS variables so that they can wear the
colours of whichever team they play for. With a folder as argument, writes everything there as
.svg files in place of that, to look at.

The canvas is 120 by 100. Figures are symmetrical about x = 60 with light from the left, so the
right half of most shapes is drawn again in a darker tone.
"""
import os, sys

GOLD, GOLD2 = "#f6c544", "#c98f1b"
RED = dict(disc="#ef5a55", ring=GOLD, dark="#4a070d", coat="#7d0f18", coat2="#5e0a11", pale="#ffe3cc", face="#ffd6bb", face2="#e58a78", lip="#a5121c", hat="#8f121c", hat2="#6a0b13")
BLUE = dict(disc="#4c86e0", ring=GOLD, dark="#081a3d", coat="#12357a", coat2="#0c265b", pale="#e8f0ff", face="#dfe9fb", face2="#8fb0e6", lip="#12357a", hat="#0f2c68", hat2="#0a1f4c")
SAND = dict(disc="#efe2bd", ring="#a98a4e", dark="#3d2f17", coat="#8a6f42", coat2="#6f5732", pale="#fbf4e0", face="#f6e6c6", face2="#cfae78", lip="#7d5a2c", hat="#9a7c4a", hat2="#7a6038")
NIGHT = dict(disc="#2a2212", ring=GOLD, dark="#000", coat="#3a3424", coat2="#241f14", pale=GOLD, face="#000", face2="#000", lip=GOLD, hat="#4a422d", hat2="#2b2617")


def p(d, fill, more=""): return f'<path d="{d}" fill="{fill}"{more}/>'
def line(d, color, w=1.4): return f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{w}" stroke-linejoin="round" stroke-linecap="round"/>'
def dot(x, y, r, fill): return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}"/>'
def flip(s): return f'<g transform="matrix(-1 0 0 1 120 0)">{s}</g>'
def both(s): return s + flip(s)


def halo(c):
    return dot(60, 46, 41, c["disc"]) + f'<circle cx="60" cy="46" r="36.5" fill="none" stroke="{c["ring"]}" stroke-width="1.6"/>'


def shoulders(c):
    """Square shoulders, stepped like a skyscraper."""
    return (p("M60 72H46L41 78H28L20 85H13L8 100H60z", c["coat"]) + p("M60 72H74L79 78H92L100 85H107L112 100H60z", c["coat2"]))


def suit(c, tie):
    return (shoulders(c) + p("M48 73L60 100 72 73z", c["pale"]) + p("M56.500 77H63.500L62 82 64.500 95 60 100 55.500 95 58 82z", tie)
            + both(p("M47 70L36 80 42 85 38 88 55 100H60z", c["dark"]) + line("M47 74L41 80.500 47 85.500", c["ring"], 1.2)))


def face(c, lips=True):
    out = p("M53 62H67V76L60 82 53 76z", c["face2"]) + p("M43 32H60V74C50 74 43 63 43 52z", c["face"])
    # The shadow's edge draws the nose.
    out += p("M60 32H77V52C77 63 70 74 60 74V60H55L60 46z", c["face2"])
    if lips: out += p("M54.500 65.500L58 64 60 65 62 64 65.500 65.500 60 69z", c["lip"])
    return out


def eye(c, kind, x, s, y, look):
    """One eye centred on (x, y). s is -1 for the left of the picture, 1 for the right; look moves the pupil."""
    X = lambda dx: round(x + dx * s, 2)  # outward from the nose
    d, w = c["dark"], c["pale"]
    lid = lambda up=5, k=2: line(f"M{X(-5)} {y + 1}Q{x} {y - up} {X(5.5)} {y}", d, k)
    almond = p(f"M{X(-5)} {y + 1}Q{x} {y - 5} {X(5.5)} {y} Q{x} {y + 5} {X(-5)} {y + 1}z", w)
    if kind == "half": return p(f"M{X(-5)} {y}H{X(5)}C{X(4)} {y + 5} {X(-3.5)} {y + 5} {X(-5)} {y}z", d)
    if kind == "wide": return p(f"M{X(-5)} {y}Q{x} {y - 9} {X(5.5)} {y} Q{x} {y + 8} {X(-5)} {y}z", w) + dot(x + look, y - .3, 2.9, d) + line(f"M{X(-5)} {y}Q{x} {y - 9} {X(5.5)} {y}", d, 1.4)
    if kind == "calm": return almond + dot(x + look, y + .2, 2.4, d) + lid()
    if kind == "wing": return almond + dot(x + look, y, 2.4, d) + line(f"M{X(-5)} {y + 1}Q{x} {y - 5} {X(8.5)} {y - 3.5}M{X(-4)} {y + 2}Q{x} {y + 5} {X(6)} {y}", d, 1.9)
    if kind == "slit": return p(f"M{X(-5.5)} {y - 1}H{X(5.5)}L{X(4)} {y + 2.8}H{X(-4)}z", w) + dot(x + look, y + .8, 2, d) + line(f"M{X(-6)} {y - 1.2}H{X(6)}", d, 2.2)
    if kind == "stern": return p(f"M{X(-5.5)} {y + 1}L{X(5.5)} {y - 2.5}C{X(5)} {y + 4} {X(-2)} {y + 5} {X(-5.5)} {y + 1}z", w) + dot(x + look, y + 1, 2.1, d) + line(f"M{X(-6)} {y + 1}L{X(6)} {y - 3}", d, 2.6)
    if kind == "shut": return line(f"M{X(-5)} {y - 1}Q{x} {y + 5} {X(5.5)} {y - 1}M{X(1)} {y + 2.2}L{X(1.8)} {y + 5}M{X(3.7)} {y + 1}L{X(5.8)} {y + 3.4}", d, 1.8)
    if kind == "glad": return line(f"M{X(-5)} {y + 2}Q{x} {y - 5} {X(5)} {y + 2}", d, 2.4)
    if kind == "bead": return dot(x, y, 2.6, d)
    if kind == "doll": return dot(x, y, 5, w) + dot(x + look, y + .4, 3.6, d) + dot(x + look - 1.2, y - 1, 1.1, w)


BROWS = {"arch": (-4.5, -8, -4), "flat": (-6, -6, -6), "up": (-7, -11, -7), "low": (-3.5, -5.5, -7.5), "sad": (-8, -7, -4)}


def eyes(c, left="calm", right=None, y=49, look=0, brow="arch", brow2=None, w=1.7):
    out = ""
    for kind, x, s, b in ((left, 51, -1, brow), (right or left, 69, 1, brow2 or brow)):
        out += eye(c, kind, x, s, y, look)
        if b: a, m, z = BROWS[b]; out += line(f"M{x - 5 * s} {y + a}Q{x} {y + m} {x + 6 * s} {y + z}", c["dark"], w)
    return out


def mouth(c, kind):
    if kind == "flat": return line("M54.500 66H65.500", c["lip"], 2)
    if kind == "smile": return line("M53.500 64.500Q60 70 66.500 64.500", c["lip"], 2)
    if kind == "smirk": return line("M54.500 66.500Q61 67.500 66.500 63", c["lip"], 2)
    if kind == "grin": return p("M52 63.500H68C67 70 53 70 52 63.500z", c["pale"]) + line("M52 63.500H68C67 70 53 70 52 63.500z", c["lip"], 1.3)
    if kind == "small": return p("M56.500 65L60 63.800 63.500 65 60 67.500z", c["lip"])


def red_fedora(c=RED):
    hat = (p("M40 32L44 11C49 6 56 10 60 12 64 10 71 6 76 11L80 32z", c["hat"]) + p("M60 12C64 10 71 6 76 11L80 32H60z", c["hat2"])
           + p("M41.300 25H78.700L80 32H40z", GOLD) + p("M60 25H78.700L80 32H60z", GOLD2) + p("M22 35C36 27 84 27 98 35 84 43 36 43 22 35z", c["dark"]))
    return halo(c) + suit(c, c["dark"]) + face(c, False) + p("M53.500 65H66.500L64 67H56z", c["dark"]) + eyes(c, "slit", look=2.2, y=48, brow=None) + f'<g transform="rotate(-5 60 34)">{hat}</g>'


def red_cloche(c=RED):
    fan = "".join(line(f"M80 37L{x} {y}", GOLD, 1.8) for x, y in ((69, 27), (74, 23.5), (80, 22), (86, 23.5)))
    return (halo(c) + shoulders(c) + both(p("M60 100L36 79 44 75 60 88z", c["pale"]) + line("M60 96L41 79", c["ring"], 1.3))
            + both(p("M38 38H48C47 48 47 54 50 60 42 62 38 54 38 38z", c["dark"])) + face(c) + eyes(c, "shut")
            + both(p("M42 40H47C46 50 46.500 55 51 58.500 44 59 42 51 42 40z", c["dark"]))
            + p("M35 44C33 20 46 9 60 9V40C50 38 42 40 35 44z", c["hat"]) + p("M85 44C87 20 74 9 60 9V40C70 38 78 40 85 44z", c["hat2"])
            + p("M35 44C34.500 40 34.700 36 35.300 33 50 27 70 27 84.700 33 85.300 36 85.500 40 85 44 70 36 50 36 35 44z", GOLD)
            + p("M60 28.500C70 28.500 78 30 84.700 33 85.300 36 85.500 40 85 44 77 40 69 38 60 38z", GOLD2) + fan + dot(80, 37, 2.6, c["pale"]))


def blue_bob(c=BLUE):
    drop = line("M41 62V66", GOLD, 1.2) + p("M41 65L44 70 41 76 38 70z", GOLD)
    return (halo(c) + p("M34 40C34 18 46 10 60 10S86 18 86 40V64H34z", c["dark"]) + shoulders(c) + both(p("M60 98L40 77 47 74 60 84z", GOLD))
            + face(c) + eyes(c, "wing", y=50, look=-1) + both(p("M34 36H46C45 48 46 56 51.500 63.500L34 66z", c["dark"])) + p("M42 42V26H78V42C66 39 54 39 42 42z", c["dark"])
            + p("M34.600 32C46 25 74 25 85.400 32L86 38C74 31 46 31 34 38z", GOLD) + p("M60 21L65 29 60 37 55 29z", c["pale"]) + p("M60 21L65 29 60 37z", c["face2"])
            + line("M47 15Q53 12 59 12", c["disc"], 1.6) + both(drop))


def blue_bowler(c=BLUE):
    return (halo(c) + suit(c, GOLD) + face(c, False) + eyes(c, "half", "wide", y=50, brow="flat", brow2=None) + p("M60 61.500C55 60.500 51 63 46.500 61.500 49 67 57 67.500 60 64.500 63 67.500 71 67 73.500 61.500 69 63 65 60.500 60 61.500z", c["dark"])
            + f'<circle cx="69" cy="50" r="7" fill="{c["pale"]}" fill-opacity=".35" stroke="{GOLD}" stroke-width="1.8"/>' + line("M75 54C79 62 78 70 73 80", GOLD, 1.1)
            + p("M41 34C40 16 48 8 60 8V34z", c["hat"]) + p("M79 34C80 16 72 8 60 8V34z", c["hat2"]) + p("M40.800 27H60V34H41z", GOLD) + p("M60 27H79.200L79 34H60z", GOLD2)
            + p("M28 32C34 37 86 37 92 32 92 41 76 40.500 60 40.500S28 41 28 32z", c["dark"]))


def by_bellhop(c=SAND):
    buttons = "".join(dot(x, y, 1.9, c["pale"]) for y in (82, 89, 96) for x in (53, 67))
    return (halo(c) + shoulders(c) + p("M47 72H73V79L60 83 47 79z", c["dark"]) + line("M48 76L60 80 72 76", c["pale"], 1.2) + buttons + both(line("M22 86H33M20 90H31", c["pale"], 1.3))
            + face(c, False) + mouth(c, "flat") + eyes(c, "wide", look=1.6, brow="up") + line("M44 38C43 60 50 75.500 60 75.500S77 60 76 38", c["dark"], 1.5)
            + p("M43 14H60V36H41z", c["hat"]) + p("M77 14H60V36H79z", c["hat2"]) + p("M41.500 30H78.500L79 36H41z", c["dark"]) + p("M43 14C47 9 73 9 77 14 73 18 47 18 43 14z", c["pale"]) + dot(60, 25, 2.6, c["pale"]))


def by_bun(c=SAND):
    glasses = f'<circle cx="51" cy="50" r="7" fill="none" stroke="{c["dark"]}" stroke-width="1.8"/>'
    return (halo(c) + dot(60, 12, 9.5, c["dark"]) + line("M53 16Q60 20 67 16", c["ring"], 1.5) + shoulders(c) + both(p("M60 100L38 79 46 74 60 88z", c["pale"]))
            + p("M39 50C35 26 46 17 60 17S85 26 81 50L76 58H44z", c["dark"]) + face(c) + eyes(c, "calm", y=50, look=-1.8, brow="up") + both(glasses) + line("M58 49Q60 47.500 62 49", c["dark"], 1.8)
            + p("M42 46C40 28 50 25 60 25V31C52 32 45 37 42 46z", c["dark"]) + p("M78 46C80 28 70 25 60 25V31C68 32 75 37 78 46z", c["dark"])
            + line("M45 31Q51 23 59 22M75 31Q69 23 61 22", c["ring"], 1.2) )


def by_cap(c=SAND):
    return (halo(c) + suit(c, c["hat"]) + face(c, False) + both(p("M43 38H47V52L43 54z", c["dark"])) + eyes(c, "glad", y=50, brow="sad", w=2.6)
            + p("M43 54C48 60 53 59.500 60 60.500 67 59.500 72 60 77 54 77 68 70 80 60 80S43 68 43 54z", c["pale"]) + p("M60 60.500C67 59.500 72 60 77 54 77 68 70 80 60 80z", c["ring"], ' fill-opacity=".45"')
            + line("M52 66V72M56 67V75M60 67V76M64 67V75M68 66V72", c["hat"], 1.1) + p("M55 64H65L60 66.500z", c["lip"])
            + p("M34 34C32 18 46 13 60 13V36z", c["hat"]) + p("M86 34C88 18 74 13 60 13V36z", c["hat2"]) + line("M60 13V32M47 16L52 32M73 16L68 32", c["dark"], 1.1)
            + p("M36 34C46 29 74 29 84 34 86 40 82 42 78 41 68 37 52 37 42 41 38 42 34 40 36 34z", c["dark"]))


def assassin(c=NIGHT):
    return (halo(c) + p("M60 4L36 34 32 62 12 84 6 100H60z", c["hat"]) + p("M60 4L84 34 88 62 108 84 114 100H60z", c["hat2"])
            + p("M60 18L44 40V58L60 80 76 58V40z", "#000") + both(line("M60 11L40 37V60L60 88", GOLD, 1.5) + line("M34 66L18 84M39 70L26 92", GOLD, 1.2))
            + both(p("M47 47L58 53 56 57 49 54z", GOLD)) + p("M60 82L65 90 60 100 55 90z", GOLD) + p("M60 82L65 90 60 100z", GOLD2))



# ---------- the CPU players, cropped to the head ----------
def hair(c, d="M41 46C38 24 48 15 60 15S82 24 79 46L76 38C66 32 54 32 44 38z"): return p(d, c["dark"])
def collar(c): return both(p("M47 71L36 80 60 100 60 84z", c["pale"]))
def bust(c, mid=""): return shoulders(c) + mid
def star(x, y, r, fill):
    pts = [(x, y - r), (x + r * .28, y - r * .28), (x + r, y), (x + r * .28, y + r * .28), (x, y + r), (x - r * .28, y + r * .28), (x - r, y), (x - r * .28, y - r * .28)]
    return p("M" + "L".join(f"{round(a, 1)} {round(b, 1)}" for a, b in pts) + "z", fill)
def halves(c, left, right): return p(left, c["hat"]) + p(right, c["hat2"])
def specs(c, shape): return both(shape) + line("M57.500 49Q60 47.500 62.500 49", c["dark"], 1.8)


def professor(c):
    return (bust(c, collar(c)) + both(p("M40 36H46V56L38 60C36 50 37 42 40 36z", c["pale"])) + face(c, False) + mouth(c, "small") + eyes(c, "calm", y=50, look=1, brow="up")
            + specs(c, f'<circle cx="51" cy="50" r="7" fill="none" stroke="{c["dark"]}" stroke-width="1.8"/>')
            + halves(c, "M42 28H60V40C52 38 46 38 42 40z", "M78 28H60V40C68 38 74 38 78 40z") + p("M60 9L98 22 60 34 22 22z", c["dark"]) + line("M60 21L88 25V42", c["ring"], 1.8) + p("M85.500 41H90.500L92 51H84z", c["ring"]))

def traveler(c):
    return (bust(c, both(p("M44 70L30 80 60 96V82z", c["ring"]))) + hair(c) + face(c, False) + mouth(c, "grin") + eyes(c, "glad", brow="arch")
            + halves(c, "M38 36C38 17 48 10 60 10V36z", "M82 36C82 17 72 10 60 10V36z") + p("M38 30H82V36H38z", c["ring"]) + p("M22 42C30 34 44 33 60 33S90 34 98 42C86 40 74 39 60 39S34 40 22 42z", c["dark"]) + dot(60, 10, 2.6, c["ring"]))

def filmbuff(c):
    return (bust(c, collar(c) + p("M60 80L49 75V87zM60 80L71 75V87z", c["dark"])) + face(c, False) + mouth(c, "smirk") + eyes(c, "wide", y=50, brow="up")
            + p("M43 44H59V56H46zM61 44H77L74 56H61z", c["ring"]) + p("M45.500 46.500H57V53.500H47.700z", c["lip"]) + p("M63 46.500H74.500L72.300 53.500H63z", c["disc"]) + line("M43 45L38 43M77 45L82 43", c["ring"], 2.4)
            + p("M41 46C36 26 44 14 62 13 78 12 84 24 79 46L76 36C66 36 54 33 48 26 48 32 46 36 44 38z", c["dark"]) + line("M54 18Q66 16 74 23", c["ring"], 1.4))

def cook(c):
    return (bust(c, both(p("M60 78L44 72 38 82 60 92z", c["pale"]))) + face(c, False) + eyes(c, "glad", y=50, brow="arch", w=2.2)
            + p("M60 62C54 60 50 66 43 60 45 70 57 69 60 65.500 63 69 75 70 77 60 70 66 66 60 60 62z", c["dark"])
            + p("M44 38V26C32 26 32 11 45 12 48 4 72 4 75 12 88 11 88 26 76 26V38z", c["pale"]) + p("M60 6C66 6 73 7 75 12 88 11 88 26 76 26V38H60z", c["face2"], ' fill-opacity=".55"') + p("M44 32H76V39H44z", c["ring"]) + line("M52 16V27M60 14V27M68 16V27", c["dark"], 1.2))

def coach(c):
    return (bust(c, line("M46 72L60 90 74 72", c["pale"], 1.6) + dot(60, 90, 4, c["ring"])) + hair(c) + face(c, False) + mouth(c, "grin") + eyes(c, "stern", y=50, brow=None)
            + halves(c, "M41 38C39 18 49 11 60 11V38z", "M79 38C81 18 71 11 60 11V38z") + line("M50 14Q46 24 47 36M70 14Q74 24 73 36", c["dark"], 1.1) + p("M34 41C42 32 78 32 86 41 78 38.500 70 38 60 38S42 38.500 34 41z", c["dark"]) + star(60, 23, 7, c["ring"]))

def dreamer(c):
    return (p("M36 44C32 18 48 9 60 9S88 18 84 44C82 56 92 66 86 84H34C28 66 38 56 36 44z", c["dark"]) + bust(c) + face(c, False) + mouth(c, "small") + eyes(c, "shut", y=50, brow="sad")
            + p("M41 51V28H79V51C76 40 70 34 60 32 50 34 44 40 41 50z", c["dark"]) + p("M60 8A9 9 0 1068.500 20 7.500 7.500 0 0160 8z", c["ring"]) + line("M38 60Q34 68 38 76M82 60Q86 68 82 76", c["ring"], 1.3) + star(82, 26, 4, c["ring"]))

def naturalist(c):
    leaf = p("M46 34C32 34 27 25 28 14 40 16 47 23 46 34z", c["ring"]) + line("M31 18L45 33", c["dark"], 1.2)
    return (p("M39 42C36 22 47 14 60 14S84 22 81 42L83 64H37z", c["dark"]) + bust(c, collar(c)) + face(c, False) + mouth(c, "smile") + eyes(c, "wide", look=0, brow="arch")
            + p("M42 48C41 32 50 26 60 26 58 34 50 40 42 48zM78 48C79 32 70 26 60 26 62 34 70 40 78 48z", c["dark"]) + both(leaf) + p("M60 6C68 14 68 24 60 31 52 24 52 14 60 6z", c["ring"]) + line("M60 11V30", c["dark"], 1.2))

def detective(c):
    return (bust(c, both(p("M46 70L30 82 60 100V84z", c["dark"]) + line("M44 74L34 82", c["ring"], 1.2))) + both(p("M42 38H47V56L42 52z", c["dark"])) + face(c, False) + mouth(c, "smirk") + eyes(c, "slit", look=-2.4, brow="low")
            + halves(c, "M38 38C36 19 48 11 60 11V38z", "M82 38C84 19 72 11 60 11V38z") + line("M49 14V36M60 11V36M71 14V36M39 26H81", c["dark"], 1) + p("M60 5L65 11H55z", c["ring"]) + p("M34 41C40 33 80 33 86 41 78 45 72 38 60 38S42 45 34 41z", c["dark"])
            + line("M66 65L78 70", c["dark"], 2.4) + p("M75 64H84V73C84 77 75 77 75 73z", c["ring"]))

def engineer(c):
    lens = f'<circle cx="50" cy="27" r="8" fill="{c["pale"]}" stroke="{c["ring"]}" stroke-width="2.6"/>' + line("M46 29L52 23", c["face2"], 1.8)
    return (bust(c, collar(c)) + both(p("M42 36H47V54L42 50z", c["dark"])) + face(c, False) + mouth(c, "flat") + eyes(c, "half", y=50, brow="flat", w=2.4)
            + halves(c, "M40 38C38 18 48 10 60 10V38z", "M80 38C82 18 72 10 60 10V38z") + p("M39 24H81V31H39z", c["dark"]) + both(lens) + line("M58 27H62", c["ring"], 2.6) + p("M39 34H81V39.500H39z", c["ring"]))

def stargazer(c):
    return (p("M38 40C34 18 47 11 60 11S86 18 82 40L86 68H34z", c["dark"]) + bust(c, both(p("M60 96L42 76 48 73 60 84z", c["ring"]))) + face(c) + eyes(c, "wing", y=50, look=1.5, brow="up")
            + p("M42 46C42 32 50 27 60 27S78 32 78 46C72 38 48 38 42 46z", c["dark"]) + star(60, 19, 12, c["ring"]) + star(44, 24, 4.5, c["pale"]) + star(76, 24, 4.5, c["pale"]) + both(dot(40, 64, 3, c["ring"]) + line("M34.500 66L45.500 62", c["ring"], 1.2)))

def medic(c):
    return (p("M39 40C36 24 47 17 60 17S84 24 81 40L80 60H40z", c["dark"]) + bust(c, both(p("M60 92L42 74 48 72 60 82z", c["pale"]))) + face(c) + eyes(c, "calm", look=0, brow="sad")
            + p("M41 48V28H79V48C70 36 50 36 41 48z", c["dark"]) + p("M38 28L42 10C54 6 66 6 78 10L82 28C70 23 50 23 38 28z", c["pale"]) + p("M60 7C66 7 72 8 78 10L82 28C75 25 67 24.300 60 24.300z", c["face2"], ' fill-opacity=".5"') + p("M57.500 9.500H62.500V13.500H66.500V18.500H62.500V22.500H57.500V18.500H53.500V13.500H57.500z", c["lip"]))

def sailor(c):
    return (bust(c, both(p("M46 71L26 80 60 100V86z", c["pale"]) + line("M43 76L33 80.500 60 95", c["coat"], 1.5))) + face(c, False) + p("M43 50C47 58 53 59 60 59.500 67 59 73 58 77 50 78 68 70 79 60 79S42 68 43 50z", c["dark"]) + p("M54 64.500H66L60 68z", c["face"]) + eyes(c, "slit", look=0, brow="arch", w=2.4)
            + p("M44 36C42 24 50 18 60 18S78 24 76 36z", c["face2"]) + p("M36 22C46 28 74 28 84 22L80 37C70 40 50 40 40 37z", c["pale"]) + p("M60 26.500C70 26.500 78 25 84 22L80 37C74 39 67 39.300 60 39.300z", c["face2"], ' fill-opacity=".6"') + p("M46 21C48 12 72 12 74 21 66 25 54 25 46 21z", c["pale"]))

def general(c):
    return (bust(c, both(p("M12 86H36L32 92H10z", c["ring"])) + p("M50 73H70L60 90z", c["dark"])) + both(p("M42 38H47V52H42z", c["dark"])) + face(c, False) + eyes(c, "stern", y=50, brow="low", w=2.8)
            + p("M60 61C54 58 47 61 40 57 42 68 56 69 60 66 64 69 78 68 80 57 73 61 66 58 60 61z", c["dark"])
            + halves(c, "M32 20C40 9 50 8 60 8V32H42z", "M88 20C80 9 70 8 60 8V32H78z") + p("M41 29H79L80 37H40z", c["dark"]) + p("M38 41C44 35 76 35 82 41 76 40 68 39.500 60 39.500S44 40 38 41z", c["ring"]) + star(60, 20, 9, c["ring"]))

def banker(c):
    return (bust(c, collar(c) + p("M60 79L50 75V85zM60 79L70 75V85z", c["dark"])) + both(p("M42 38H47V56L42 52z", c["pale"])) + face(c, False) + mouth(c, "flat") + eyes(c, "half", "calm", y=50, brow="flat", brow2="up") + p("M60 60L50 63.500 60 62.700 70 63.500z", c["dark"])
            + f'<circle cx="69" cy="50" r="7.500" fill="none" stroke="{c["ring"]}" stroke-width="2"/>' + line("M76 53Q81 64 77 78", c["ring"], 1.2)
            + halves(c, "M43 5H60V36H45z", "M77 5H60V36H75z") + p("M44.500 27H75.500L75 35H45z", c["ring"]) + p("M30 34C40 39 80 39 90 34 90 42 74 41 60 41S30 42 30 34z", c["dark"]))

def artist(c):
    return (bust(c, both(p("M60 74L38 72 30 84 60 82z", c["ring"]))) + both(p("M41 38H48L46 56 41 60z", c["dark"])) + face(c, False) + mouth(c, "smirk") + eyes(c, "glad", "wide", brow="arch", brow2="up", look=-1) + p("M57.500 70H62.500L60 78z", c["dark"])
            + p("M60 38C46 38 32 36 28 27 27 14 48 8 64 10V38z", c["hat"]) + p("M64 10C80 12 90 22 84 32 80 38 70 38 60 38z", c["hat2"]) + p("M42 34H78V40H42z", c["dark"]) + line("M58 10L56 4", c["dark"], 3))

def gamer(c):
    return (bust(c, line("M46 74L60 84 74 74", c["pale"], 2)) + face(c, False) + mouth(c, "grin") + eyes(c, "wide", y=50, look=0, brow="low", w=2.2)
            + p("M41 46L36 30 44 31 42 17 52 23 58 9 65 21 76 14 75 28 85 28 79 46 74 36 68 42 62 34 55 42 49 35z", c["dark"])
            + line("M39 48C34 8 86 8 81 48", c["ring"], 3.6) + both(p("M33 42H42V62H36L31 57V47z", c["hat"]) + line("M36.500 47V57", c["ring"], 1.6)) + line("M36 62Q38 72 50 71", c["ring"], 1.8) + dot(51, 71, 2.2, c["ring"]))

def kid(c):
    return (bust(c, both(line("M26 90H50M24 96H54", c["pale"], 2))) + both(dot(41.500, 52, 4, c["face2"])) + face(c, False) + mouth(c, "grin") + eyes(c, "doll", y=51, brow="up") + both(dot(47.500, 60, .9, c["lip"]) + dot(51, 61.500, .9, c["lip"]))
            + p("M42 44C44 38 50 40 52 36H68C70 40 76 38 78 44L79 34H41z", c["dark"]) + halves(c, "M40 37C39 20 49 14 60 14V37z", "M80 37C81 20 71 14 60 14V37z") + p("M60 14C52 18 50 28 51 37H69C70 28 68 18 60 14z", c["ring"]) + p("M38 34H82V39H38z", c["dark"])
            + line("M60 14V8", c["dark"], 2) + p("M60 8C54 3 46 4 43 7 48 11 55 11 60 8 66 13 73 12 77 9 72 5 65 5 60 8z", c["pale"]))

def literalist(c):
    return (bust(c, collar(c) + p("M57 78H63L64 100H56z", c["dark"])) + face(c, False) + mouth(c, "flat") + eyes(c, "bead", y=50, brow="flat", w=2.2) + specs(c, line("M44 44.500H58V56H44z", c["dark"], 2))
            + p("M41 48V28C41 18 50 14 60 14S79 18 79 28V48L76 36H52L44 38z", c["dark"]) + line("M52 16V34", c["disc"], 1.3))


AGENTS = [red_fedora, red_cloche, blue_bob, blue_bowler, by_bellhop, by_bun, by_cap, assassin]
PLAYERS = [professor, traveler, filmbuff, cook, coach, dreamer, naturalist, detective, engineer, stargazer, medic, sailor, general, banker, artist, gamer, kid, literalist]
WORN = {k: f"var(--a-{k})" for k in SAND}
HEAD = "20 3 80 80"

if __name__ == "__main__":
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "public")
    out = sys.argv[1] if len(sys.argv) > 1 else f"{here}/art"
    for draw in AGENTS:
        with open(f"{out}/{draw.__name__.replace('_', '-')}.svg", "w") as f:
            f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 100" width="480" height="400">{draw()}</svg>\n')
    if len(sys.argv) > 1:
        for draw in PLAYERS:
            for side, c in (("red", RED), ("blue", BLUE), ("sand", SAND)):
                with open(f"{out}/cpu-{draw.__name__}-{side}.svg", "w") as f:
                    f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{HEAD}" width="320" height="320"><rect width="120" height="100" fill="{c["disc"]}"/>{draw(c)}</svg>\n')
    else:
        with open(f"{here}/js/portraits.js", "w") as f:
            f.write("// The CPU players' faces. Drawn by tools/art/agents.py: change them there. The colours are in style.css.\nexport const PORTRAITS = {\n")
            for draw in PLAYERS: f.write(f"  {draw.__name__}: '{draw(WORN)}',\n")
            f.write("};\n")
