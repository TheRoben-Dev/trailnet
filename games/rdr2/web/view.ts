import { pointKey, Progress } from "@core/progress";
import type { Entity, Facts, ProgressData, Req, See } from "@core/types";
import { goalKey, type GoalGroup } from "../../shared/web/checklist";
import { foundKey, type Layer, type MapData } from "../../shared/web/map";
import { ICONS } from "./icons";
import type { Files, RawGoal, RawLayer, Species, View } from "./types";

const WIDTH = 176;
/** The part of the map that has land on it. */
const EDGES = { left: 5, top: 5, width: 168, height: 130 };
export const seenKey = (id: string): string => `seen/${id}`;

/** The south-west of the map stays closed for most of the story. Nothing in it is shown before that. */
const inLate = (late: Files["map"]["late"], x: number, y: number): boolean => x < late.right && y > late.below;

function nameOf(layer: RawLayer, p: RawLayer["points"][number]): string {
  return p.name ?? (/^\d{1,3}$/.test(p.id) ? `${layer.one ?? layer.name} ${p.id}` : layer.one ?? layer.name);
}

export function makeView(files: Record<string, unknown>, { see, facts }: { see: See; facts: Facts }): View {
  const raw = files as unknown as Files, progress = new Progress(files.progress as ProgressData, facts);
  const open = see(raw.map.late.req), closed = (x: number, y: number): boolean => !open && inLate(raw.map.late, x, y);
  const layers = raw.map.layers.filter((l) => see(l.req) && l.points.length > 0).map((l): Layer => {
    const points = l.points.filter((p) => !closed(p.x, p.y));
    return {
      id: l.id, group: l.group, name: l.name, ...(l.note ? { note: l.note } : {}), icon: ICONS[l.icon] ?? "", hue: l.hue, on: l.start === true, area: l.area === true,
      hidden: l.points.length - points.length, points: points.map((p) => ({ id: p.id, layer: l.id, name: nameOf(l, p), x: p.x, y: p.y, done: facts[foundKey(l.id, p.id)] === true })),
    };
  });
  const map: MapData = {
    ground: { ...EDGES, land: raw.map.land, roads: raw.map.roads, rails: raw.map.rails },
    places: raw.map.places.filter((p) => see(p.req) && !closed(p.x, p.y)).map(({ req: _, ...p }) => p), groups: raw.map.groups, layers,
  };
  const species = raw.wildlife.species.map((s): Species => {
    const all = s.cells.map((c) => ({ x: (c >> 2) % WIDTH, y: Math.floor((c >> 2) / WIDTH), level: c & 3 })), spots = all.filter((c) => !closed(c.x, c.y));
    return { id: s.id, name: s.name, kind: s.kind, seen: facts[seenKey(s.id)] === true, spots, more: spots.length < all.length };
  });
  const counted = (g: RawGoal): number => {
    if (g.point) return progress.done.has(g.point) ? 1 : 0;
    // Counted from the facts, so a tick made before some of the map was hidden again still counts.
    if (g.layer) return raw.map.layers.find((l) => l.id === g.layer)?.points.filter((p) => facts[foundKey(g.layer!, p.id)] === true).length ?? 0;
    return g.seen ? species.filter((s) => s.seen && g.seen!.includes(s.kind)).length : 0;
  };
  const goals = raw.checklist.groups.map((group): GoalGroup => {
    const shown = group.items.filter((g) => see(g.req));
    return {
      id: group.id, name: group.name, hidden: group.items.length - shown.length,
      goals: shown.map((g) => {
        const entered = facts[goalKey(g.id)];
        const link = g.layer && layers.some((l) => l.id === g.layer) ? { to: `/rdr2/map/${g.layer}`, label: "Show on the map" }
          : g.seen ? { to: "/rdr2/wildlife", label: "Tick them off under Wildlife" } : g.point ? { to: "/rdr2/progress", label: "Set your progress" } : null;
        return { id: g.id, name: g.name, goal: g.goal, ...(g.note ? { note: g.note } : {}), entered: typeof entered === "number" ? entered : 0, counted: Math.min(g.goal, counted(g)), ...(link ? { link } : {}) };
      }),
    };
  });
  const upTo = (id: string): string[] => [...progress.missingBefore(id), ...(progress.done.has(id) ? [] : [id])];
  // An announcement can name a place or a mission that's still ahead. Then only its date is shown.
  const ahead = [
    ...(open ? [] : raw.map.late.names),
    ...raw.map.places.filter((p) => !see(p.req) || closed(p.x, p.y)).map((p) => p.name),
    ...progress.data.points.filter((p) => !progress.done.has(p.id) && !progress.available(p) && !p.title.startsWith("Red Dead")).map((p) => p.title),
  ];
  const news = raw.news.items.map((n) => (ahead.some((name) => n.title.includes(name)) ? { ...n, title: "News for Red Dead Redemption 2" } : n));
  return {
    map, news, species, goals, source: raw.checklist.source, checked: raw.checklist.checked, upTo,
    mission: (title) => { const p = progress.byTitle(title)[0]; return p ? { id: p.id, title: p.title } : null; },
    proof: (achievements) => {
      const last = achievements.flatMap((a) => progress.point(raw.steam.story[a] ?? "") ?? []).sort((a, b) => b.order - a.order)[0];
      const proven = new Set(achievements.map((a) => raw.steam.checklist[a]));
      // Names come from the checklist as it will be once the story part is filled in, because the player has done these.
      const items = raw.checklist.groups.flatMap((g) => g.items).filter((g) => proven.has(g.id) && facts[goalKey(g.id)] !== g.goal && counted(g) < g.goal);
      return { story: last && upTo(last.id).length > 0 ? { id: last.id, title: last.title } : null, goals: items.map(({ id, name, goal }) => ({ id, name, goal })) };
    },
  };
}

export const markDone = (ids: string[]): Record<string, true> => Object.fromEntries(ids.map((id) => [pointKey(id), true]));

const KINDS = { animal: "Animal", bird: "Bird", fish: "Fish", plant: "Plant" };
/** Layers whose markers are worth finding by name. */
const NAMED = ["legends", "legend-fish", "sights", "graves"];
export function entities(files: Record<string, unknown>): Entity[] {
  const { map, wildlife } = files as unknown as Files;
  const need = (...reqs: (Req | undefined | false)[]): { req?: Req } => { const all = reqs.filter((r): r is Req => Boolean(r)); return all.length > 0 ? { req: { all } } : {}; };
  return [
    ...map.layers.filter((l) => l.points.length > 0).map((l): Entity => ({ kind: "layer", id: l.id, name: l.name, to: `/rdr2/map/${l.id}`, label: "On the map", ...need(l.req) })),
    ...map.layers.filter((l) => NAMED.includes(l.id)).flatMap((l) => l.points.map((p): Entity => ({
      kind: l.id.replace("-", ""), id: p.id, name: nameOf(l, p), to: `/rdr2/map/${l.id}/${p.id}`, label: l.name, ...need(l.req, inLate(map.late, p.x, p.y) && map.late.req),
    }))),
    ...wildlife.species.map((s): Entity => ({ kind: "wild", id: s.id, name: s.name, to: `/rdr2/wildlife/${s.id}`, label: KINDS[s.kind] })),
  ];
}
