"""The game's public notice board: version notes, events and warps, as text without markup.

HoYoverse writes these for the game client, so there's no web page to link to. Times come in two kinds: the same
moment everywhere, given in UTC+8, and the server's own time. Both are turned into UTC here.
"""

from __future__ import annotations

import html
import itertools
import re
from collections.abc import Callable
from datetime import UTC, datetime, timedelta, timezone
from html.parser import HTMLParser
from typing import Any

import httpx

from trailnet.games import SourceError

EVERYWHERE = 8
TIME = re.compile(r'<t class="(t_gl|t_lc)">\s*(\d{4}/\d\d/\d\d \d\d:\d\d(?::\d\d)?)\s*</t>')
Node = dict[str, Any]


def fetch(client: httpx.Client, api: str, query: dict[str, str]) -> dict[str, Any]:
    raw = {}
    for name in ("getAnnList", "getAnnContent"):
        response = client.get(f"{api}/{name}", params=query)
        response.raise_for_status()
        raw[name] = response.json()
    return normalize(raw["getAnnList"], raw["getAnnContent"])


def utc(text: str, offset: int) -> str:
    text = text.replace("/", "-")
    moment = datetime.fromisoformat(text).replace(tzinfo=timezone(timedelta(hours=offset)))
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


class Reader(HTMLParser):
    """Keeps headings, paragraphs, lists and tables. Links only work inside the game, and pictures can't be checked for spoilers."""

    def __init__(self, server: int):
        super().__init__(convert_charrefs=True)
        self.server = server
        self.blocks: list[Node] = []
        self.run: list[Node] = []
        self.bold = self.link = self.lists = 0
        self.items: list[list[Node]] = []
        self.rows: list[list[tuple[list[Node], int]]] | None = None
        self.span = 1
        self.local_times: set[str] = set()

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "strong":
            self.bold += 1
        elif tag == "a":
            self.link += 1
            self.run.append({"t": "text", "v": "(link in the game)"})
        elif tag == "img":
            self.blocks.append({"t": "picture"})
        elif tag == "ul" or tag == "ol":
            self.end_item()
            self.lists += 1
        elif tag == "table":
            self.rows = []
        elif tag == "tr" and self.rows is not None:
            self.rows.append([])
        elif tag in ("td", "th"):
            self.run = []
            self.span = int(dict(attrs).get("rowspan") or 1)
        elif tag in ("p", "br") and self.run:
            self.run.append({"t": "text", "v": " "})

    def handle_endtag(self, tag: str) -> None:
        if tag == "strong":
            self.bold = max(0, self.bold - 1)
        elif tag == "a":
            self.link = max(0, self.link - 1)
        elif tag == "li":
            self.end_item()
        elif tag in ("ul", "ol"):
            self.end_item()
            self.lists = max(0, self.lists - 1)
            if self.lists == 0 and self.items:
                self.blocks.append({"t": "ul", "items": self.items})
                self.items = []
        elif tag in ("td", "th") and self.rows:
            self.rows[-1].append((self.take(), self.span))
        elif tag == "table" and self.rows is not None:
            self.blocks += table(self.rows)
            self.rows = None
        elif tag in ("p", "h1", "h2", "h3", "summary") and not self.lists and self.rows is None:
            self.paragraph(heading=tag != "p")

    def handle_data(self, data: str) -> None:
        if self.link:
            return
        at = 0
        for m in TIME.finditer(data):
            self.text(data[at:m.start()])
            local = m[1] == "t_lc"
            if local:
                self.local_times.add(m[2].replace("/", "-")[:16])
            self.run.append({"t": "time", "at": utc(m[2], self.server if local else EVERYWHERE)})
            at = m.end()
        self.text(data[at:])

    def text(self, value: str) -> None:
        value = re.sub(r"\s+", " ", value)
        if value:
            self.run.append({"t": "b", "c": [{"t": "text", "v": value}]} if self.bold else {"t": "text", "v": value})

    def take(self) -> list[Node]:
        run, self.run = self.run, []
        return run if plain(run).strip() else []

    def end_item(self) -> None:
        if self.lists and (item := self.take()):
            self.items.append(item)

    def paragraph(self, heading: bool) -> None:
        run = self.take()
        if not run:
            return
        text = plain(run).strip()
        if text.startswith("■"):
            self.blocks.append({"t": "h", "level": 3, "c": [{"t": "text", "v": text.lstrip("■ ")}]})
        elif heading or re.fullmatch(r"\d+\. .{1,40}", text):
            self.blocks.append({"t": "h", "level": 2, "c": [{"t": "text", "v": text}]})
        else:
            self.blocks.append({"t": "p", "c": run})


