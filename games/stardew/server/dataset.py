"""The files the web half reads."""

from __future__ import annotations

import hashlib
import re
from collections.abc import Callable, Iterable
from pathlib import PurePosixPath
from typing import Any
from urllib.parse import quote

from trailnet_shared import steam_news

from trailnet.games import SourceError
from trailnet.lore import Terms, entry, every

from .upstream import PICTURES

Data = dict[str, Any]
STEAM = 413150
SEASONS = ("spring", "summer", "fall", "winter")


def short(*parts: Any) -> str:
    """Addresses and picture names must not say what a thing is."""
    return hashlib.sha256("/".join(map(str, parts)).encode()).hexdigest()[:8]


def picture(path: str | None) -> str | None:
    return f"{short(path)}{PurePosixPath(path).suffix.lower()}" if path else None


def seasons(raw: Iterable[str] | None) -> list[str]:
    """Only the four, in order. A thing that has all four, or none, isn't tied to any."""
    found = [s for s in SEASONS if s in (raw or ())]
    return [] if len(found) == 4 else found


def listed(names: Iterable[str], last: str = "or") -> str:
    *some, end = list(names) or [""]
    return f"{', '.join(some)} {last} {end}" if some else end


def article(name: str) -> str:
    return f"{'an' if name[0] in 'AEIO' else 'a'} {name.lower()}"


# --- where each thing comes from ----------------------------------------------

def recipe(raw: Iterable[Data]) -> str:
    return ", ".join(f"{i['quantity']} {i['name']}" if i.get("quantity") else i["name"] for i in raw)


def seller(s: Data) -> str:
    return f"Sold by {s['from']} for {s['price']:,} {'g' if s.get('currency', 'g') == 'g' else s['currency']}"


SOURCES: dict[str, Callable[[Data], str]] = {
    "default": lambda s: "You know it from the start",
    "friendship": lambda s: f"{s['villager']} sends it at {s['hearts']} hearts",
    "purchase": seller,
    "queen-of-sauce": lambda s: f"On TV on {s['season']} {s['day']} of year {s['year']}",
    "skill": lambda s: f"{s['skill']} level {s['level']}",
    "cutscene": lambda s: str(s["description"]).rstrip("."),
}


SHOPS = {"carpenter-shop": "Robin", "pierre-shop": "Pierre", "krobus-shop": "Krobus", "island-trader-shop": "the Island Trader",
         "qi-shop": "Mr. Qi for Qi Gems"}


def learned(files: Data, known: Data) -> dict[str, str]:
    """Recipes the package only calls "Special": from a shop, from an order on the town's board, or from content/game.yaml."""
    out: dict[str, str] = {}
    for order in files["special-orders"]:
        for name in re.findall(r"(?:^|[,;] )([^,;]+) recipe", order["rewards"]):
            out.setdefault(name, f"An order on the town's board: {order['name']}")
    for shop, keeper in SHOPS.items():
        for item in files[shop]:
            if item.get("isRecipe") or item["name"].endswith(" Recipe"):
                out[item["name"].removesuffix(" Recipe")] = f"Sold by {keeper}"
    return {**out, **known}


def places(where: str) -> list[str]:
    """The parts of a list of places. Each can wait for its own part of the story. A comma in brackets doesn't end one."""
    return [p for p in re.split(r"[,;] (?![^()]*\))", where.strip()) if p]


def seed_shops(files: Data, crop: Data) -> list[Data]:
    """Who sells a crop's seeds. The package also gives Pierre's price for a few seeds that aren't among his goods, and those are only found."""
    stock = {str(i["id"]) for i in files["pierre-shop"]}
    return [b for b in crop.get("seedBuyPrices") or [] if b["place"] not in ("Pierre's", "JojaMart") or str(crop["seedId"]) in stock]


def second_year(files: Data, crop: Data) -> bool:
    return any(str(i["id"]) == str(crop["seedId"]) and i.get("availability") == "Year 2+" for i in files["pierre-shop"])


