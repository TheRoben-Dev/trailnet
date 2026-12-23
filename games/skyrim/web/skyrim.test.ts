import { deflateSync } from "node:zlib";
import type { Facts } from "@core/types";
import { expect, it } from "vitest";
import { finished, published, seeFor } from "../../../web/tests/data";
import { madeUpSkyrimSave } from "../../../web/tests/skyrim-save";
import { brew, mix } from "./brew";
import { readSave } from "./save";
import type { Ingredient, View } from "./types";
import { bagOf, counts, makeView, savedOf } from "./view";

const files = published("games/skyrim");
const view = (facts: Facts = {}): View => makeView(files, { see: seeFor(files.progress, facts), facts });
const thing = (id: string, ...effects: string[]): Ingredient => ({ id, name: id, from: "", effects, value: 1 });

it("puts every place on a layer with a drawn icon", () => {
  const { layers } = view().map;
  expect(layers.flatMap((l) => l.points).length).toBeGreaterThan(300);
  expect(layers.filter((l) => !l.icon)).toEqual([]);
  const first = layers[0]!.points[0]!;
  expect(view({ [`map/${layers[0]!.id}/${first.id}`]: true }).map.layers[0]!.points[0]!.done).toBe(true);
});

it("ticks an artifact once its quest is finished, and hides what a quest gives away", () => {
  const goals = (facts: Facts) => view(facts).goals.flatMap((g) => g.goals);
  expect(goals({}).find((g) => g.id === "a14")!.counted).toBe(0);
  expect(goals({ "q/da14": true }).find((g) => g.id === "a14")!.counted).toBe(1);
  expect(goals({}).map((g) => g.name)).not.toContain("Miraak");
  expect(goals(finished(files.progress, "dr6")).map((g) => g.name)).toContain("Miraak");
  expect(goals({}).filter((g) => g.link).length).toBeGreaterThan(40);
});

it("brews from what two ingredients share", () => {
  const a = thing("a", "Restore Health", "Fear"), b = thing("b", "Restore Health", "Slow"), c = thing("c", "Slow", "Fear"), d = thing("d", "Waterbreathing");
  expect(mix([a, d])).toBeNull();
  expect(mix([a, b])).toMatchObject({ effects: ["Restore Health"], poison: false });
  expect(mix([a, b, d])).toBeNull();
  const all = brew([a, b, c, d]);
  expect(all[0]).toMatchObject({ effects: ["Fear", "Restore Health", "Slow"], poison: true });
  expect(all).toHaveLength(4);
  expect(brew([a, b, c, d], "Slow").map((p) => p.of.length)).toEqual([3, 2]);
  expect(brew([a, b, thing("e", "Restore Health")]).every((p) => p.of.length === 2)).toBe(true);
  expect(bagOf({ bag: "a,b" })).toEqual(["a", "b"]);
});

it("offers the quests that achievements prove, by the last of each line", () => {
  const { proof } = view();
  expect(proof([])).toEqual({ last: [], ids: [] });
  const found = proof(["new_achievement_1_0", "new_achievement_3_0", "new_achievement_9_0", "new_achievement_36_0"]);
  expect(found.last.map((q) => q.id)).toEqual(["mq5", "co1"]);
  expect([...found.ids].sort()).toEqual(["co1", "mq1", "mq2", "mq3", "mq4", "mq5"]);
  expect(view(finished(files.progress, "mq5")).proof(["new_achievement_3_0"]).ids).toEqual([]);
});

const stats = { "Locations Discovered": 74, "Dungeons Cleared": 50, "Days Passed": 90 };
const saved = { name: "Made-up Maren", level: 27, location: "Made-up Inn", stats };

it("reads a save, packed in any way the game knows", async () => {
  for (const packing of [0, 1, 2] as const) expect(await readSave(madeUpSkyrimSave({ stats, packing, zlib: (b) => deflateSync(b) }))).toEqual(saved);
  expect(await readSave(madeUpSkyrimSave({ stats, version: 9 }))).toEqual(saved);
  expect((await readSave(madeUpSkyrimSave({ name: "Åsa Þór" })))!.name).toBe("Åsa Þór");
});

it("refuses a file that isn't a save, or was cut off", async () => {
  const good = madeUpSkyrimSave({ stats });
  expect(await readSave(new TextEncoder().encode("milk, eggs, a sweetroll"))).toBeNull();
  expect(await readSave(new Uint8Array())).toBeNull();
  for (const length of [14, 40, 90, 120, good.length - 5]) expect(await readSave(good.slice(0, length))).toBeNull();
});

it("shows how far the numbers in a save are", () => {
  expect(savedOf({})).toBeNull();
  expect(savedOf({ save: "{" })).toBeNull();
  expect(savedOf({ save: JSON.stringify({ ...saved, at: 1 }) })).toEqual({ ...saved, at: 1 });
  expect(counts(saved).map((c) => [c.name, c.have, c.goal])).toEqual([["Dungeons cleared", 50, 50], ["Locations found", 74, 100], ["Level", 27, 50]]);
});
