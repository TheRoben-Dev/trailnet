"""Made-up files in the form of the real ones. Not every source says that its files may be shared, and the game's own texts never are in this repository.
The places lie on spirals, the state is a round island with a few roads, and the city's news is invented."""

from __future__ import annotations

import io
import json
import math
import sys
import zipfile
from pathlib import Path
from typing import Any

SERVER = Path(__file__).resolve().parents[4] / "server"
if str(SERVER) not in sys.path:
    sys.path.insert(0, str(SERVER))

Data = dict[str, Any]
MIDDLE = (0.0, 2200.0)

NEWS = {"items": [
    {"id": "11", "title": "Enjoy the Holidays in GTA Online with a Free Maibatsu MonstroCiti", "at": "2026-12-04T10:40:48Z",
     "url": "https://store.steampowered.com/news/app/271590/view/11", "headings": []},
    {"id": "12", "title": "A New Made-Up Update", "at": "2026-07-15T10:40:48Z",
     "url": "https://store.steampowered.com/news/app/271590/view/12", "headings": []},
]}


def part(game: Any, name: str) -> Any:
    """A module inside the loaded game package, such as `lore`."""
    return sys.modules[f"{game.server.build.__module__.rsplit('.', 1)[0]}.{name}"]


def spiral(count: int, turn: float) -> list[tuple[float, float]]:
    return [(round(MIDDLE[0] + 2600 * math.sqrt((n + 1) / count) * math.cos(turn + n * 2.4), 1),
             round(MIDDLE[1] + 3600 * math.sqrt((n + 1) / count) * math.sin(turn + n * 2.4), 1)) for n in range(count)]


def story_files(game: Any) -> dict[str, str]:
    col = part(game, "collectibles")

    def table(name: str, count: int, turn: float) -> str:
        rows = "\n".join(f"            new Vector3({x}f, {y}f, 12f)," for x, y in spiral(count, turn))
        return f"        public static readonly Vector3[] {name} =\n        {{\n{rows}\n        }};\n"

    flights = ["# kind,index,x,y,z"]
    for k, (name, count) in enumerate(col.FLIGHTS.values()):
        flights += [f"{name},{n + 20 * k},{x},{y},9" for n, (x, y) in enumerate(spiral(count, 7 + k))]
    return {"places": "".join(table(name, count, k) for k, (name, count) in enumerate(col.PLACES.values())), "feats": table("StuntJumps", 50, 9.5),
            "flights": "\n".join(flights)}


def online_file(game: Any) -> str:
    out = []
    for k, (name, count) in enumerate(part(game, "collectibles").SETS.values()):
        cases = "\n".join(f"\t\t\tcase {n}:\n\t\t\t\treturn new Vector3({x}f, {y}f, 3.5f);" for n, (x, y) in enumerate(spiral(count, 20 + k)))
        out.append(f"\tpublic static Vector3 Get{name}Position(int id)\n\t{{\n\t\tswitch (id)\n\t\t{{\n{cases}\n\t\t}}\n\t}}\n")
    return "\ufeffclass Lists\n{\n" + "\n".join(out) + "}\n"


def roads() -> list[Data]:
    """Two rings and eight spokes, a backroad between them, and a boat lane that cuts into the coast."""
    def ring(size: float) -> list[tuple[float, float]]:
        return [(MIDDLE[0] + 2900 * size * math.cos(a / 60 * math.pi), MIDDLE[1] + 4600 * size * math.sin(a / 60 * math.pi)) for a in range(121)]

    def line(a: tuple[float, float], b: tuple[float, float], steps: int = 40) -> list[tuple[float, float]]:
        return [(a[0] + (b[0] - a[0]) * n / steps, a[1] + (b[1] - a[1]) * n / steps) for n in range(steps + 1)]

    ways = [(ring(1), False, False), (ring(.55), False, False), (ring(.8), True, False),
            *((line(MIDDLE, ring(1)[a]), False, False) for a in range(0, 120, 15)), (line((3900, 2600), (2300, 2600)), False, True)]
    nodes = []
    for way, back, water in ways:
        spots = [{"Position": {"X": x, "Y": y, "Z": 0}, "IsBackroad": back, "IsGravelRoad": False, "IsValidForGps": True, "IsOnWater": water} for x, y in way]
        nodes += [{**a, "ConnectedNodes": [{"Node": b}]} for a, b in zip(spots, [*spots[1:], None], strict=True) if b]
    return [{"Nodes": nodes}]