def everything(files: Data) -> dict[str, Data]:
    """What the collections count, by the game's own number. Shops come nowhere in here: they reuse numbers for other things."""
    out: dict[str, Data] = {}

    def add(raw: Data, kind: str, where: list[str], **more: Any) -> None:
        out.setdefault(str(raw["id"]), {
            "name": raw["name"], "kind": kind, "text": raw.get("description") or "", "price": raw.get("sellPrice") or 0,
            "picture": raw.get("image"), "where": where,
            **{k: v for k, v in more.items() if v}})

    for c in files["crops"]:
        shops = [f"{b['place']} ({b['price']:,} g)" for b in seed_shops(files, c)]
        later = " from year 2" if shops and second_year(files, c) else ""
        add({**c, "sellPrice": c.get("cropSellPrice")}, c["category"], [f"Grown from {c['seedName']}{', sold at ' + listed(shops) + later if shops else ''}"],
            seasons=seasons(c["seasons"]))
    for f in files["forageables"]:
        add(f, "forage", places(f.get("locations") or ""), seasons=seasons(f.get("seasons")))
    for a in files["artisan-goods"]:
        add(a, "artisan", [f"{a['equipment']}: {recipe(a['ingredients'])}" if a.get("ingredients") else str(a["equipment"])])
    for a in files["animals"]:
        for key in ("produce", "deluxeProduce"):
            if a.get(key):
                add(a[key], "animal", [f"From {article(a['name'])}{' that likes you' if key == 'deluxeProduce' else ''}"])
    for t in files["trees"]:
        if t.get("produce"):
            add(t["produce"], "fruit", [f"Grows on {article(t['name'])}"], seasons=seasons(t.get("seasons")))
        if t.get("tapper"):
            add(t["tapper"], "artisan", [f"A tapper on {article(t['name'])}"])
    for m in files["minerals"]:
        add(m, m.get("kind", "mineral"), (m.get("locations") or [])[:5] or (["Smelted in a furnace"] if m.get("kind") == "bar" else []))
    for m in files["artifacts"]:
        add(m, "artifact", (m.get("locations") or [])[:5])
    for m in files["monster-loot"]:
        add(m, "loot", [f"Dropped by {listed(m['droppedBy'][:4], 'and')}"])
    return out


def fish(raw: Data) -> Data:
    bare = raw.get("weather")
    return {"name": raw["name"], "kind": "fish", "text": raw["description"], "price": raw.get("sellPrice") or 0, "picture": raw["image"],
            # The source gives these no season, but the market only comes in winter.
            "seasons": ["winter"] if raw.get("location") == "Night Market submarine" else seasons(raw.get("seasons")),
            "weather": bare if bare in ("sunny", "rainy") else None,
            "time": raw.get("time"), "pot": raw["catchType"] == "crab-pot",
            "difficulty": raw.get("difficulty") or 0}


def gated(terms: Terms, texts: Iterable[str]) -> list[list[Any]]:
    return [[t] if (req := terms.req(t)) is None else [t, req] for t in texts]


def collections(files: Data, terms: Terms, recipes: Data) -> list[Data]:
    """Five groups, each in the order of the game's own pages. `code` is what a save calls it."""
    known, counts, caught = everything(files), files["collections"], {f["id"]: f for f in files["fish"]}
    out: list[Data] = []

    def put(group: str, code: str, thing: Data, where: list[str], needs: list[list[Any]] | None = None) -> None:
        found = gated(terms, where)
        reqs = [terms.req(thing["name"], *(n for n, _ in needs or []))]
        # Something found only in places the player hasn't heard of waits for the first of them.
        if found and all(len(p) > 1 for p in found):
            reqs.append(found[0][1] if len(found) == 1 else {"any": [p[1] for p in found]})
        req = every(*reqs)
        text = thing.get("text") or ""
        out.append({
            "id": short(group, code), "group": group, "code": code, "name": thing["name"], "kind": thing["kind"],
            "price": thing["price"], "image": picture(thing.get("picture")),
            "where": found, **({"text": text} if text and terms.req(text) is None else {}),
            **{k: thing[k] for k in ("seasons", "weather", "time", "pot", "difficulty") if thing.get(k)},
            **({"needs": needs} if needs else {}), **({} if req is None else {"req": req}),
        })

    for code in counts["itemsShipped"]:
        if thing := known.get(code):
            put("ship", code, thing, thing["where"])
    for code in counts["fish"]:
        put("fish", code, fish(caught[code]), places(caught[code].get("location") or ""))
    for code in (*counts["artifacts"], *counts["minerals"]):
        if thing := known.get(code):
            put("museum", code, thing, thing["where"])
    dishes = {r["name"]: r for r in files["cooking"]}
    for name in counts["cooking"]:
        if r := dishes.get(name):
            how = [SOURCES[s["type"]](s) for s in r["recipeSources"] if s["type"] in SOURCES]
            put("cook", r["id"], {**r, "kind": "dish", "text": r["description"], "price": r["sellPrice"] or 0, "picture": r["image"]}, how, parts(r))
    made, special = {r["name"]: r for r in files["crafting"]}, learned(files, recipes)
    for name in counts["crafting"]:
        if r := made.get(name):
            how = {"Starter": ["You know it from the start"], "Special": [special[name]] if name in special else []}.get(r["source"], [r["source"]])
            put("craft", name, {"name": name, "kind": r["category"], "text": r["description"], "price": 0, "picture": r["image"]}, how, parts(r))
    return out


