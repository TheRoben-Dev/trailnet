"""Draws the knots and scrolls of the Skyrim theme as crisp lines, going over and under each other in turn.

    python games/skyrim/tools/knot.py games/skyrim/web
"""

import math
import random
import sys
from pathlib import Path

Spot = tuple[float, float]
Line = list[Spot]


def meet(a: Spot, b: Spot, c: Spot, d: Spot) -> tuple[float, float] | None:
    """Where two short lines cross, as how far along each of them."""
    (x1, y1), (x2, y2), (x3, y3), (x4, y4) = a, b, c, d
    det = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3)
    if abs(det) < 1e-9:
        return None
    t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / det
    u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / det
    return (t, u) if 0 <= t < 1 and 0 <= u < 1 else None


def fine(line: Line, step: float = .5) -> Line:
    """The same line in short pieces."""
    out = [line[0]]
    for (x1, y1), (x2, y2) in zip(line, line[1:], strict=False):
        n = max(1, math.ceil(math.hypot(x2 - x1, y2 - y1) / step))
        out += [(x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n) for i in range(1, n + 1)]
    return out


def weave(lines: list[Line], gap: float) -> str:
    """Every line goes over and under in turn, and stops short of the one it goes under."""
    lines = [fine(line) for line in lines]
    crossings: list[list[tuple[float, int]]] = [[] for _ in lines]
    spots: list[Spot] = []
    for i, one in enumerate(lines):
        for j in range(i, len(lines)):
            for m, (a, b) in enumerate(zip(one, one[1:], strict=False)):
                for n, (c, d) in enumerate(zip(lines[j], lines[j][1:], strict=False)):
                    if i == j and n < m + 3:
                        continue
                    hit = meet(a, b, c, d)
                    if hit and not (i == j and math.dist(a, c) < .01):
                        at = (a[0] + (b[0] - a[0]) * hit[0], a[1] + (b[1] - a[1]) * hit[0])
                        if all(math.dist(at, s) > .4 for s in spots):
                            crossings[i].append((m + hit[0], len(spots)))
                            crossings[j].append((n + hit[1], len(spots)))
                            spots.append(at)
    under: dict[int, int] = {}
    cuts: list[list[Spot]] = [[] for _ in lines]
    for i, found in enumerate(crossings):
        up = None
        for _, spot in sorted(found):
            if spot in under:
                up = under[spot] != i
            else:
                up = not up if up is not None else True
                if not up:
                    under[spot] = i
            if not up:
                under[spot] = i
                cuts[i].append(spots[spot])
            elif spot not in under:
                under[spot] = -1
    # A crossing where nobody gave way yet is one the other line goes under.
    for i, found in enumerate(crossings):
        for _, spot in found:
            if under.get(spot) == -1 and not any(spots[spot] in c for c in cuts):
                other = next(k for k, f in enumerate(crossings) if any(s == spot for _, s in f) and (k != i or sum(s == spot for _, s in f) > 1))
                cuts[other].append(spots[spot])
    out = ""
    for line, cut in zip(lines, cuts, strict=True):
        piece: Line = []
        for p in [*line, None]:
            if p is None or any(math.dist(p, c) < gap for c in cut):
                if len(piece) > 1:
                    out += draw(piece)
                piece = []
            else:
                piece.append(p)
    return out


def draw(line: Line) -> str:
    """A path without the points that lie on a straight line."""
    keep = [line[0]]
    for a, b, c in zip(line, line[1:], line[2:], strict=False):
        if abs((b[0] - keep[-1][0]) * (c[1] - b[1]) - (b[1] - keep[-1][1]) * (c[0] - b[0])) > .02:
            keep.append(b)
        del a
    keep.append(line[-1])
    return "M" + "L".join(f"{x:.2f} {y:.2f}".replace(".00", "") for x, y in keep)


def rhomb(x: float, y: float, rx: float, ry: float) -> Line:
    return [(x - rx, y), (x, y - ry), (x + rx, y), (x, y + ry), (x - rx, y)]


def svg(w: float, h: float, *parts: str) -> str:
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w:g}" height="{h:g}" viewBox="0 0 {w:g} {h:g}">{"".join(parts)}</svg>\n'


def line(d: str, wide: float, tone: str = "#000", more: str = "") -> str:
    return f'<path fill="none" stroke="{tone}" stroke-width="{wide:g}" stroke-linejoin="miter" {more}d="{d}"/>'


def tip(x: float, y: float, way: int) -> list[Line]:
    """Two linked rhombs, and a chevron that closes them. `way` is where it points."""
    def flip(shape: Line) -> Line:
        return [(x + way * (a - x), b) for a, b in shape]
    return [flip(rhomb(x + 8, y, 8, 8)), flip(rhomb(x + 17, y, 8, 8)), flip([(x + 30, y - 9), (x + 21, y), (x + 30, y + 9), (x + 30, y - 9)])]


SILVER, DIM, INK = "#d6d7d4", "#8d908d", "#0b0c0d"