def table(rows: list[list[tuple[list[Node], int]]]) -> list[Node]:
    """Cells that span rows leave the ones below them empty."""
    width = max((len(r) for r in rows), default=0)
    if len(rows) < 2 or width == 0:
        return [{"t": "p", "c": c} for r in rows for c, _ in r if c]
    held = [0] * width
    out = []
    for row in rows:
        cells = iter(row)
        line: list[list[Node]] = []
        for column in range(width):
            if held[column]:
                held[column] -= 1
                line.append([])
                continue
            cell, span = next(cells, ([], 1))
            held[column] = span - 1
            line.append(cell)
        out.append(line)
    return [{"t": "table", "head": out[0], "rows": out[1:]}]


def plain(nodes: list[Node]) -> str:
    return "".join(n["v"] if "v" in n else plain(n["c"]) if "c" in n else "\u23f1" for n in nodes)


def lines(block: Node) -> list[list[Node]]:
    if block["t"] == "ul":
        return list(block["items"])
    if block["t"] == "table":
        return [c for row in [block["head"], *block["rows"]] for c in row]
    return [block["c"]] if "c" in block else []


def without_gaps(blocks: list[Node]) -> list[Node]:
    """Says so where a section was only a picture, and otherwise leaves pictures out."""
    out: list[Node] = []
    for i, b in enumerate(blocks):
        if b["t"] != "picture":
            out.append(b)
        elif out and out[-1]["t"] == "h" and (i + 1 == len(blocks) or blocks[i + 1]["t"] == "h"):
            out.append({"t": "p", "c": [{"t": "text", "v": "Only shown as a picture in the game."}]})
    return out


def normalize(listing: dict[str, Any], content: dict[str, Any]) -> dict[str, Any]:
    try:
        if listing["retcode"] != 0 or content["retcode"] != 0:
            raise SourceError(f"the notice board answered {listing['retcode']} and {content['retcode']}")
        server = int(listing["data"]["timezone"])
        bodies = {a["ann_id"]: a["content"] for part in ("list", "pic_list") for a in content["data"][part]}
        listed = [a for group in listing["data"]["list"] for a in group["list"]]
        listed += [a for group in listing["data"]["pic_list"] for kind in group["type_list"] for a in kind["list"]]
        items = []
        for a in listed:
            title = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", a["title"]))).strip()
            if not title or not bodies.get(a["ann_id"]):
                continue  # A poster without any text.
            reader = Reader(server)
            reader.feed(bodies[a["ann_id"]])
            reader.close()
            # The list doesn't say which kind of time its end is, but the text gives the same moment with its kind.
            local = a["end_time"][:16] in reader.local_times
            items.append({
                "id": str(a["ann_id"]), "title": title, "from": utc(a["start_time"], EVERYWHERE),
                "to": utc(a["end_time"], server if local else EVERYWHERE), "blocks": without_gaps(reader.blocks),
            })
    except (KeyError, TypeError, ValueError) as error:
        raise SourceError(f"unexpected schema: {type(error).__name__} {error}") from error
    return {"serverOffset": server, "items": items}


def validate(data: dict[str, Any]) -> None:
    if not data["items"]:
        raise SourceError("the notice board is empty")
    if not any(i["blocks"] for i in data["items"]):
        raise SourceError("no notice has any text")


Tagger = Callable[[str], dict[str, Any]]