def parts(raw: Data) -> list[list[Any]]:
    return [[i["name"], i["quantity"]] for i in raw["ingredients"]]


# --- people, bundles and the rest ---------------------------------------------

def happening(event: Data, terms: Terms) -> Data:
    req = terms.req(event["description"], event["details"])
    return {"hearts": event["heart"], "what": event["description"], "how": event["details"], **({} if req is None else {"req": req})}


def people(files: Data, waits: Data, terms: Terms) -> list[Data]:
    out = []
    for v in files["villagers"]:
        req = waits.get(v["name"])
        out.append({
            "id": short("person", v["name"]), "code": v["name"], "name": v["name"], "image": picture(v["image"]),
            "season": v["birthday"]["season"], "day": v["birthday"]["day"],
            "home": v["address"], "single": v["marriageable"], "hearts": v["hearts"]["max"],
            "loves": gated(terms, v["loves"]), "likes": gated(terms, v["likes"]), "hates": gated(terms, v["hates"]),
            "events": [happening(e, terms) for e in v["events"]], **({} if req is None else {"req": req}),
        })
    return out


def bundles(files: Data) -> list[Data]:
    """The usual ones. A farm with remixed bundles has its own in the save, and the web half reads them there."""
    out = []
    for b in files["bundles"]:
        if b.get("remixBundle") is not False:
            continue
        gold = b.get("goldCost")
        out.append({
            "id": b["id"].rpartition("/")[2], "name": b["name"].removesuffix(" Bundle"), "room": b["room"], "gold": gold or 0,
            "items": [[i["name"], i.get("quantity") or 1, i.get("quality") or ""] for i in b.get("items") or []], "need": b.get("itemsRequired") or 1,
            "reward": f"{b['reward']['quantity']} {b['reward']['name']}" if b.get("reward") else "",
            **({"req": "s05"} if b["room"] == "abandoned-joja-mart" else {}),
        })
    return out


def remixed(files: Data) -> Data:
    """What it takes to read a farm's own bundles: the rewards by name, and the names of things that aren't in a collection."""
    more = [i for name in ("minerals", "forageables", "cooking", "fish", "pierre-shop", "carpenter-shop") for i in files[name]]
    return {
        "rewards": {b["name"].removesuffix(" Bundle"): f"{b['reward']['quantity']} {b['reward']['name']}" for b in files["bundles"] if b.get("reward")},
        "names": {**{str(i["id"]): i["name"] for i in more if str(i.get("id", "")).isdigit()},
                  **{code: thing["name"] for code, thing in everything(files).items()}},
    }


def crops(files: Data, terms: Terms) -> list[Data]:
    out = []
    for c in files["crops"]:
        prices = sorted((b["price"], b["place"]) for b in seed_shops(files, c) if b["place"] != "Traveling Cart")
        req = terms.req(c["name"], c["seedName"])
        # Tea grows on a bush that only bears in the last week of a season, so counting days doesn't work for it.
        if not seasons(c["seasons"]) or not c.get("cropSellPrice") or c["name"] == "Tea Leaves":
            continue
        # What has to happen before the shop sells it, for advice the player can follow.
        opens = ["from year 2", "s11"] if second_year(files, c) else ["once the bus runs", "s03"] if prices and prices[0][1] == "Oasis" else None
        out.append({
            "id": short("crop", c["id"]), "code": c["id"], "name": c["name"], "image": picture(c["image"]),
            "seasons": seasons(c["seasons"]), "days": c["growDays"],
            "again": c["regrowDays"] or 0, "price": c["cropSellPrice"], "harvest": (c.get("harvestQuantity") or {}).get("min") or 1,
            "seed": prices[0][0] if prices else None, "shop": prices[0][1] if prices else "", "trellis": bool(c.get("trellis")),
            **({} if opens is None else {"opens": opens}),
            **({} if req is None else {"req": req}),
        })
    return out


def festivals(files: Data) -> list[Data]:
    return [{"name": f["name"], "season": s["id"], "from": f["startDay"], "to": f["endDay"]} for s in files["seasons"] for f in s["festivals"]]


