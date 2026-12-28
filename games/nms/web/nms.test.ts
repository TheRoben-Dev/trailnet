import type { Facts } from "@core/types";
import { describe, expect, it } from "vitest";
import { finished, published, seeFor } from "../../../web/tests/data";
import { madeUpSave, pack } from "../../../web/tests/nms-save";
import { boosterOf, codeOfBooster, placeOf, readAddress, toCentre } from "./address";
import { duration, GATHER, makePlan } from "./plan";
import { readSave, unpack } from "./save";
import type { Files, Item, View, Way } from "./types";
import { baseKey, entities, forget, glyphKey, haveKey, knowKey, makeView, matches, noteKey, SAVE, stockKey, wantKey, wayKey } from "./view";

const files = published("games/nms"), raw = files as unknown as Files;
const view = (facts: Facts): View => makeView(files, { see: seeFor(files.progress, facts), facts });
const thing = (name: string) => raw.things.items.find((i) => i.name === name)!;
const id = (name: string): string => thing(name).id;
const ALL = finished(files.progress, ...files.progress.points.map((p) => p.id));

describe("addresses", () => {
  it("turns coordinates into glyphs and back", () => {
    // Planet 1 of system 1, two regions from the middle.
    expect(boosterOf("100104005005")).toBe("0804:0083:0804:0001");
    expect(codeOfBooster("0804:0083:0804:0001")).toBe("000104005005");
    expect(codeOfBooster("HUKYA:046a:0081:0d6d:0038")).toBe("00380256EC6B");
    for (const code of ["0123456789AB", "0FFFFFFFFFFF", "000000000000"]) expect(codeOfBooster(boosterOf(code))).toBe(code);
  });
  it("reads what a person types, and nothing else", () => {
    expect(readAddress(" 1001 0400-5005 ")).toBe("100104005005");
    for (const text of ["", "10010400500", "1001040050055", "10010400500G", "0804:0083:0804", "1804:0083:0804:0001", "0804:0183:0804:0001"]) expect(readAddress(text), text).toBeNull();
  });
  it("knows how far the centre is", () => {
    expect([toCentre("000000000001"), toCentre("000000000FFF"), toCentre("000000003004"), toCentre("0000FF000000")]).toEqual([400, 400, 2000, 400]);
  });
  it("reads a save's address, all 56 bits of it", () => {
    // Planet 2, system 0x1A3, galaxy 10, y 0xF0, z 0x123, x 0xABC.
    const n = (2n << 52n) | (0x1a3n << 40n) | (9n << 32n) | (0xf0n << 24n) | (0x123n << 12n) | 0xabcn;
    expect(n > BigInt(Number.MAX_SAFE_INTEGER)).toBe(true);
    for (const value of [n.toString(), `0x${n.toString(16)}`]) expect(placeOf(value)).toEqual({ galaxy: 10, code: "21A3F0123ABC" });
    for (const value of ["", "x", 0, null, {}]) expect(placeOf(value)).toBeNull();
  });
});

describe("a plan", () => {
  const item = (name: string, have = 0): Item => ({ id: name, name, group: "product", kind: "", value: 0, image: null, colour: null, have, synced: false, known: false });
  const way = (out: string, n: number, from: [string, number][], time = 0): Way => ({ id: `${out}${n}`, how: "craft", out, n, from, time, name: "" });
  const plan = (want: [string, number][], ways: Way[], have: Record<string, number> = {}) => {
    const get = (name: string): Item => item(name, have[name]);
    const { gather, steps, time } = makePlan(want.map(([n, count]) => ({ item: get(n), count })), get, (n) => ways.find((w) => w.out === n) ?? null);
    return { gather: gather.map((g) => [g.item.name, g.amount, g.missing]), steps: steps.map((s) => [s.item.name, s.runs, s.amount]), time };
  };
  it("goes down to what has to be gathered, and makes parts first", () => {
    expect(plan([["ship", 1]], [way("ship", 1, [["plate", 3], ["core", 1]]), way("core", 1, [["plate", 2], ["gas", 5]]), way("plate", 1, [["iron", 10]])])).toEqual({
      gather: [["gas", 5, 5], ["iron", 50, 50]], steps: [["plate", 5, 5], ["core", 1, 1], ["ship", 1, 1]], time: 0 });
  });
  it("counts what the player has once, and what's left over from a run", () => {
    // Four a run: the first run leaves one, and the second need takes it.
    expect(plan([["a", 1], ["b", 1]], [way("a", 1, [["bolt", 3]]), way("b", 1, [["bolt", 2]]), way("bolt", 4, [["iron", 1]], 60)], { iron: 1 })).toEqual({
      gather: [["iron", 2, 1]], steps: [["bolt", 2, 8], ["a", 1, 1], ["b", 1, 1]], time: 120 });
    expect(plan([["a", 2]], [way("a", 1, [["bolt", 3]]), way("bolt", 4, [["iron", 1]])], { bolt: 6 })).toEqual({ gather: [], steps: [["a", 2, 2]], time: 0 });
  });
  it("makes what was asked for, even when the player has some", () => {
    expect(plan([["a", 1]], [way("a", 1, [["iron", 1]])], { a: 5 }).steps).toEqual([["a", 1, 1]]);
  });
  it("gathers instead of going in a circle", () => {
    expect(plan([["a", 2]], [way("a", 1, [["b", 1]]), way("b", 1, [["a", 1]])])).toEqual({ gather: [["a", 2, 2]], steps: [["b", 2, 2], ["a", 2, 2]], time: 0 });
  });
  it("says how long it takes", () => expect([59, 60, 3600, 5400].map(duration)).toEqual(["59 s", "1 min", "1 h", "1 h 30 min"]));
});

