"""Paints web/ground.webp, the land under the map. Needs numpy and Pillow, and only has to run again when the drawing changes.

    python games/skyrim/tools/ground.py

The coast and the lakes are the ones in content/ground.yaml. Mountains, rivers and what grows where are rough lines and spots placed by hand
below, in the same units (160 to the right, 113.8 down), and everything between them is noise. Nothing comes from the game's own map.
"""

import re
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).parent.parent
W, H, WIDE = 2048, 1457, 160.0
S = W / WIDE

# Mountain ranges: a line, how high, how wide.
RANGES = [
    ([(16, 36), (22, 44), (17, 52), (12, 60)], .7, 4.5), ([(24, 36), (34, 42), (38, 50), (34, 58), (41, 67), (52, 75)], .72, 5),
    ([(20, 66), (32, 69), (43, 74)], .75, 4), ([(24, 26), (34, 21), (45, 20), (52, 13)], .62, 4),
    ([(57, 45), (67, 47), (77, 46), (86, 44)], .8, 3.8), ([(76, 38), (84, 33), (91, 36)], .72, 4.5),
    ([(95, 34), (105, 36), (114, 33), (124, 35), (133, 31)], .95, 5.5), ([(102, 44), (111, 49), (116, 45)], .7, 4),
    ([(86, 76), (93, 71), (99, 70), (104, 78), (95, 80)], 1.25, 6.5), ([(56, 77), (66, 74), (76, 75)], .72, 3.4),
    ([(56, 90), (66, 90), (76, 88), (88, 90), (100, 92), (107, 96)], .85, 5), ([(70, 101), (82, 99), (95, 96)], .8, 4),
    ([(136, 48), (141, 56), (144, 66), (147, 76), (149, 88), (151, 102)], .95, 5), ([(114, 78), (124, 79), (134, 77), (143, 80)], .7, 3.6),
    ([(114, 99), (126, 102), (138, 107), (149, 107)], .85, 4.4),
]
RIVERS = [
    ([(62, 80), (72, 83), (80, 81), (84.5, 76), (87, 69), (92, 61),
      (99, 59.5), (106, 61), (112, 65), (118, 64), (120.5, 56), (124, 50), (130, 45), (137, 41)], 7),
    ([(23, 57), (22, 50), (28, 45), (32, 40), (32, 34), (37, 30), (42, 26), (50, 24), (56, 21), (58, 17)], 6),
    ([(41, 28), (40, 37), (45, 44), (55, 43), (56, 34), (60, 27), (66, 22)], 4),
    ([(133, 97), (126, 95), (118, 92), (113, 85), (106, 83), (100, 81)], 5), ([(118, 77), (121, 71), (118, 64)], 4), ([(108, 45), (117, 48), (124, 50)], 4),
]
# What the ground looks like around a spot: colour, where, how far it reaches.
GROWS = [
    ((104, 92, 58), (68, 55), 17), ((112, 98, 62), (92, 56), 10), ((82, 82, 58), (24, 50), 16), ((92, 84, 60), (36, 62), 12),
    ((54, 66, 44), (66, 88), 18), ((50, 66, 44), (86, 82), 10), ((64, 76, 66), (58, 30), 9), ((70, 84, 74), (34, 25), 12),
    ((136, 130, 112), (124, 62), 12), ((134, 100, 56), (124, 88), 15), ((140, 92, 50), (138, 94), 12), ((130, 142, 150), (92, 28), 15),
    ((150, 162, 170), (118, 26), 18), ((140, 150, 156), (122, 44), 9),
]


def noise(cells: int, seed_shift: int = 0) -> np.ndarray:
    grid = np.random.default_rng(1000 + cells + seed_shift).random((max(2, round(cells * H / W)) + 3, cells + 3)).astype(np.float32)
    return np.asarray(Image.fromarray(grid).resize((W, H), Image.Resampling.BICUBIC))


def layered(cells: int, steps: int, shift: int = 0, ridged: bool = False) -> np.ndarray:
    out, size, total = np.zeros((H, W), np.float32), 1.0, 0.0
    for i in range(steps):
        n = noise(cells * 2**i, shift)
        if ridged:
            n = (1 - np.abs(2 * n - 1)) ** 2
            n = n * (.35 + .65 * np.clip(out / max(total, 1e-6), 0, 1)) if i else n
        out, total, size = out + n * size, total + size, size * .52
    return out / total


