import { Progress } from "@core/progress";
import type { Entity, Facts, ProgressData, See } from "@core/types";
import { goalKey, type Goal, type GoalGroup } from "../../shared/web/checklist";
import { foundKey, type Layer, type MapData } from "../../shared/web/map";
import { ICONS } from "./icons";
import type { Files, RawGoal, View } from "./types";

/** The state with its islands, and enough sea for the wrecks. */
const EDGES = { left: 170, top: 208, width: 466, height: 572 };

export function makeView(files: Record<string, unknown>, { see, facts }: { see: See; facts: Facts }): View {
  const raw = files as unknown as Files, progress = new Progress(files.progress as ProgressData, facts);
  const layers = raw.map.layers.filter((l) => see(l.req) && l.points.length > 0).map((l): Layer => ({
    id: l.id, group: l.group, name: l.name, ...(l.note ? { note: l.note } : {}), ...(l.tick ? { tick: l.tick } : {}), icon: ICONS[l.icon] ?? "", hue: l.hue, on: l.start === true, area: l.area === true,
    hidden: 0, points: l.points.map((p) => ({ id: p.id, layer: l.id, name: p.name ?? l.one ?? l.name, x: p.x, y: p.y, done: facts[foundKey(l.id, p.id)] === true })),
  }));
  const { land, roads, streets, rails } = raw.map;
  const map: MapData = { ground: { ...EDGES, land, roads, streets, rails }, places: raw.map.places, groups: raw.map.groups, layers };
  // Counted from the facts, so ticks still count when their layer is hidden again.
  const ticked = (id: string): number => raw.map.layers.find((l) => l.id === id)?.points.filter((p) => facts[foundKey(id, p.id)] === true).length ?? 0;
  const goal = (g: RawGoal): Goal => {
    const entered = facts[goalKey(g.id)], shown = [...(g.layers ?? []), ...(g.map ? [g.map] : [])].find((id) => layers.some((l) => l.id === id));
    const link = shown ? { to: `/gtavi/map/${shown}`, label: "Show on the map" } : g.point ? { to: "/gtavi/progress", label: "Set your progress" } : null;
    const counted = g.point ? Number(progress.done.has(g.point)) : (g.layers ?? []).reduce((n, id) => n + ticked(id), 0);
    return { id: g.id, name: g.name, goal: g.goal, ...(g.note ? { note: g.note } : {}), entered: typeof entered === "number" ? entered : 0, counted: Math.min(g.goal, counted), ...(link ? { link } : {}) };
  };
  const goals = raw.checklist.groups.map((group): GoalGroup => {
    const shown = group.items.filter((g) => see(g.req));
    return { id: group.id, name: group.name, hidden: group.items.length - shown.length, goals: shown.map(goal) };
  });
  return { map, goals, updates: raw.updates.items, source: raw.checklist.source, checked: raw.checklist.checked };
}

/** Layers whose markers have names worth searching for. */
const NAMED = ["waink", "dives", "jumps", "flights", "base", "races", "ranges", "golf", "banks", "payday", "smash", "stores", "murals", "spray"];
export function entities(files: Record<string, unknown>): Entity[] {
  const layers = (files as unknown as Files).map.layers.filter((l) => l.points.length > 0);
  return [
    ...layers.map((l): Entity => ({ kind: "layer", id: l.id, name: l.name, to: `/gtavi/map/${l.id}`, label: "On the map", ...(l.req ? { req: l.req } : {}) })),
    ...layers.filter((l) => NAMED.includes(l.id)).flatMap((l) => l.points.flatMap((p): Entity[] => (p.name
      ? [{ kind: l.id, id: p.id, name: p.name, to: `/gtavi/map/${l.id}/${p.id}`, label: l.name, ...(l.req ? { req: l.req } : {}) }] : []))),
  ];
}
