import { makeSee } from "@core/redact";
import type { Facts } from "@core/types";
import { describe, expect, it } from "vitest";
import { finished, published, seeFor } from "../../../web/tests/data";
import { goalKey, reached } from "../../shared/web/checklist";
import { foundKey } from "../../shared/web/map";
import { HEADER, readSave, steamName } from "./save";
import type { Files, View } from "./types";
import { entities, makeView, markDone, seenKey } from "./view";
import { hotspots } from "./wildlife";

const files = published("games/rdr2"), raw = files as unknown as Files;
const view = (facts: Facts): View => makeView(files, { see: seeFor(files.progress, facts), facts });
const NEW: Facts = {}, MIDWAY = finished(files.progress, "c4m14"), AFTER = finished(files.progress, "c6m21");
const goal = (v: View, id: string) => v.goals.flatMap((g) => g.goals).find((g) => g.id === id)!;

describe("what a profile may see", () => {
  const graves = raw.map.layers.find((l) => l.id === "graves")!.points.map((p) => p.name!);
  const text = (facts: Facts): string => JSON.stringify([view(facts), entities(files).filter((e) => seeFor(files.progress, facts)(e.req, e.scope))]);
  it("keeps the graves, the south-west and later places out until the story is over", () => {
    const secrets = [...graves, "Graves", "New Austin", "Tumbleweed", "Pike's Basin", "Pronghorn Ranch", "Beecher's Hope", "Cholla Springs"];
    expect(graves).toHaveLength(9);
    for (const facts of [NEW, MIDWAY]) expect(secrets.filter((s) => text(facts).includes(s))).toEqual([]);
    expect(secrets.filter((s) => !text(AFTER).includes(s))).toEqual(["Beecher's Hope"]);
  });
  it("counts what is hidden without saying what", () => {
    const bones = view(NEW).map.layers.find((l) => l.id === "bones")!;
    expect([bones.points.length, bones.hidden]).toEqual([22, 8]);
    expect(view(AFTER).map.layers.find((l) => l.id === "bones")!.hidden).toBe(0);
    expect(view(NEW).goals.find((g) => g.id === "collect")!.hidden).toBe(1);
    expect(view(NEW).species.every((s) => s.spots.every((c) => c.x >= 95 || c.y <= 95))).toBe(true);
    expect(view(NEW).species.some((s) => s.more)).toBe(true);
  });
  it("fails closed when a requirement isn't a known mission", () => {
    const odd = { ...files, map: { ...raw.map, late: { ...raw.map.late, req: "nonsense" } } };
    expect(makeView(odd, { see: makeSee({ story: false, roster: false }, new Set(["nonsense"]), new Set()), facts: AFTER }).map.places.map((p) => p.name)).not.toContain("Tumbleweed");
  });
});

it("the checklist counts ticks from the map and the compendium, and the higher number wins", () => {
  const ticks = Object.fromEntries(["1", "2", "3"].map((id) => [foundKey("bones", id), true]));
  const v = view({ ...ticks, [seenKey("deer")]: true, [seenKey("crow")]: true, [seenKey("yarrow")]: true, [goalKey("animals")]: 20 });
  expect(reached(goal(v, "bones"))).toBe(3);
  expect(goal(v, "animals")).toMatchObject({ counted: 2, entered: 20 });
  expect([reached(goal(v, "animals")), reached(goal(v, "plants"))]).toEqual([20, 1]);
  expect(reached(goal(view(finished(files.progress, "e2m11")), "story"))).toBe(1);
});

describe("Steam achievements", () => {
  it("prove the story up to the last one, and only what the profile lacks", () => {
    const got = ["achievement1", "achievement4", "achievement2", "achievement22", "achievement99"];
    const { story, goals } = view(NEW).proof(got);
    expect(story).toEqual({ id: "c3m19", title: "The Battle of Shady Belle" });
    expect(goals.map((g) => g.id)).toEqual(["strangers"]);
    const after = { ...markDone(view(NEW).upTo("c3m19")), [goalKey("strangers")]: 10 };
    expect(Object.keys(after)).toHaveLength(46);
    expect(view(after).proof(got)).toEqual({ story: null, goals: [] });
  });
  it("accept an address, a number or a name", () => {
    expect(["https://steamcommunity.com/id/made-up/", "steamcommunity.com/profiles/76561190000000000/games?x=1", " made-up "].map(steamName)).toEqual(["made-up", "76561190000000000", "made-up"]);
    expect(["", "a b", "https://example.com/id/x", "../x"].map(steamName)).toEqual([null, null, null, null]);
  });
});

describe("a PC save", () => {
  const save = (title: string, start = [0, 0, 0, 4]): Uint8Array => {
    const bytes = new Uint8Array(HEADER + 40).fill(0);
    bytes.set(start);
    [...title].forEach((c, i) => { bytes[4 + i * 2] = c.charCodeAt(0) & 255; bytes[5 + i * 2] = c.charCodeAt(0) >> 8; });
    return bytes;
  };
  it("is named after the last mission", () => {
    expect(readSave(save("(Autosave) American Venom (84.0%) - 07/17/21 22:47:38"))).toEqual({ title: "American Venom", percent: 84 });
    expect(readSave(save("Pouring Forth Oil - IV (21,5%) - 1.2.26"))).toEqual({ title: "Pouring Forth Oil - IV", percent: 21.5 });
    expect(view(NEW).mission("pouring forth oil  iv")?.id).toBe("c2m16");
    expect(view(NEW).mission("Pouring Forth")).toBeNull();
  });
  it("is refused when it's something else", () => {
    expect(readSave(save("American Venom (84.0%)", [80, 75, 3, 4]))).toBeNull();
    expect(readSave(save("No percentage"))).toBeNull();
    expect(readSave(save("Too much (840%)"))).toBeNull();
    expect(readSave(new Uint8Array(20))).toBeNull();
  });
});

it("finds the busiest places, apart from each other", () => {
  const spots = [...[0, 1, 2].flatMap((x) => [0, 1, 2].map((y) => ({ x: 10 + x, y: 10 + y, level: 3 }))), ...[0, 1].map((x) => ({ x: 60 + x, y: 10, level: 3 })), { x: 13, y: 10, level: 1 }];
  expect(hotspots(spots)[0]).toEqual({ x: 11.5, y: 11.5 });
  expect(hotspots(spots).length).toBeLessThanOrEqual(2);
  expect(hotspots([])).toEqual([]);
});
