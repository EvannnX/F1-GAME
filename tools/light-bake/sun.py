"""Bakes where a low, fixed sun reaches a whole track, so that stands and bridges throw their long shadows for the price
of one picture. Leaves and fences are cut out by their own pictures.

  ground.png   seen from above: 1 in the sun, 0 in the shade
  volume.npy   coarse boxes of air above it, for walls, stands and cars

Run (from scripts/blender.sh, one Blender at a time):
  blender -b -P sun.py -- <track.glb> <out folder> <region.json> <pixels per metre> <height:azimuth,...> [centre x z size]
Heights and azimuths in degrees, azimuth in game coordinates (x towards z). With a centre only that square is drawn, once
per sun, to choose one. "ground" and "shift" in the region file are explained in bake.py.
"""
import json, math, sys, time
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

MARGIN = 25  # metres kept around the road
CELL, LAYER, LAYERS = 4, 3, 12
SUN_WIDTH_DEG = 0.9
# Rubber and painted lines are sheets a little above the road: under a low sun they would shade it everywhere.
SHEETS = {"raceline", "skid", "Line_asf", "LInea_PITNew", "sha_gridlines_a"}
RAY_LENGTH = 400

args = sys.argv[sys.argv.index("--") + 1:]
glb, out, region = args[0], Path(args[1]), json.loads(Path(args[2]).read_text())
density, suns, crop = float(args[3]), [tuple(map(float, s.split(":"))) for s in args[4].split(",")], [float(a) for a in args[5:8]]
out.mkdir(parents=True, exist_ok=True)
started = time.time()
log = lambda *a: print(f"[sun {time.time() - started:5.1f}s]", *a, flush=True)
shift = region["shift"]
ground_names = set(region["ground"]) | {"Pit_lane", "tarmac"}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
scene = bpy.context.scene
white = bpy.data.materials.new("white")
white.use_nodes = True
white.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0

road_points, ground_v, ground_f, solid_v, solid_f = [], [], [], [], []
base = {"g": 0, "s": 0}
for o in [o for o in bpy.data.objects if o.type == "MESH"]:
    mesh = o.data
    mesh.calc_loop_triangles()
    co = np.empty(len(mesh.vertices) * 3, np.float32); mesh.vertices.foreach_get("co", co)
    m = np.array(o.matrix_world); co = co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
    tri = np.empty(len(mesh.loop_triangles) * 3, np.int32); mesh.loop_triangles.foreach_get("vertices", tri); tri = tri.reshape(-1, 3)
    mat = np.empty(len(tri), np.int32); mesh.loop_triangles.foreach_get("material_index", mat)
    names = [s.material.name if s.material else "" for s in o.material_slots] or [""]
    low = np.array([n in ground_names for n in names])[mat]
    see_through = np.array([n in region["cutOut"] for n in names])[mat]
    tarmac = np.array([n == "tarmac" for n in names])[mat]
    if tarmac.any(): road_points.append(co[np.unique(tri[tarmac])])
    for key, pick, v, f in (("g", low, ground_v, ground_f), ("s", ~low & ~see_through, solid_v, solid_f)):
        used, inverse = np.unique(tri[pick], return_inverse=True)
        v.append(co[used]); f.append(inverse.reshape(-1, 3) + base[key]); base[key] += len(used)
    if low.any() or SHEETS & set(names):  # the road itself is drawn by the white copy
        bm = bmesh.new(); bm.from_mesh(mesh)
        gone = {i for i, n in enumerate(names) if n in ground_names | SHEETS}
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in gone], context="FACES")
        bm.to_mesh(mesh); bm.free()
    o.visible_camera = False
ground = bpy.data.meshes.new("ground")
gv, gf = np.concatenate(ground_v), np.concatenate(ground_f)
ground.from_pydata(gv.tolist(), [], gf.tolist()); ground.materials.append(white)
plane = bpy.data.objects.new("ground", ground); scene.collection.objects.link(plane)
road = np.concatenate(road_points)
low_corner, high_corner = road.min(0), road.max(0)
log("road from", low_corner.round(1), "to", high_corner.round(1), "ground faces", len(gf), "other", sum(map(len, solid_f)))

