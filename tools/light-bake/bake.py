"""Bakes how much open sky each place along a stretch of track sees.

Two results, both looked up by position, so the track model itself does not change:
  ground.png  seen from above, sharp: shade under stands, gantries and along walls
  volume.npy  coarse boxes of air above it: shade inside and under tall objects

Run (from scripts/blender.sh, one Blender at a time):
  blender -b -P bake.py -- <track.glb> <out folder> <region.json>
Region, in game coordinates: {"centre": [x, z], "along": [x, z], "length": m, "width": m, "road": y, "shift": [x, y, z]}
"ground" names the materials of road, kerbs and grass, "cutOut" the materials with holes. "shift" is what the game adds to a position in the file, because it centres the track.
"""
import json, math, sys, time
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

MARGIN = 70  # objects this far outside still cast shade
PIXELS_LONG = 2048
SAMPLES = 256
CELL = 2.5
VOLUME_HEIGHT = 40
VOLUME_RAYS = 48
RAY_LENGTH = 90

glb, out, region_file = (Path(a) for a in sys.argv[sys.argv.index("--") + 1:])
region = json.loads(region_file.read_text())
out.mkdir(parents=True, exist_ok=True)
started = time.time()
log = lambda *a: print(f"[bake {time.time() - started:5.1f}s]", *a, flush=True)

# Game (x, y up, z) to Blender (x, -z, y), without the shift the game adds.
along = Vector((region["along"][0], -region["along"][1], 0)).normalized()
across = Vector((-along.y, along.x, 0))
road = region["road"] - region["shift"][1]
centre = Vector((region["centre"][0] - region["shift"][0], region["shift"][2] - region["centre"][1], road))
length, width = region["length"], region["width"]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(glb))
cut_out, ground_names = set(region["cutOut"]), set(region["ground"])
sources = [o for o in bpy.data.objects if o.type == "MESH"]
log("imported", len(sources), "objects")

ground, solid = bmesh.new(), bmesh.new()
verts = {"ground": [], "solid": []}
faces = {"ground": [], "solid": []}
for o in sources:
    mesh = o.data
    n = len(mesh.vertices)
    co = np.empty(n * 3, np.float32)
    mesh.vertices.foreach_get("co", co)
    m = np.array(o.matrix_world)
    co = co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
    mesh.calc_loop_triangles()
    tri = np.empty(len(mesh.loop_triangles) * 3, np.int32)
    mesh.loop_triangles.foreach_get("vertices", tri)
    tri = tri.reshape(-1, 3)
    mat = np.empty(len(tri), np.int32)
    mesh.loop_triangles.foreach_get("material_index", mat)
    # Fences and leaves are drawn on flat cut-out faces; as solid sheets they would throw far too much shade.
    see_through = np.array([bool(s.material and s.material.name in cut_out) for s in o.material_slots])
    rel = co - np.array(centre)
    a, b, h = rel @ np.array(along), rel @ np.array(across), rel[:, 2]
    near = ((np.abs(a) < length / 2 + MARGIN) & (np.abs(b) < width / 2 + MARGIN))[tri].any(1)
    keep = near & ~see_through[np.minimum(mat, len(see_through) - 1)]
    is_ground = np.array([bool(s.material and s.material.name in ground_names) for s in o.material_slots])
    low = is_ground[mat]
    log("bounds along/across/up", np.round(np.c_[[a.min(), b.min(), h.min()], [a.max(), b.max(), h.max()]], 1).tolist(), "matrix", np.round(m, 2).tolist())
    log(o.name, "faces", len(tri), "near", near.sum(), "solid", (keep & ~low).sum(), "ground", (keep & low).sum(),
        "cut-out materials", see_through.sum())
    for kind, pick in (("ground", keep & low), ("solid", keep & ~low)):
        base = sum(len(v) for v in verts[kind])
        used, inverse = np.unique(tri[pick], return_inverse=True)
        verts[kind].append(co[used])
        faces[kind].append(inverse.reshape(-1, 3) + base)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
