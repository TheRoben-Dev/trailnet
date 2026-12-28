import type { Facts } from "@core/types";
import { expect, it } from "vitest";
import { finished, published, seeFor } from "../../../web/tests/data";
import { feed, growing, HOUR, meals, sleep, span, stage } from "./calc";
import { decode, readExported } from "./exported";
import { paint } from "./paint";
import type { Creature, View } from "./types";
import { babyKey, best, bringIn, makeView, matches, newBaby, OWN, ownKey, SERVER } from "./view";

const files = published("games/ark"), RATE = { tame: 1, hatch: 1, grow: 1, cuddle: 1 };
const view = (facts: Facts = {}): View => makeView(files, { see: seeFor(files.progress, facts), facts });
const creature = (id: string): Creature => view().creature(id)!;

/** A file as the game writes it, with invented numbers. */
const EXPORTED = `[Dino Data]
DinoID1=123456
DinoID2=-7890
DinoClass="/Game/PrimalEarth/Dinos/Rex/Rex_Character_BP.Rex_Character_BP_C"
DinoNameTag=Rex
bIsFemale=True
TamedName=Made-up Marrow
TamerString=Nobody
CharacterLevel=212
BabyAge=0.25
RandomMutationsMale=2
RandomMutationsFemale=1
DinoImprintingQuality=0.5

[Colorization]
ColorSet[0]=(R=1.000000,G=0.215861,B=0.000000,A=0.000000)
ColorSet[1]=(R=0.000000,G=0.000000,B=0.000000,A=1.000000)

[Max Character Status Values]
Health=8800.0
Stamina=1260.0
Torpidity=9000.0
Oxygen=390.0
Food=15000.0
Water=100.0
Temperature=0.0
Weight=640.0
Melee Damage=2.55
Movement Speed=0.0
Fortitude=0.0
Crafting Skill=0.0
`;

it("works out taming as the game does", () => {
  // Compared with ARK Smart Breeding for a level 150 Rex at the game's own pace.
  const [first] = meals(creature("rex"), 150, 1);
  expect(first).toMatchObject({ meal: "Exceptional Kibble", pieces: 17, bonus: 74, narcotics: 0 });
  expect(span(first!.time * 1000)).toBe("58 min");
  expect(sleep(creature("rex").tame!, 150)!.torpor).toBeCloseTo(15_407, 0);
  // Raw meat takes so long that it wakes up without narcotics, and more pieces mean fewer levels.
  const meat = meals(creature("rex"), 150, 1).find((f) => f.meal === "Raw Meat")!;
  expect(meat.narcotics).toBeGreaterThan(0);
  expect(meat.bonus).toBeLessThan(first!.bonus);
});

it("tames faster on a server with higher rates", () => {
  const { tame } = creature("rex"), meat = tame!.eats.find(([name]) => name === "Raw Meat")!;
  const [slow, fast] = [1, 5].map((speed) => feed(creature("rex"), tame!, meat, 150, speed));
  expect(fast!.pieces).toBe(Math.ceil(slow!.pieces / 5));
  expect(fast!.effect).toBeGreaterThan(slow!.effect);
});

it("says nothing about the food of one that can't be won with food", () => {
  for (const c of view().creatures.filter((x) => !x.tame)) expect(meals(c, 150, 1)).toEqual([]);
});

it("knows how long growing up takes", () => {
  const dodo = growing(creature("dodo").raise!, RATE), quick = growing(creature("dodo").raise!, { ...RATE, grow: 10, hatch: 2 });
  expect(span(dodo.grow)).toBe("15 h 26 min");
  expect(dodo.baby + dodo.young + dodo.teen).toBeCloseTo(dodo.grow);
  expect([quick.grow, quick.before]).toEqual([dodo.grow / 10, dodo.before / 2]);
  expect([quick.cuddles, dodo.cuddles]).toEqual([0, 1]);
});

it("follows a young one from egg to grown up", () => {
  const at = (now: number) => stage(1000, 2000, now);
  expect([500, 1000, 1099, 1100, 1500, 1999, 2000, 9000].map((n) => at(n).stage)).toEqual(["egg", "baby", "baby", "young", "teen", "teen", "grown", "grown"]);
  expect([at(0).next, at(1050).next, at(1200).next]).toEqual([1000, 1100, 1500]);
  expect([span(0), span(45 * 60_000), span(3 * HOUR), span(52.5 * HOUR)]).toEqual(["under a minute", "45 min", "3 h", "2 d 4 h"]);
});

