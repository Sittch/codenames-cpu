"""Draws the agents on the cards: flat art deco figures, one palette per side.

    python3 tools/art/agents.py OUT_FOLDER      (public/art; the .svg files open in Inkscape)

The canvas is 120 by 100. Figures are symmetrical about x = 60 with light from the left, so the
right half of most shapes is drawn again in a darker tone.
"""
import sys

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


def eyes(c, y=49): return both(p(f"M46.500 {y}H56.500C55 {y + 5} 48.500 {y + 5} 46.500 {y}z", c["dark"]) + line(f"M46 {y - 4.5}Q51 {y - 7.5} 57 {y - 4}", c["dark"], 1.6))


def red_fedora(c=RED):
    hat = (p("M40 32L44 11C49 6 56 10 60 12 64 10 71 6 76 11L80 32z", c["hat"]) + p("M60 12C64 10 71 6 76 11L80 32H60z", c["hat2"])
           + p("M41.300 25H78.700L80 32H40z", GOLD) + p("M60 25H78.700L80 32H60z", GOLD2) + p("M22 35C36 27 84 27 98 35 84 43 36 43 22 35z", c["dark"]))
    return halo(c) + suit(c, c["dark"]) + face(c, False) + p("M53.500 65H66.500L64 67H56z", c["dark"]) + eyes(c, 48) + f'<g transform="rotate(-5 60 34)">{hat}</g>'


def red_cloche(c=RED):
    fan = "".join(line(f"M80 37L{x} {y}", GOLD, 1.8) for x, y in ((69, 27), (74, 23.5), (80, 22), (86, 23.5)))
    return (halo(c) + shoulders(c) + both(p("M60 100L36 79 44 75 60 88z", c["pale"]) + line("M60 96L41 79", c["ring"], 1.3))
            + both(p("M38 38H48C47 48 47 54 50 60 42 62 38 54 38 38z", c["dark"])) + face(c) + eyes(c)
            + both(p("M42 40H47C46 50 46.500 55 51 58.500 44 59 42 51 42 40z", c["dark"]))
            + p("M35 44C33 20 46 9 60 9V40C50 38 42 40 35 44z", c["hat"]) + p("M85 44C87 20 74 9 60 9V40C70 38 78 40 85 44z", c["hat2"])
            + p("M35 44C34.500 40 34.700 36 35.300 33 50 27 70 27 84.700 33 85.300 36 85.500 40 85 44 70 36 50 36 35 44z", GOLD)
            + p("M60 28.500C70 28.500 78 30 84.700 33 85.300 36 85.500 40 85 44 77 40 69 38 60 38z", GOLD2) + fan + dot(80, 37, 2.6, c["pale"]))


def blue_bob(c=BLUE):
    drop = line("M41 62V66", GOLD, 1.2) + p("M41 65L44 70 41 76 38 70z", GOLD)
    return (halo(c) + p("M34 40C34 18 46 10 60 10S86 18 86 40V64H34z", c["dark"]) + shoulders(c) + both(p("M60 98L40 77 47 74 60 84z", GOLD))
            + face(c) + eyes(c, 50) + both(p("M34 36H46C45 48 46 56 51.500 63.500L34 66z", c["dark"])) + p("M42 42V26H78V42C66 39 54 39 42 42z", c["dark"])
            + p("M34.600 32C46 25 74 25 85.400 32L86 38C74 31 46 31 34 38z", GOLD) + p("M60 21L65 29 60 37 55 29z", c["pale"]) + p("M60 21L65 29 60 37z", c["face2"])
            + line("M47 15Q53 12 59 12", c["disc"], 1.6) + both(drop))


def blue_bowler(c=BLUE):
    return (halo(c) + suit(c, GOLD) + face(c, False) + eyes(c) + p("M60 61.500C55 60.500 51 63 46.500 61.500 49 67 57 67.500 60 64.500 63 67.500 71 67 73.500 61.500 69 63 65 60.500 60 61.500z", c["dark"])
            + f'<circle cx="69" cy="50" r="7" fill="{c["pale"]}" fill-opacity=".35" stroke="{GOLD}" stroke-width="1.8"/>' + line("M75 54C79 62 78 70 73 80", GOLD, 1.1)
            + p("M41 34C40 16 48 8 60 8V34z", c["hat"]) + p("M79 34C80 16 72 8 60 8V34z", c["hat2"]) + p("M40.800 27H60V34H41z", GOLD) + p("M60 27H79.200L79 34H60z", GOLD2)
            + p("M28 32C34 37 86 37 92 32 92 41 76 40.500 60 40.500S28 41 28 32z", c["dark"]))


