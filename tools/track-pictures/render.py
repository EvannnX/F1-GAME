"""One picture of a circuit with a 2026 car on it, in the light of the Shanghai film.

usage: blender -b -P render.py -- <film scripts> <game assets> <out.png> <track> <width> <samples>
Start it through the film's blender.sh, so that only one Blender runs. place.json says where the game puts each track model.
"""
import json, math, os, struct, sys
from pathlib import Path

args = sys.argv[sys.argv.index("--") + 1:]
film, assets, out, track, width, samples = args[0], Path(args[1]), args[2], args[3], int(args[4]), int(args[5])
sys.path.insert(0, film)
sys.argv = sys.argv[:sys.argv.index("--")]
from stage import *  # noqa: E402,F403  the film's camera, cars and light
from dress import *  # noqa: E402,F403
import realism  # noqa: E402

# at: point of the racing line; eye and look: metres ahead, left and up from the car; sun: degrees right of the car's heading, height
SHOTS = json.loads((Path(__file__).parent / "shots.json").read_text())
shot = {**SHOTS["default"], **SHOTS[track], **json.loads(os.environ.get("SHOT", "{}"))}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="cycles")
sc = bpy.context.scene

def read_json(path):
    with open(path, "rb") as f:
        f.read(12)
        return json.loads(f.read(struct.unpack("<I", f.read(8)[:4])[0]))

def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    return [o for o in bpy.data.objects if o not in before]

line = json.loads((assets / f"racing-lines/{track}-b214.json").read_text())
unit = 1 / line["scale"]  # the game shrinks some circuits and their cars
P = np.array(line["points"])
base_file = next(p for p in sorted(assets.glob(f"track-{track}-b*.glb")))
detail_file = next(p for p in sorted(assets.glob(f"track-{track}-detail-b*.glb")))
doc = read_json(base_file)
base = load(base_file)
by_mesh = {o.data.name.split(".")[0]: o for o in base if o.type == "MESH"}
names = [m["name"] for m in doc["meshes"]]
detail = load(detail_file)

# The second file carries finer meshes ("part") and finer pictures ("image") for the first one.
textures = [t.get("extensions", {}).get("EXT_texture_webp", {}).get("source", t.get("source")) for t in doc["textures"]]
image_of = {m["name"]: textures[m["pbrMetallicRoughness"]["baseColorTexture"]["index"]] for m in doc["materials"]
            if "baseColorTexture" in m.get("pbrMetallicRoughness", {})}
