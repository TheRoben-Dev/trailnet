"""Paints web/mist.webp, the grey smoke behind the Skyrim pages. Needs numpy and Pillow.

    python games/skyrim/tools/mist.py games/skyrim/web
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

H, W = 900, 1500


def cloud(cells: int, seed: int) -> np.ndarray:
    out, size = np.zeros((H, W), np.float32), 1.0
    for i in range(7):
        n = cells * 2**i
        grid = np.random.default_rng(seed * 100 + i).random((max(2, round(n * H / W)) + 3, n + 3)).astype(np.float32)
        out, size = out + size * np.asarray(Image.fromarray(grid).resize((W, H), Image.Resampling.BICUBIC)), size * .5
    return (out - out.mean()) / out.std()


yy, xx = np.mgrid[0:H, 0:W]
dx, dy = cloud(5, 1) * 44, cloud(5, 2) * 34
smoke = cloud(4, 3)[np.clip(yy + dy, 0, H - 1).astype(int), np.clip(xx + dx, 0, W - 1).astype(int)]
where = np.exp(-(((xx / W - .74) / .5) ** 2 + ((yy / H - .16) / .42) ** 2))
light = np.clip(smoke * .3 + .5, 0, 1.6) * where * 96
fade = np.clip((1 - yy / H) / .35, 0, 1)
out = np.array([.93, 1, 1.04]) * (light * fade)[..., None] + np.array([13, 14, 15])
out += np.random.default_rng(5).normal(0, .8, (H, W, 1))
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(Path(sys.argv[1]) / "mist.webp", quality=74, method=6)
