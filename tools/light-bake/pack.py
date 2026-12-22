"""Turns the result of bake.py into the two small pictures the game loads. Values are stored as square roots.

  python3 pack.py <bake folder> <region.json> <out folder> <name>
"""
import json, sys
from pathlib import Path

import numpy as np
from PIL import Image

bake, region_file, out, name = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), sys.argv[4]
raw = np.load(bake / "ground.npy").astype(np.float32)
light, there = raw[..., 0], raw[..., 1] > 0.99
light = light / np.percentile(light[there], 98)  # 1 is open sky
weight = there.astype(np.float32)
value = np.where(there, light, 0)
for _ in range(60):  # spread the edges into the gaps, so filtering never picks up black
    if weight.min() > 0:
        break
    near = lambda a: a + np.roll(a, 1, 0) + np.roll(a, -1, 0) + np.roll(a, 1, 1) + np.roll(a, -1, 1)
    w = near(weight)
    value = np.where(weight > 0, value, near(value) / np.maximum(w, 1e-6))
    weight = np.where(w > 0, 1, 0).astype(np.float32)
value = np.where(weight > 0, value, 1)
store = lambda a: (np.sqrt(np.clip(a, 0, 1)) * 255 + 0.5).astype(np.uint8)
out.mkdir(parents=True, exist_ok=True)
Image.fromarray(store(value)[::-1]).convert("RGB").save(out / f"{name}-ground-b214.webp", quality=82, method=6)
volume = np.load(bake / "volume.npy")
Image.fromarray(store(volume).reshape(-1, volume.shape[2])).convert("RGB").save(out / f"{name}-volume-b214.webp", lossless=True, method=6)
print(volume.shape[::-1], [f"{p.name} {p.stat().st_size // 1000} KB" for p in out.glob(f"{name}*")])