def tracks() -> list[Data]:
    return [{"Nodes": [{"Position": {"X": 2100 * math.cos(a / 45 * math.pi), "Y": 2200 + 3300 * math.sin(a / 45 * math.pi), "Z": 0}} for a in range(91)]}]


def packed(cells: list[Data]) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as pack:
        pack.writestr("nodes.json", json.dumps(cells))
    return out.getvalue()


def cars() -> list[Data]:
    def car(name: str | None, maker: str | None, kind: str, type_: str = "CAR", seats: int = 2) -> Data:
        return {"Name": str(name).lower(), "DisplayName": {"English": name}, "ManufacturerDisplayName": {"English": maker} if maker else None, "Class": kind,
                "Type": type_, "Seats": seats}

    return [car("Adder", "Truffade", "SUPER"), car("Adder", "Truffade", "SUPER"), car("Zentorno", "Pegassi", "SUPER"),
            car("Bati 801", "Pegassi", "MOTORCYCLE", "BIKE"),
            car("Taxi", "NULL", "SERVICE", seats=4), car("NULL", None, "SUPER"), car("Freight Train", None, "RAIL", "TRAIN"),
            car("Boat Trailer", None, "UTILITY", "TRAILER"),
            *(car(f"Sample {n}", "Example", "SPORT") for n in range(70))]


def pages(game: Any) -> dict[str, str]:
    """The wiki's pages. Each invented text names the bulletin or person it belongs to, so a test can look for it."""
    lore = part(game, "lore")
    out = {
        lore.RADIO: "Intro\n" + "\n".join(
            f"[[File:WeazelNews-GTAV-Radio{n}.ogg]]\n*Headlines {n}.\n"
            f"*Bulletin number {n} says that [[Los Santos (HD Universe)|the city]] is ''fine''.<ref>x</ref>\n*More of {n}."
            for n in range(1, 103)),
        lore.LETTER: "Text\n==Complete Letter==\n{{Gallery\n|a.png|b\n}}\n''Dear [[Somebody]],''\n\n''"
                     + "I invented this letter for a test. " * 50 + "''\n==References==\nx",
        lore.TRACT: "\n".join(f"==<big><span style=\"color:#000\">Chapter 1 Verse {n}</span></big>==\nMade-up verse {n}.<br />\nPay up." for n in range(1, 27)),
    }
    for who in lore.PEOPLE:
        post = "[[Lifeinvader/{0}|<span style=Color:Maroon>{0}</span>]]<br>Posted an update\n|-\n| style=\"\"|<span style=Color:Black>{1}</span>\n|-\n"
        out[f"Lifeinvader/{who}"] = "".join(post.format(who, f"Made-up post {n} by {who}") for n in range(40, 0, -1))
    after = ["Repossession", "The Big Score (GTA V)", "Friend Request", "A Mission Nobody Knows"] * 7
    for n, mission in enumerate(after):
        out[f"Weazel News/Made-up story {n}."] = (
            f"Available on the news feed after completing the mission [[{mission}]].\n==Article==\n{{{{Eyefindnews\n|headline = Made-up story {n}.\n"
            f"|reporter = A. Reporter - Weazel News\n|newsquote = Nothing happened in story {n}.\n}}}}\n")
    return out


def wiki(game: Any) -> Data:
    lore, text = part(game, "lore"), pages(game)
    return {
        "schema": lore.SCHEMA, "versions": dict.fromkeys(text, 1),
        "radio": lore.radio(text[lore.RADIO]), "letter": lore.letter(text[lore.LETTER]), "tract": lore.tract(text[lore.TRACT]),
        "articles": [lore.article(t) for name, t in text.items() if name.startswith("Weazel News/Made")],
        "posts": {p: lore.posts(text[f"Lifeinvader/{p}"]) for p in lore.PEOPLE},
    }


def inputs(game: Any) -> Data:
    """What a sync would have stored."""
    col, ground = part(game, "collectibles"), part(game, "ground")
    return {
        "story": {"layers": col.story(story_files(game))}, "online": {"layers": col.online(online_file(game))},
        "ground": ground.ground(ground.network(roads()), tracks()),
        "vehicles": {"vehicles": part(game, "vehicles").vehicles(cars())}, "lore": wiki(game), "news": NEWS,
    }
