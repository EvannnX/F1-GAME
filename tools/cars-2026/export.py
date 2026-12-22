"""Takes the rigged 2026 cars out of the film's Blender files and writes one plain GLB per car for optimize-glb.mjs.

usage: blender -b -P export.py -- <folder with cars.blend> <out folder> [car ...]
Every file: 5 m long, ground at 0, nose towards +Z, a "body" mesh and per wheel
WHEEL_LF_STEER (steers, carries the brake ducts) > WHEEL_LF_TILT (camber) > WHEEL_LF_SPIN (turns).
fits.json gets the place of the steering wheel, measured on each car.
"""
import json
import os
import re
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

SOURCE, OUT, *ONLY = sys.argv[sys.argv.index("--") + 1:]
CARS = ONLY or ["ferrari", "mclaren", "mercedes", "redbull", "williams", "aston", "rb", "audi", "cadillac"]
LENGTH_M = 5.0
WHEELS = {"FL": "LF", "FR": "RF", "RL": "LR", "RR": "RR"}
PAINT_PIXELS, OTHER_PIXELS = 2048, 512
# First match wins: name, roughness, metalness, clear coat.
LOOKS = [
    (r"tread|slick|sidewall|tyre|tire", 0.9, 0.0, 0.0),
    (r"rear.?light", 0.4, 0.0, 0.0),
    (r"glass|clearled|clared|lcd|rev", 0.12, 0.0, 0.0),
    (r"chrome", 0.2, 1.0, 0.0),
    (r"disc", 0.5, 0.5, 0.0),
    (r"wheel_hub|^wheel$|force_india_wheel", 0.38, 0.3, 0.0),
    (r"cinture|plastic|foam|black|negro|cockpit|handles|generic", 0.8, 0.0, 0.0),
    (r"carbon", 0.42, 0.0, 0.3),
    (r"paint|livery|cha[s]+is|^body|colou?r|decal|number|mirror|detail|flag|label", 0.42, 0.0, 1.0),
]
# Pictures with see-through parts. Some source files lost the link to their alpha: the logos then sit on white or black boxes.
CUTOUTS = r"decal|number|glass|driver"
STEERING = r"steer|steeringwheel|_sw\b|_sw_|mcl39_sw|sw_decals|sw_carbon|sf25_sw|rtt_sw"


def clean(name):
    name = re.sub(r"\.\d{3}$", "", name)
    return "rear_light" if re.search(r"rear.?light", name, re.I) else name


def open_car(car):
    own = f"{SOURCE}/car-{car}.blend"
    bpy.ops.wm.open_mainfile(filepath=own if os.path.exists(own) else f"{SOURCE}/cars.blend")
    root = bpy.data.objects[car]
    keep = {root, *root.children_recursive}
    for other in list(bpy.data.objects):
        if other not in keep:
            bpy.data.objects.remove(other)
    return root


def join(meshes, name, parent):
    """One mesh in the space of its parent."""
    space = parent.matrix_world.inverted() if parent else Matrix()
    for o in meshes:
        o.data = o.data.copy()
        o.data.transform(space @ o.matrix_world)
        o.parent = None
        o.matrix_world = Matrix()
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    mesh = bpy.context.view_layer.objects.active
    mesh.name = mesh.data.name = name
    if parent:
        mesh.parent = parent
        mesh.matrix_parent_inverse = Matrix()
    return mesh


def has_alpha(image):
    pixels = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(pixels)
    return image.channels == 4 and (pixels[3::4] < 0.5).mean() > 0.01


