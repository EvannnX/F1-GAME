"""Turns the result of sun.py into the two pictures the game loads, and prints what sun-shadow-b216.js needs to know.

  python3 pack_sun.py <bake folder> <racing line.json> <out folder> <name>

Red is the sun, green the rubber that cars leave on their line.
"""
import json, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

LEVELS = 15  # steps of grey: enough for a soft edge, and the file stays small
RUBBER_WIDTH_M = 3.4
RUBBER_SOFT_M = 1.1
CORNER_RADIUS_M = 90  # tighter corners than this carry the most rubber
RUBBER_MIN, RUBBER_MAX = 0.45, 1.0

bake, line_file, out, name = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4]
info = json.loads((bake / "info.json").read_text())
raw = np.load(next(bake.glob("ground-*.npz")))
value, there = raw["value"].astype(np.float32) / 255, raw["there"]
weight = there.astype(np.float32)
near = lambda a: a + np.roll(a, 1, 0) + np.roll(a, -1, 0) + np.roll(a, 1, 1) + np.roll(a, -1, 1)
for _ in range(12):  # spread the edges into the gaps, so filtering never picks up black
    total = near(weight)
    value = np.where(weight > 0, value, near(value * weight) / np.maximum(total, 1e-6))
    weight = (total > 0).astype(np.float32)
value = np.where(weight > 0, value, 1)

rows, columns = value.shape
scale = columns / info["size"][0]
points = np.array(json.loads(line_file.read_text())["points"], float)[:, :2]
place = (points - np.array(info["centre"]) + np.array(info["size"]) / 2) * scale
before, after = np.roll(points, 4, 0), np.roll(points, -4, 0)
a, b = points - before, after - points
bend = np.abs(np.arctan2(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0], (a * b).sum(1))) / np.maximum(np.hypot(*b.T), 1e-3)
load = np.clip(bend * CORNER_RADIUS_M, 0, 1)
load = np.convolve(np.r_[load[-12:], load, load[:12]], np.ones(25) / 25, "valid")
rubber = Image.new("L", (columns, rows))
pen = ImageDraw.Draw(rubber)
for i in range(len(place)):
    strength = int(255 * (RUBBER_MIN + (RUBBER_MAX - RUBBER_MIN) * load[i]))
    pen.line([tuple(place[i]), tuple(place[(i + 1) % len(place)])], fill=strength, width=round(RUBBER_WIDTH_M * scale))
rubber = np.asarray(rubber.filter(ImageFilter.GaussianBlur(RUBBER_SOFT_M * scale)), np.float32) / 255

steps = lambda a: (np.round(np.clip(a, 0, 1) * LEVELS) * (255 // LEVELS)).astype(np.uint8)
out.mkdir(parents=True, exist_ok=True)
picture = np.stack([steps(value), steps(rubber), np.zeros_like(value, np.uint8)], -1)
Image.fromarray(picture).save(out / f"{name}-sun-ground-b216.webp", lossless=True, method=6)
volume = np.load(bake / "volume.npy")
Image.fromarray(steps(volume).reshape(-1, volume.shape[2])).convert("RGB").save(out / f"{name}-sun-volume-b216.webp", lossless=True, method=6)
print(json.dumps(info), picture.shape, [f"{p.name} {p.stat().st_size // 1000} KB" for p in out.glob(f"{name}-sun*")])
