"""The sky of the Shanghai film as a panorama, with the sun in the middle.

usage: blender -b -P evening-sky.py -- <film scripts> <out.png> <width> <samples> <sun height>   (start it through the film's blender.sh)
"""
import sys
args = sys.argv[sys.argv.index("--") + 1:]
sys.path.insert(0, args[0])
from common import *  # noqa: E402,F403
import realism  # noqa: E402
from dress import grade  # noqa: E402

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.preferences.addon_enable(module="cycles")
out, width, samples, height = args[1], int(args[2]), int(args[3]), float(args[4])
c = camera("sky")
aim(c, Vector((0, 0, 2)), Vector((0, 10, 2)))
c.data.type = "PANO"; c.data.panorama_type = "EQUIRECTANGULAR"; c.data.dof.use_dof = False
sky(0, height, .16, 1.1)
realism.clouds(.75)
grade(bloom=.15, amount=0)
gpu(samples, width, width // 2)
still(out, "PNG")
