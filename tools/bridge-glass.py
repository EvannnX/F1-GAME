"""One bay of the glass front on the wing buildings across the Shanghai main straight: window bars in front, the
diagonal trusses of the hall behind. Repeats sideways every 5.4 m; 10.8 m high.

  python3 -P tools/bridge-glass.py pages-build212/assets/bridge-glass-b216.webp
"""
import sys
import numpy as np
from PIL import Image

W, H, SMOOTH = 256, 512, 4
BAY, TALL = 5.4, 10.8
GLASS, TRUSS, BAR = (.045, .10, .092), (.12, .18, .17), (.42, .45, .45)   # linear, as in the film

x, y = np.meshgrid((np.arange(W * SMOOTH) + .5) / (W * SMOOTH) * BAY, (np.arange(H * SMOOTH) + .5) / (H * SMOOTH) * TALL)
bars = (np.abs((x + .45) % .9 - .45) < .04) | (np.abs((y + .36) % .72 - .36) < .03)
zigzag = np.abs(np.abs(x - BAY / 2) - np.abs((y + BAY) % (2 * BAY) - BAY) / 2) < .2
linear = np.where(bars[..., None], BAR, np.where(zigzag[..., None], TRUSS, GLASS))
linear = linear.reshape(H, SMOOTH, W, SMOOTH, 3).mean((1, 3))
srgb = np.where(linear <= .0031308, linear * 12.92, 1.055 * linear ** (1 / 2.4) - .055)
Image.fromarray((srgb * 255).round().astype('u1')).save(sys.argv[1], quality=85, method=6)
