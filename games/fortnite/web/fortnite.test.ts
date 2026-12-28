import type { Facts } from "@core/types";
import { expect, it } from "vitest";
import { published } from "../../../web/tests/data";
import { goalKey } from "../../shared/web/checklist";
import { foundKey } from "../../shared/web/map";
import type { Files, View } from "./types";
import { avoidKey, candidates, draw, entities, forget, landing, left, makeView, ratio, records, wishKey } from "./view";

const files = published("games/fortnite"), raw = files as unknown as Files;
const NOW = Date.parse("2026-12-24T12:00:00Z");
const view = (facts: Facts, now = NOW): View => makeView(files, facts, now);
const named = raw.map.places.filter((p) => !p.landmark), first = named[0]!, second = named[1]!;

it("names every place once, and starts with the named ones on the map", () => {
  const { map } = view({});
  expect(map.layers.map((l) => [l.id, l.on, l.points.length])).toEqual([["named", true, 15], ["landmarks", false, 29]]);
  expect(map.ground.picture).toBe("/data/assets/fortnite/map-20261218013017.png");
  expect(new Set(raw.map.places.map((p) => p.name)).size).toBe(44);
});

it("counts places ticked on the map on the checklist", () => {
  const goal = (facts: Facts) => view(facts).goals.flatMap((g) => g.goals).find((g) => g.id === "inf1-tour")!;
  expect([goal({}).goal, goal({}).counted, goal({ [foundKey("named", first.id)]: true }).counted]).toEqual([15, 0, 1]);
  expect(view({ [goalKey("inf1-presents")]: 5 }).goals[0]!.goals[0]!.entered).toBe(5);
});

it("drops what has ended", () => {
  expect(view({}).goals.map((g) => g.id)).toContain("winterfest");
  const later = view({}, Date.parse("2027-01-09T12:00:00Z")), after = view({}, Date.parse("2100-01-01T00:00:00Z"));
  expect([later.goals.some((g) => g.id === "winterfest"), later.over, after.over]).toEqual([false, false, true]);
  expect(view({}).shop.items.length - after.shop.items.length).toBe(1);
});

it("picks a place you haven't ruled out or just been to", () => {
  const facts = { [avoidKey(first.id)]: true, ...landing(second, 4, new Date("2026-12-24T10:00:00Z")) }, v = view(facts);
  const ids = candidates(v.places, v.landings, { landmarks: false, fresh: true }).map((p) => p.id);
  expect(ids).toHaveLength(13);
  expect(ids).not.toContain(second.id);
  expect(candidates(v.places, v.landings, { landmarks: true, fresh: false })).toHaveLength(43);
  // Never the same twice in a row, unless there's nothing else.
  expect([draw(["a", "b"], "a", () => 0), draw(["a"], "a", () => 0.99), draw([], null)]).toEqual(["b", "a", null]);
});

it("adds up landings, also with a broken one among them", () => {
  const at = (h: number) => new Date(Date.UTC(2026, 11, 24, h));
  const v = view({ ...landing(first, 1, at(1)), ...landing(first, 9, at(2)), ...landing(second, 3, at(3)), "drop/log/x": "nonsense" });
  expect(records(v.landings).map((r) => [r.name, r.times, r.average, r.wins])).toEqual([[second.name, 1, 3, 0], [first.name, 2, 5, 1]]);
  expect(forget(v.landings[0]!)).toEqual({ [Object.keys(landing(second, 3, at(3)))[0]!]: null });
});

it("remembers a wish when the item has left", () => {
  const { shop } = view({ [wishKey("gone")]: "Something old", [wishKey(raw.shop.offers[0]!.item)]: "Here" });
  expect(shop.wishes.map((w) => [w.name, w.offer !== null])).toEqual([["Here", true], ["Something old", false]]);
});

it("words and numbers", () => {
  expect([left("2026-12-24T23:59:59Z", NOW), left("2026-12-24T12:05:00Z", NOW), left("2026-12-31T23:59:59Z", NOW)]).toEqual(["Leaves in 12 h", "Leaves in 1 h", "Leaves in 8 days"]);
  expect(ratio({ matches: 40, wins: 4, kills: 90, minutes: 1 })).toBe(2.5);
});

it("every link in a guide leads somewhere", () => {
  const known = new Set(entities(files).map((e) => `${e.kind}:${e.id}`)), refs: string[] = [];
  JSON.stringify(files.guides, (_, v: unknown) => {
    if (v && typeof v === "object" && "t" in v && v.t === "ref") { const { kind, id } = v as unknown as { kind: string; id: string }; refs.push(`${kind}:${id}`); }
    return v;
  });
  expect(refs.length).toBeGreaterThanOrEqual(8);
  expect(refs.filter((r) => !known.has(r))).toEqual([]);
});
