"""Draws the ground of the map from public-domain coordinates, once. Its result, content/ground.yaml, is committed.

    pip install numpy pillow scipy scikit-image
    python games/rdr2/tools/ground.py RDOMap RDR2CollectorsMap     (clones of the two repositories by jeanropke)

No picture of the game is involved. Roads and railways are the recorded lines, made simpler. The land is everything close to a
place where someone recorded a road, a plant or an animal that lives on land, so its edge is an estimate.
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from skimage import measure

SCALE = 8  # Pixels per map unit. The map is 176 by 144 units, and a unit of `y` in the sources is one to the right.
WIDTH, HEIGHT = 176, 144
CELL = 2  # Size of a cell of `area`, which says where the reachable part of the map is.
FLIES_OR_SWIMS = ("DUCK", "SEAGULL", "PELICAN", "LOON", "CORMORANT", "GOOSE", "SHARK", "CRAB", "HERON", "EGRET", "SPOONBILL", "CRANE",
                  "ALLIGATOR", "TURTLE", "EAGLE", "HAWK", "VULTURE", "CROW", "SPARROW", "SCENARIO", "OWL", "CONDOR", "RAVEN")
HEAD = """# The ground of the map, made by tools/ground.py from RDOMap and RDR2CollectorsMap (both Unlicense). Don't edit by hand.
# Paths are SVG path data in map units: 176 to the right, 144 down. `area` has a # for each reachable square of 2 by 2 units.
"""


def disc(radius: float) -> np.ndarray:
    r = int(radius * SCALE)
    y, x = np.ogrid[-r:r + 1, -r:r + 1]
    return x * x + y * y <= r * r


def path(points: np.ndarray, closed: bool = False) -> str:
    out, last = [], None
    for x, y in np.round(points * 10).astype(int):
        out.append(f"M{x / 10:g} {y / 10:g}" if last is None else f"l{(x - last[0]) / 10:g} {(y - last[1]) / 10:g}")
        last = (x, y)
    return "".join(out) + ("z" if closed else "")


def main(markers: Path, lines_from: Path) -> None:
    lines: list[tuple[bool, np.ndarray]] = []
    for file in sorted((lines_from / "data/geojson").glob("*.json")):
        if file.stem != "fasttravel":
            for feature in json.loads(file.read_text("utf-8"))["features"]:
                lines.append((file.stem == "railroads", np.abs(np.array(feature["geometry"]["coordinates"], float)[:, :2])))

    roads = Image.new("L", (WIDTH * SCALE, HEIGHT * SCALE))
    pen = ImageDraw.Draw(roads)
    for _, line in lines:
        pen.line([tuple(p) for p in line * SCALE], fill=255, width=3)
    road = np.array(roads) > 0

    spots = np.zeros_like(road)
    animals = json.loads((markers / "data/animal_spawns.json").read_text("utf-8"))
    found = [p for name, points in animals.items() if not any(w in name for w in FLIES_OR_SWIMS) for p in points]
    found += [p for plant in json.loads((markers / "data/plants.json").read_text("utf-8")) for p in plant["locations"]]
    for p in found:
        x, y = int(float(p["y"]) * SCALE), int(-float(p["x"]) * SCALE)
        if 0 <= x < WIDTH * SCALE and 0 <= y < HEIGHT * SCALE:
            spots[y, x] = True
    # Animals are recorded far outside the playable map too, where nobody built a road.
    near = ndimage.distance_transform_edt(~road) <= 5.5 * SCALE
    land = ndimage.binary_erosion(ndimage.binary_dilation((spots & near) | road, disc(2.4)), disc(1.8))
    holes, _ = ndimage.label(~land)
    sizes = np.bincount(holes.ravel())
    land |= np.isin(holes, np.flatnonzero(sizes < 40 * SCALE ** 2))
    smooth = ndimage.gaussian_filter(land.astype(float), 0.7 * SCALE)
    outlines = [c[:, ::-1] / SCALE for c in measure.find_contours(np.pad(smooth, 1), 0.5)]
    kept = [measure.approximate_polygon(c, 0.12) for c in outlines if len(c) > 12 * SCALE]

    size = CELL * SCALE
    reachable = ndimage.binary_dilation(land, disc(1.5))
    area = ["".join("#" if reachable[y:y + size, x:x + size].any() else "." for x in range(0, WIDTH * SCALE, size)) for y in range(0, HEIGHT * SCALE, size)]
    data = {
        "land": "".join(path(c, True) for c in kept),
        "roads": "".join(path(measure.approximate_polygon(c, 0.1)) for rail, c in lines if not rail and len(c) > 1),
        "rails": "".join(path(measure.approximate_polygon(c, 0.06)) for rail, c in lines if rail and len(c) > 1),
        "area": area,
    }
    target = Path(__file__).parents[1] / "content/ground.yaml"
    target.write_text(HEAD + json.dumps(data, indent=1) + "\n", "utf-8")
    print({k: len(v) for k, v in data.items()})


main(Path(sys.argv[1]), Path(sys.argv[2]))
