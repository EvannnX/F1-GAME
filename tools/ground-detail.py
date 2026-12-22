"""Two pictures that repeat over the whole track: the tone of old asphalt and mown grass, both without a seam.

  python3 -P tools/ground-detail.py pages-build212/assets
"""
import sys
import numpy as np
from PIL import Image, ImageDraw

SIZE = 1024
ASPHALT_M, GRASS_M = 8, 3.2     # what one repeat covers on the ground; keep in step with ground-detail-b216.js
BLADES, BLADE_M = 150_000, (.03, .085)
SOIL, SHADE, FRESH, DRY = (38, 40, 20), (56, 70, 28), (116, 134, 62), (150, 142, 84)
rng = np.random.default_rng(16)


def cloud(size, metres, longest, shortest, slope):
    """Noise that repeats without a seam, with patches between two sizes in metres. Mean 0, deviation 1."""
    f = np.hypot(*np.meshgrid(np.fft.fftfreq(size, metres / size), np.fft.fftfreq(size, metres / size)))
    with np.errstate(divide='ignore'):
        power = np.where((f > 1 / longest) & (f < 1 / shortest), f ** -slope, 0)
    field = np.fft.ifft2(np.fft.fft2(rng.normal(size=(size, size))) * power).real
    return field / field.std()


def asphalt():
    stones = np.sign(s := cloud(SIZE, ASPHALT_M, .07, .016, 0)) * np.abs(s) ** 1.3
    stains = np.minimum(cloud(SIZE, ASPHALT_M, 3, .12, 1.3) + .6, 0)
    tone = 128 + 7 * cloud(SIZE, ASPHALT_M, 4, .15, 1.5) + 21 * stones + 6 * stains
    return Image.fromarray(tone.clip(0, 255).astype('u1'))


def grass():
    big = SIZE * 2; px = big / GRASS_M
    picture = Image.new('RGB', (big, big), SOIL); pen = ImageDraw.Draw(picture)
    dry, lush = cloud(256, GRASS_M, 2, .1, 1.2), cloud(256, GRASS_M, 1.6, .08, 1)
    x, y = rng.random((2, BLADES)) * big; way = rng.normal(.6, 1.1, BLADES)
    reach = rng.uniform(*BLADE_M, BLADES) * px; dx, dy = np.cos(way) * reach, np.sin(way) * reach
    for i in range(BLADES):
        height = (i / BLADES) ** .8                       # drawn last = on top = in the light
        cell = int(y[i] / big * 256), int(x[i] / big * 256)
        tip = np.array(DRY if rng.random() < .10 + .07 * dry[cell] else FRESH) * (1 + .09 * lush[cell] + rng.normal(0, .12))
        colour = tuple(int(v) for v in np.clip(np.array(SHADE) * (1 - height) + tip * height, 0, 255))
        for ox in (0, -big) if x[i] + dx[i] > big else (0, big) if x[i] + dx[i] < 0 else (0,):
            for oy in (0, -big) if y[i] + dy[i] > big else (0, big) if y[i] + dy[i] < 0 else (0,):
                pen.line((x[i] + ox, y[i] + oy, x[i] + dx[i] + ox, y[i] + dy[i] + oy), colour, 3 if height > .5 else 4)
    return picture.resize((SIZE, SIZE), Image.LANCZOS)


out = sys.argv[1]
asphalt().save(f'{out}/ground-asphalt-b216.webp', quality=72, method=6)
grass().save(f'{out}/ground-grass-b216.webp', quality=70, method=6)
