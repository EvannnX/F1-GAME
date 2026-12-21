"""Builds pages-build212/assets/cockpit-wheel-b213.glb: steering wheel, display, shift LEDs and gloved hands for the first-person view.

usage: Blender -b -P build-cockpit-wheel.py -- --modules=<dir whose node_modules holds @gltf-transform, meshoptimizer, sharp>
                                              [--out=x.glb] [--work=<scratch dir>] [--quick]
The gloves are a signed distance field (bones, panels, seams, folds) that is carved by the grip and the shift paddle,
so contact is exact; it is meshed with OpenVDB, simplified with meshoptimizer and its detail baked to a normal map.
Modelling space ("D"): millimetres as the driver sees it, x right, y up, z toward the driver. The export is metres with
+X to the driver's left, +Y up, +Z along the steering column away from the driver.
"""
import os, shutil, subprocess, sys, tempfile, time
import numpy as np
F = np.float32

ARGS = dict(a[2:].split('=', 1) for a in sys.argv if a.startswith('--') and '=' in a)
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = ARGS.get('out') or os.path.normpath(os.path.join(HERE, '../../pages-build212/assets/cockpit-wheel-b213.glb'))
MODULES = ARGS.get('modules') or os.getcwd()
WORK = ARGS.get('work') or tempfile.mkdtemp(prefix='cockpit-wheel-')
NODE = shutil.which('node') or '/opt/homebrew/bin/node'
HAND_TRIS = 11000

def norm(v):
    v = np.asarray(v, float); return v / np.linalg.norm(v)

# ---------------------------------------------------------------- grip
GRIP_V   = np.array([-88, -80, -60, -35, -10, 15, 40, 60, 75], float)
GRIP_CU  = np.array([-117.5, -119, -121.5, -122.5, -122.5, -121.5, -119, -114.5, -109], float)
GRIP_CW  = np.array([1, 1, 0, 0, 0, 0, 0, 0, 0], float)
GRIP_A   = np.array([13.5, 14.5, 15.5, 16, 16, 15.5, 15.5, 16, 16], float)
GRIP_B   = np.array([14, 15, 16.5, 17.5, 18, 17.5, 15.2, 9.0, 7], float)
GRIP_N = 2.35
FINGER_V = (31.0, 10.0, -10.5, -29.5)

def smooth_interp(v, xs, ys):
    """Catmull-Rom style cubic through the section table."""
    m = np.gradient(ys, xs)
    v = np.clip(v, xs[0], xs[-1])
    i = np.clip(np.searchsorted(xs, v) - 1, 0, len(xs) - 2)
    h = xs[i + 1] - xs[i]; t = (v - xs[i]) / h
    return ((2*t**3 - 3*t**2 + 1)*ys[i] + (t**3 - 2*t**2 + t)*h*m[i]
            + (-2*t**3 + 3*t**2)*ys[i + 1] + (t**3 - t**2)*h*m[i + 1])

def grip_section(v):
    cu, cw, a, b = (smooth_interp(v, GRIP_V, t) for t in (GRIP_CU, GRIP_CW, GRIP_A, GRIP_B))
    groove = sum(np.exp(-((v - f) / 6.0)**2) for f in FINGER_V)
    return cu, cw, a, b, groove

def grip_radius(v, ang):
    """Distance from the section centre to the surface at polar angle ang (u,w plane)."""
    cu, cw, a, b, groove = grip_section(v)
    c, s = np.abs(np.cos(ang)), np.abs(np.sin(ang))
    r = ((c / a)**GRIP_N + (s / b)**GRIP_N)**(-1 / GRIP_N)
    rear = np.clip(-np.sin(ang), 0, 1)
    return r - 1.3 * groove * rear + 0.5 * rear

def grip_sdf(P):
    v = P[:, 1]
    cu, cw, *_ = grip_section(v)
    x, y = P[:, 0] - cu, P[:, 2] - cw
    return (np.hypot(x, y) - grip_radius(v, np.arctan2(y, x))) * 0.95

# ---------------------------------------------------------------- skeleton
WRIST = np.array([-128.0, -46, 54.5]); WRIST_DIR = norm([-.12, -.35, .93])
CUFF_R = 38.0
LENS  = ((40, 25, 21), (42, 27, 21), (40, 26, 20), (33, 20, 18))
RADII = ((11.3, 10.2, 9.4, 8.3), (11.5, 10.4, 9.5, 8.4), (11.0, 9.8, 9.0, 8.0), (10.0, 8.9, 8.2, 7.4))
MCP   = np.array([(-146.5, 32.0, -17), (-148.2, 11.5, -16), (-148.2, -10, -13), (-147.6, -29.5, -9)], float)
THUMB = np.array([(-124, -17, 40), (-120, 10, 31.5), (-106, 32, 29.5), (-84, 43.5, 22.6)], float)
THUMB_R = (14.5, 12.6, 11.0, 9.0)

def wrap_finger(k):
    """Bend the finger so each phalanx lies tangent to the grip."""
    pts = [MCP[k]]; v = MCP[k][1]
    cu, cw, a, b, _ = (float(x) for x in grip_section(np.array(FINGER_V[k])))
    for j, L in enumerate(LENS[k]):
        p = pts[-1]; r = 0.5 * (RADII[k][j] + RADII[k][j + 1])
        best = None
        for ang in np.linspace(-2.2, 2.4, 921):            # first direction (clockwise to ccw) that clears the grip
            q = p + L * np.array([np.cos(ang), 0, np.sin(ang)])
            s = p + (q - p) * np.linspace(0.05, 1, 24)[:, None]
            s[:, 1] = FINGER_V[k]
            clear = (grip_sdf(s[7:]) - r).min()
            if clear < -0.5 and best is not None: break
            if clear >= -0.5: best = ang
        q = p + L * np.array([np.cos(best), 0, np.sin(best)])
        q[1] = p[1] + (FINGER_V[k] - p[1]) * 0.7 - (0 if k == 0 else (1.5, 5.5, 8.0)[j] * (1, 1, .75)[k - 1])
        pts.append(q)
    return np.array(pts)

def skeleton():
    fingers = [wrap_finger(k) for k in range(4)]
    # the index finger leaves the grip and rests along the back of the shift paddle
    f = fingers[0]
    f[1][2] = -33.6; f[2] = f[1] + norm([1, .03, .02]) * LENS[0][1]; f[3] = f[2] + norm([1, .0, .07]) * LENS[0][2]
    return fingers

FINGERS = skeleton()

# ---------------------------------------------------------------- primitives
def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * h * k / 6

def smax(a, b, k): return -smin(-a, -b, k)

def seg(P, a, b):
    ab = (b - a).astype(F); pa = P - a.astype(F)
    t = np.clip(pa @ ab / F(ab @ ab), 0, 1)
    return t, pa - t[:, None] * ab

def cone(P, a, b, ra, rb):
    t, r = seg(P, a, b)
    return np.sqrt((r * r).sum(1)) - (ra + (rb - ra) * t)

def frame_hand():
    mid = MCP.mean(0); base = WRIST - WRIST_DIR * 16
    ax = norm(mid - base); rad = norm(MCP[0] - MCP[3]); rad = norm(rad - ax * (rad @ ax))
    dors = np.cross(rad, ax)
    if dors[0] > 0: dors = -dors
    return base, ax, rad, dors
BASE, AX, RAD, DORS = frame_hand()
CARPAL = [BASE + AX * 4 + RAD * r + DORS * d for r, d in ((15, 3), (5.5, 6), (-5, 6), (-14.5, 2))]

def lattice_noise(P, scale, seed):
    rng = np.random.default_rng(seed); N = 32
    g = rng.uniform(-1, 1, (N, N, N)).astype(F)
    q = P / scale + 100.0; i = np.floor(q).astype(int); f = q - i; f = f * f * (3 - 2 * f); i %= N; j = (i + 1) % N
    x, y, z = f.T
    c = lambda a, b, d: g[a, b, d]
    l = lambda a, b, t: a + (b - a) * t
    return l(l(l(c(i[:,0],i[:,1],i[:,2]), c(j[:,0],i[:,1],i[:,2]), x), l(c(i[:,0],j[:,1],i[:,2]), c(j[:,0],j[:,1],i[:,2]), x), y),
             l(l(c(i[:,0],i[:,1],j[:,2]), c(j[:,0],i[:,1],j[:,2]), x), l(c(i[:,0],j[:,1],j[:,2]), c(j[:,0],j[:,1],j[:,2]), x), y), z)

