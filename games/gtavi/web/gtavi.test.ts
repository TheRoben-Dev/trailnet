import type { Facts } from "@core/types";
import { expect, it } from "vitest";
import { finished, published, seeFor } from "../../../web/tests/data";
import { goalKey, reached } from "../../shared/web/checklist";
import { foundKey } from "../../shared/web/map";
import { ICONS } from "./icons";
import type { Files, View } from "./types";
import { entities, makeView } from "./view";

const files = published("games/gtavi"), raw = files as unknown as Files;
const view = (facts: Facts): View => makeView(files, { see: seeFor(files.progress, facts), facts });
const goal = (v: View, id: string) => v.goals.flatMap((g) => g.goals).find((g) => g.id === id)!;
const tick = (layer: string, n: number): Facts => Object.fromEntries(raw.map.layers.find((l) => l.id === layer)!.points.slice(0, n).map((p) => [foundKey(layer, p.id), true]));

it("keeps what the story opens hidden until then", () => {
  const secrets = ["Underwater discoveries", "Sunken treasure", "Meditation", "Target decks", "Unique animal", "Wrecked Submarine"];
  const text = (facts: Facts): string => JSON.stringify([view(facts), entities(files).filter((e) => seeFor(files.progress, facts)(e.req, e.scope))]);
  expect(secrets.filter((s) => text({}).includes(s))).toEqual([]);
  expect(secrets.filter((s) => !text(finished(files.progress, "c2m10")).includes(s))).toEqual([]);
  expect(view({}).goals.reduce((n, g) => n + g.hidden, 0)).toBe(4);
});

it("counts ticks on the map towards a goal, and four kinds as stunts", () => {
  const v = view({ ...tick("jumps", 5), ...tick("bridges", 4), ...tick("flights", 3), ...tick("base", 2), ...tick("stores", 60), [goalKey("hoops")]: 12 });
  expect([reached(goal(v, "stunts")), reached(goal(v, "stores")), reached(goal(v, "hoops"))]).toEqual([14, 50, 12]);
  expect(goal(v, "stunts").link?.to).toBe("/gtavi/map/jumps");
});

it("doesn't count ticks where the map and the game count differently", () => {
  const v = view(tick("cards", 40));
  expect(goal(v, "cards")).toMatchObject({ counted: 0, link: { to: "/gtavi/map/cards" } });
});

it("knows that the story is finished", () => {
  expect(reached(goal(view(finished(files.progress, "c5m07")), "story"))).toBe(1);
  expect(reached(goal(view({}), "story"))).toBe(0);
});

it("has an icon and room on the map for everything", () => {
  const { ground, layers } = view(finished(files.progress, "c5m07")).map;
  expect(raw.map.layers.filter((l) => !ICONS[l.icon]).map((l) => l.id)).toEqual([]);
  expect(layers.flatMap((l) => l.points).filter((p) => p.x < ground.left || p.y < ground.top || p.x > ground.left + ground.width || p.y > ground.top + ground.height)).toEqual([]);
});