if crop:
    middle = Vector((crop[0] - shift[0], shift[2] - crop[1], 0)); width = height = crop[2]
else:
    middle = Vector(((low_corner[0] + high_corner[0]) / 2, (low_corner[1] + high_corner[1]) / 2, 0))
    width, height = (math.ceil((high_corner[i] - low_corner[i] + 2 * MARGIN) / CELL) * CELL for i in (0, 1))

world = bpy.data.worlds.new("none"); scene.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[1].default_value = 0
lamp = bpy.data.lights.new("sun", "SUN"); lamp.energy = math.pi; lamp.angle = math.radians(SUN_WIDTH_DEG)
sun = bpy.data.objects.new("sun", lamp); scene.collection.objects.link(sun)
camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera")); scene.collection.objects.link(camera); scene.camera = camera
camera.data.type = "ORTHO"; camera.data.sensor_fit = "HORIZONTAL"; camera.data.ortho_scale = width
camera.data.clip_end = 2000; camera.location = middle + Vector((0, 0, 900))
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"; prefs.get_devices()
for d in prefs.devices: d.use = d.type == "METAL"
scene.render.engine = "CYCLES"
c = scene.cycles
c.device = "GPU"; c.samples = 32; c.use_denoising = False; c.max_bounces = 0; c.transparent_max_bounces = 24
r = scene.render
r.resolution_x, r.resolution_y, r.film_transparent = round(width * density), round(height * density), True
r.image_settings.file_format = "OPEN_EXR"; r.image_settings.color_depth = "16"
scene.view_settings.view_transform = "Raw"

def draw():
    r.filepath = str(out / "part.exr"); bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(r.filepath); px = np.empty(img.size[0] * img.size[1] * 4, np.float32); img.pixels.foreach_get(px)
    shape = (img.size[1], img.size[0], 4); bpy.data.images.remove(img); Path(r.filepath).unlink()
    return px.reshape(shape)[::-1]

def direction(elevation, azimuth):  # game (x, up, z) is (x, -z, up) here
    e, a = math.radians(elevation), math.radians(azimuth)
    return Vector((math.cos(e) * math.cos(a), -math.cos(e) * math.sin(a), math.sin(e)))

for elevation, azimuth in suns:
    d = direction(elevation, azimuth); sun.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    lamp.use_shadow = True; lit = draw()
    lamp.use_shadow = False; free = draw()
    there = lit[..., 3] > .5
    value = np.where(there & (free[..., 0] > 1e-3), lit[..., 0] / np.maximum(free[..., 0], 1e-3), 0).clip(0, 1)
    np.savez_compressed(out / f"ground-{elevation:g}-{azimuth:g}.npz", value=(value * 255).astype(np.uint8), there=there)
    log("sun", elevation, azimuth, "share of ground in the sun", round(float(value[there].mean()), 2))

if not crop:
    sv, sf = np.concatenate(solid_v), np.concatenate(solid_f)
    tree = BVHTree.FromPolygons(np.concatenate([gv, sv]).tolist(), np.concatenate([gf, sf + len(gv)]).tolist())
    nx, ny, floor = round(width / CELL), round(height / CELL), float(low_corner[2])
    volume = np.zeros((LAYERS, ny, nx), np.float32)
    jitter = [(-.3, -.3, -.2), (.3, -.3, .2), (-.3, .3, .2), (.3, .3, -.2)]
    for k in range(LAYERS):
        for j in range(ny):
            for i in range(nx):
                n = 0
                for a, b, h in jitter:
                    p = (middle.x - width / 2 + (i + .5 + a) * CELL, middle.y + height / 2 - (j + .5 + b) * CELL, floor + (k + .5 + h) * LAYER)
                    n += tree.ray_cast(p, d, RAY_LENGTH)[0] is None
                volume[k, j, i] = n / len(jitter)
    np.save(out / "volume.npy", volume)
    info = {"centre": [round(middle.x + shift[0], 2), round(shift[2] - middle.y, 2)], "size": [width, height], "cells": [nx, ny, LAYERS],
            "floor": round(floor + shift[1], 2), "height": LAYER * LAYERS, "sun": suns[-1]}
    (out / "info.json").write_text(json.dumps(info)); log(info)