def finger_sdf(P, k):
    J, R = FINGERS[k], RADII[k]
    d = None
    for j in range(3):
        c = cone(P, J[j], J[j + 1], R[j], R[j + 1] if j < 2 else R[3])
        d = c if d is None else smin(d, c, 2.5)
    out = norm(J[1] - (J[0] + J[2]) / 2)
    return smin(d, np.linalg.norm(P - (J[1] + out * 1.0).astype(F), axis=1) - R[1] * 1.0, 3.0)

def thumb_sdf(P):
    J, R = THUMB, THUMB_R
    d = cone(P, J[0], J[1], R[0], R[1])
    d = smin(d, cone(P, J[1], J[2], R[1] * .97, R[2]), 4)
    mid = J[2] + (J[3] - J[2]) * .55
    d = smin(d, cone(P, J[2], mid, R[2], R[2] * .97), 3)
    tip = cone(P, mid, J[3], R[2] * 1.0, R[3]); n = _dorsal(J[2], J[3], (-.25, .25, 1)).astype(F)
    tip = smax(tip, (P - J[3].astype(F)) @ n - 7.6, 3.5)                    # flatter over the nail
    return smin(d, tip, 4)

def mass_sdf(P):
    d = None
    for k in range(4):
        c = cone(P, CARPAL[k], MCP[k], 12.5, RADII[k][0] + .4)
        d = c if d is None else smin(d, c, 9)
    thenar = cone(P, BASE + AX * 6 + RAD * 8 - DORS * 10, THUMB[1] - np.array([3, 3, 1.]), 17, 12.5)
    hypo = cone(P, BASE + AX * 4 - RAD * 14 - DORS * 5, MCP[3] - AX * 16 - DORS * 4, 14, 12)
    d = smin(d, thenar, 12); d = smin(d, hypo, 10)
    # thumb-index web
    web = cone(P, THUMB[1] - np.array([7, 2, 4.]), MCP[0] - AX * 14 + RAD * 1, 10.5, 10)
    return smin(d, web, 13)

def cuff_coords(P):
    q = P - WRIST.astype(F); s = q @ WRIST_DIR.astype(F)
    r = np.sqrt(np.maximum((q * q).sum(1) - s * s, 0))
    return s, r

PADDLE_LO, PADDLE_HI = np.array([-103., 14, -23.4]), np.array([-40., 58, -21.4])
def paddle_sdf(P):
    c, e = (PADDLE_LO + PADDLE_HI) / 2, (PADDLE_HI - PADDLE_LO) / 2
    return np.linalg.norm(np.maximum(np.abs(P - c.astype(F)) - e.astype(F), 0), axis=1) + np.minimum((np.abs(P - c.astype(F)) - e.astype(F)).max(1), 0)

def cuff_outer(s): return np.interp(s, [-34, -22, -10, 0], [32.5, 34.5, 36.8, CUFF_R]).astype(F)

def base_sdf(P):
    fing = None
    for k in range(4):
        f = finger_sdf(P, k); fing = f if fing is None else smin(fing, f, 1.6)
    m = mass_sdf(P)
    d = smin(m, fing, 7)
    d = smin(d, thumb_sdf(P), 6)
    s, r = cuff_coords(P)
    cuff = smax((r - cuff_outer(s)) * .97, np.maximum(s, -34 - s), 3)
    return smin(d, cuff, 8)

def finish(P, d):
    """Contact and hollow cuff."""
    s, r = cuff_coords(P)
    d = np.maximum(d, s - 0)
    d = smin(d, np.hypot(r - CUFF_R + .6, s + 1.2) - 1.3, 1.0)               # rolled hem
    d = smax(d, -np.maximum(r - (cuff_outer(s) - 2.4), -20 - s), 1.0)
    d = smax(d, -(grip_sdf(P) - 0.35), 1.2)
    d = smax(d, -(paddle_sdf(P) - 0.3), 1.0)
    return d

# ---------------------------------------------------------------- glove detail
def _dorsal(a, b, toward): t = norm(b - a); o = np.asarray(toward, float); return norm(o - t * (o @ t))

def bones():
    """(a, b, radius, dorsal, arclength at a, kind) for every segment that carries glove panels."""
    out = []
    for k in range(4):
        J = FINGERS[k]; s = 0
        for j in range(3):
            mid = (J[j] + J[j + 1]) / 2; cu, cw, *_ = grip_section(np.array(mid[1]))
            out.append((J[j], J[j + 1], RADII[k][j], _dorsal(J[j], J[j + 1], mid - np.array([cu, mid[1], cw])), s, 'finger')); s += LENS[k][j]
    s = 0
    for j in range(3):
        out.append((THUMB[j], THUMB[j + 1], THUMB_R[j], _dorsal(THUMB[j], THUMB[j + 1], (-.25, .25, 1)), s, 'thumb')); s += np.linalg.norm(THUMB[j + 1] - THUMB[j])
    for k in range(4): out.append((CARPAL[k], MCP[k], 12.5, DORS, 0, 'palm'))
    return out
BONES = bones()

def panel_coords(P):
    """Blend local bone frames: h = height above the seam plane, s = length along, wt = thumb share, wp = palm share."""
    ds, hs, ss, kinds = [], [], [], []
    for a, b, r, n, s0, kind in BONES:
        t, res = seg(P, a, b)
        ds.append(np.sqrt((res * res).sum(1)) - r); hs.append(res @ n.astype(F))
        ss.append(s0 + t * np.linalg.norm(b - a)); kinds.append(kind)
    ds = np.stack(ds); w = np.exp(-(ds - ds.min(0)) / 1.6); w /= w.sum(0)
    kinds = np.array(kinds)
    return ((w * np.stack(hs)).sum(0), (w * np.stack(ss)).sum(0), w[kinds == 'thumb'].sum(0), w[kinds == 'palm'].sum(0))

def softmin(fs, k):
    """Minimum with rounded corners."""
    fs = np.stack(fs); m = fs.min(0); return m - k * np.log(np.exp(-(fs - m) / k).sum(0))

def strap_tab(P, cs):
    """Closing tab of the wrist strap: > 0 (mm) on the overlapping end, on the side the driver sees."""
    q = P - WRIST.astype(F); e1 = norm(np.cross(WRIST_DIR, [1, 0, 0])); e1 = e1 if e1[1] > 0 else -e1; e2 = np.cross(WRIST_DIR, e1)
    arc = np.arctan2(q @ e2.astype(F), q @ e1.astype(F)) * 35.0
    return softmin([24 - np.abs(arc + 6), 6.8 - np.abs(cs + 21.5)], .9)

def fields(P):
    """Signed panel functions in mm: palm > 0 on palm leather, accent > 0 on the team-coloured panels."""
    h, s, wt, wp = panel_coords(P)
    q = P - BASE.astype(F); a, r, u = q @ AX.astype(F), q @ RAD.astype(F), q @ DORS.astype(F)
    cs, cr = cuff_coords(P)
    tip = np.clip((s - 40) / 16, 0, 1) * (1 - wt) * (1 - wp)               # fingertips are mostly glove cloth
    palm = -h - 2.5 - 5.0 * wp - 4.5 * tip
    palm = np.minimum(palm, -(cs + 33))                                   # the palm leather stops at the strap
    strap = np.minimum(np.maximum(5.5 - np.abs(cs + 21.5), strap_tab(P, cs)), cr - cuff_outer(cs) + 1.5)
    palm = np.maximum(palm, np.minimum(cuff_outer(cs) - 1.6 - cr, cs + 24))        # dark lining inside the cuff
    back = softmin([a - 31 - .12 * r, 60 - a + .12 * r, 18 - np.abs(r + 1), u - 4], 1.7) - 8 * (1 - wp)
    stripe = softmin([h - 7.2, s - 33, 56.5 - s], 1.3) - 12 * (1 - wt)
    return palm, np.maximum.reduce([strap, back, stripe]), (h, s, wt, wp, a, r, cs)

def ridge(f, w): return np.exp(-(f / w)**2)

