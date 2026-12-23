"""The files the web half reads."""

from __future__ import annotations

import hashlib
import re
from collections.abc import Callable
from pathlib import PurePosixPath
from typing import Any
from urllib.parse import quote

from trailnet_shared import steam_news

from trailnet.lore import Terms, entry, every

from .upstream import PICTURES, clean

Data = dict[str, Any]
STEAM = 275850
# The game's own types, for what the app doesn't list.
TYPES = {"Substance": "material", "Component": "product", "Tradeable": "product", "Consumable": "food", "Fish": "food", "BuildingPart": "building"}
HOW = {"craft": 0, "refine": 1, "cook": 2}


def short(*parts: Any) -> str:
    """Addresses and picture names must not say what a thing is."""
    return hashlib.sha256("/".join(map(str, parts)).encode()).hexdigest()[:8]


def picture(t: Data) -> str | None:
    return f"{short(t['picture'])}{PurePosixPath(t['picture']).suffix.lower()}" if t.get("picture") else None


def catalogue(tables: Data, app: Data) -> tuple[dict[str, Data], list[Data]]:
    """Everything that can be made or is needed for it, once each, and every way to make it.

    The two sources have different ids and share only the names. Where the game has one name for several things, they
    count as one: a player can't tell them apart."""
    things: dict[str, Data] = {}
    code_of: dict[str, str] = {}
    app_of: dict[str, str] = {}

    def add(name: str, **more: Any) -> str:
        key = short(name.lower())
        known = things.setdefault(key, {"id": key, "name": name, "codes": []})
        known.update({k: v for k, v in more.items() if v and not known.get(k)})
        return key

    for t in app.get("things", []):
        more = {k: t[k] for k in ("group", "kind", "value", "text", "colour", "symbol")}
        app_of[t["id"]] = add(t["name"], image=picture(t), **more)
    for code, i in tables.get("items", {}).items():
        key = code_of[code] = add(i["name"], group=TYPES.get(i["type"], "curiosity"), kind=i["kind"], text=i["text"])
        things[key]["codes"].append(code)
        if i["value"]:
            things[key]["value"] = i["value"]

    recipes: dict[str, Data] = {}

    def make(how: str, out: str, n: int, needs: list[list[Any]], time: float = 0, name: str = "") -> None:
        total: dict[str, int] = {}
        for i, count in needs:
            total[i] = total.get(i, 0) + count
        inputs = [[i, c] for i, c in total.items()]
        if inputs and not (len(inputs) == 1 and inputs[0][0] == out and inputs[0][1] >= n):
            key = short(how, out, n, sorted(total.items()))
            recipes.setdefault(key, {"id": key, "how": how, "out": out, "n": n, "from": inputs, "time": time, "name": name})

    crafted: set[str] = set()
    for t in app.get("things", []):
        # Several sizes or copies of one part share a name. The first one speaks for them.
        if t["from"] and (out := app_of[t["id"]]) not in crafted and all(p in app_of for p, _ in t["from"]):
            crafted.add(out)
            make("craft", out, 1, [[app_of[p], n] for p, n in t["from"]])
    for r in tables.get("recipes", []):
        make(r["how"], code_of[r["out"]], r["n"], [[code_of[i], n] for i, n in r["from"]], r["time"], r["name"])

    used = {i for r in recipes.values() for i in (r["out"], *(i for i, _ in r["from"]))}
    ways = sorted(recipes.values(), key=lambda r: (HOW[r["how"]], len(r["from"]), r["time"], r["id"]))
    return {k: t for k, t in things.items() if k in used}, ways


