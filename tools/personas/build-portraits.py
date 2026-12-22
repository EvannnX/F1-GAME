"""Turns the driver cartoons in F1-卡通图 into the pictures of the driver match page.
usage: python3 tools/personas/build-portraits.py   (needs Pillow)"""
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'pages-build212' / 'assets'
HEIGHT = 1100
FACE = 144
OPEN_MOUTHS = {'RICO', 'STEI'}
# code: (file, centre of the face across, top and height of the face crop), as parts of the trimmed picture
PEOPLE = {
    'ALON': ('FernandoAlonso', .52, 0, .42), 'ANTO': ('KimiAntonelli', .42, 0, .27), 'BOTT': ('ValtteriBottas', .5, 0, .42),
    'GASL': ('PierreGasly', .52, 0, .32), 'HMLT': ('LouisHamilton', .47, 0, .26), 'KIMI': ('KimiRaikkonen', .48, 0, .36),
    'LNDO': ('LandoNorris', .58, 0, .33), 'LOCK': ('CharlesLeclerc', .55, 0, .36), 'MASI': ('MichaelMasi', .55, 0, .56),
    'MILK': ('MILK', .5, 0, .66), 'PIAS': ('OscarPiastri', .5, 0, .35), 'RICO': ('DanielRicciardo', .5, 0, .38),
    'RUSS': ('GeorgeRussell', .54, 0, .3), 'STEI': ('GuentherSteiner', .54, 0, .34), 'STRL': ('LanceStroll', .46, 0, .44),
    'TIFS': ('Tifosi', .48, 0, .56), 'TOTO': ('TotoWolff', .54, 0, .33), 'VETL': ('SebastianVettel', .52, 0, .5),
    'VSTP': ('MaxVerstappen', .66, 0, .42), 'ZHOU': ('ZhouGuanyu', .47, 0, .5),
}


def without_paper(image):
    """Removes the white paper around a figure, starting from the corners, so a white shirt stays."""
    rgb = image.convert('RGB')
    marked = rgb.copy()
    key = (255, 0, 255)
    for corner in ((0, 0), (rgb.width - 1, 0), (0, rgb.height - 1), (rgb.width - 1, rgb.height - 1)):
        ImageDraw.floodfill(marked, corner, key, thresh=5)
    paper = ImageChops.difference(marked, Image.new('RGB', rgb.size, key)).convert('L').point(lambda v: 0 if v == 0 else 255)
    # Only the figure itself stays; specks in the paper go.
    ImageDraw.floodfill(paper, (rgb.width // 2, rgb.height // 2), 128)
    paper = paper.point(lambda v: 255 if v == 128 else 0)
    result = rgb.convert('RGBA')
    result.putalpha(paper.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(.7)))
    return result


def with_teeth(image):
    """Two open mouths were left see-through: closed holes in the face become white."""
    outside = image.getchannel('A').point(lambda v: 255 if v > 200 else 0)
    ImageDraw.floodfill(outside, (0, 0), 128)
    holes = outside.point(lambda v: 255 if v == 0 else 0)
    holes.paste(0, (0, round(image.height * .4), image.width, image.height))
    white = Image.new('RGBA', image.size, (248, 246, 242, 255))
    return Image.alpha_composite(Image.composite(white, Image.new('RGBA', image.size), holes.filter(ImageFilter.MaxFilter(3))), image)


def without_paper_at_legs(image):
    """White paper left beside dark trousers: nothing down there is white."""
    pixels = image.load()
    for y in range(round(image.height * .62), image.height):
        for x in range(0 if y > image.height * .75 else round(image.width * .5), image.width):
            if min(pixels[x, y][:3]) > 150:
                pixels[x, y] = (0, 0, 0, 0)
    return image


def main():
    for code, (name, centre, top, size) in PEOPLE.items():
        image = Image.open(ROOT / 'F1-卡通图' / f'{name}.png')
        image = image if image.mode == 'RGBA' else without_paper(image)
        image = image.crop(image.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox())
        padded = Image.new('RGBA', (image.width + 2, image.height + 2))
        padded.paste(image, (1, 1))
        image = with_teeth(padded) if code in OPEN_MOUTHS else padded
        if code == 'TOTO':
            image = without_paper_at_legs(image.crop(image.getbbox()))
        side = size * image.height
        left, upper = centre * image.width - side / 2, top * image.height
        face = image.crop(tuple(round(v) for v in (left, upper, left + side, upper + side))).resize((FACE, FACE), Image.LANCZOS)
        scale = min(1.6, HEIGHT / image.height)
        full = image.resize((round(image.width * scale), round(image.height * scale)), Image.LANCZOS)
        full.save(OUT / f'persona-{code.lower()}-b220.webp', quality=84, method=6)
        face.save(OUT / f'persona-{code.lower()}-face-b220.webp', quality=82, method=6)


if __name__ == '__main__':
    main()