def dress(material):
    material.name = clean(material.name)
    look = next((l for l in LOOKS if re.search(l[0], material.name, re.I)), (None, 0.55, 0.0, 0.0))
    shader = next((n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not shader:
        return print("NOTE no shader", material.name)
    tree = material.node_tree
    for key, value in (("Roughness", look[1]), ("Metallic", look[2]), ("Coat Weight", look[3]), ("Coat Roughness", 0.1),
                       ("Specular IOR Level", 0.5), ("Transmission Weight", 0.0), ("Emission Strength", 0.0)):
        socket = shader.inputs[key]
        for link in list(socket.links):
            tree.links.remove(link)
        socket.default_value = value
    for key in ("Normal", "Coat Normal", "Emission Color", "Specular Tint", "Tangent"):
        for link in list(shader.inputs[key].links):
            tree.links.remove(link)
    picture = next((n for n in tree.nodes if n.type == "TEX_IMAGE" and n.image and any(l.to_node == shader for l in n.outputs["Color"].links)), None)
    has_holes = bool(picture and re.search(CUTOUTS, material.name, re.I) and not re.search("colou?r", material.name, re.I) and has_alpha(picture.image))
    if has_holes and not shader.inputs["Alpha"].links:
        tree.links.new(picture.outputs["Alpha"], shader.inputs["Alpha"])
        material.surface_render_method = "BLENDED"
    if has_holes:
        print("ALPHA", material.name)
        return  # optimize-glb.mjs makes these smaller; Blender would mix the hidden colour into the edges
    limit = PAINT_PIXELS if look[3] == 1.0 else OTHER_PIXELS
    for node in tree.nodes:
        if node.type == "TEX_IMAGE" and node.image and max(node.image.size) > limit:
            w, h = node.image.size
            node.image.scale(max(1, w * limit // max(w, h)), max(1, h * limit // max(w, h)))


def points_of(mesh, pattern):
    index = [i for i, m in enumerate(mesh.data.materials) if m and re.search(pattern, m.name, re.I)]
    used = {v for p in mesh.data.polygons if p.material_index in index for v in p.vertices}
    return np.array([mesh.matrix_world @ mesh.data.vertices[v].co for v in used]) if used else np.empty((0, 3))


fits = {}
os.makedirs(OUT, exist_ok=True)
for car in CARS:
    root = open_car(car)
    root.matrix_world = Matrix()
    bpy.context.view_layer.update()
    part = lambda name: bpy.data.objects[f"{car}_{name}"]
    below = lambda o: [c for c in o.children_recursive if c.type == "MESH" and len(c.data.polygons)]
    body = join(below(part("body")), "body", None)
    corners = np.array([v.co for v in body.data.vertices])
    front, back = corners[:, 1].min(), corners[:, 1].max()
    groups = [body]
    for key, name in WHEELS.items():
        steer, tilt, spin = part(key), part(f"{key}_tilt"), part(f"{key}_spin")
        turning = below(spin)
        fixed = [o for o in below(steer) if o not in turning]
        groups.append(join(turning, f"wheel-{name}", spin))
        if fixed:
            groups.append(join(fixed, f"ducts-{name}", steer))
        for o, label in ((steer, "STEER"), (tilt, "TILT"), (spin, "SPIN")):
            o.name = f"WHEEL_{name}_{label}"
    for material in {s.material for g in groups for s in g.material_slots if s.material}:
        dress(material)
    bpy.context.view_layer.update()
    scale = LENGTH_M / (back - front)
    holder = bpy.data.objects.new("car", None)
    bpy.context.scene.collection.objects.link(holder)
    for o in [body] + [bpy.data.objects[f"WHEEL_{n}_STEER"] for n in WHEELS.values()]:
        o.parent = holder
        o.matrix_parent_inverse = Matrix()
    holder.scale = (scale,) * 3
    holder.location = (0, -(front + back) / 2 * scale, 0)
    bpy.context.view_layer.update()
    wheel = points_of(body, STEERING)
    wheel = wheel[np.abs(wheel[:, 0]) < 0.17] if len(wheel) else wheel
    low, high = (np.percentile(wheel, 1, axis=0), np.percentile(wheel, 99, axis=0)) if len(wheel) else (np.zeros(3), np.zeros(3))
    # Blender (x, y, z) is (x, z, -y) in the game; the face of the wheel looks to the driver, towards -Z.
    fits[car] = {"wheelLow": [round(float(v), 3) for v in (low[0], low[2], -high[1])], "wheelHigh": [round(float(v), 3) for v in (high[0], high[2], -low[1])]}
    box = np.array([g.matrix_world @ Vector(c) for g in groups for c in g.bound_box])
    print("CAR", car, "scale", round(scale, 3), "low", box.min(0).round(3), "high", box.max(0).round(3), "steering", fits[car],
          "materials", len({s.material for g in groups for s in g.material_slots}), flush=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in [holder, *holder.children_recursive]:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/{car}.glb", use_selection=True, export_format="GLB", export_animations=False, export_yup=True, export_image_format="AUTO", export_skins=False, export_morph=False)
json.dump(fits, open(f"{OUT}/fits.json", "w"), indent=1)