def journal(to: Path) -> None:
    # A rule: linked rhombs, then a double line that the page stretches.
    (to / "tip.svg").write_text(svg(34, 20, line(weave(tip(1, 10, 1), 2.1), 1.5)))
    # The frame: cut corners above, and a knot in each corner below. Nine pieces of 46.
    n, c = 140, 30
    e, d = 11.5, 14.5
    def shape(o: float, cut: float) -> str:
        return f"M{o} {n - o}V{o + cut}L{o + cut} {o}H{n - o - cut}L{n - o} {o + cut}V{n - o}Z"
    def knot(sx: int) -> list[Line]:
        """A square link, with the two lines of the frame going through it."""
        ox, r = (0 if sx > 0 else n), 8.5
        square = [(e - r, e + 3), (e - r, e + r), (e + r, e + r), (e + r, e - r), (e - r, e - r), (e - r, e + 3)]
        return [[(ox + sx * a, n - b) for a, b in one] for one in (square, [(e, 34), (e, e), (34, e)])]
    frame = [f'<path d="{shape(d, c)}" fill="#0b0c0d" fill-opacity=".72"/>',
             line(shape(e, c + 1), 4.4, INK), line(shape(e, c + 1), 1.7, SILVER), line(shape(e + 4.5, c - .8), .9, DIM)]
    for sx in (1, -1):
        x = 0 if sx > 0 else n
        frame.append(f'<path fill="{INK}" d="M{x + sx * 3} {n - 20}h{sx * 17}v17h{-sx * 17}z"/>')
        drawn = weave(knot(sx), 2.2)
        frame += [line(drawn, 4.2, INK), line(drawn, 1.6, SILVER)]
    (to / "frame.svg").write_text(svg(n, n, *frame))
    # The plate: a bar that ends in points, with a knot on each.
    w, h = 160, 48
    body = f"M31 1.5H{w - 31}L{w - 13} {h / 2}L{w - 31} {h - 1.5}H31L13 {h / 2}Z"
    ends = weave([rhomb(11, h / 2, 9, 9), rhomb(21, h / 2, 8, 8)], 2.1) + weave([rhomb(w - 11, h / 2, 9, 9), rhomb(w - 21, h / 2, 8, 8)], 2.1)
    (to / "plate.svg").write_text(svg(
        w, h, f'<path d="{body}" fill="#0b0c0d" fill-opacity=".86"/>', line(body, 1.6, SILVER), line(ends, 4.4, INK), line(ends, 1.6, SILVER)))
    dots = "".join(draw(rhomb(x, y, 5, 5)) for x, y in ((36, 7), (36, 65), (7, 36), (65, 36)))
    (to / "gem.svg").write_text(svg(72, 72, line(weave([rhomb(36, 36, 34, 34), rhomb(36, 36, 27, 27)], 0), 1.7), line(dots, 1.5)))
    for name, inside in (("open", "M10 5.6L13 10L10 14.4L7 10Z"), ("full", "")):
        colour = SILVER if inside else "#fff"
        (to / f"{name}.svg").write_text(svg(20, 20, f'<path fill="{colour}" fill-rule="evenodd" d="M10 1.5L15.6 10L10 18.5L4.4 10Z{inside}"/>'))
    # What a bar ends in, and what stands on both sides of the chosen page.
    (to / "end.svg").write_text(svg(14, 14, line("M13 1H8L1.5 7L8 13H13M9.5 4.2L6 7L9.5 9.8", 1.5)))
    (to / "back.svg").write_text(svg(14, 14, line("M1 1H6L12.5 7L6 13H1M4.5 4.2L8 7L4.5 9.8", 1.5)))


def claws(to: Path) -> None:
    """Rows of marks as if a claw had cut them into stone: strokes that start wide and run out thin, and now and then a dot. They don't spell anything."""
    rng, marks = random.Random(9), []
    def cut(x: float, y: float, length: float, lean: float, wide: float, bow: float) -> str:
        c, s = math.cos(lean), math.sin(lean)
        def at(u: float, v: float) -> str:
            return f"{x + u * c - v * s:.1f} {y + u * s + v * c:.1f}"
        there = f"M{at(0, -wide / 2)}Q{at(length * .45, -wide * .7 + bow)} {at(length, bow * 1.6)}"
        return f"{there}Q{at(length * .4, wide * .7 + bow)} {at(-wide * .35, wide / 2)}Z"
    # Each sign is a few tall cuts with a short one across or beside them. A line of them keeps one height.
    down = math.pi / 2
    for row in range(6):
        x, y, word = 14.0 + row % 2 * 20, 16 + row * 106.0, rng.choice((3, 4, 5))
        while x < 1160:
            tall = rng.choice((1, 2, 2, 3))
            lean = rng.choice((-.1, 0, .1))
            for n in range(tall):
                short = n and rng.random() < .35
                marks.append(cut(x + n * 17, y + (0 if not short else 30), 34 if short else 62, down + lean, 9, 3 if n % 2 else -3))
            side = x + tall * 17 - 6
            kind = rng.random()
            if kind < .4:
                marks.append(cut(side + 2, y + rng.choice((6, 30)), 24, .55, 8, -3))
            elif kind < .65:
                marks.append(cut(x - 8, y + 62, 30 + tall * 10, -.12, 8, 3))
            elif kind < .8:
                marks.append(cut(side + 6, y + 44, 9, down, 9, 0))
            x, word = side + 40, word - 1
            if word == 0:
                x, word = x + 42, rng.choice((2, 3, 4, 5))
    (to / "claws.svg").write_text(svg(1200, 640, f'<path d="{"".join(marks)}"/>'))


if __name__ == "__main__":
    out = Path(sys.argv[1])
    journal(out)
    claws(out)
