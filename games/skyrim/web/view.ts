import ground from "./ground.webp";
import type { Entity, Facts, See } from "@core/types";
import { goalKey, type GoalGroup } from "../../shared/web/checklist";
import { foundKey, type Layer, type MapData } from "../../shared/web/map";
import { ICONS } from "./icons";
import type { Files, View } from "./types";

/** The wiki's maps, in the units of server/places.py. */
const GROUND = { left: 0, top: 0, width: 160, height: 113.8 };

export function makeView(files: Record<string, unknown>, { see, facts }: { see: See; facts: Facts }): View {
  const raw = files as unknown as Files, on = new Map<string, string>();
  const layers = raw.map.layers.filter((l) => l.points.length > 0).map((l): Layer => {
    for (const p of l.points) on.set(p.id, l.id);
    return {
      id: l.id, group: l.group, name: l.name, ...(l.note ? { note: l.note } : {}), ...(l.tick ? { tick: l.tick } : {}), icon: ICONS[l.icon] ?? "", hue: l.hue, on: l.start === true, area: false, hidden: 0,
      points: l.points.map((p) => ({ ...p, layer: l.id, done: facts[foundKey(l.id, p.id)] === true })),
    };
  });
  const map: MapData = { ground: { ...GROUND, land: "", picture: ground }, places: raw.map.places, groups: raw.map.groups, layers };
  const goals = raw.checklist.groups.map((group): GoalGroup => {
    const shown = group.items.filter((g) => see(g.req));
    return { id: group.id, name: group.name, hidden: group.items.length - shown.length, goals: shown.map((g) => {
      const entered = facts[goalKey(g.id)], layer = g.at === undefined ? undefined : on.get(g.at);
      return { id: g.id, name: g.name, goal: g.goal ?? 1, ...(g.note ? { note: g.note } : {}), entered: typeof entered === "number" ? entered : 0, counted: 0, ...(layer ? { link: { to: `/skyrim/map/${layer}/${g.at}`, label: "Show on the map" } } : {}) };
    }) };
  });
  return { map, goals, checked: raw.checklist.checked, source: raw.checklist.source, news: raw.news.items, ingredients: raw.alchemy.ingredients };
}

export function entities(files: Record<string, unknown>): Entity[] {
  const { map, alchemy } = files as unknown as Files;
  return [
    ...map.layers.flatMap((l) => l.points.map((p): Entity => ({ kind: "place", id: p.id, name: p.name, to: `/skyrim/map/${l.id}/${p.id}`, label: l.one ?? l.name }))),
    ...alchemy.ingredients.map((i): Entity => ({ kind: "ingredient", id: i.id, name: i.name, to: `/skyrim/alchemy/${i.id}`, label: "Ingredient" })),
  ];
}

/** The ingredients a player has, as one fact. */
export const BAG = "bag";
export const bagOf = (facts: Facts): string[] => (typeof facts[BAG] === "string" ? facts[BAG].split(",") : []);
