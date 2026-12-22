"""Colours of the Shanghai film for a rendered picture, saved as webp.

usage: python3 film-grade.py <in.png> <out.webp> <width> <quality> [crop to w:h] [plain]
"plain" leaves out the darker corners, for panoramas.
"""
import sys
import numpy as np
from PIL import Image

CURVES = (((0, 0), (.25, .238), (.75, .772), (1, 1)), ((0, 0), (.5, .498), (1, 1)), ((0, .010), (.25, .260), (.75, .738), (1, .988)))
SATURATION = 1.22
CONTRAST = .10
VIGNETTE = .42

def grade(im, has_vignette=True):
    im = np.stack([np.interp(im[..., c], *zip(*CURVES[c])) for c in range(3)], -1)
    grey = (im @ (.299, .587, .114))[..., None]
    im = np.clip(grey + (im - grey) * SATURATION, 0, 1)
    im = np.clip(im + CONTRAST * (im - .5) * (1 - abs(2 * im - 1)), 0, 1)
    if not has_vignette: return im
    h, w = im.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    r = np.hypot((x - w / 2) / w, (y - h / 2) / h)
    return im * (1 - VIGNETTE * np.clip(r - .32, 0, 1) ** 1.3)[..., None]

source, out, width, quality, *options = sys.argv[1:]
picture = Image.open(source).convert("RGB")
for option in options:
    if ":" not in option: continue
    a, b = map(float, option.split(":"))
    w, h = picture.size
    tall = round(w * b / a)
    picture = picture.crop((0, (h - tall) // 2, w, (h - tall) // 2 + tall)) if tall < h else picture.crop(((w - round(h * a / b)) // 2, 0, (w + round(h * a / b)) // 2, h))
picture = picture.resize((int(width), round(int(width) * picture.height / picture.width)), Image.LANCZOS)
image = grade(np.asarray(picture, float) / 255, "plain" not in options)
Image.fromarray((np.clip(image, 0, 1) * 255 + .5).astype("u1")).save(out, quality=int(quality), method=6)