def by_bellhop(c=SAND):
    buttons = "".join(dot(x, y, 1.9, c["pale"]) for y in (82, 89, 96) for x in (53, 67))
    return (halo(c) + shoulders(c) + p("M47 72H73V79L60 83 47 79z", c["dark"]) + line("M48 76L60 80 72 76", c["pale"], 1.2) + buttons + both(line("M22 86H33M20 90H31", c["pale"], 1.3))
            + face(c) + eyes(c) + line("M44 38C43 60 50 75.500 60 75.500S77 60 76 38", c["dark"], 1.5)
            + p("M43 14H60V36H41z", c["hat"]) + p("M77 14H60V36H79z", c["hat2"]) + p("M41.500 30H78.500L79 36H41z", c["dark"]) + p("M43 14C47 9 73 9 77 14 73 18 47 18 43 14z", c["pale"]) + dot(60, 25, 2.6, c["pale"]))


def by_bun(c=SAND):
    glasses = f'<circle cx="51" cy="50" r="7" fill="none" stroke="{c["dark"]}" stroke-width="1.8"/>'
    return (halo(c) + dot(60, 12, 9.5, c["dark"]) + line("M53 16Q60 20 67 16", c["ring"], 1.5) + shoulders(c) + both(p("M60 100L38 79 46 74 60 88z", c["pale"]))
            + p("M39 50C35 26 46 17 60 17S85 26 81 50L76 58H44z", c["dark"]) + face(c) + eyes(c, 48.5) + both(glasses) + line("M58 49Q60 47.500 62 49", c["dark"], 1.8)
            + p("M42 46C40 28 50 25 60 25V31C52 32 45 37 42 46z", c["dark"]) + p("M78 46C80 28 70 25 60 25V31C68 32 75 37 78 46z", c["dark"])
            + line("M45 31Q51 23 59 22M75 31Q69 23 61 22", c["ring"], 1.2) )


def by_cap(c=SAND):
    return (halo(c) + suit(c, c["hat"]) + face(c, False) + both(p("M43 38H47V52L43 54z", c["dark"])) + eyes(c, 50)
            + p("M43 54C48 60 53 59.500 60 60.500 67 59.500 72 60 77 54 77 68 70 80 60 80S43 68 43 54z", c["pale"]) + p("M60 60.500C67 59.500 72 60 77 54 77 68 70 80 60 80z", c["ring"], ' fill-opacity=".45"')
            + line("M52 66V72M56 67V75M60 67V76M64 67V75M68 66V72", c["hat"], 1.1) + p("M55 64H65L60 66.500z", c["lip"])
            + p("M34 34C32 18 46 13 60 13V36z", c["hat"]) + p("M86 34C88 18 74 13 60 13V36z", c["hat2"]) + line("M60 13V32M47 16L52 32M73 16L68 32", c["dark"], 1.1)
            + p("M36 34C46 29 74 29 84 34 86 40 82 42 78 41 68 37 52 37 42 41 38 42 34 40 36 34z", c["dark"]))


def assassin(c=NIGHT):
    return (halo(c) + p("M60 4L36 34 32 62 12 84 6 100H60z", c["hat"]) + p("M60 4L84 34 88 62 108 84 114 100H60z", c["hat2"])
            + p("M60 18L44 40V58L60 80 76 58V40z", "#000") + both(line("M60 11L40 37V60L60 88", GOLD, 1.5) + line("M34 66L18 84M39 70L26 92", GOLD, 1.2))
            + both(p("M47 47L58 53 56 57 49 54z", GOLD)) + p("M60 82L65 90 60 100 55 90z", GOLD) + p("M60 82L65 90 60 100z", GOLD2))


CAST = [red_fedora, red_cloche, blue_bob, blue_bowler, by_bellhop, by_bun, by_cap, assassin]
if __name__ == "__main__":
    for draw in CAST:
        name = draw.__name__.replace("_", "-")
        with open(f"{sys.argv[1]}/{name}.svg", "w") as f:
            f.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 100" width="480" height="400">{draw()}</svg>\n')