data = {k: (np.concatenate(verts[k]), np.concatenate(faces[k])) for k in verts}
white = bpy.data.materials.new("white")
white.use_nodes = True
white.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.35, 0.35, 0.35, 1)
white.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1
white.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0
for kind, (v, f) in data.items():
    mesh = bpy.data.meshes.new(kind)
    mesh.from_pydata(v.tolist(), [], f.tolist())
    mesh.materials.append(white)
    ob = bpy.data.objects.new(kind, mesh)
    scene.collection.objects.link(ob)
    ob.visible_camera = kind == "ground"

world = bpy.data.worlds.new("sky")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)

camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
scene.collection.objects.link(camera)
scene.camera = camera
camera.data.type = "ORTHO"
camera.data.ortho_scale = length
camera.data.clip_end = 1000
axes = Matrix((along, across, Vector((0, 0, 1)))).transposed().to_4x4()
camera.matrix_world = Matrix.Translation(centre + Vector((0, 0, 300))) @ axes

scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == "METAL"
scene.cycles.device = "GPU"
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 3
scene.render.resolution_x = PIXELS_LONG
scene.render.resolution_y = round(PIXELS_LONG * width / length)
scene.render.film_transparent = True
scene.view_settings.view_transform = "Raw"
scene.render.image_settings.file_format = "OPEN_EXR"
scene.render.image_settings.color_depth = "16"
scene.render.filepath = str(out / "ground.exr")
bpy.ops.render.render(write_still=True)
log("ground rendered")

img = bpy.data.images.load(str(out / "ground.exr"))
px = np.empty(img.size[0] * img.size[1] * 4, np.float32)
img.pixels.foreach_get(px)
np.save(out / "ground.npy", px.reshape(img.size[1], img.size[0], 4)[:, :, [0, 3]].astype(np.float16))

both_v = np.concatenate([data["ground"][0], data["solid"][0]])
both_f = np.concatenate([data["ground"][1], data["solid"][1] + len(data["ground"][0])])
tree = BVHTree.FromPolygons(both_v.tolist(), both_f.tolist())
size = (round(length / CELL), round(width / CELL), round(VOLUME_HEIGHT / CELL))
rays = []
for i in range(VOLUME_RAYS):  # evenly spread over the sky: walls and undersides catch light from the side
    up, phi = (i + 0.5) / VOLUME_RAYS, i * math.pi * (3 - math.sqrt(5))
    rays.append(Vector((math.sqrt(1 - up * up) * math.cos(phi), math.sqrt(1 - up * up) * math.sin(phi), up)))
volume = np.zeros(size[::-1], np.float32)
buried = np.zeros(size[::-1], bool)
ground_tree = BVHTree.FromPolygons(data["ground"][0].tolist(), data["ground"][1].tolist())
for k in range(size[2]):
    for j in range(size[1]):
        for i in range(size[0]):
            p = centre + along * ((i + 0.5) * CELL - length / 2) + across * ((j + 0.5) * CELL - width / 2)
            p.z = road + (k + 0.5) * CELL
            # A place below the ground or inside a building sees faces from behind; it takes its value from around it.
            hits = [(d, *tree.ray_cast(p, d, RAY_LENGTH)[:2]) for d in rays]
            volume[k, j, i] = sum(at is None for _, at, _ in hits) / VOLUME_RAYS
            behind = sum(at is not None and normal.dot(d) > 0 for d, at, normal in hits)
            buried[k, j, i] = behind > VOLUME_RAYS * 0.4 or ground_tree.ray_cast(p, Vector((0, 0, 1)), RAY_LENGTH)[0] is not None
known = ~buried
for _ in range(12):
    total, count = np.zeros_like(volume), np.zeros_like(volume)
    for axis in range(3):
        for step in (1, -1):
            total += np.roll(volume * known, step, axis)
            count += np.roll(known, step, axis)
    fill = ~known & (count > 0)
    volume[fill] = total[fill] / count[fill]
    known |= fill
np.save(out / "volume.npy", volume)
log("volume", volume.shape, "mean", volume.mean())