describe("the player's own plan", () => {
  it("crafts what can be crafted, and gathers raw things", () => {
    const v = view({ [wantKey(id("Warp Cell"))]: 2, [haveKey(id("Oxygen"))]: 10 });
    expect(v.wanted.map((w) => [w.item.name, w.count])).toEqual([["Warp Cell", 2]]);
    expect(v.plan.steps.at(-1)).toMatchObject({ item: { name: "Warp Cell" }, runs: 2 });
    expect(v.plan.steps.map((s) => s.item.name)).toEqual(expect.arrayContaining(["Antimatter", "Antimatter Housing"]));
    expect(v.plan.gather.every((g) => g.item.group === "material")).toBe(true);
  });
  it("follows the player's choice, and forgets one that's gone", () => {
    const cell = id("Warp Cell"), refine = view({}).ways(cell).ways.find((w) => w.how === "refine")!;
    expect(view({ [wayKey(cell)]: refine.id }).chosen(cell)).toEqual(refine);
    expect(view({ [wayKey(cell)]: GATHER }).chosen(cell)).toBeNull();
    expect(view({ [wayKey(cell)]: "gone" }).chosen(cell)?.how).toBe("craft");
  });
  it("counts what was typed instead of what the save says", () => {
    const gold = id("Gold"), have = (facts: Facts) => { const i = view(facts).item(gold)!; return [i.have, i.synced]; };
    expect([have({}), have({ [stockKey(gold)]: 50 }), have({ [stockKey(gold)]: 50, [haveKey(gold)]: 0 })]).toEqual([[0, false], [50, true], [0, false]]);
  });
  it("finds things by name, kind or symbol", () => {
    const v = view({});
    expect(matches(v.items, "gold")[0]?.name).toBe("Gold");
    expect(matches(v.items, "ch met")[0]?.name).toBe("Chromatic Metal");
  });
});

describe("what a profile may see", () => {
  const everything = (facts: Facts): string => {
    const v = view(facts), see = seeFor(files.progress, facts);
    return JSON.stringify([v, v.items.map((i) => [v.ways(i.id), v.uses(i.id), v.chosen(i.id)]), entities(files).filter((e) => see(e.req, e.scope))]);
  };
  const secrets = ["Captured Nanode", "Star Seed", "Heart of the Sun", "Mind Ark", "Soul Engine", "Telamon", "Atlantideum Chamber", "Novae Reclaiment"];
  it("keeps names from the story out until then", () => {
    const text = everything({});
    expect(secrets.filter((s) => text.includes(s))).toEqual([]);
    for (const s of secrets.filter((n) => n !== "Telamon")) expect(text.includes(id(s)), s).toBe(false);
    expect(secrets.filter((s) => !everything(ALL).includes(s))).toEqual([]);
    expect([view({}).hidden > 0, view(ALL).hidden]).toEqual([true, 0]);
  });
  it("shows a thing the player has, whatever their progress", () => {
    const seed = thing("Star Seed");
    expect(view({}).item(seed.id)).toBeNull();
    for (const key of [haveKey, stockKey]) expect(view({ [key(seed.id)]: 1 }).item(seed.id)?.name).toBe("Star Seed");
  });
  it("counts ways that are beyond the trail", () => {
    const held = raw.things.ways.find((w) => w.from.some(([i]) => i === id("Captured Nanode")) && !thing("Captured Nanode").codes.includes(w.out));
    if (held && view({}).item(held.out)) expect(view({}).ways(held.out).held).toBeGreaterThan(0);
    expect(view({}).news.map((n) => n.title)).toEqual(["MADE-UP", "A new update", "Forsaken", "Cosmos (7.0)"]);
  });
});