def blur(a: np.ndarray, r: float) -> np.ndarray:
    k = max(1, int(r / 4))
    small = np.asarray(Image.fromarray(a.astype(np.float32)).resize((W // k, H // k), Image.Resampling.BOX))
    reach = int(r / k * 3) + 1
    bell = np.exp(-(np.arange(-reach, reach + 1) ** 2) / (2 * (r / k) ** 2)).astype(np.float32)
    bell /= bell.sum()
    for axis in (0, 1):
        padded = np.pad(small, [(reach, reach) if i == axis else (0, 0) for i in (0, 1)], mode="edge")
        small = sum(np.take(padded, range(i, i + small.shape[axis]), axis) * w for i, w in enumerate(bell))
    return np.asarray(Image.fromarray(small.astype(np.float32)).resize((W, H), Image.Resampling.BICUBIC))


def shift(a: np.ndarray, dx: np.ndarray, dy: np.ndarray) -> np.ndarray:
    yy, xx = np.mgrid[0:H, 0:W]
    return a[np.clip(yy + dy, 0, H - 1).astype(int), np.clip(xx + dx, 0, W - 1).astype(int)]


def outline() -> list[tuple[float, float]]:
    """The first shape in the path is the mainland, the rest are lakes and islands."""
    text = (HERE / "content/ground.yaml").read_text()
    shapes = []
    for part in re.split(r"(?=M)", re.search(r'^land: "(.*?)"', text, re.M | re.S)[1]):
        if not part.strip():
            continue
        n = [float(x) for x in re.findall(r"-?\d+\.?\d*", part)]
        points, at = list(zip(n[::2], n[1::2], strict=True)), []
        start = points[0]
        for c, e in zip(points[1::2], points[2::2], strict=False):
            for t in np.linspace(0, 1, 8):
                a, b, d = (1 - t) ** 2, 2 * t * (1 - t), t * t
                at.append((a * start[0] + b * c[0] + d * e[0], a * start[1] + b * c[1] + d * e[1]))
            start = e
        shapes.append(at)
    return shapes


def main() -> None:
    # Bends every line a little, so nothing looks drawn with a ruler.
    wx, wy = ((n - n.mean()) / n.std() * 15 for n in (layered(14, 6, 1), layered(14, 6, 2)))
    shapes = outline()
    mask = Image.new("L", (W, H))
    draw = ImageDraw.Draw(mask)
    main_land = shapes[0]
    inside = Image.new("1", (W, H))
    ImageDraw.Draw(inside).polygon([(x * S, y * S) for x, y in main_land], fill=1)
    for i, shape in enumerate(shapes):
        cx, cy = np.mean(shape, axis=0) * S
        lake = i > 0 and inside.getpixel((int(np.clip(cx, 0, W - 1)), int(np.clip(cy, 0, H - 1))))
        draw.polygon([(x * S, y * S) for x, y in shape], fill=0 if lake else 255)
    land = shift(np.asarray(mask, np.float32) / 255, wx * .45, wy * .45)

    # South of the coast there's more land, outside the border. North of it is the sea.
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32) / S
    whole = shift(np.asarray(inside, np.float32), wx * .45, wy * .45)
    border = np.interp(xx[0], [0, 13, 18, 22, 128, 136, 142, 160], [23, 25, 33, 62, 62, 44, 41, 32])
    beyond = np.clip((yy + wy / S - border[None, :]) / 2, 0, 1) * (1 - whole)

    height = np.zeros((H, W), np.float32)
    for line, high, wide in RANGES:
        im = Image.new("L", (W, H))
        ImageDraw.Draw(im).line([(x * S, y * S) for x, y in line], fill=255, width=int(wide * S * .75), joint="curve")
        height = np.maximum(height, blur(np.asarray(im, np.float32) / 255, wide * S * .5) * high)
    height = shift(height, wx * 1.3, wy * 1.3)
    ridges = shift(layered(26, 6, 3, True), wx * .5, wy * .5)
    fine = layered(60, 5, 4)
    h = height * (.2 + 1.45 * ridges) + .07 * layered(16, 6, 5) + .035 * fine
    h += beyond * (.16 + .4 * shift(layered(18, 6, 6, True), wx, wy))

    water = Image.new("L", (W, H))
    for line, wide in RIVERS:
        d = ImageDraw.Draw(water)
        d.line([(x * S, y * S) for x, y in line], fill=255, width=wide, joint="curve")
    river = shift(np.asarray(water, np.float32) / 255, wx * .8, wy * .8) * land
    river = blur(river, 1.2)
    h = h * (1 - .8 * blur(river, 9))

    gy, gx = np.gradient(blur(h, .8) * 210)
    normal = np.sqrt(gx**2 + gy**2 + 1)
    light = (-gx * .62 - gy * .62 + .72) / normal / 1.13
    shade = np.clip(.42 + .95 * light, .18, 1.65)

    colour, weight = np.zeros((H, W, 3), np.float32), np.full((H, W, 1), 1e-4, np.float32)
    colour += np.array([84, 86, 70], np.float32) * 1e-4
    sx, sy = xx + wx / S * 2.4, yy + wy / S * 2.4
    for tone, (x, y), far in GROWS:
        w = np.exp(-(((sx - x) ** 2 + (sy - y) ** 2) / (2 * (far * .62) ** 2)))[..., None]
        colour, weight = colour + np.array(tone, np.float32) * w, weight + w
    colour /= weight
    colour *= (.78 + .44 * fine)[..., None]
    rock = np.array([96, 98, 102], np.float32)
    steep = np.clip((np.hypot(gx, gy) - .55) * 1.1, 0, 1)[..., None] * np.clip(height * 2.4, 0, 1)[..., None]
    colour = colour * (1 - steep * .75) + rock * steep * .75
    # The snow line comes down towards the north and the sea.
    cold = np.interp(yy, [0, 20, 40, 52, 75, 114], [.1, .16, .36, .62, .66, .62]) + np.where(xx < 60, .2 * np.clip((60 - xx) / 25, 0, 1), 0)
    snow = np.clip((h + .16 * (fine - .5) - cold) * 6, 0, 1)[..., None] * (1 - .55 * steep)
    colour = colour * (1 - snow) + np.array([214, 224, 234], np.float32) * snow
    # Woods, as a fine dark grain.
    wood = np.clip((layered(34, 4, 8) - .5) * 5, 0, 1) * np.clip(1 - height * 1.7, 0, 1)
    wood *= np.clip(1 - np.exp(-((sx - 72) ** 2 / 500 + (sy - 54) ** 2 / 90)), 0, 1)
    grain = np.clip((noise(900, 9) - .5) * 5, 0, 1)
    colour *= (1 - .38 * wood * grain)[..., None]
    colour *= shade[..., None]

    sea = np.array([28, 38, 44], np.float32) * (.75 + .5 * layered(9, 6, 7))[..., None]
    shore = blur(land, 13)[..., None]
    sea = sea * (1 - shore * .4) + np.array([58, 92, 104], np.float32) * shore * .62
    ice = np.clip((shift(layered(44, 4, 12), wx * .3, wy * .3) - .57) * 14, 0, 1) * np.clip((26 - yy) / 8, 0, 1) * np.clip(shore[..., 0] * 2.4, 0, 1)
    sea = sea * (1 - ice[..., None] * .75) + np.array([170, 190, 202], np.float32) * ice[..., None] * .75
    ground = np.maximum(land, beyond)[..., None]
    out = colour * ground + sea * (1 - ground)
    wet = np.clip(river * 1.25, 0, 1)[..., None]
    out = out * (1 - wet) + np.array([44, 74, 88], np.float32) * wet
    edge = np.clip(blur(land, 2.2) - blur(land, 6), 0, 1)[..., None]
    out *= 1 - edge * .8

    # Cloud lies over what isn't Skyrim.
    fog = beyond * np.clip(1.15 - blur(whole, 34) * 2.2, 0, 1) * (.55 + .8 * layered(7, 6, 10))
    fog = np.clip(blur(fog, 5), 0, 1)[..., None]
    out = out * (1 - fog) + np.array([34, 39, 46], np.float32) * (.7 + .7 * layered(8, 6, 13))[..., None] * fog
    dim = 1 - .45 * np.clip(np.hypot((xx - 80) / 92, (yy - 57) / 66) - .72, 0, 1)
    # The game shows its land pale and cold, with mist drifting over it.
    grey = (out @ np.array([.3, .59, .11]))[..., None] * np.array([.96, 1.0, .99])
    out = grey * .62 + out * .38
    mist = np.clip((shift(layered(5, 7, 14), wx * 3, wy * 3) - .5) * 3.4, 0, .5)[..., None]
    out = out * (1 - mist) + np.array([128, 138, 140]) * mist
    # The edges run out into the colour around the map.
    rim = np.minimum(np.minimum(xx, WIDE - xx) / 9, np.minimum(yy, H / S - yy) / 5)
    rim = np.clip(rim, 0, 1)[..., None]
    out = out * dim[..., None] * .92 * rim + np.array([14, 16, 17]) * (1 - rim)
    out = np.clip(out, 0, 255).astype(np.uint8)
    Image.fromarray(out).save(HERE / "web/ground.webp", quality=72, method=6)


main()