def tagger(roster: dict[str, Any], quests: dict[str, Any], terms: dict[str, Any], story: str) -> Tagger:
    """Finds what a text names. `refs` are entries with a rule of their own, `req` is what has to be finished."""
    known: dict[str, tuple[str, Any]] = {}

    def add(name: str, kind: str, value: Any) -> None:
        if len(name) > 3:
            known.setdefault(name.lower(), (kind, value))

    paths = {c["path"] for c in roster["characters"].values()} | {c["path"] for c in roster["cones"].values()}
    for kind, table in (("char", "characters"), ("cone", "cones"), ("set", "sets")):
        for key, entry in roster[table].items():
            if not entry.get("twin"):
                add(entry["name"], "ref", f"{kind}:{key}")
    for name, req in terms.items():
        add(name, "req", None if req == "open" else req)
    first: dict[str, Any] = {}
    for p in sorted(quests["points"], key=lambda p: p["order"]):
        # A mission's title may be seen once the mission can be started, as on the progress page.
        req = None if not p["requires"] else {"any" if p.get("any") else "all": p["requires"]}
        first.setdefault(p["chapter"], req)
        add(p["title"], "req", req)
    for c in quests["chapters"]:
        add(c["title"], "req", first.get(c["id"], story))
    names = re.compile(rf"(?<!\w)(?:{'|'.join(re.escape(n) for n in sorted(known, key=len, reverse=True))})(?!\w)") if known else None
    # "Name (Path: Element)", and light cones as "Name (Path)".
    labelled = re.compile(rf"([^,;:\"“”()]+?)[\"”]? \(({'|'.join(re.escape(p) for p in sorted(paths))})(?::[^)]*)?\)") if paths else None
    mission = re.compile(r"(?:Mission|Continuance)s? [\"“]([^\"”]+)[\"”]")

    def tag(text: str) -> dict[str, Any]:
        refs: set[str] = set()
        reqs: list[Any] = []

        def use(kind: str, value: Any) -> None:
            if kind == "ref":
                refs.add(value)
            elif value is not None and value not in reqs:
                reqs.append(value)

        low = text.lower()
        for m in names.finditer(low) if names else ():
            use(*known[m[0]])
        for m in labelled.finditer(text) if labelled else ():
            before = m[1].lower()
            path = next((k for k in known if k.endswith(f" • {m[2].lower()}") and before.endswith(k.split(" • ")[0])), None)
            if path:
                use(*known[path])
            elif not any(before.endswith(k) for k in known):
                use("req", story)  # Newer than our data.
        for m in mission.finditer(text):
            if not names or not names.search(m[1].lower().split(" — ")[-1]):
                use("req", story)
        return {**({"refs": sorted(refs)} if refs else {}), **({"req": reqs[0] if len(reqs) == 1 else {"all": reqs}} if reqs else {})}

    return tag


def events(blocks: list[Node], asks: re.Pattern[str]) -> list[Node]:
    """The version notes list every event with its dates. Endgame seasons have only the dates, under their name."""
    out: list[Node] = []
    name, said, current = "", "", None
    for b in blocks:
        if b["t"] == "h":
            name, said, current = plain(b["c"]), "", None
        for line in lines(b) if b["t"] in ("p", "ul") else ():
            text = plain(line).strip()
            times = [n["at"] for n in flat(line) if n["t"] == "time"]
            season = re.fullmatch("\u23f1 [–-] \u23f1", text) is not None
            if text.startswith(("Event Period:", "Event Duration:")) or season:
                ending = re.sub(r"^.*? [–-] ", "", text)
                current = {"name": name, "after": after(text), "from": times[0] if len(times) > 1 else None, "to": times[-1] if times else None,
                           "about": said}
                if not times:
                    current["until"] = ending
                out.append(current)
            elif current and (level := asks.search(text)):
                current["level"] = int(level[1])
            elif b["t"] == "ul" and len(b["items"]) == 1:
                name, said = text, ""
            else:
                said += f"{text} "
    return out


NEW = re.compile(r"\d+\. New (.+)")
BY_NAME = re.compile("Characters|Light Cones|W-Engines|Events")


def added(blocks: list[Node]) -> list[tuple[str, list[str]]]:
    """What a version brings: the names under each "New ..." heading. They're headings themselves, or lists of one."""
    out = []
    for i, b in enumerate(blocks):
        found = NEW.fullmatch(plain(b["c"]).strip()) if b["t"] == "h" else None
        if not found:
            continue
        part = list(itertools.takewhile(lambda x, level=b["level"]: x["t"] != "h" or x["level"] > level, blocks[i + 1:]))  # type: ignore[misc]
        names = [plain(x["c"]) for x in part if x["t"] == "h"] or [plain(x["items"][0]) for x in part if x["t"] == "ul" and len(x["items"]) == 1]
        if names:
            out.append((found[1], [n.strip() for n in names]))
    return out


def short(name: str) -> str:
    """5-Star Character Ellen (Destruction: Ice) is Ellen."""
    name = re.sub(r"^(?:\d-Star|[SAB]-Rank) (?:Character |Agent |W-Engine |Bangboo )?|^Adds a new area: ", "", name)
    return re.sub(r'^"([^"]*)"$', r"\1", re.sub(r" \([^()]*\)(?=\"?$)", "", name))


def after(text: str) -> str | None:
    found = re.search(r"After the Version (\d+\.\d+) update", text, re.IGNORECASE)
    return found[1] if found else None


