"""Models and renders the agents on the cards. Needs Blender's Python module: pip install bpy pillow

    python3 tools/art/agents.py OUT_FOLDER [name ...] [--size 640] [--samples 48]

The .webp files go in public/art.
"""
import math, sys
import bpy
from mathutils import Vector

args = sys.argv[1:]
def option(name, default):
    if name in args:
        i = args.index(name); v = args[i + 1]; del args[i:i + 2]
        return int(v)
    return default
SIZE, SAMPLES = option("--size", 640), option("--samples", 48)
OUT, ONLY = args[0], args[1:]


def rgb(h):
    return tuple(((c / 255 + 0.055) / 1.055) ** 2.4 if c > 10 else c / 255 / 12.92 for c in bytes.fromhex(h)) + (1,)


def mat(color, rough=0.5, coat=0.0, metal=0.0, glow=0.0, fuzz=0.0):
    m = bpy.data.materials.new(color)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = rgb(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Sheen Weight"].default_value = fuzz
    if glow:
        b.inputs["Emission Color"].default_value = rgb(color)
        b.inputs["Emission Strength"].default_value = glow
    return m


def finish(o, m, sub=2, smooth=True):
    o.data.materials.append(m)
    if sub:
        o.modifiers.new("s", "SUBSURF").render_levels = sub
        o.modifiers["s"].levels = sub
    if smooth:
        for p in o.data.polygons: p.use_smooth = True
    return o


def ball(at, scale, m, turn=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, location=at, rotation=turn)
    o = bpy.context.object
    o.scale = scale if isinstance(scale, tuple) else (scale,) * 3
    return finish(o, m, 1)


def lathe(profile, m, at=(0, 0, 0), scale=(1, 1, 1), turn=(0, 0, 0), sub=2, n=48, gap=0):
    """Spin a list of (radius, height) round the vertical axis, leaving `gap` degrees open at the front."""
    verts, faces = [], []
    for r, z in profile:
        for k in range(n):
            a = math.radians(-90 + gap / 2 + (360 - gap) * k / (n - 1 if gap else n))
            verts.append((r * math.cos(a), r * math.sin(a), z))
    for i in range(len(profile) - 1):
        for k in range(n - 1 if gap else n):
            j = (k + 1) % n
            faces.append((i * n + k, i * n + j, (i + 1) * n + j, (i + 1) * n + k))
    me = bpy.data.meshes.new("lathe")
    me.from_pydata(verts, [], faces)
    o = bpy.data.objects.new("lathe", me)
    bpy.context.collection.objects.link(o)
    o.location, o.scale, o.rotation_euler = at, scale, turn
    return finish(o, m, sub)


def slab(points, depth, m, at=(0, 0, 0), turn=(0, 0, 0), bevel=0.04):
    """A flat shape in the x-z plane, given some thickness and soft edges."""
    c = bpy.data.curves.new("slab", "CURVE")
    c.dimensions = "2D"; c.fill_mode = "BOTH"
    c.extrude, c.bevel_depth, c.bevel_resolution = depth / 2, bevel, 4
    s = c.splines.new("POLY"); s.points.add(len(points) - 1); s.use_cyclic_u = True
    for p, (x, z) in zip(s.points, points): p.co = (x, z, 0, 1)
    o = bpy.data.objects.new("slab", c)
    bpy.context.collection.objects.link(o)
    o.location, o.rotation_euler = at, (math.pi / 2 + turn[0], turn[1], turn[2])
    c.materials.append(m)
    return o


def tube(points, r, m):
    c = bpy.data.curves.new("tube", "CURVE")
    c.dimensions = "3D"; c.bevel_depth, c.bevel_resolution, c.use_fill_caps = r, 6, True
    s = c.splines.new("NURBS"); s.points.add(len(points) - 1); s.use_endpoint_u = True; s.order_u = 3
    for p, q in zip(s.points, points): p.co = (*q, 1)
    o = bpy.data.objects.new("tube", c)
    bpy.context.collection.objects.link(o)
    c.materials.append(m)
    return o


def rounded(w, h, r, n=8, cx=0, cz=0):
    out = []
    for sx, sz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            out.append((cx + sx * (w / 2 - r) + r * math.cos(a), cz + sz * (h / 2 - r) + r * math.sin(a)))
    return out


# ---------- parts. The head is a ball of radius 1 at the origin; the camera looks along +y ----------
def head(skin, ears=True):
    m = mat(skin, 0.45, coat=0.15)
    ball((0, 0, 0), (0.94, 0.92, 1.04), m)
    ball((0, -0.93, -0.12), (0.13, 0.15, 0.15), m)
    lathe([(0.42, -1.6), (0.4, -0.7)], m)
    if ears:
        for s in (-1, 1): ball((0.94 * s, 0.02, -0.08), (0.12, 0.17, 0.22), m)


def body(coat_color, fuzz=0.05):
    m = mat(coat_color, 0.55, fuzz=fuzz)
    lathe([(0.02, -1.02), (0.5, -1.06), (0.95, -1.2), (1.5, -1.45), (1.8, -1.85), (1.92, -2.5), (1.95, -3.4)], m, scale=(1, 0.62, 1))
    return m


def lapels(m, shirt="ffffff", tie="1c1408"):
    slab([(-0.42, -1.05), (0.42, -1.05), (0, -2.35)], 0.05, mat(shirt, 0.7), at=(0, -0.92, 0), turn=(-0.32, 0, 0))
    if tie:
        t = mat(tie, 0.4)
        slab([(-0.15, -1.13), (0.15, -1.13), (0.09, -1.36), (-0.09, -1.36)], 0.08, t, at=(0, -0.99, 0), turn=(-0.32, 0, 0))
        slab([(-0.09, -1.38), (0.09, -1.38), (0.2, -2.3), (0, -2.5), (-0.2, -2.3)], 0.06, t, at=(0, -0.98, 0), turn=(-0.32, 0, 0))
    for s in (-1, 1):
        slab([(0.36 * s, -0.86), (0.78 * s, -1.02), (0.98 * s, -1.42), (0.66 * s, -1.5), (0.74 * s, -1.68), (0.04 * s, -2.55)], 0.07, m, at=(0, -1.02, 0), turn=(-0.32, 0, 0))


def shades(color="14110c"):
    m = mat(color, 0.08, coat=1)
    for s in (-1, 1):
        slab(rounded(0.62, 0.42, 0.17), 0.05, m, at=(0.37 * s, -0.96, 0.1), turn=(0, 0, 0.3 * s))
        tube([(0.68 * s, -0.86, 0.16), (0.9 * s, -0.5, 0.14), (0.96 * s, 0, 0.08)], 0.04, m)
    tube([(-0.12, -1.02, 0.15), (0, -1.05, 0.19), (0.12, -1.02, 0.15)], 0.045, m)


def eyes(white=False):
    m = mat("1c1408", 0.15, coat=1)
    for s in (-1, 1): ball((0.33 * s, -0.87, 0.08), (0.085, 0.06, 0.12), m)


def brows(color, tilt=0.0):
    m = mat(color, 0.8)
    for s in (-1, 1): tube([(0.18 * s, -0.95, 0.33 - tilt), (0.34 * s, -0.93, 0.4), (0.52 * s, -0.83, 0.34 + tilt)], 0.05, m)


def mouth(kind="smile"):
    m = mat("7a3528", 0.6)
    if kind == "smile": tube([(-0.23, -0.86, -0.45), (0, -0.92, -0.54), (0.23, -0.86, -0.45)], 0.032, m)
    elif kind == "smirk": tube([(-0.18, -0.87, -0.5), (0.05, -0.91, -0.5), (0.26, -0.84, -0.4)], 0.034, m)
    else: tube([(-0.16, -0.88, -0.48), (0.16, -0.88, -0.48)], 0.032, m)


def fedora(color, band):
    m = mat(color, 0.7, fuzz=0.1)
    t = (-0.13, 0.05, 0)
    lathe([(0.02, 1.33), (0.28, 1.36), (0.62, 1.5), (0.82, 1.36), (0.9, 0.95), (0.98, 0.5), (1.02, 0.42), (1.5, 0.36), (1.78, 0.5), (1.8, 0.44), (1.5, 0.28), (0.9, 0.33)], m, turn=t, scale=(1, 1, 1))
    lathe([(0.955, 0.46), (1.02, 0.47), (0.965, 0.76), (0.9, 0.76)], mat(band, 0.5), turn=t)


def bowler(color, band):
    m = mat(color, 0.5, coat=0.2, fuzz=0.3)
    t = (-0.1, -0.07, 0)
    lathe([(0.01, 1.52), (0.35, 1.48), (0.7, 1.27), (0.92, 0.9), (0.97, 0.5), (1.0, 0.44), (1.25, 0.42), (1.38, 0.52), (1.42, 0.46), (1.25, 0.34), (0.9, 0.36)], m, turn=t)
    lathe([(0.965, 0.46), (1.03, 0.47), (1.0, 0.72), (0.95, 0.72)], mat(band, 0.5), turn=t)


def cap_hair(color, low=0.1, puff=1.04):
    """Short hair: a shell over the top and back of the head."""
    m = mat(color, 0.7)
    ball((0, 0.16, 0.2), (0.99 * puff, 0.95 * puff, 0.98 * puff), m)
    return m


# ---------- the cast ----------
def red_fedora():
    c = body("a80f1a"); lapels(c); head("e8b48c"); shades(); mouth("smirk"); cap_hair("2a1a10", puff=0.96); fedora("8f0f18", "1c1408")

def red_beret():
    body("1c1408")
    lathe([(0.55, -1.32), (0.62, -1.0), (0.58, -0.78), (0.5, -0.76), (0.46, -1.0)], mat("2b2115", 0.8, fuzz=0.5))
    head("8a5638"); eyes(); brows("1a100a", 0.02); mouth("smile")
    h = mat("1a100a", 0.75)
    for s in (-1, 1):
        for x, y, z, r in ((0.88, 0.1, 0.1, 0.36), (0.98, 0.18, -0.3, 0.36), (0.92, 0.22, -0.68, 0.32), (0.72, -0.35, 0.58, 0.3)): ball((x * s, y, z), r, h)
    ball((0, 0.4, 0.1), (0.95, 0.85, 0.95), h)
    b = mat("c4161c", 0.85, fuzz=0.7)
    lathe([(0.01, 1.16), (0.6, 1.14), (1.12, 0.96), (1.24, 0.76), (1.02, 0.56), (0.86, 0.5), (0.8, 0.52)], b, turn=(-0.12, 0.24, 0), at=(0.05, 0.05, 0.02))

def blue_bob():
    c = body("123f8f"); lapels(c, "f2b705", None); head("c98d62", ears=False); shades(); mouth("smirk")
    h = mat("17110c", 0.35, coat=0.4)
    lathe([(0.9, 0.7), (1.02, 0.4), (1.1, -0.2), (1.17, -0.72), (1.1, -0.86), (0.96, -0.8), (0.92, -0.2)], h, at=(0, 0.1, 0), gap=112)
    ball((0, 0.14, 0.28), (1.03, 1.0, 0.98), h)
    for s in (-1, 1): ball((0.96 * s, -0.36, -0.26), (0.17, 0.26, 0.58), h)
    ball((0, -0.42, 0.62), (0.86, 0.56, 0.3), h, turn=(0.25, 0, 0))

def blue_bowler():
    c = body("1b57b8"); lapels(c, "ffffff", "f2b705"); head("f0c8a4"); eyes(); brows("6b4a2c"); cap_hair("6b4a2c", puff=0.96); bowler("10264f", "f2b705")
    m = mat("6b4a2c", 0.7)
    for s in (-1, 1): tube([(0.02 * s, -0.96, -0.36), (0.22 * s, -0.98, -0.42), (0.44 * s, -0.88, -0.4), (0.56 * s, -0.78, -0.24)], 0.09, m)

def by_beanie():
    body("6f7d63"); lathe([(0.7, -1.3), (0.78, -1.05), (0.62, -0.86), (0.5, -0.9)], mat("d8c9a6", 0.9, fuzz=0.6))
    head("dca77c"); eyes(); brows("4a3320"); mouth("smile"); cap_hair("4a3320", puff=0.97)
    k = mat("b5793a", 0.95, fuzz=0.8)
    lathe([(0.01, 1.5), (0.4, 1.46), (0.8, 1.16), (0.98, 0.7), (1.0, 0.5)], k, turn=(-0.1, 0, 0))
    lathe([(0.98, 0.3), (1.1, 0.34), (1.12, 0.6), (1.02, 0.66), (0.95, 0.6)], mat("98622c", 0.95, fuzz=0.8), turn=(-0.1, 0, 0))
    ball((0, 0.12, 1.6), 0.22, mat("d8c9a6", 0.95, fuzz=0.8))

def by_bun():
    body("a8795a"); lapels(mat("8f6448", 0.7), "efe3c8", None); head("a86f48"); eyes(); brows("2b1a10"); mouth("smile")
    h = cap_hair("2b1a10", puff=1.03); ball((0, 0.1, 1.38), 0.42, h)
    g = mat("c79a3e", 0.25, metal=0.8)
    for s in (-1, 1):
        ring = [(0.36 * s + 0.27 * math.cos(a), -0.99 + 0.05 * abs(math.cos(a)), 0.08 + 0.27 * math.sin(a)) for a in [2 * math.pi * k / 16 for k in range(17)]]
        tube(ring, 0.03, g)
    tube([(-0.1, -1.03, 0.12), (0, -1.05, 0.15), (0.1, -1.03, 0.12)], 0.03, g)

def by_elder():
    body("5f7078"); lapels(mat("4f5e66", 0.7), "efe3c8", "8f4a3a"); head("f0cdae"); eyes(); brows("e6e2da")
    h = mat("e6e2da", 0.85, fuzz=0.4)
    for s in (-1, 1): ball((0.9 * s, 0.15, 0.1), (0.24, 0.4, 0.42), h)
    ball((0, -0.62, -0.72), (0.62, 0.42, 0.5), h)
    for s in (-1, 1): ball((0.2 * s, -0.93, -0.33), (0.24, 0.12, 0.11), h, turn=(0, 0.25 * s, 0))
    lathe([(0.01, 1.2), (0.5, 1.16), (0.95, 0.95), (1.08, 0.66), (1.0, 0.5), (0.9, 0.5)], mat("7a6a4c", 0.9, fuzz=0.6), turn=(-0.05, 0, 0), at=(0, 0.02, 0))
    ball((0, -0.86, 0.62), (0.7, 0.5, 0.09), mat("6b5c40", 0.9, fuzz=0.6), turn=(0.2, 0, 0))

def assassin():
    c = mat("2b2b30", 0.7, fuzz=0.5)
    lathe([(0.02, -0.9), (0.7, -0.95), (1.25, -1.2), (1.75, -1.6), (2.0, -2.3), (2.05, -3.4)], c, scale=(1, 0.66, 1))
    ball((0, 0.05, -0.05), (0.88, 0.84, 1.0), mat("060607", 0.9))
    # the hood: a shell with an oval opening
    n, verts, faces = 40, [], []
    rings = [(0.74, -0.98, 0.92, -0.14), (0.9, -1.12, 1.1, -0.1), (1.12, -0.95, 1.3, -0.04), (1.24, -0.45, 1.42, 0.02), (1.2, 0.2, 1.36, 0.04), (0.92, 0.85, 1.05, 0), (0.05, 1.2, 0.05, 0)]
    for rx, y, rz, cz in rings:
        for k in range(n):
            a = 2 * math.pi * k / n
            peak = 0.2 * max(0, math.sin(a)) ** 6
            verts.append((rx * math.cos(a), y - peak * 0.6, cz + (rz + peak) * math.sin(a)))
    for i in range(len(rings) - 1):
        for k in range(n):
            j = (k + 1) % n
            faces.append((i * n + k, i * n + j, (i + 1) * n + j, (i + 1) * n + k))
    me = bpy.data.meshes.new("hood"); me.from_pydata(verts, [], faces)
    o = bpy.data.objects.new("hood", me); bpy.context.collection.objects.link(o); finish(o, c, 2)
    glow = mat("ffc21a", 0.4, glow=5)
    for s in (-1, 1): slab([(0.14 * s, -0.03), (0.52 * s, 0.17), (0.5 * s, 0.0), (0.34 * s, -0.1)], 0.02, glow, at=(0, -0.95, 0.02), bevel=0.015)
    gold = mat("c9971c", 0.3, metal=1)
    ball((0, -1.0, -1.32), 0.17, gold)

CAST = {f.__name__.replace("_", "-"): f for f in (red_fedora, red_beret, blue_bob, blue_bowler, by_beanie, by_bun, by_elder, assassin)}


def light(at, size, power, color="ffffff"):
    d = bpy.data.lights.new("l", "AREA"); d.size, d.energy, d.color = size, power, rgb(color)[:3]
    o = bpy.data.objects.new("l", d); bpy.context.collection.objects.link(o); o.location = at
    o.rotation_euler = (Vector((0, 0, -0.4)) - Vector(at)).to_track_quat("-Z", "Y").to_euler()


for name, make in CAST.items():
    if ONLY and name not in ONLY: continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    make()
    light((-4, -5, 4.5), 3, 420, "fff1dc")
    light((5, -4, 1), 4, 130, "dfe8ff")
    light((-3.5, 4, 3.5), 2, 520, "fff4e0")
    light((4, 3.5, 3), 2, 520, "fff4e0")
    s = bpy.context.scene
    s.world = bpy.data.worlds.new("w"); s.world.use_nodes = True
    s.world.node_tree.nodes["Background"].inputs[0].default_value = (0.9, 0.93, 1, 1)
    s.world.node_tree.nodes["Background"].inputs[1].default_value = 0.35
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); bpy.context.collection.objects.link(cam)
    cam.data.lens = 85
    cam.location = (0, -12.6, 0.35)
    cam.rotation_euler = (math.radians(90 - 3.4), 0, 0)
    s.camera = cam
    s.render.engine = "CYCLES"; s.cycles.samples = SAMPLES; s.cycles.use_denoising = True; s.cycles.device = "CPU"
    s.render.film_transparent = True
    s.view_settings.view_transform = "Standard"
    s.render.resolution_x = s.render.resolution_y = SIZE
    s.render.image_settings.file_format = "PNG"; s.render.image_settings.color_mode = "RGBA"
    s.render.filepath = f"{OUT}/{name}.png"
    bpy.ops.render.render(write_still=True)

# ---------- for the web ----------
try:
    from PIL import Image
    for name in CAST:
        if ONLY and name not in ONLY: continue
        p = Image.open(f"{OUT}/{name}.png")
        k = SIZE / 320
        p.crop([round(v * k) for v in (30, 28, 290, 250)]).resize((416, 355), Image.LANCZOS).save(f"{OUT}/{name}.webp", quality=84, method=6)
except ImportError:
    print("pip install pillow to get the .webp files as well")