picture = {}
replaced = {}
root = next(o for o in base if o.parent is None)
for o in detail:
    if o.type != "MESH":
        continue
    if "image" in o:
        node = next((n for n in o.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE"), None)
        if node: picture[int(o["image"])] = node.image
        bpy.data.objects.remove(o)
        continue
    mesh, slot = map(int, o["part"].split(":"))
    old = by_mesh.get(names[mesh])
    if not old:
        bpy.data.objects.remove(o)
        continue
    o.data.materials.clear()
    o.data.materials.append(old.data.materials[slot])
    world = old.matrix_world.copy()
    o.parent = None
    o.matrix_world = world @ o.matrix_basis
    replaced[old] = o
    base.append(o)
for old in replaced:
    old.hide_render = True
    old.hide_viewport = True
for m in bpy.data.materials:
    index = image_of.get(m.name)
    if index in picture and m.use_nodes:
        for n in m.node_tree.nodes:
            if n.type == "TEX_IMAGE": n.image = picture[index]
print("##loaded", track, len(base), "objects,", len(replaced), "parts finer,", len(picture), "pictures finer", flush=True)

# Game position (x, y up, z) to Blender (x, -z, y), in metres, with the car's place at the origin.
i = shot["at"] % len(P)
place = json.loads((Path(__file__).parent / "place.json").read_text())[track]
k, move = place[0] * shot.get("scale", 1), Vector((place[12], -place[14], place[13])) * shot.get("scale", 1)
here = Vector((P[i][0], -P[i][1], P[i][2]))
to_world = Matrix.Scale(unit, 4) @ Matrix.Translation(move - here) @ Matrix.Scale(k, 4)
for o in base:
    if o.parent is None:
        o.matrix_world = to_world @ o.matrix_world
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()

RAISED = .05  # some circuits have the dark racing line as a see-through sheet well above the road

def layers(x, y, top=3.0):
    """Every surface under a point, from the top."""
    z = top
    for _ in range(8):
        h = sc.ray_cast(dg, Vector((x, y, z)), Vector((0, 0, -1)))
        if not h[0]: return
        yield h, h[4].data.materials[h[4].data.polygons[h[3]].material_index]
        z = h[1].z - .002

def road(x, y, top=3.0):
    found = list(layers(x, y, top))
    return next((h for h, m in found if m.surface_render_method != "BLENDED"), found[0][0] if found else None)

for d in range(-60, 40, 4):
    for h, m in list(layers(d * .7, d * .7)) + list(layers(-d * .7, d * .7)) + list(layers(0, 0)):
        solid = road(h[1].x, h[1].y)
        if m.surface_render_method == "BLENDED" and solid and RAISED < h[1].z - solid[1].z < .5 and not h[4].hide_render:
            print("##raised sheet left out", h[4].name, m.name, round(h[1].z - solid[1].z, 3)); h[4].hide_render = True

hit = road(0, 0)
print("##road", hit[1].z if hit else "nothing below the car", flush=True)
a, b = P[(i - 4) % len(P)], P[(i + 4) % len(P)]
F = Vector((b[0] - a[0], -(b[1] - a[1]), 0)).normalized()
L = Vector((-F.y, F.x, 0))

# The ground near the car, kept apart from the car that will stand on it.
V, faces = [], []
for x in np.arange(-4, 4.01, .4):
    for y in np.arange(-4, 4.01, .4):
        h = road(x, y); V.append((x, y, h[1].z if h else 0))
n = len(np.arange(-4, 4.01, .4))
faces = [(q, q + 1, q + n + 1, q + n) for q in range(n * (n - 1)) if q % n < n - 1]
track_shape = BVHTree.FromPolygons(V, faces)

# ---- surfaces
def road_materials(x, y):
    solid = road(x, y)
    return {m.name for h, m in layers(x, y) if solid and abs(h[1].z - solid[1].z) < RAISED}
asphalt = set().union(*(road_materials(*((F * d + L * s).xy)) for d in range(-60, 40, 5) for s in (-1.5, 0, 1.5)))
print("##asphalt", asphalt, flush=True)

def noise_node(nt, geo, scale, detail=5, rough=.6):
    n = realism.node(nt, "ShaderNodeTexNoise", Scale=scale, Detail=detail, Roughness=rough)
    nt.links.new(geo, n.inputs["Vector"])
    return n.outputs[0]

def tint(nt, source, geo, scale, low, high):
    r = nt.nodes.new("ShaderNodeValToRGB")
    e = r.color_ramp.elements
    e[0].position, e[1].position, e[0].color, e[1].color = .3, .7, (*low, 1), (*high, 1)
    nt.links.new(noise_node(nt, geo, scale), r.inputs[0])
    x = nt.nodes.new("ShaderNodeMix"); x.data_type = "RGBA"; x.blend_type = "MULTIPLY"; x.inputs[0].default_value = 1
    nt.links.new(source, x.inputs[6]); nt.links.new(r.outputs[0], x.inputs[7])
    return x.outputs[2]

GRASS = ("grass", "green", "prato", "lawn")
for m in bpy.data.materials:
    s = realism.principled(m)
    if not s: continue
    nt, color = m.node_tree, s.inputs["Base Color"]
    s.inputs["Metallic"].default_value = 0
    for name in ("Metallic", "Roughness", "Emission Color"):
        for l in list(s.inputs[name].links): nt.links.remove(l)
    s.inputs["Roughness"].default_value = .25 if "glass" in m.name.lower() else .8
    s.inputs["Specular IOR Level"].default_value = .5 if "glass" in m.name.lower() else .2
    s.inputs["Emission Strength"].default_value = 0
    if not color.links: continue
    geo = nt.nodes.new("ShaderNodeNewGeometry").outputs["Position"]
    source = color.links[0].from_socket
    if m.name in asphalt:
        grey = nt.nodes.new("ShaderNodeHueSaturation"); grey.inputs["Saturation"].default_value = .45; grey.inputs["Value"].default_value = shot["asphalt"]
        nt.links.new(source, grey.inputs["Color"])
        c = tint(nt, tint(nt, grey.outputs[0], geo, .35, (.8, .8, .8), (1.1, 1.08, 1.05)), geo, 60, (.55, .55, .55), (1.25, 1.24, 1.22))
        nt.links.new(c, color)
        bump = nt.nodes.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = .7; bump.inputs["Distance"].default_value = .004
        nt.links.new(noise_node(nt, geo, 90), bump.inputs["Height"]); nt.links.new(bump.outputs[0], s.inputs["Normal"])
        s.inputs["Roughness"].default_value = .72
    elif any(g in m.name.lower() for g in GRASS):
        nt.links.new(tint(nt, tint(nt, source, geo, 1.1, (.5, .54, .46), (1.2, 1.16, 1.05)), geo, 22, (.45, .48, .42), (1.35, 1.32, 1.2)), color)
    else:
        nt.links.new(tint(nt, source, geo, .5, (.82, .82, .82), (1.06, 1.05, 1.03)), color)

# ---- the car
class Circuit(Stage):
    def __init__(self): self.sc, self.cars = sc, {}
stage = Circuit()
car = stage.add(shot["car"])
r = car["root"]
half, rear = -car["FL"].location.y, car["RL"].location.y
def height(v):
    h = track_shape.ray_cast(Vector((v.x, v.y, 3)), Vector((0, 0, -1)))
    return h[0].z if h[0] and abs(h[0].z) < 2 else 0
o = Vector((0, 0, 0))
zf, zr = height(F * half), height(-F * rear)
zl, zR = height(L * .8), height(-L * .8)
r.location = (0, 0, zr + (zf - zr) * rear / (half + rear) - .02)
r.rotation_euler = (math.atan2(zr - zf, half + rear), math.atan2(zR - zl, 1.6), math.atan2(F.y, F.x) + math.pi / 2)
steer = math.radians(shot["steer"])
for w in ("FL", "FR"): car[w].rotation_euler = (0, 0, steer)
exec(next(l for l in open(os.path.join(film, "shots.py")) if l.startswith("HELMETS")))
SUITS = dict(ferrari=(.34, .010, .016), mclaren=(.6, .14, .01), redbull=(.012, .016, .05), mercedes=(.02, .02, .022), williams=(.012, .03, .16), audi=(.05, .05, .055), cadillac=(.03, .03, .034), rb=(.5, .5, .54), aston=(.006, .07, .055))
body = car["body"]; at = (0, wheel_at(body).y + .43, .785)
helmet(body, *HELMETS[shot["car"]], at=at); driver(body, at, SUITS[shot["car"]])
soft(r, (3.2, -6.5, 2.4), (0, -1, .4), (4, 1.6), shot["fill"])
realism.cars()

# ---- camera and light
put = lambda v: F * v[0] + L * v[1] + Vector((0, 0, v[2]))
c = camera()
eye = put(shot["eye"]); h = road(eye.x, eye.y); eye.z += h[1].z if h and abs(h[1].z) < 3 else 0
aim(c, eye, put(shot["look"]))
c.data.lens = shot["lens"]; c.data.dof.aperture_fstop = 5.6; c.data.dof.focus_distance = (eye - put((1.2, 0, .5))).length
heading = math.degrees(math.atan2(F.x, F.y))
sky(heading + shot["sun"], shot["elev"] + 5, shot["strength"] * .72, .55)
realism.clouds(.6); realism.air(shot["haze"]); grade(bloom=.2, amount=shot["haze"])
gpu(samples, width, round(width * 9 / 16)); sc.render.use_motion_blur = False
still(out, "PNG")