def shown(t: Data, terms: Terms) -> Data:
    text = re.sub(r"[ \t]*\n\s*", "\n", re.sub(r"<[^>]*>", "", t.get("text", ""))).strip()
    text = "" if re.search(r"%\w+%", text) or t.get("group") == "building" else text  # Some are filled in by the game.
    req, said = terms.req(t["name"]), terms.req(text)
    return {
        "id": t["id"], "name": t["name"], "group": t.get("group", "curiosity"), "kind": t.get("kind", ""), "value": t.get("value", 0),
        "image": t.get("image"), "colour": t["colour"] if re.fullmatch(r"[0-9A-Fa-f]{6}", t.get("colour", "")) else None, "codes": t["codes"],
        **({"symbol": t["symbol"]} if t.get("symbol") else {}), **({"text": text} if text else {}),
        **({} if req is None else {"req": req}), **({} if said is None else {"textReq": said}),
    }


def assets(sources: dict[str, Data]) -> dict[str, str]:
    used, _ = catalogue(sources.get("recipes", {}), sources.get("assistant", {}))
    wanted = {t["image"] for t in used.values() if t.get("image")}
    pictures = {picture(t): t["picture"] for t in sources.get("assistant", {}).get("things", [])}
    return {"cover.jpg": steam_news.cover(STEAM), **{name: f"{PICTURES}/{quote(path)}" for name, path in pictures.items() if name and name in wanted}}


def entries(texts: dict[str, list[str]], rules: list[Data], terms: Terms) -> list[Data]:
    """The game's own texts on the Lore page. content/entries.yaml says which, in what order, and what each waits for."""
    out = []
    for rule in rules:
        parts = []
        for number, n in enumerate(range(rule["from"], rule["to"] + 1), 1):
            said = texts.get(rule["texts"].format(n), [])
            # Every text of a set begins with one of a few sentences about a glowing stone. `skip` leaves them out.
            text = "\n\n".join(m.replace("<NEWLINE>", "\n") for m in said[rule.get("skip", 0):])
            if clean(text):
                parts.append((rule["heading"].format(number) if "heading" in rule else None, text, every(terms.req(text), rule.get("gates", {}).get(n))))
        if parts:
            out.append(entry(rule["id"], rule["shelf"], rule["title"], rule["about"], parts, rule.get("req")))
    return out


def news(listed: list[Data], known: list[Data], terms: Terms) -> list[Data]:
    """The updates by their short names. content/updates.yaml says what each brought."""
    out = []
    for n in listed:
        ours: Data = next((k for k in known if re.search(rf"\b{re.escape(k['match'])}\b", n["title"], re.IGNORECASE)), {})
        plain = re.sub(r"^introducing[\s.:]*(the )?|no man's sky[\s:]*", "", n["title"], flags=re.IGNORECASE).strip(" !")
        title = ours.get("title") or ours.get("match") or plain or n["title"]
        req = terms.req(title)
        out.append({"id": n["id"], "title": title, "at": n["at"], "url": n["url"], "added": ours.get("added", []), **({} if req is None else {"req": req})})
    return out


def build(sources: dict[str, Data], load: Callable[[str], Any]) -> Data:
    quests, spoilers = load("quests"), load("spoilers")
    tables, app, saves = sources.get("recipes", {}), sources.get("assistant", {}), sources.get("saves", {})
    things, ways = catalogue(tables, app)
    terms = Terms(spoilers)
    chapters = [{"id": c["id"], "title": c["title"], "order": n, "kind": c["kind"]} for n, c in enumerate(quests["chapters"])]
    points = [
        {"id": q["id"], "title": q["title"], "kind": c["kind"], "chapter": c["id"], "order": n, "requires": q.get("after", [])}
        for n, (c, q) in enumerate((c, q) for c in quests["chapters"] for q in c["quests"])
    ]
    items = sorted((shown(t, terms) for t in things.values()), key=lambda t: str(t["name"]).lower())
    return {
        "things": {"version": tables.get("version"), "items": items, "ways": ways},
        "glyphs": tables.get("glyphs", []),
        "save": saves.get("fields", {}),
        "news": news(sources.get("news", {}).get("items", []), load("updates"), terms),
        "achievements": load("achievements"),
        "progress": {"kinds": quests["kinds"], "chapters": chapters, "points": points},
        "entries": entries(app.get("texts", {}), load("entries"), terms),
    }