def slayer(files: Data, rules: Data) -> list[Data]:
    return [{"id": g["id"], "name": g["name"], "goal": g["killTarget"], "reward": g["reward"]["name"], **rules[g["id"]]}
            for g in files["monster-slayer-goals"] if g["id"] in rules]


# --- texts and news -------------------------------------------------------------

def entries(files: Data, rules: list[Data], terms: Terms) -> list[Data]:
    """The game's own books and notes on the Lore page. content/entries.yaml says which, in what order, and what each waits for."""
    texts = {("book", str(b["id"])): (b["name"], b["description"]) for b in files["lost-books"]}
    texts |= {("note", str(n["id"])): (n["name"], n["description"]) for n in files["secret-notes"]}
    out = []
    for rule in rules:
        parts = []
        for number in map(str, rule["of"]):
            name, text = texts.get((rule["from"], number), ("", ""))
            # Some notes are pictures, and the source only describes those.
            if text and not re.match(r"An image-only", text):
                parts.append((name if len(rule["of"]) > 1 else None, paragraphs(text), terms.req(text)))
        if parts:
            out.append(entry(rule["id"], rule["shelf"], rule["title"], rule["about"], parts, rule.get("req")))
    return out


def paragraphs(text: str) -> str:
    """The source has each text on one line. New entries of a diary and items of a list start on their own."""
    text = re.sub(r"\s*\n\s*", "\n\n", text.strip())
    text = re.sub(r"\s+(?=(?:Day \d+|\*[A-Z]|--))", "\n\n", text)
    return re.sub(r"(?<=[.!?…]) (?=\.\.\.[A-Z])", "\n\n", text)


def news(raw: list[Data], known: list[Data]) -> list[Data]:
    """The updates by number. content/updates.yaml says what each brought."""
    out = []
    for n in raw:
        found = re.search(r"\d+\.\d+(?:\.\d+)*", n["title"])
        number = found[0] if found else n["title"]
        ours: Data = next((k for k in known if str(k["match"]) == number), {})
        out.append({"id": n["id"], "title": f"Update {number}", "at": n["at"], "url": n["url"], "added": ours.get("added", [])})
    return out


def assets(sources: dict[str, Data]) -> dict[str, str]:
    source = sources.get("valley", {})
    files, cover = source.get("files"), {"cover.jpg": steam_news.cover(STEAM)}
    if not files:
        return cover
    used = {t["image"] for t in collections(files, Terms({}), {})} | {picture(x["image"]) for name in ("villagers", "crops") for x in files[name]}
    paths = {t["picture"] for t in everything(files).values()} | {x["image"] for n in ("fish", "cooking", "crafting", "villagers", "crops") for x in files[n]}
    named = {picture(p): p for p in sorted(filter(None, paths))}
    return cover | {name: f"{PICTURES}/v{source['version']}/{quote(p)}" for name, p in named.items() if name and name in used}


def build(sources: dict[str, Data], load: Callable[[str], Any]) -> Data:
    quests, rules, files = load("quests"), load("game"), sources.get("valley", {}).get("files")
    terms = Terms(load("spoilers"))
    points = [
        {"id": q["id"], "title": q["title"], "kind": c["kind"], "chapter": c["id"], "order": n, "requires": q.get("after", [])}
        for n, (c, q) in enumerate((c, q) for c in quests["chapters"] for q in c["quests"])
    ]
    valley: Data = {"things": [], "people": [], "bundles": [], "crops": [], "festivals": [], "slayer": [], "everyone": [], "rewards": {}, "names": {}}
    if files:
        try:
            valley = {"things": collections(files, terms, rules["recipes"]), "people": people(files, rules["people"], terms), "bundles": bundles(files),
                      "crops": crops(files, terms), "festivals": festivals(files), "slayer": slayer(files, rules["slayer"]),
                      "everyone": files["universal-gifts"]["loves"], **remixed(files)}
        except (KeyError, TypeError, AttributeError) as error:
            raise SourceError(f"the package has a new form: {error!r}") from error
    chapters = [{"id": c["id"], "title": c["title"], "order": n, "kind": c["kind"]} for n, c in enumerate(quests["chapters"])]
    return {
        "valley": {"version": str(rules["version"]), **valley},
        "rules": {"perfection": rules["perfection"], "stardrops": [{"id": k, **v} for k, v in rules["stardrops"].items()]},
        "news": news(sources.get("news", {}).get("items", []), load("updates")),
        "achievements": load("achievements"),
        "progress": {"kinds": quests["kinds"], "chapters": chapters, "points": points},
        "entries": entries(files, load("entries"), terms) if files else [],
    }