def detail_height(P):
    """Outward displacement in mm: seams, stitches, raised panels, folds, cloth noise."""
    palm, acc, (h, s, wt, wp, a, r, cs) = fields(P)
    n1, n2 = lattice_noise(P, 7.5, 1), lattice_noise(P, 3.2, 2)
    body = 1 / (1 + np.exp(np.clip((cs + 36) * 1.5, -30, 30)))            # 1 on the hand, 0 on the cuff
    stitch = .6 + .4 * np.tanh(3 * np.sin(2 * np.pi * np.where(wp > .5, a + r, s) / 2.8))
    z = body * ridge(palm, .75) * (.45 + .35 * stitch) - body * .25 * (ridge(palm - 1.8, .6) + ridge(palm + 1.8, .6))
    z += .55 / (1 + np.exp(np.clip(-acc / .22, -30, 30)))                 # raised accent panels
    z -= .28 * ridge(acc - 1.9, .35) * (np.sin(2 * np.pi * (a + r + s + cs) / 2.6) > -.35)
    gusset = 1.6 * np.log((wt + 1e-5) / (1 - wt + 1e-5))                   # seam where the thumb is sewn in
    z += body * ridge(gusset, 1.0) * (.35 + .3 * np.tanh(3 * np.sin(2 * np.pi * (a + r) / 2.8))) - body * .22 * (ridge(gusset - 2.6, .9) + ridge(gusset + 2.6, .9))
    tab = strap_tab(P, cs); z += .7 / (1 + np.exp(np.clip(-tab / .2, -30, 30))) - .3 * ridge(tab - 1.6, .35) * (np.sin(2 * np.pi * (a + r + s + cs) / 2.6) > -.35)
    crease = lambda x, c, w, amp: -amp * ridge(x - c, w)
    warp = 1.4 * n1
    for c, w, amp in ((58, .8, .55), (62.5, .9, .8), (67, .8, .5), (30, 1.1, .7), (35.5, 1.0, .45)):   # thumb joints
        z += wt * np.clip((h + 6) / 8, 0, 1) * crease(s + warp, c, w, amp)
    for c, w, amp in ((-38, 1.2, .9), (-43, 1.3, .8), (-49, 1.5, .5)):     # wrist folds above the strap
        z += (.5 + .5 * np.clip(n1 * 2, -1, 1)) * crease(cs + 2.2 * n1, c, w, amp)
    for k in range(4):                                                    # folds fanning out of the bent finger joints
        J = FINGERS[k]; R = RADII[k]
        for j, reach in ((1, 15), (2, 12)):
            q = P - J[j].astype(F); e1 = norm(J[j] - (J[j - 1] + J[j + 1]) / 2); e2 = np.cross(e1, norm([0, 1, 0])); e2 = norm(e2)
            x, y = q @ e1.astype(F), q @ e2.astype(F); rr = np.sqrt((q * q).sum(1)); lat = np.abs(q[:, 1]) / R[j]
            fall = np.clip((reach - rr) / 5, 0, 1) * np.clip(lat * 1.6 - .5, 0, 1) * np.clip((4 - x) / 5, 0, 1)
            z += -.6 * fall * np.maximum(0, np.cos(np.arctan2(y, -x) * 5 + n1 * 1.5))**4
    z += body * (.28 * n1 + .12 * n2) * (1 - .5 * ridge(palm, 3))
    inner = np.clip((-5.2 - cs) / .5, 0, 1)
    z -= .45 * ridge(cs + 6.0, .45) + .12 * (1 - inner) * (1 + np.sin(2 * np.pi * cs / 1.5))         # cuff hem and ribbing
    rows = np.sin(np.pi * s / 1.9) * np.sin(np.pi * (P[:, 1]) / 1.9)       # silicone print on the palm leather
    z += body * .3 * np.clip(palm / 2 - 1, 0, 1) * np.clip(rows * 3, 0, 1)
    return z

def hand_sdf(P, detail=True):
    d = base_sdf(P)
    if detail:
        near = np.abs(d) < 4
        if near.any(): d = d.copy(); d[near] -= detail_height(P[near]).astype(F)
    return finish(P, d)

