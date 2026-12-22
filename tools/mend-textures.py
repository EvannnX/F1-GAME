"""Bring back the colours of ground textures whose alpha is a gloss mask.

An earlier conversion wiped the colour to black wherever that mask is 0, although the game draws these surfaces solid.
The lost colour is filled in from the pixels that survived; the model files are changed in place.

  python3 -P tools/mend-textures.py track.glb track-detail.glb [folder for pictures]
"""
import io, json, re, struct, sys
import numpy as np
from PIL import Image

GROUND = re.compile(r'^sha_(rumble|tarmac|pitlane|transition)')
PAINT = re.compile(r'^sha_(whiteline|decals)')   # really see-through: keeps its alpha, but black must not bleed into its edges
RELIABLE_ALPHA = 16   # below this the stored colour is too coarse to trust fully
FEW_LOST = .01
NOISE_ALPHA = 3       # where the mask is this faint in an otherwise strong mask, the colour is rounding noise
FEW_KEPT = .25        # with less than this left there is nothing to fill from: use the tone of the main road
ROAD = 'tarmac'
ROAD_GRAIN = 5


def read(path):
    with open(path, 'rb') as f:
        f.read(12)
        size, _ = struct.unpack('<II', f.read(8)); head = json.loads(f.read(size))
        size, _ = struct.unpack('<II', f.read(8)); return head, f.read(size)


def write(path, head, body):
    text = json.dumps(head, separators=(',', ':'), ensure_ascii=False).encode()
    text += b' ' * (-len(text) % 4); body += b'\0' * (-len(body) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(body)))
        f.write(struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(body), 0x004E4942) + body)


def fill(colour, weight):
    """Coarse to fine: every pixel without a colour takes the average of the nearest ones that have one."""
    if min(weight.shape) <= 1:
        total = weight.sum()
        return np.broadcast_to((colour * weight[..., None]).sum((0, 1)) / max(total, 1e-6), colour.shape)
    h, w = weight.shape
    blocks = lambda a: a.reshape(h // 2, 2, w // 2, 2, *a.shape[2:]).sum((1, 3))
    mass = blocks(weight)
    small = blocks(colour * weight[..., None]) / np.maximum(mass, 1e-6)[..., None]
    coarse = fill(small, np.minimum(mass, 1))
    up = np.stack([np.asarray(Image.fromarray(coarse[..., k].astype('f')).resize((w, h), Image.BILINEAR)) for k in range(3)], -1)
    return colour * weight[..., None] + up * (1 - weight[..., None])


def plain_road(size, tone):
    grain = np.random.default_rng(len(ROAD)).normal(0, ROAD_GRAIN, (size[1], size[0], 1))
    return Image.fromarray((tone + grain).clip(0, 255).round().astype('u1'))


def road_tone(head, body):
    material = next(m for m in head['materials'] if m['name'] == ROAD)
    texture = head['textures'][material['pbrMetallicRoughness']['baseColorTexture']['index']]
    source = texture.get('source', next((e.get('source') for e in texture.get('extensions', {}).values()), None))
    view = head['bufferViews'][head['images'][source]['bufferView']]; at = view.get('byteOffset', 0)
    a = np.asarray(Image.open(io.BytesIO(body[at:at + view['byteLength']])).convert('RGBA')).astype(float)
    print('main road:', head['images'][source].get('name'), 'mean', a.mean((0, 1)).round())
    return a[..., :3].mean((0, 1))


def mend(picture, tone):
    a = np.asarray(picture.convert('RGBA')).astype(float)
    alpha, colour = a[..., 3], a[..., :3]
    if ((alpha == 0) & (colour.max(-1) <= 2)).mean() <= FEW_LOST: return None
    if (colour.max(-1) > 2).mean() < FEW_KEPT and tone is not None: return plain_road(picture.size, tone)
    kept = alpha[alpha > 0]
    strong = np.percentile(kept, 75) > RELIABLE_ALPHA
    trust = np.clip(alpha / min(RELIABLE_ALPHA, np.percentile(kept, 75)), 0, 1) * (colour.max(-1) > 2) * (alpha > (NOISE_ALPHA if strong else 0))
    return Image.fromarray(fill(colour, trust).clip(0, 255).round().astype('u1'))


def repair(path, names, out):
    head, body = read(path); count = 0
    tone = road_tone(head, body) if any(m['name'] == ROAD for m in head['materials']) else None
    for i, image in enumerate(head['images']):
        name = names(i, image)
        if not name or not (GROUND.match(name) or PAINT.match(name)): continue
        view = head['bufferViews'][image['bufferView']]; at = view.get('byteOffset', 0)
        before = Image.open(io.BytesIO(body[at:at + view['byteLength']])); after = mend(before, tone if re.match('sha_(tarmac|pitlane)', name) else None)
        if after is None: continue
        if PAINT.match(name): after.putalpha(before.convert('RGBA').getchannel('A'))
        data = io.BytesIO(); after.save(data, 'WEBP', quality=88, method=6, exact=True); data = data.getvalue()
        body += b'\0' * (-len(body) % 4)
        head['bufferViews'].append({'buffer': view['buffer'], 'byteOffset': len(body), 'byteLength': len(data)})
        image['bufferView'] = len(head['bufferViews']) - 1; body += data; count += 1
        if out:
            pair = Image.new('RGB', (520, 256)); pair.paste(before.convert('RGB').resize((256, 256)), (0, 0)); pair.paste(after.convert('RGB').resize((256, 256)), (264, 0))
            pair.save(f'{out}/mend-{name}-{"detail" if "detail" in path else "base"}.png')
        print('  ', name, before.size, len(data), 'bytes')
    if count:
        head['buffers'][0]['byteLength'] = len(body); write(path, head, body)
    print(path, count, 'textures mended')


if __name__ == '__main__':
    base, detail, *out = sys.argv[1:]
    titles = [image.get('name') for image in read(base)[0]['images']]
    materials = read(detail)[0].get('materials', [])
    textures = read(detail)[0].get('textures', [])
    owner = {}
    for m in materials:
        found = re.fullmatch(r'image:(\d+)', m.get('name', '')); slot = m.get('pbrMetallicRoughness', {}).get('baseColorTexture')
        if not found or not slot: continue
        t = textures[slot['index']]; source = t.get('source', next((e.get('source') for e in t.get('extensions', {}).values()), None))
        owner[source] = titles[int(found[1])]
    print('detail pictures:', owner)
    repair(base, lambda i, image: image.get('name'), out and out[0])
    repair(detail, lambda i, image: owner.get(i), out and out[0])