describe("a save", () => {
  const address = ((3n << 52n) | (0x0a4n << 40n) | (0xfdn << 24n) | (0x1c3n << 12n) | 0xe57n).toString();
  const made = { stock: { ASTEROID2: 250 }, chest: { ASTEROID2: 60, NOSUCHTHING: 5 }, known: [thing("Warp Cell").codes[0]!], glyphs: 0b1000000000000101, bases: [
    { name: "Made-up Ridge", address, parts: 12 }, { name: "Somebody else's", address, kind: "ExternalPlanetBase" }, { name: "Boat", address, kind: "FreighterBase" }, { name: "Nowhere", address: "0" }] };
  const bytes = madeUpSave(raw.save, made);

  it("unpacks blocks as the format describes them", () => {
    // By hand: "abc", then nine more from three back, then "xyz12".
    const block = [0x35, 97, 98, 99, 3, 0, 0x50, 120, 121, 122, 49, 50], header = new Uint8Array(new Uint32Array([0xfeeda1e5, block.length, 17, 0]).buffer);
    expect(unpack(new Uint8Array([...header, ...block]))).toBe("abcabcabcabcxyz12");
    const long = "The same words again. ".repeat(3000);
    for (const size of [64, 5000, 1e6]) expect(unpack(pack(new TextEncoder().encode(long), size))).toBe(long);
  });
  it("reads what TrailNet uses, from the player's own game", () => {
    expect(readSave(bytes, raw.save)).toMatchObject({
      name: "Made-up trip", hours: 2, stock: { ASTEROID2: 310, NOSUCHTHING: 5 }, glyphs: 0b1000000000000101, units: 3_000_000_000, nanites: 512, quicksilver: 30,
      bases: [{ name: "Made-up Ridge", freighter: false, place: { galaxy: 1, code: "30A4FD1C3E57" }, parts: 12 }, { name: "Boat", freighter: true }],
    });
  });
  it("changes only its own facts, and only ever adds glyphs", () => {
    const facts: Facts = { [stockKey(id("Silver"))]: 9, [haveKey(id("Gold"))]: 1, [baseKey("0000000a")]: "{}", [noteKey("0000000a")]: "{}", [glyphKey("5")]: true }, { changes, things } = view(facts).read(bytes)!;
    expect(things).toBe(1);
    expect(changes).toMatchObject({ [stockKey(id("Gold"))]: 310, [stockKey(id("Silver"))]: null, [baseKey("0000000a")]: null, [knowKey(id("Warp Cell"))]: true, [glyphKey("0")]: true, [glyphKey("2")]: true, [glyphKey("F")]: true });
    expect(Object.keys(changes).filter((k) => /^(have|note|spot|want|way|q)\//.test(k) || k === glyphKey("5"))).toEqual([]);
    const after = { ...facts, ...changes } as Facts, bases = view(after).spots;
    expect(bases.map((b) => b.name)).toEqual(["Boat", "Made-up Ridge"]);
    // The same save again changes nothing but when it was read.
    expect(Object.entries(view(after).read(bytes)!.changes).filter(([k, v]) => k !== SAVE && after[k] !== v)).toEqual([]);
    expect(Object.keys(forget(after)).some((k) => k.startsWith("glyph/") || k.startsWith("note/"))).toBe(false);
  });
  it("refuses anything else", () => {
    const cut = bytes.slice(0, bytes.length - 40), broken = bytes.slice();
    broken.fill(0xff, 40, 80);
    const huge = new Uint8Array(new Uint32Array([0xfeeda1e5, 0, 0xffffffff, 0]).buffer);
    for (const b of [new Uint8Array(), new Uint8Array(500), cut, broken, huge, pack(new TextEncoder().encode("[1,2]"), 99), pack(new TextEncoder().encode("{oops"), 99)]) expect(readSave(b, raw.save)).toBeNull();
  });
});
