import type { Facts } from "@core/types";
import { describe, expect, it } from "vitest";
import { finished, published, seeFor } from "../../../web/tests/data";
import { goalKey, reached } from "../../shared/web/checklist";
import { foundKey } from "../../shared/web/map";
import { HEADER, readSave } from "./save";
import type { Files, View } from "./types";
import { entities, makeView, markDone, ownKey, pickVehicles } from "./view";

const files = published("games/gtav"), raw = files as unknown as Files;
const view = (facts: Facts): View => makeView(files, { see: seeFor(files.progress, facts), facts });
const NEW: Facts = {}, MIDWAY = finished(files.progress, "c3m07"), AFTER = finished(files.progress, "c6m02");
const goal = (v: View, id: string) => v.goals.flatMap((g) => g.goals).find((g) => g.id === id)!;
const names = (v: View): string[] => v.map.layers.map((l) => l.name);

describe("what a profile may see", () => {
  it("opens layers and goals as the story does", () => {
    const later = ["Letter scraps", "Spaceship parts", "Nuclear waste", "Submarine pieces", "Epsilon tracts"];
    expect(later.filter((n) => names(view(NEW)).includes(n))).toEqual([]);
    expect(later.filter((n) => names(view(MIDWAY)).includes(n))).toEqual(later.slice(0, 3));
    expect(goal(view(NEW), "waste")).toBeUndefined();
    expect(goal(view(MIDWAY), "waste")).toMatchObject({ goal: 30, counted: 0 });
    expect(view(NEW).goals.find((g) => g.id === "collect")!.hidden).toBe(3);
  });
  it("never waits with anything from GTA Online", () => {
    const online = raw.map.layers.filter((l) => l.group === "online").map((l) => l.name);
    expect(online).toHaveLength(5);
    expect(online.filter((n) => !names(view(NEW)).includes(n))).toEqual([]);
  });
  it("gives search a requirement for every layer that has one", () => {
    const found = entities(files).filter((e) => e.kind === "layer" && seeFor(files.progress, NEW)(e.req, e.scope)).map((e) => e.name);
    expect(found.sort()).toEqual(names(view(NEW)).sort());
  });
});

describe("the checklist", () => {
  it("counts ticks from the map and finished missions, and the higher number wins", () => {
    const v = view({ ...MIDWAY, [foundKey("waste", "1")]: true, [foundKey("waste", "2")]: true, "q/f01": true, [goalKey("tonya")]: 3 });
    expect(goal(v, "waste")).toMatchObject({ counted: 2, link: { to: "/gtav/map/waste" } });
    expect(goal(v, "tonya")).toMatchObject({ counted: 1, entered: 3 });
    expect(reached(goal(v, "tonya"))).toBe(3);
  });
  it("wants 25 jumps of 50, and any one ending", () => {
    const all = Object.fromEntries(raw.map.layers.find((l) => l.id === "jumps")!.points.map((p) => [foundKey("jumps", p.id), true]));
    const v = view({ ...MIDWAY, ...all });
    expect([goal(v, "jumps").counted, goal(v, "alljumps").counted]).toEqual([25, 50]);
    for (const end of ["end1", "end2", "end3"]) expect(goal(view({ ...AFTER, [`q/${end}`]: true }), "story").counted).toBe(1);
  });
});

describe("Steam achievements", () => {
  it("prove the story up to the last one, and only what the profile lacks", () => {
    const got = ["ach00", "ach05", "ach01", "ach15", "ach99"];
    const { story, layers } = view(NEW).proof(got);
    expect(story).toEqual({ id: "c3m01", title: "Fame or Shame" });
    expect(layers.map((l) => [l.name, l.keys.length])).toEqual([["Spaceship parts", 50]]);
    const after = { ...markDone(view(NEW).upTo("c3m01")), ...Object.fromEntries(layers.flatMap((l) => l.keys.map((k) => [k, true]))) };
    expect(view(after).proof(got)).toEqual({ story: null, layers: [] });
  });
});

describe("the garage", () => {
  const { vehicles } = view({ [ownKey(raw.garage.vehicles.find((v) => v.name === "Adder")!.id)]: true });
  it("finds by name, maker and kind, or lists what's owned", () => {
    const adder = vehicles.find((v) => v.name === "Adder")!;
    expect(adder.owned).toBe(true);
    expect(pickVehicles(vehicles, "truffade ADD", "", false)).toEqual([adder]);
    expect(pickVehicles(vehicles, "", "Super", true)).toEqual([adder]);
    expect(pickVehicles(vehicles, "", "Super", false).map((v) => v.name)).toEqual(["Adder", "Zentorno"]);
    expect(pickVehicles(vehicles, "nothing like it", "", false)).toEqual([]);
  });
});

describe("a PC save", () => {
  const save = (title: string, start = [0, 0, 0, 1]): Uint8Array => {
    const bytes = new Uint8Array(HEADER + 40).fill(0);
    bytes.set(start);
    [...title].forEach((c, i) => { bytes[4 + i * 2] = c.charCodeAt(0) & 255; bytes[5 + i * 2] = c.charCodeAt(0) >> 8; });
    return bytes;
  };
  it("is named after the last mission", () => {
    expect(readSave(save("The Long Stretch (12.4%)"))).toEqual({ title: "The Long Stretch", percent: 12.4 });
    expect(readSave(save("(Autosave) Hang Ten (54,3%) - 07/17/21 22:47:38"))).toEqual({ title: "Hang Ten", percent: 54.3 });
    expect(view(NEW).mission("father/son")?.id).toBe("c1m05");
    expect(view(NEW).mission("The Long")).toBeNull();
  });
  it("is refused when it's something else", () => {
    expect(readSave(save("Hang Ten (54.3%)", [0, 0, 0, 4]))).toBeNull();
    expect(readSave(save("No percentage"))).toBeNull();
    expect(readSave(save("Too much (840%)"))).toBeNull();
    expect(readSave(new Uint8Array(20))).toBeNull();
  });
});