it("reads a file from the game, also in the encoding Windows uses", () => {
  const wide = new Uint8Array([0xff, 0xfe, ...new Uint8Array(new Uint16Array([...EXPORTED].map((c) => c.charCodeAt(0))).buffer)]);
  for (const bytes of [new TextEncoder().encode(EXPORTED), wide]) {
    expect(readExported(decode(bytes))).toEqual({
      id: "123456--7890", className: "Rex_Character_BP", name: "Made-up Marrow", female: true, level: 212, age: 0.25, mutations: 3, imprint: 0.5,
      stats: [8800, 1260, 390, 15000, 640, 355], colours: ["#ff8000", "", "", "", "", ""],
    });
  }
  for (const bad of ["", "DinoClass=Rex", EXPORTED.replace("CharacterLevel=212", ""), EXPORTED.replace(/Health[\s\S]*/, "")]) expect(readExported(bad)).toBeNull();
});

it("brings a creature in, puts it in the nursery while it grows, and lets the newest file win", () => {
  const it = readExported(EXPORTED)!, now = Date.now(), v = view();
  const { changes, unknown, babies } = bringIn(v, [{ it: { ...it, level: 213 }, at: now }, { it, at: now - HOUR }, { it: { ...it, id: "1-1", className: "Modded_BP" }, at: now }]);
  expect([Object.keys(changes).sort(), unknown]).toEqual([[babyKey(it.id), ownKey(it.id)], 1]);
  expect(babies).toBe(1);
  const after = view(changes);
  expect(after.own).toMatchObject([{ name: "Made-up Marrow", level: 213, sex: "f", synced: true, colours: ["#ff8000", "", "", "", "", ""] }]);
  expect(stage(after.babies[0]!.born, after.babies[0]!.grown, now).share).toBeCloseTo(0.25);
  expect(bringIn(v, [{ it, at: now - HOUR }, { it: { ...it, age: 1 }, at: now }]).babies).toBe(0);
});

it("keeps a clock still when the rates change later", () => {
  const facts = { [babyKey("a")]: JSON.stringify(newBaby(creature("rex"), "", true, RATE, 0)) };
  expect(view({ ...facts, [SERVER]: OWN, "rate/grow": 50 }).babies).toEqual(view(facts).babies);
});

it("leaves out facts it can't read", () => {
  expect(view({ "baby/a": "{", "baby/b": "[]", "baby/c": JSON.stringify({ of: "nobody", born: 1, grown: 2 }), "baby/d": JSON.stringify({ of: "rex", born: "soon" }), "tame/a": "null", "tame/": "{}" })).toMatchObject({ babies: [], own: [] });
  expect(view({ [SERVER]: OWN, "rate/tame": 0, "rate/grow": "fast" }).rates).toEqual(RATE);
});

it("marks the highest stat only where there's somebody to compare with", () => {
  const tame = (health: number) => JSON.stringify({ of: "rex", level: 1, stats: [health, null, null, null, null, null] });
  expect(best(view({ "tame/a": tame(5) }).own)[0]).toBeNull();
  expect(best(view({ "tame/a": tame(5), "tame/b": tame(9) }).own)).toEqual([9, null, null, null, null, null]);
});

it("paints each part of a creature in its own colour", () => {
  const grey = new Uint8ClampedArray([128, 128, 128, 255, 128, 128, 128, 255, 128, 128, 128, 255, 10, 10, 10, 0]);
  // Red is the first part and yellow the fifth. The third pixel is no part at all, and the last one isn't the creature.
  paint(grey, new Uint8ClampedArray([255, 0, 0, 255, 255, 255, 0, 255, 0, 0, 0, 255, 255, 0, 0, 255]), ["#ff0000", "", "", "", "#0000ff", ""]);
  const [first, fifth] = [[...grey.slice(0, 3)], [...grey.slice(4, 7)]];
  expect(first[0]).toBeGreaterThan(250);
  expect(first[2]).toBeLessThan(5);
  expect(fifth[2]).toBeGreaterThan(250);
  expect(fifth[0]).toBeLessThan(5);
  expect([...grey.slice(8)]).toEqual([128, 128, 128, 255, 10, 10, 10, 0]);
});

it("finds an exact name first", () => {
  expect(matches(view().creatures, "rex")[0]!.id).toBe("rex");
  expect(matches(view().creatures, "aberration").every((c) => c.from === "Aberration")).toBe(true);
});

it("hides guardians that give the story away until then", () => {
  const names = (facts: Facts): string => JSON.stringify(view(facts).goals), all = files.progress.points.map((p) => p.id);
  const secrets = ["Overseer", "Rockwell", "King Titan"];
  expect(secrets.filter((s) => names({}).includes(s))).toEqual([]);
  expect(secrets.filter((s) => !names(finished(files.progress, ...all)).includes(s))).toEqual([]);
  expect(view(finished(files.progress, ...all)).goals.every((g) => g.hidden === 0)).toBe(true);
});