def releases(source: dict[str, Any]) -> dict[str, str]:
    """When each version starts: its notice gives the start of the maintenance and how long it takes. A game whose
    notices say it in another way puts the answer in the source itself."""
    if "releases" in source:
        return dict(source["releases"])
    out = {}
    for item in source["items"]:
        version = re.search(r"Version (\d+\.\d+)", item["title"])
        for b in item["blocks"] if version else ():
            for line in lines(b):
                hours = re.search(r"^Begins at \u23f1\. The update will take approximately (\d+) hours", plain(line).strip())
                if hours and version:
                    begins = datetime.fromisoformat(next(n["at"] for n in flat(line) if n["t"] == "time"))
                    out[version[1]] = (begins + timedelta(hours=int(hours[1]))).strftime("%Y-%m-%dT%H:%M:%SZ")
    return out


def flat(nodes: list[Node]) -> list[Node]:
    return [x for n in nodes for x in (flat(n["c"]) if "c" in n else [n])]


def newest(quests: dict[str, Any]) -> str:
    """The end of the newest story we know. What's newer than our data waits for it."""
    last = max((c for c in quests["chapters"] if c["kind"] == "main"), key=lambda c: c["order"])["id"]
    return str(max((p for p in quests["points"] if p["chapter"] == last), key=lambda p: p["order"])["id"])


def build(source: dict[str, Any], rules: dict[str, Any], roster: dict[str, Any], quests: dict[str, Any]) -> dict[str, Any]:
    story = newest(quests)
    tag = tagger(roster, quests, rules["terms"], story)
    safe = re.compile("|".join(f"(?:{p})" for p in rules["safe"]))
    sale = re.compile(rules["sale"], re.IGNORECASE)
    asks = re.compile(rules["level"])

    def mark(text: str, closed: bool) -> dict[str, Any]:
        """Story text that names nothing we know is still story, so only known harmless lines get through."""
        found = tag(text)
        if closed and not safe.fullmatch(text.strip()):
            found["req"] = {"all": [story, found["req"]]} if "req" in found else story
        return found

    started = releases(source)
    items, calendar = [], []
    for item in source["items"]:
        kind = next((k for k in rules["kinds"] if re.search(k["match"], item["title"])), rules["other"])
        if kind.get("skip"):
            continue
        closed = kind["story"] or not roster["characters"]
        version = re.search(r"Version (\d+\.\d+)", item["title"])
        blocks = []
        for b in item["blocks"]:
            for part in [{"t": "ul", "items": [i]} for i in b["items"]] if b["t"] == "ul" else [b]:
                text = " ".join(plain(line) for line in lines(part))
                if text.strip() != rules["greeting"] and not sale.search(text):
                    blocks.append({**part, **mark(text, closed)})
        levels = [int(m[1]) for b in item["blocks"] for line in lines(b) if (m := asks.match(plain(line).strip()))]
        ends = item["to"] if kind.get("ends") and days(item["from"], item["to"]) < 365 else None
        entry = {
            "id": item["id"], "kind": kind["label"], "title": {"text": item["title"], **mark(item["title"], closed)},
            "safeTitle": f"{kind['safeTitle']} for version {version[1]}" if version else kind["safeTitle"],
            "from": item["from"], "to": ends, "blocks": blocks, **({"level": min(levels)} if levels else {}),
        }
        if kind.get("events"):
            news = []
            for section, names in added(item["blocks"]):
                shown = []
                for name in names:
                    if sale.search(name):
                        continue
                    # As in the calendar and on banners, only what is named counts. A character or weapon we don't know waits for the story.
                    rule = mark(name, closed and not BY_NAME.fullmatch(section))
                    if section != "Events" and BY_NAME.fullmatch(section) and "refs" not in rule:
                        rule = mark(name, closed)
                    shown.append({"text": short(name), **rule})
                if shown:
                    news.append({"section": section, "names": shown})
            entry["added"] = news
        items.append(entry)
        if kind.get("calendar") and ends:
            since = next((v for b in item["blocks"] for line in lines(b) if (v := after(plain(line)))), "")
            calendar.append({"news": item["id"], "name": entry["title"], "from": started.get(since, item["from"]), "to": ends})
        if kind.get("events"):
            for e in events(item["blocks"], asks):
                if sale.search(e.pop("about")):
                    continue
                since = e.pop("after") or ""
                e["from"] = e["from"] or started.get(since, item["from"])
                calendar.append({**e, "news": item["id"], "name": {"text": e["name"], **mark(e["name"], not roster["characters"])}})
    return {
        "serverOffset": source["serverOffset"], "version": max(started, key=lambda v: [int(n) for n in v.split(".")], default=None),
        "items": sorted(items, key=lambda i: i["from"], reverse=True), "calendar": calendar,
    }


def days(start: str, end: str) -> int:
    return (datetime.fromisoformat(end) - datetime.fromisoformat(start)).days
