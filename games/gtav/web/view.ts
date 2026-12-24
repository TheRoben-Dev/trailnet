import { pointKey, Progress } from "@core/progress";
import type { Entity, Facts, ProgressData, See } from "@core/types";
import { goalKey, type Goal, type GoalGroup } from "../../shared/web/checklist";
import { foundKey, type Layer, type MapData } from "../../shared/web/map";
import { ICONS } from "./icons";
import type { Files, RawGoal, RawLayer, Vehicle, View } from "./types";

/** The state with enough sea for what lies on its bed. */
const EDGES = { left: 0, top: 0, width: 420, height: 610 };
export const ownKey = (id: string): string => `own/${id}`;

export function makeView(files: Record<string, unknown>, { see, facts }: { see: See; facts: Facts }): View {
  const raw = files as unknown as Files, progress = new Progress(files.progress as ProgressData, facts);
  const marker = (l: RawLayer) => (p: RawLayer["points"][number]): Layer["points"][number] =>
    ({ id: p.id, layer: l.id, name: `${l.one} ${p.id}`, x: p.x, y: p.y, done: facts[foundKey(l.id, p.id)] === true });
  const layers = raw.map.layers.filter((l) => see(l.req) && l.points.length > 0).map((l): Layer => ({
    id: l.id, group: l.group, name: l.name, ...(l.note ? { note: l.note } : {}), ...(l.tick ? { tick: l.tick } : {}), icon: ICONS[l.icon] ?? "", hue: l.hue, on: l.start === true, area: false,
    hidden: 0, points: l.points.map(marker(l)),
  }));
  const { land, roads, streets, rails } = raw.map;
  const map: MapData = { ground: { ...EDGES, land, roads, streets, rails }, places: raw.map.places, groups: raw.map.groups, layers };
  // Counted from the facts, so ticks still count when their layer is hidden again.
  const ticked = (id: string): number => raw.map.layers.find((l) => l.id === id)?.points.filter((p) => facts[foundKey(id, p.id)] === true).length ?? 0;
  const goal = (g: RawGoal): Goal => {
    const entered = facts[goalKey(g.id)], shown = g.layers?.find((id) => layers.some((l) => l.id === id));
    const link = shown ? { to: `/gtav/map/${shown}`, label: "Show on the map" } : g.points ? { to: "/gtav/progress", label: "Set your progress" } : null;
    const counted = (g.points ?? []).filter((p) => progress.done.has(p)).length + (g.layers ?? []).reduce((n, id) => n + ticked(id), 0);
    return { id: g.id, name: g.name, goal: g.goal, ...(g.note ? { note: g.note } : {}), entered: typeof entered === "number" ? entered : 0, counted: Math.min(g.goal, counted), ...(link ? { link } : {}) };
  };
  const goals = raw.checklist.groups.map((group): GoalGroup => {
    const shown = group.items.filter((g) => see(g.req));
    return { id: group.id, name: group.name, hidden: group.items.length - shown.length, goals: shown.map(goal) };
  });
  const upTo = (id: string): string[] => [...progress.missingBefore(id), ...(progress.done.has(id) ? [] : [id])];
  return {
    map, goals, upTo, vehicles: raw.garage.vehicles.map((v): Vehicle => ({ ...v, owned: facts[ownKey(v.id)] === true })),
    news: raw.news.items, source: raw.checklist.source, checked: raw.checklist.checked,
    mission: (title) => { const p = progress.byTitle(title)[0]; return p ? { id: p.id, title: p.title } : null; },
    proof: (achievements) => {
      const last = achievements.flatMap((a) => progress.point(raw.steam.story[a] ?? "") ?? []).sort((a, b) => b.order - a.order)[0];
      const all = achievements.flatMap((a) => raw.steam.checklist[a] ?? []);
      // The names are safe here, because the player has found all of these.
      const whole = raw.map.layers.filter((l) => all.includes(l.id)).map((l) => ({ name: l.name, keys: l.points.map((p) => foundKey(l.id, p.id)).filter((k) => facts[k] !== true) }));
      return { story: last && upTo(last.id).length > 0 ? { id: last.id, title: last.title } : null, layers: whole.filter((l) => l.keys.length > 0) };
    },
  };
}

export const markDone = (ids: string[]): Record<string, true> => Object.fromEntries(ids.map((id) => [pointKey(id), true]));

/** Vehicles by a search, or of one kind. Every word has to be in the name, the maker or the kind. */
export function pickVehicles(all: Vehicle[], query: string, kind: string, owned: boolean): Vehicle[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return all.filter((v) => (!owned || v.owned) && (words.length > 0 ? words.every((w) => `${v.maker} ${v.name} ${v.kind}`.toLowerCase().includes(w)) : owned || v.kind === kind));
}

export function entities(files: Record<string, unknown>): Entity[] {
  const { map, garage } = files as unknown as Files;
  return [
    ...map.layers.filter((l) => l.points.length > 0).map((l): Entity => ({ kind: "layer", id: l.id, name: l.name, to: `/gtav/map/${l.id}`, label: "On the map", ...(l.req ? { req: l.req } : {}) })),
    ...garage.vehicles.map((v): Entity => ({ kind: "vehicle", id: v.id, name: v.maker ? `${v.maker} ${v.name}` : v.name, to: `/gtav/garage/${v.id}`, label: v.kind })),
  ];
}
