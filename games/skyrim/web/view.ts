import { Progress, pointKey } from "@core/progress";
import type { Entity, Facts, ProgressData, See } from "@core/types";
import { goalKey, type GoalGroup } from "../../shared/web/checklist";
import { foundKey, type Layer, type MapData } from "../../shared/web/map";
import ground from "./ground.webp";
import { ICONS } from "./icons";
import type { Files, Saved, View } from "./types";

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
      return { id: g.id, name: g.name, goal: g.goal ?? 1, ...(g.note ? { note: g.note } : {}), entered: typeof entered === "number" ? entered : 0, counted: g.quest !== undefined && facts[pointKey(g.quest)] === true ? 1 : 0, ...(layer ? { link: { to: `/skyrim/map/${layer}/${g.at}`, label: "Show on the map" } } : {}) };
    }) };
  });
  const progress = new Progress(files.progress as ProgressData, facts);
  const proof: View["proof"] = (achievements) => {
    const shown = achievements.flatMap((a) => progress.point(raw.steam.story[a] ?? "") ?? []), ids = new Set<string>();
    for (const p of shown) for (const id of [...progress.missingBefore(p.id), ...(progress.done.has(p.id) ? [] : [p.id])]) ids.add(id);
    // Only the last of each questline is worth a line of its own.
    const news = shown.filter((p) => ids.has(p.id)), before = new Set(news.flatMap((p) => progress.missingBefore(p.id)));
    return { last: news.filter((p) => !before.has(p.id)).sort((a, b) => a.order - b.order).map(({ id, title }) => ({ id, title })), ids: [...ids] };
  };
  return { map, goals, proof, checked: raw.checklist.checked, source: raw.checklist.source, news: raw.news, ingredients: raw.alchemy.ingredients };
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

/** What was read from the player's save, as one fact. */
export const SAVE = "save";
export function savedOf(facts: Facts): (Saved & { at: number }) | null {
  try {
    const read: unknown = typeof facts[SAVE] === "string" ? JSON.parse(facts[SAVE]) : null;
    return typeof read === "object" && read !== null && "stats" in read ? read as Saved & { at: number } : null;
  } catch {
    return null;
  }
}

/** Achievements that ask for a number the save has. */
const COUNTS: [stat: string, name: string, goal: number][] = [
  ["Side Quests Completed", "Side quests", 10], ["Misc Objectives Completed", "Misc objectives", 50], ["Standing Stones Found", "Standing stones", 13], ["Dungeons Cleared", "Dungeons cleared", 50],
  ["Locations Discovered", "Locations found", 100], ["Skill Books Read", "Skill books read", 50], ["Dragon Souls Collected", "Dragon souls", 20], ["Shouts Learned", "Shouts learned", 20],
];
export const counts = (saved: Saved): { stat: string; name: string; have: number; goal: number }[] => [
  ...COUNTS.flatMap(([stat, name, goal]) => (saved.stats[stat] === undefined ? [] : [{ stat, name, have: saved.stats[stat], goal }])),
  { stat: "", name: "Level", have: saved.level, goal: 50 },
];