# ---------------------------------------------------------------- meshing
def polygonize(field, lo, hi, h):
    """Evaluate field only in blocks near the surface, then mesh with OpenVDB."""
    import openvdb
    B = 16
    n = (np.ceil((np.array(hi) - lo) / h / B).astype(int)) * B
    vol = np.full(n, 5.0, F)
    nb = n // B
    idx = np.stack(np.meshgrid(*[np.arange(x) for x in nb], indexing='ij'), -1).reshape(-1, 3)
    cen = np.array(lo) + (idx * B + B / 2) * h
    dc = np.concatenate([field(c.astype(F)) for c in np.array_split(cen, max(1, len(cen) // 200000))])
    reach = B * h * .9 + 3
    for (i, j, k), d in zip(idx[dc < -reach], dc[dc < -reach]): vol[i*B:i*B+B, j*B:j*B+B, k*B:k*B+B] = -5
    act = idx[np.abs(dc) <= reach]
    loc = np.stack(np.meshgrid(*[np.arange(B)] * 3, indexing='ij'), -1).reshape(-1, 3)
    for chunk in np.array_split(act, max(1, len(act) // 200)):
        P = (np.array(lo) + ((chunk[:, None] * B + loc[None]) * h)).reshape(-1, 3).astype(F)
        D = np.clip(field(P), -5, 5).reshape(len(chunk), B, B, B)
        for (i, j, k), dd in zip(chunk, D): vol[i*B:i*B+B, j*B:j*B+B, k*B:k*B+B] = dd
    g = openvdb.FloatGrid(5.0); g.copyFromArray(vol)
    pts, tri, quad = g.convertToPolygons(0.0, 0.0)
    quad = quad[:, ::-1]
    V, T = np.array(lo) + pts * h, np.concatenate([tri.reshape(-1, 3)] + [quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]])
    vol = np.einsum('ij,ij->', V[T[:, 0]], np.cross(V[T[:, 1]], V[T[:, 2]]))
    print('volume sign', np.sign(vol)); return V, T if vol > 0 else T[:, ::-1]

# ================================================================ wheel parts (mm, D space)
import bpy, bmesh, math
from mathutils import Matrix, Vector

FACE_Z, BACK_Z = 12.0, -10.0
CARBON_TILE, GRIP_TILE = 12.0, 18.0
SCREEN_C, SCREEN_W, SCREEN_H = (0.0, 29.0), 94.0, 56.4
PARTS = {}                                                    # material name -> bmesh

def part(mat):
    if mat not in PARTS:
        PARTS[mat] = bmesh.new(); PARTS[mat].loops.layers.uv.new('UVMap')
    return PARTS[mat]

def commit(bm, mat, tile=None, angle=35):
    """Box-project UVs, mark sharp edges and append to the material bucket."""
    uv = bm.loops.layers.uv.get('UVMap') or bm.loops.layers.uv.new('UVMap')
    bm.normal_update()
    if tile:
        for f in bm.faces:
            n = f.normal; ax = max(range(3), key=lambda i: abs(n[i])); a, b = [(1, 2), (0, 2), (0, 1)][ax]
            for l in f.loops: l[uv].uv = (l.vert.co[a] / tile, l.vert.co[b] / tile)
    for f in bm.faces: f.smooth = True
    for e in bm.edges: e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(3.0) < math.radians(angle)
    me = bpy.data.meshes.new('tmp'); bm.to_mesh(me); bm.free(); part(mat).from_mesh(me); bpy.data.meshes.remove(me)

def round_poly(pts, seg=5):
    """Polygon [(x, y, radius)] with filleted corners, counter-clockwise."""
    out, n = [], len(pts)
    for i in range(n):
        p, a, b = (np.array(pts[j % n][:2], float) for j in (i, i - 1, i + 1)); r = pts[i][2]
        if r <= 0: out.append(tuple(p)); continue
        da, db = norm(a - p), norm(b - p); half = math.acos(np.clip(da @ db, -1, 1)) / 2
        t = min(r / math.tan(half), .49 * min(np.linalg.norm(a - p), np.linalg.norm(b - p))); r = t * math.tan(half)
        c = p + norm(da + db) * (r / math.sin(half)); v0, v1 = p + da * t - c, p + db * t - c
        a0 = math.atan2(v0[1], v0[0]); d = (math.atan2(v1[1], v1[0]) - a0 + math.pi) % (2 * math.pi) - math.pi
        out += [(c[0] + r * math.cos(a0 + d * k / seg), c[1] + r * math.sin(a0 + d * k / seg)) for k in range(seg + 1)]
    area = sum(out[i - 1][0] * out[i][1] - out[i][0] * out[i - 1][1] for i in range(len(out)))
    return out if area > 0 else out[::-1]

def mirror(pts): return [(-x, *r) for x, *r in pts][::-1]
def rect(cx, cy, w, h, r): return [(cx - w/2, cy - h/2, r), (cx + w/2, cy - h/2, r), (cx + w/2, cy + h/2, r), (cx - w/2, cy + h/2, r)]

def offset_poly(p, d):
    """Inset a dense CCW polygon by d using averaged edge normals."""
    p = np.array(p); e = np.roll(p, -1, 0) - p; e /= np.linalg.norm(e, axis=1)[:, None]
    n = np.stack([-e[:, 1], e[:, 0]], 1); m = n + np.roll(n, 1, 0)
    m /= np.maximum((m * n).sum(1), .35)[:, None]
    return p + m * d

def stack(loops, mat, cap0=True, cap1=True, tile=None, angle=35, xf=None):
    """Skin a list of equal-length CCW loops [(poly, z)] from back to front."""
    bm = bmesh.new(); rings = [[bm.verts.new((*q, z)) for q in p] for p, z in loops]
    for a, b in zip(rings, rings[1:]):
        for i in range(len(a)): j = (i + 1) % len(a); bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap0: bm.faces.new(rings[0][::-1])
    if cap1: bm.faces.new(rings[-1])
    if xf is not None: bm.transform(xf)
    commit(bm, mat, tile, angle)

def prism(pts, z0, z1, mat, bevel=1.0, seg=2, tile=None, corner=5, xf=None, angle=35):
    p = round_poly(pts, corner); arc = [(bevel * (1 - math.sin(t)), bevel * (1 - math.cos(t))) for t in np.linspace(0, math.pi / 2, seg + 1)]
    back = [(offset_poly(p, i), z0 + h) for i, h in arc]
    front = [(offset_poly(p, i), z1 - h) for i, h in arc[::-1]]
    stack(back + front, mat, tile=tile, xf=xf, angle=angle)

def frame(outer, inner, z0, z1, floor, mat, bevel=1.0):
    """Raised bezel with an opening that steps down to `floor`."""
    o, i = round_poly(outer, 5), round_poly(inner, 5)
    stack([(o, z0), (o, z1 - bevel), (offset_poly(o, bevel * .3), z1 - bevel * .3), (offset_poly(o, bevel), z1),
           (offset_poly(i, -.7), z1), (i, z1 - .6), (i, floor)], mat, False, False)

def lathe(prof, n, mat, at=(0, 0), mod=None, angle=35, cap0=False, cap1=True, xf=None):
    """Revolve [(r, z)] about the axis through `at`; mod(angle, ring) scales the radius."""
    t = np.arange(n) * 2 * math.pi / n
    loops = []
    for k, (r, z) in enumerate(prof):
        rr = r * (np.array([mod(a, k) for a in t]) if mod else 1.0)
        loops.append((np.stack([at[0] + rr * np.cos(t), at[1] + rr * np.sin(t)], 1), z))
    stack(loops, mat, cap0, cap1, angle=angle, xf=xf)

ATLAS_W, ATLAS_H = 1024, 512
def decal(cx, cy, w, h, z, cell, rot=0.0):
    """Quad showing the atlas cell (x, y, w, h in px, origin bottom-left)."""
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap')
    q = [(-w/2, -h/2), (w/2, -h/2), (w/2, h/2), (-w/2, h/2)]; c, s = math.cos(rot), math.sin(rot)
    f = bm.faces.new([bm.verts.new((cx + x*c - y*s, cy + x*s + y*c, z)) for x, y in q])
    for l, (a, b) in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        l[uv].uv = ((cell[0] + a * cell[2]) / ATLAS_W, (cell[1] + b * cell[3]) / ATLAS_H)
    commit(bm, 'label')

# label text, centre, colour key; the atlas gives every label one 128 x 48 cell
LABELS = [('PIT', (-92, 77.6), 'w'), ('N', (-67.5, 53.6), 'w'), ('RADIO', (-67.5, 30.4), 'w'), ('DRS', (92, 77.6), 'w'), ('BOX', (67.5, 53.6), 'w'),
          ('OT', (67.5, 30.4), 'w'), ('BB-', (-55, -27.4), 'w'), ('OK', (-19, -27.4), 'w'), ('SET', (19, -27.4), 'w'), ('BB+', (55, -27.4), 'w'),
          ('BBAL', (-67.5, 0.6), 'b'), ('DIFF', (67.5, 0.6), 'y'), ('ERS', (-43, -79.6), 'b'), ('MODE', (0, -81.4), 'r'), ('TYRE', (43, -79.6), 'y')]
BUTTONS = [(-92, 66, 'red'), (-67.5, 65.5, 'green'), (-67.5, 42.0, 'blue'), (92, 66, 'green'), (67.5, 65.5, 'yellow'), (67.5, 42.0, 'red'),
           (-55, -15.5, 'white'), (-19, -15.5, 'blue'), (19, -15.5, 'yellow'), (55, -15.5, 'white')]
DIALS = [(-43, -57, 17.2, 9.6, 'blue', 30), (0, -57, 19.0, 10.6, 'red', 0), (43, -57, 17.2, 9.6, 'yellow', -60)]
THUMB_DIALS = [(-67.5, 14.0, 10.2, 6.6, 'blue', 60), (67.5, 14.0, 10.2, 6.6, 'yellow', -30)]

SHADOW_CELL, STRIP_CELL = (12, 198, 104, 104), (140, 202, 40, 96)
def label_cell(i): return (8 + (i % 7) * 144, 8 + (i // 7) * 60, 136, 52)
def dial_cell(i): return (8 + i * 200, 312, 192, 192)

BODY_R = [(0, 86, 0), (96, 86, 12), (126, 76, 12), (133, 60, 7), (127, 53, 5), (104, 51, 8), (88, 36, 12), (79, 14, 16), (77, -40, 20), (70, -74, 14), (56, -86, 12), (0, -86, 0)]

def build_body():
    half = BODY_R[1:-1]
    body = [(x, y, r) for x, y, r in half] + [(-x, y, r) for x, y, r in half][::-1]
    prism(body, BACK_Z, FACE_Z, 'carbon', bevel=3.0, seg=3, tile=CARBON_TILE, corner=6)
    # raised control fascia around the display and below it
    lower = [(58, -5, 4), (71, -10, 6), (69, -42, 14), (61, -76, 10), (48, -82.5, 8)]
    prism([(x, y, r) for x, y, r in lower] + [(-x, y, r) for x, y, r in lower][::-1], FACE_Z - .5, FACE_Z + 1.4, 'carbon', bevel=1.0, seg=2, tile=CARBON_TILE)
    frame(rect(0, 34.6, 112, 77.4, 6), rect(*SCREEN_C, SCREEN_W - .4, SCREEN_H - .4, 1.2), FACE_Z - .5, FACE_Z + 4.6, FACE_Z + 2.4, 'rubber', 1.6)

def build_controls():
    top = FACE_Z
    for x, y, col in BUTTONS:
        z = top + (1.4 if y < 0 else 0)
        shoulder = abs(x) > 80; r = 4.9 if shoulder else 4.6 if y > 0 else 4.1; g = 4.4 if shoulder else 2.6      # taller guards where a thumb could brush past
        lathe([(r + 2.0, z - .3), (r + 2.0, z + g - .5), (r + 1.6, z + g), (r + .75, z + g), (r + .5, z + g - .4), (r + .5, z + .4)], 20, 'metal' if shoulder else 'rubber', (x, y), cap1=False)
        lathe([(r, z - .2), (r, z + 2.9), (r - .45, z + 3.45), (r - 1.5, z + 3.55), (r - 2.2, z + 3.2)], 16, f'button_{col}', (x, y), angle=50)
    for k, (x, y, R, r, col, rot) in enumerate(DIALS + THUMB_DIALS):
        z = top + (1.4 if y < 0 else 0); big = k < 3; h = 12.0 if big else 8.5; a0 = math.radians(90 + rot)
        lathe([(R + .9, z - .2), (R + .9, z + .7), (R + .4, z + 1.2)], 40 if big else 28, 'metal', (x, y))
        decal(x, y, 2 * R, 2 * R, z + 1.35, dial_cell(k))
        nf = 12 if big else 10
        flute = lambda a, ring, nf=nf: 1.0 if ring in (0, 1, 6, 7) else 1 - .085 * max(0, math.cos(nf * a))**2
        lathe([(r * 1.16, z + 1.2), (r * 1.16, z + 2.4), (r * 1.02, z + 3.0), (r, z + h - 1.6), (r * .95, z + h - .5), (r * .86, z + h), (r * .70, z + h), (r * .68, z + h - .5)],
              nf * 4, 'rubber' if big else 'metal', (x, y), mod=flute)
        lathe([(r * .68, z + h - .6), (r * .68, z + h + .15), (r * .62, z + h + .4)], 28, f'button_{col}', (x, y))
        c, s = math.cos(a0), math.sin(a0)                       # pointer bar
        prism(rect(r * .56, 0, r * .78, r * .17, .25), z + h - .1, z + h + .85, 'button_white', .2, 1, corner=1, xf=Matrix(((c, -s, 0, x), (s, c, 0, y), (0, 0, 1, 0), (0, 0, 0, 1))))
    # soft contact shadows: the game has no ambient occlusion in the cockpit
    for x, y, half in [(x, y, 10.6) for x, y, *_ in BUTTONS] + [(x, y, R * 1.36) for x, y, R, *_ in DIALS + THUMB_DIALS]: decal(x, y - .8, 2 * half, 2 * half, top + (1.4 if y < -8 else 0) + .12, SHADOW_CELL)
    decal(0, -8.1, 114, 8.5, top + 1.5, STRIP_CELL); decal(0, 75.6, 110, 5, top + .1, STRIP_CELL, math.pi)
    for sx in (-1, 1): decal(sx * 59.0, 35, 76, 6.5, top + .1, STRIP_CELL, sx * math.pi / 2)
    for i, (_, (x, y), _) in enumerate(LABELS): decal(x, y, 18.5, 18.5 * 52 / 136, top + (1.4 if y < -8 else 0) + .28, label_cell(i))
    for x, y in ((110, 70), (80.5, 79.5), (66, -33), (30, -36.5), (21.5, -78), (64.5, -62)):
        for sx in (-1, 1):
            z = top + (1.4 if y < -8 else 0)
            lathe([(2.6, z - .2), (2.6, z + .9), (2.2, z + 1.3), (1.45, z + 1.3), (1.35, z + .4)], 9, 'metal', (sx * x, y))

def build_grip(sx):
    """Lofted grip with a real unwrapped UV; sx=-1 is the driver's left."""
    nv, na = 33, 28; bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); vs = np.linspace(-82, 66, nv); rings, arc = [], []
    ang = np.linspace(0, 2 * math.pi, na + 1)
    for v in vs:
        cu, cw, *_ = (float(q) for q in grip_section(np.array(v))); r = grip_radius(np.full(na + 1, v), np.where(ang > math.pi, ang - 2 * math.pi, ang))
        x, z = cu + r * np.cos(ang), cw + r * np.sin(ang)
        arc.append(np.concatenate([[0], np.cumsum(np.hypot(np.diff(x), np.diff(z)))]))
        rings.append([bm.verts.new((-sx * a, v, b)) for a, b in zip(x[:-1], z[:-1])])
    for i in range(nv - 1):
        for j in range(na):
            k = (j + 1) % na; corners = [(i, j, j), (i + 1, j, j), (i + 1, k, j + 1), (i, k, j + 1)]
            corners = corners if sx < 0 else corners[::-1]
            f = bm.faces.new([rings[a][b] for a, b, _ in corners])
            for l, (a, _, c) in zip(f.loops, corners): l[uv].uv = (arc[a][c] / GRIP_TILE, vs[a] / GRIP_TILE)
    commit(bm, 'grip')
    # carbon end cap and collar
    cu, cw, *_ = (float(q) for q in grip_section(np.array(-82.0))); t = np.linspace(0, 2 * math.pi, 33)[:-1]; wrap = np.where(t > math.pi, t - 2 * math.pi, t)
    base = grip_radius(np.full(32, -82.0), wrap)
    prof = [(1.0, -82.5), (1.05, -82.2), (1.05, -80.6), (1.0, -80.2)]
    cap = [(.55, -87.2), (.82, -86.6), (.97, -85.2), (1.05, -83.4), (1.05, -80.8), (.99, -80.2)]
    rot = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))       # loop plane (x, -z), height -> y
    stack([(np.stack([-sx * cu + base * s * np.cos(t), -(cw + base * s * np.sin(t)) * 1.0], 1)[::-1], h) for s, h in cap], 'carbon', True, False, CARBON_TILE, xf=rot)

def build_back():
    prism(rect(0, 4, 92, 104, 14), -26, BACK_Z + 1, 'carbon', 3.0, 3, CARBON_TILE)
    prism(rect(0, 0, 66, 66, 12), -31, -25.5, 'metal', 1.2, 2)
    for sx in (-1, 1):
        side = (lambda p: p) if sx > 0 else mirror
        prism(side([(44, 18, 3), (62, 15, 8), (97, 21, 9), (101, 48, 10), (82, 55, 9), (44, 49, 3)]), -23.4, -21.4, 'carbon', .7, 1, CARBON_TILE)
        prism(side([(36, -43, 3), (68, -43, 9), (99, -50, 9), (98, -71, 9), (74, -75, 9), (36, -60, 3)]), -25.6, -23.6, 'carbon', .7, 1, CARBON_TILE)
        prism(rect(sx * 48.5, 33.5, 12, 22, 2.5), -27, -18, 'metal', .8, 2); prism(rect(sx * 47, -51.5, 12, 11, 2), -28.5, -20, 'metal', .8, 2)
        for y in (27, 40): lathe([(2.4, -27), (2.4, -28.3), (1.8, -28.8)], 12, 'metal', (sx * 49.5, y))
        for y in (-42, 50): lathe([(2.6, -26), (2.6, -27), (2.1, -27.5)], 12, 'metal', (sx * 36, y))
    # quick release: flange, boss, knurled locking ring, splined stub shaft
    knurl = lambda a, ring: 1 - (.03 * (1 + math.cos(20 * a)) if 2 <= ring <= 3 else 0)
    back = Matrix.Diagonal((1, 1, -1, 1))
    def blathe(prof, n, mat, mod=None):
        lathe([(r, z) for r, z in prof], n, mat, mod=mod, cap0=False, cap1=True, xf=Matrix(((-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, -1, 0), (0, 0, 0, 1))))
    blathe([(27, 30.5), (27, 35), (26, 36), (21.5, 36), (21.5, 41)], 36, 'metal')
    blathe([(24, 40.5), (28.5, 41), (30, 42.2), (30, 52), (28.5, 53.2), (22, 53.2)], 60, 'rubber', knurl)
    blathe([(19, 53), (19, 63), (17.5, 64.5), (15, 64.5), (15, 115)], 28, 'metal')

def build_leds():
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); y, z = 65.6, FACE_Z + 4.5
    for i in range(15):
        x = (i - 7) * 6.2; b2 = round_poly(rect(x, y, 4.9, 4.2, 1.3), 2); loops = [(b2, z), (b2, z + .7), (offset_poly(b2, .7), z + 1.25)]
        rings = [[bm.verts.new((*q, h)) for q in p] for p, h in loops]; faces = [bm.faces.new(rings[-1])]
        for a, b in zip(rings, rings[1:]): faces += [bm.faces.new((a[k], a[(k + 1) % len(a)], b[(k + 1) % len(a)], b[k])) for k in range(len(a))]
        for f in faces:
            for l in f.loops: l[uv].uv = ((i + .5) / 15, .5)
    for f in bm.faces: f.smooth = True
    return bm

def build_screen():
    bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap'); (cx, cy), w, h, z = SCREEN_C, SCREEN_W, SCREEN_H, FACE_Z + 2.6
    f = bm.faces.new([bm.verts.new((cx + sx * w / 2, cy + sy * h / 2, z)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    # The exporter writes 1 - v, so store v downwards here to get v growing upwards in the glTF file.
    for l, (a, b) in zip(f.loops, ((0, 1), (1, 1), (1, 0), (0, 0))): l[uv].uv = (a, b)
    return bm

def build_wheel():
    build_body(); build_controls(); build_grip(-1); build_grip(1); build_back()

# ================================================================ textures
def new_image(name, arr, srgb):
    h, w = arr.shape[:2]; im = bpy.data.images.new(name, w, h, alpha=arr.shape[2] == 4)
    im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    out = np.ones((h, w, 4), np.float32); out[..., :arr.shape[2]] = arr
    im.pixels.foreach_set(out.ravel()); path = os.path.join(WORK, name + '.png')
    im.filepath_raw = path; im.file_format = 'PNG'; im.save(); im.pack(); return im

def height_to_normal(z, strength):
    dx = (np.roll(z, -1, 1) - np.roll(z, 1, 1)) * strength; dy = (np.roll(z, -1, 0) - np.roll(z, 1, 0)) * strength
    n = np.stack([-dx, -dy, np.ones_like(z)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5

def tile_noise(n, lo, hi, seed):
    """Periodic band-passed noise, unit deviation."""
    f = np.fft.fftfreq(n) * n; r = np.hypot(*np.meshgrid(f, f)); spec = np.fft.fft2(np.random.default_rng(seed).normal(size=(n, n)))
    z = np.fft.ifft2(spec * ((r >= lo) & (r <= hi))).real; return z / z.std()

def carbon_maps(n=256, tows=8):
    y, x = np.mgrid[0:n, 0:n] / n * tows; i, j = x.astype(int), y.astype(int); warp = ((i + j) % 4) < 2
    across = np.where(warp, x - i, y - j) - .5
    along = np.where(warp, y, x); off = np.where(warp, -i, -j + 2); run = ((along + off + 4) % 4) % 2 - 1     # position along the 2-tow float
    z = np.sqrt(np.maximum(0, 1 - (across * 1.9)**2)) * .9 - .35 * run**2
    streak = np.where(warp, tile_noise(n, 1, 128, 3).mean(0)[None, :] * 6 + np.sin(x * 2 * np.pi * 7) * .5, np.sin(y * 2 * np.pi * 7) * .5)
    col = np.where(warp, .205, .15) + .012 * streak + .03 * (z - .5) - .03 * (np.abs(across) > .46)
    return np.repeat(np.clip(col, .08, 1)[..., None], 3, 2), height_to_normal(z, 1.1)

def grip_normal(n=256):
    cell = tile_noise(n, 10, 26, 5); fine = tile_noise(n, 40, 110, 6)
    z = -np.exp(-(cell / .42)**2) * 1.0 + .12 * fine
    return height_to_normal(z, .55)

def label_atlas():
    """Render text and dial graduations with an orthographic camera (1 unit = 1 px)."""
    sc = bpy.data.scenes.new('atlas'); fonts = '/System/Library/Fonts/Supplemental/'
    font = next((bpy.data.fonts.load(fonts + f) for f in ('DIN Condensed Bold.ttf', 'Arial Narrow Bold.ttf') if os.path.exists(fonts + f)), None)
    cols = {'w': (.92, .92, .92), 'b': (.03, .20, .75), 'y': (.9, .50, .02), 'r': (.95, .06, .04), 'k': (.012, .012, .014), 'g': (.1, .8, .25), 'm': (.05, .052, .056)}
    mats = {}
    for k, c in cols.items():
        m = bpy.data.materials.new('atlas_' + k); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
        e, o = nt.nodes.new('ShaderNodeEmission'), nt.nodes.new('ShaderNodeOutputMaterial'); e.inputs[0].default_value = (*c, 1); nt.links.new(e.outputs[0], o.inputs[0]); mats[k] = m
    def shape(poly, col, z):
        me = bpy.data.meshes.new('s'); me.from_pydata([(*p, z) for p in poly], [], [list(range(len(poly)))]); me.materials.append(mats[col]); sc.collection.objects.link(bpy.data.objects.new('s', me))
    def text(s, x, y, size, col, rot=0.0, z=2.0, squeeze=None):
        cu = bpy.data.curves.new('t', 'FONT'); cu.body = s; cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'
        if font: cu.font = font
        cu.materials.append(mats[col]); o = bpy.data.objects.new('t', cu); o.location = (x, y, z); o.rotation_euler.z = rot; sc.collection.objects.link(o)
        if squeeze:
            bpy.context.view_layer.update(); o.scale.x = min(1.0, squeeze / max(1, cu_width(o)))
    def cu_width(o): return o.dimensions.x or len(o.data.body) * o.data.size * .42
    circ = lambda x, y, r, n=72: [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    for i, (s, _, c) in enumerate(LABELS):
        x, y, w, h = label_cell(i)
        if c != 'w': shape(round_poly(rect(x + w / 2, y + h / 2, w - 4, h - 6, 9)), c, 0)
        text(s, x + w / 2, y + h / 2 - 5, 58, 'k' if c == 'y' else 'w')
    for i, d in enumerate(DIALS + THUMB_DIALS):
        x, y, w, _ = dial_cell(i); cx, cy, r = x + w / 2, y + w / 2, w / 2; key = {'blue': 'b', 'red': 'r', 'yellow': 'y'}[d[4]]
        shape(circ(cx, cy, r), 'm', 0); shape(circ(cx, cy, r * .985), key, .1); shape(circ(cx, cy, r * .93), 'k', .2); n = 12 if i < 3 else 8
        for k in range(n):
            a = math.pi / 2 - 2 * math.pi * k / n; c, s = math.cos(a), math.sin(a)
            text(str(k + 1), cx + c * r * .775, cy + s * r * .775 - 3, 30 if i < 3 else 34, 'w', a - math.pi / 2)
    cd = bpy.data.cameras.new('a'); cd.type = 'ORTHO'; cd.ortho_scale = ATLAS_W; cd.clip_end = 100; co = bpy.data.objects.new('a', cd); co.location = (ATLAS_W / 2, ATLAS_H / 2, 50); sc.collection.objects.link(co); sc.camera = co
    r = sc.render; r.engine = 'BLENDER_EEVEE'; r.resolution_x, r.resolution_y, r.film_transparent = ATLAS_W, ATLAS_H, True
    r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; sc.view_settings.view_transform = 'Standard'; r.filepath = os.path.join(WORK, 'label_raw.png')
    bpy.ops.render.render(write_still=True, scene=sc.name)
    im = bpy.data.images.load(r.filepath); px = np.empty(ATLAS_W * ATLAS_H * 4, np.float32); im.pixels.foreach_get(px); px = px.reshape(ATLAS_H, ATLAS_W, 4)
    bpy.data.scenes.remove(sc); rgb, al = px[..., :3].copy(), px[..., 3]; known = al > .02                     # bleed colour outwards so mip levels stay clean
    for _ in range(10):
        acc, cnt = np.zeros_like(rgb), np.zeros_like(al)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            kk = np.roll(known, (dy, dx), (0, 1)); acc += np.roll(rgb, (dy, dx), (0, 1)) * kk[..., None]; cnt += kk
        fill = ~known & (cnt > 0); rgb[fill] = acc[fill] / cnt[fill][:, None]; known |= fill
    ease = lambda t: np.clip(t, 0, 1)**2 * (3 - 2 * np.clip(t, 0, 1)); yy, xx = np.mgrid[0:ATLAS_H, 0:ATLAS_W] + .5
    x, y, w, h = SHADOW_CELL; s = np.s_[y - 4:y + h + 4, x - 4:x + w + 4]; rgb[s] = 0; al = al.copy(); al[s] = (.82 * ease((1 - np.hypot(xx - x - w / 2, yy - y - h / 2) / (w / 2 - 2)) / .42))[s]
    x, y, w, h = STRIP_CELL; s = np.s_[y - 4:y + h + 4, x - 6:x + w + 6]; rgb[s] = 0; al[s] = (.72 * ease((yy - y - 2) / h)**1.5)[s]
    return new_image('label', np.dstack([rgb, al]), True)

# ================================================================ materials
SOLID = {'rubber': ((.018, .018, .02), 0, .62), 'metal': ((.16, .165, .175), 1, .34), 'button_red': ((.50, .012, .01), 0, .58), 'button_green': ((.012, .23, .045), 0, .58),
         'button_blue': ((.012, .075, .40), 0, .58), 'button_yellow': ((.66, .30, .008), 0, .58), 'button_white': ((.62, .62, .60), 0, .6)}
GLOVE = {'glove_main': ((.80, .80, .81), .78), 'glove_accent': ((.62, .62, .64), .55), 'glove_palm': ((.045, .045, .05), .82)}

def material(name, color=(1, 1, 1), metal=0.0, rough=.5, base=None, normal=None, strength=1.0, alpha=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; m.use_backface_culling = not alpha
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    if base:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = base
        if tuple(color) != (1, 1, 1):
            mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = 1
            nt.links.new(t.outputs[0], mix.inputs[6]); mix.inputs[7].default_value = (*color, 1); nt.links.new(mix.outputs[2], b.inputs['Base Color'])
        else: nt.links.new(t.outputs[0], b.inputs['Base Color'])
        if alpha: nt.links.new(t.outputs[1], b.inputs['Alpha']); m.surface_render_method = 'BLENDED'
    if normal:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = normal; n = nt.nodes.new('ShaderNodeNormalMap'); n.inputs[0].default_value = strength
        nt.links.new(t.outputs[0], n.inputs[1]); nt.links.new(n.outputs[0], b.inputs['Normal'])
    return m

# ================================================================ glove mesh: cut panels, simplify, bake
def clip_at(V, T, fs, k):
    """Split triangles along fs[k] = 0 so panel borders follow mesh edges."""
    f = fs[k].copy(); f[np.abs(f) < .04] = 0; fs[k] = f
    e = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1); e = np.unique(e, axis=0); cut = f[e[:, 0]] * f[e[:, 1]] < 0; e = e[cut]
    t = (f[e[:, 0]] / (f[e[:, 0]] - f[e[:, 1]]))[:, None]; idx = {(a, b): len(V) + i for i, (a, b) in enumerate(e.tolist())}
    V2 = np.concatenate([V, V[e[:, 0]] + (V[e[:, 1]] - V[e[:, 0]]) * t]); fs = [np.concatenate([g, g[e[:, 0]] + (g[e[:, 1]] - g[e[:, 0]]) * t[:, 0]]) for g in fs]; fs[k][len(V):] = 0
    s = np.sign(f[T]); mixed = (s.max(1) > 0) & (s.min(1) < 0); out = [T[~mixed]]; extra = []
    for tri in T[mixed].tolist():
        poly = []
        for i in range(3):
            a, b = tri[i], tri[(i + 1) % 3]; poly.append(a); m = idx.get((min(a, b), max(a, b)))
            if m is not None: poly.append(m)
        zero = [i for i, v in enumerate(poly) if fs[k][v] == 0]
        i, j = zero[0], zero[1]
        for ring in (poly[i:j + 1], poly[j:] + poly[:i + 1]): extra += [(ring[0], ring[q], ring[q + 1]) for q in range(1, len(ring) - 1)]
    return V2, np.concatenate(out + [np.array(extra, int).reshape(-1, 3)]), fs

SIMPLIFY_JS = r'''
import { readFileSync, writeFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'
const [mods, dir, target, error] = process.argv.slice(2); const { MeshoptSimplifier: S } = await import(pathToFileURL(createRequire(mods + '/').resolve('meshoptimizer')).href); await S.ready
const buf = (f) => { const b = readFileSync(dir + '/' + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }
const pos = new Float32Array(buf('pos.bin')), nrm = new Float32Array(buf('nrm.bin')), idx = new Uint32Array(buf('idx.bin'))
const [out, err] = S.simplifyWithAttributes(idx, pos, 3, nrm, 3, [.6, .6, .6], null, Number(target) * 3, Number(error), ['Regularize'])
writeFileSync(dir + '/out.bin', Buffer.from(out.buffer, out.byteOffset, out.byteLength)); console.log('simplified', idx.length / 3, '->', out.length / 3, 'err', err * S.getScale(pos, 3))
'''

def node(script, *args):
    path = os.path.join(WORK, 'step.mjs'); open(path, 'w').write(script)
    r = subprocess.run([NODE, path, *map(str, args)], capture_output=True, text=True); print(r.stdout.strip())
    if r.returncode: raise RuntimeError(r.stderr)

BOUNDS = ((-172, -92, -60), (-50, 66, 76))
def to_mesh(name, V, T, matidx=None):
    me = bpy.data.meshes.new(name); me.from_pydata((V / 100).tolist(), [], T.tolist()); me.shade_smooth()
    if matidx is not None:
        for m in GLOVE: me.materials.append(bpy.data.materials[m])
        me.polygons.foreach_set('material_index', matidx.astype(np.int32))
    me.update(); return me

def soft_sdf(P):
    """Hand with only the larger relief, as the source of the game mesh."""
    d = base_sdf(P); near = np.abs(d) < 4; d = d.copy(); acc = fields(P[near])[1]; d[near] -= (.5 / (1 + np.exp(np.clip(-acc / .3, -30, 30)))).astype(F); return finish(P, d)

def low_hand(target):
    V, T = polygonize(soft_sdf, *BOUNDS, .6); pa, ac, _ = fields(V.astype(F)); fs = [pa.astype(float), ac.astype(float)]
    V, T, fs = clip_at(V, T, fs, 1); V, T, fs = clip_at(V, T, fs, 0)
    a, p = fs[1][T], fs[0][T]; mat = np.where(a.sum(1) > 0, 1, np.where(p.sum(1) > 0, 2, 0))
    hidden = (grip_sdf(V[T].mean(1)) < .45) & (mat == 2); T, mat = T[~hidden], mat[~hidden]          # faces pressed against the grip are never seen
    e = .05; P = V.astype(F); N = np.stack([soft_sdf(P + F(e) * np.eye(3, dtype=F)[i]) - soft_sdf(P - F(e) * np.eye(3, dtype=F)[i]) for i in range(3)], 1); N /= np.maximum(np.linalg.norm(N, axis=1), 1e-6)[:, None]
    key = T.ravel() * 3 + np.repeat(mat, 3); uk, inv = np.unique(key, return_inverse=True)      # one vertex copy per material keeps panel borders intact
    (V[uk // 3] / 100).astype(np.float32).tofile(WORK + '/pos.bin'); N[uk // 3].astype(np.float32).tofile(WORK + '/nrm.bin'); inv.astype(np.uint32).tofile(WORK + '/idx.bin')
    node(SIMPLIFY_JS, MODULES, WORK, target, .02)
    I = np.fromfile(WORK + '/out.bin', np.uint32).reshape(-1, 3); mat2 = uk[I[:, 0]] % 3; used, I2 = np.unique(uk[I] // 3, return_inverse=True)
    return V[used], I2.reshape(-1, 3), mat2

def uv_overlap(me, n=1024):
    """Number of texels claimed by more than one triangle."""
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', uv); tri = uv.reshape(-1, 3, 2) * n; hits = np.zeros((n, n), np.uint8)
    for a, b, c in tri:
        lo, hi = np.floor(np.minimum(np.minimum(a, b), c)).astype(int), np.ceil(np.maximum(np.maximum(a, b), c)).astype(int); area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(area) < 1e-6: continue
        y, x = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]] + .5; w0 = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area; w1 = ((c[0] - b[0]) * (y - b[1]) - (c[1] - b[1]) * (x - b[0])) / area
        hits[lo[1]:hi[1], lo[0]:hi[0]] += (w0 > .001) & (w1 > .001) & (w0 + w1 < .999)
    return int((hits > 1).sum())

def bake_hand(low, size, hi_res):
    """Unwrap the game mesh and bake normal + occlusion from the detailed field."""
    sc = bpy.context.scene; vl = bpy.context.view_layer
    V, T = polygonize(hand_sdf, *BOUNDS, hi_res); hi = bpy.data.objects.new('hi', to_mesh('hi', V, T)); sc.collection.objects.link(hi); print('detail tris', len(T))
    t = np.linspace(-82, 66, 60); gv, gt = polygonize(lambda P: np.maximum(grip_sdf(P), np.abs(P[:, 1] + 8) - 74), (-150, -92, -30), (-85, 75, 30), 1.5)
    grip = bpy.data.objects.new('occ', to_mesh('occ', gv, gt)); sc.collection.objects.link(grip)
    for o in vl.objects: o.select_set(False)
    low.select_set(True); vl.objects.active = low; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.object.mode_set(mode='OBJECT')
    for limit in (66, 60, 54, 48, 42):
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(limit), island_margin=.004, area_weight=.3, correct_aspect=True, scale_to_bounds=False)
        bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.005, rotate=True, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
        twice = uv_overlap(low.data); print('unwrap limit', limit, 'texels used twice', twice)
        if twice <= 25: break
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; b = sc.render.bake; b.use_selected_to_active = True; b.cage_extrusion = .015; b.max_ray_distance = .04; b.margin = 6
    sc.world = sc.world or bpy.data.worlds.new('w'); sc.world.light_settings.distance = .28; out = {}
    for kind, n, spp in (('NORMAL', size, 8), ('AO', size // 2, 48)):
        im = bpy.data.images.new('bake_' + kind, n, n); im.colorspace_settings.name = 'Non-Color'; sc.cycles.samples = spp; added = []
        for s in low.material_slots:
            nt = s.material.node_tree; nd = nt.nodes.new('ShaderNodeTexImage'); nd.image = im; nt.nodes.active = nd; added.append((nt, nd))
        hi.select_set(True); low.select_set(True); vl.objects.active = low; low.hide_render = False; bpy.ops.object.bake(type=kind)
        for nt, nd in added: nt.nodes.remove(nd)
        px = np.empty(n * n * 4, np.float32); im.pixels.foreach_get(px); out[kind] = px.reshape(n, n, 4)[..., :3]
    for o in (hi, grip): bpy.data.objects.remove(o)
    return out

PACK_JS = r'''
import { writeFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import { pathToFileURL } from 'node:url'
const [mods, src, dst] = process.argv.slice(2); const req = createRequire(mods + '/'); const load = (n) => import(pathToFileURL(req.resolve(n)).href)
const { NodeIO } = await load('@gltf-transform/core'); const { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } = await load('@gltf-transform/extensions')
const { dedup, prune, reorder, weld } = await load('@gltf-transform/functions'); const { MeshoptEncoder, MeshoptDecoder } = await load('meshoptimizer'); const sharp = req('sharp')
await MeshoptEncoder.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
const doc = await io.read(src); const textured = new Set(['carbon', 'grip', 'label', 'screen', 'leds', 'glove_main', 'glove_accent', 'glove_palm'])
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) if (!textured.has(prim.getMaterial().getName())) prim.setAttribute('TEXCOORD_0', null)
await doc.transform(prune({ keepAttributes: true, keepLeaves: true }), dedup({ propertyTypes: ['Texture'] }), weld())
for (const tex of doc.getRoot().listTextures()) { const n = tex.getName(); const quality = /normal/.test(n) ? 84 : 78
  tex.setImage(new Uint8Array(await sharp(tex.getImage()).webp({ quality, alphaQuality: 80, effort: 6, smartSubsample: true }).toBuffer())).setMimeType('image/webp'); console.log(' ', n, tex.getSize().join('x'), (tex.getImage().length / 1024).toFixed(1) + ' KB') }
doc.createExtension(EXTTextureWebP).setRequired(true); doc.createExtension(KHRMeshQuantization).setRequired(true)
// Positions are normalized shorts over +-1 m (0.03 mm steps), so no node needs a dequantization transform.
const seen = new Set(); const snap = (Type, max, levels) => (a) => { const s = a.getArray(), o = new Type(s.length); for (let i = 0; i < s.length; i++) o[i] = Math.round(Math.round(Math.max(-1, Math.min(1, s[i])) * levels) * max / levels); a.setArray(o).setNormalized(true) }
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) for (const sem of prim.listSemantics()) { const a = prim.getAttribute(sem); if (seen.has(a)) continue; seen.add(a)
  if (sem === 'POSITION') snap(Int16Array, 32767, 32767)(a); else if (sem === 'NORMAL') snap(Int8Array, 127, 127)(a)
  else if (sem === 'TEXCOORD_0') { const s = a.getArray(); if (s.every((v) => v >= 0 && v <= 1)) snap(Uint16Array, 65535, 4095)(a); else a.setArray(Float32Array.from(s, (v) => Math.round(v * 512) / 512)) } }
await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }))
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
const bytes = await io.writeBinary(doc); writeFileSync(dst, bytes); let tris = 0, prims = 0
for (const mesh of doc.getRoot().listMeshes()) { let t = 0; for (const p of mesh.listPrimitives()) { t += p.getIndices().getCount() / 3; prims++ } tris += t; console.log(' ', mesh.getName(), t, 'tris', mesh.listPrimitives().map((p) => p.getMaterial().getName()).join(' ')) }
console.log('GLB', (bytes.length / 1024).toFixed(1) + ' KB', tris, 'triangles', prims, 'draw calls')
'''

# ================================================================ assembly
TO_BLENDER = Matrix(((-1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))              # D space (x right, y up, z to driver) -> Blender; exports as +X left, +Y up, -Z to driver

def finish_object(name, me, scale, weighted=True):
    me.transform(Matrix.Scale(scale, 4)); me.transform(TO_BLENDER); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    if weighted:
        mod = ob.modifiers.new('wn', 'WEIGHTED_NORMAL'); mod.keep_sharp = True; mod.weight = 80
        dg = bpy.context.evaluated_depsgraph_get(); m2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); ob.modifiers.clear(); ob.data = m2; m2.name = name; bpy.data.meshes.remove(me); m2.name = name
    return ob

def wrist_empty(name, side):
    d = Vector((WRIST_DIR[0] * side, WRIST_DIR[1], WRIST_DIR[2])); c = Vector((WRIST[0] * side, WRIST[1], WRIST[2])) / 1000
    z = (TO_BLENDER.to_3x3() @ d).normalized(); x = z.cross(Vector((0, 0, -1))).normalized(); y = z.cross(x)              # glTF axes expressed in Blender world
    ob = bpy.data.objects.new(name, None); ob.empty_display_size = .03; bpy.context.scene.collection.objects.link(ob)
    ob.matrix_world = Matrix.Translation(TO_BLENDER.to_3x3() @ c) @ Matrix((x, -z, y)).transposed().to_4x4()                # Blender local (x, y, z) exports as (x, z, -y)
    return ob

def main():
    quick = '--quick' in sys.argv; t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True)
    if bpy.context.scene.world is None: bpy.context.scene.world = bpy.data.worlds.new('w')
    for name in GLOVE: material(name)
    V, T, mat = low_hand(HAND_TRIS); low = bpy.data.objects.new('low', to_mesh('low', V, T, mat)); bpy.context.scene.collection.objects.link(low)
    maps = bake_hand(low, 1024, .6 if quick else .32); print('baked', round(time.time() - t0)); hand = low.data.copy(); bpy.data.objects.remove(low)
    ao = maps['AO'].mean(-1); ao = np.clip(ao * 1.08, 0, 1); n = ao.shape[0]; cloth = 1 + .012 * tile_noise(n, 60, 250, 9) + .012 * tile_noise(n, 4, 20, 10)
    glove_base = new_image('glove_base', np.repeat((np.clip((.22 + .78 * ao) * cloth, 0, 1)**(1 / 1.15))[..., None], 3, 2), True); glove_normal = new_image('glove_normal', maps['NORMAL'], False)
    for name in GLOVE: bpy.data.materials.remove(bpy.data.materials[name])
    for name, (c, r) in GLOVE.items(): material(name, c, 0, r, glove_base, glove_normal)
    c, nrm = carbon_maps(); material('carbon', (1, 1, 1), 0, .34, new_image('carbon_base', c, True), new_image('carbon_normal', nrm, False), .6)
    material('grip', (.022, .023, .026), 0, .74, None, new_image('grip_normal', grip_normal(), False)); material('label', (1, 1, 1), 0, .7, label_atlas(), alpha=True)
    for name, (c, m, r) in SOLID.items(): material(name, c, m, r)
    material('screen', (.004, .004, .005), 0, .18); material('leds', (.05, .05, .05), 0, .25)
    build_wheel(); wheel = bmesh.new(); wheel.loops.layers.uv.new('UVMap'); me = bpy.data.meshes.new('Wheel')
    for i, (name, bm) in enumerate(PARTS.items()):
        for f in bm.faces: f.material_index = i
        tmp = bpy.data.meshes.new('t'); bm.to_mesh(tmp); wheel.from_mesh(tmp); me.materials.append(bpy.data.materials[name])
    bmesh.ops.triangulate(wheel, faces=[f for f in wheel.faces if len(f.verts) > 4]); wheel.to_mesh(me); finish_object('Wheel', me, .001)
    for name, bm in (('Screen', build_screen()), ('Leds', build_leds())):
        me = bpy.data.meshes.new(name); bm.to_mesh(me); me.materials.append(bpy.data.materials[name.lower()]); finish_object(name, me, .001, name == 'Leds')
    for name, side in (('HandLeft', 1), ('HandRight', -1)):
        me = hand.copy(); me.name = name; me.materials.clear()
        for g in GLOVE: me.materials.append(bpy.data.materials[g])
        me.polygons.foreach_set('material_index', mat.astype(np.int32))
        if side < 0: me.transform(Matrix.Diagonal((-1, 1, 1, 1))); me.flip_normals()
        finish_object(name, me, .1, False)
    wrist_empty('WristLeft', 1); wrist_empty('WristRight', -1)
    for o in bpy.context.scene.objects: o.select_set(True)
    raw = os.path.join(WORK, 'raw.glb'); bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=True, export_yup=True, export_tangents=False, export_animations=False, export_apply=False)
    node(PACK_JS, MODULES, raw, OUT); print('wrist', WRIST, WRIST_DIR.round(3), 'cuff radius', CUFF_R, 'time', round(time.time() - t0))

if __name__ == '__main__': main()
