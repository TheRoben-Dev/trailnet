import type { Entity, Facts, Value } from "@core/types";
import { goalKey, type GoalGroup } from "../../shared/web/checklist";
import { foundKey, type Layer } from "../../shared/web/map";
import type { Counts, Files, Landing, Mode, Place, Stats, View, Window, Wish } from "./types";

export const wishKey = (item: string): string => `wish/${item}`;
export const avoidKey = (place: string): string => `drop/avoid/${place}`;
const LANDING = "drop/log/";
/** The moment is the key, so two devices never overwrite each other's landings. */
export const landing = (place: { id: string; name: string }, rank: number, at = new Date()): Record<string, Value> => ({ [`${LANDING}${at.toISOString()}`]: JSON.stringify([place.id, place.name, rank]) });
export const forget = (l: Landing): Record<string, null> => ({ [`${LANDING}${l.at}`]: null });
export const STATS = "stats";

const FLAG = "M7 21V4M7 5h11l-3 4 3 4H7", SPOT = "M12 20.5c4-4.6 6-8 6-10.5a6 6 0 0 0-12 0c0 2.5 2 5.9 6 10.5ZM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z";

export function makeView(files: Record<string, unknown>, facts: Facts, now = Date.now()): View {
  const raw = files as unknown as Files;
  const landings = readLandings(facts);
  const places = raw.map.places.map((p): Place => ({ ...p, avoid: facts[avoidKey(p.id)] === true, landings: landings.filter((l) => l.place === p.id) }));
  const layer = (id: string, name: string, icon: string, hue: number, landmark: boolean): Layer => ({
    id, group: "places", name, icon, hue, on: !landmark, area: false, hidden: 0, tick: "Visited",
    points: places.filter((p) => p.landmark === landmark).map((p) => ({ id: p.id, layer: id, name: p.name, x: p.x, y: p.y, done: facts[foundKey(id, p.id)] === true })),
  });
  const layers = [layer("named", "Named locations", FLAG, 250, false), layer("landmarks", "Landmarks", SPOT, 160, true)].filter((l) => l.points.length > 0);
  const visited = layers.find((l) => l.id === "named")?.points ?? [];
  const goals = raw.checklist.groups.filter((g) => !g.until || now < Date.parse(`${g.until}T23:59:59Z`)).map((g): GoalGroup => ({
    id: g.id, name: g.name, hidden: 0,
    goals: g.items.filter((i) => !i.places || visited.length > 0).map((i) => {
      const entered = facts[goalKey(i.id)];
      return {
        id: i.id, name: i.name, goal: i.places ? visited.length : i.goal!, ...(i.note ? { note: i.note } : {}), entered: typeof entered === "number" ? entered : 0,
        counted: i.places ? visited.filter((p) => p.done).length : 0, ...(i.places ? { link: { to: "/fortnite/map/named", label: "Show on the map" } } : {}),
      };
    }),
  })).filter((g) => g.goals.length > 0);
  // Offers that have ended stay out, also when the last sync is a while ago.
  const items = raw.shop.offers.filter((o) => !o.until || Date.parse(o.until) > now).map((o) => ({ ...o, wished: typeof facts[wishKey(o.item)] === "string" }));
  const wishes = Object.entries(facts).flatMap(([k, name]): Wish[] => {
    const item = k.startsWith("wish/") ? k.slice(5) : null;
    return item && typeof name === "string" ? [{ item, name, offer: items.find((o) => o.item === item) ?? null }] : [];
  }).sort((a, b) => Number(b.offer !== null) - Number(a.offer !== null) || a.name.localeCompare(b.name));
  return {
    map: {
      ground: { left: 0, top: 0, width: 100, height: 100, land: "", ...(raw.map.picture ? { picture: `/data/assets/fortnite/${raw.map.picture}` } : {}) },
      places: places.filter((p) => !p.landmark).map((p) => ({ name: p.name, x: p.x, y: p.y, size: "pin" as const })), groups: [{ id: "places", name: "Places" }], layers,
    },
    places, landings, shop: { date: raw.shop.date, items, wishes }, news: raw.news, goals, season: raw.season, over: now > Date.parse(`${raw.season.ends}T23:59:59Z`),
    checked: raw.checklist.checked, source: raw.checklist.source, stats: readStats(facts[STATS]),
  };
}

function readLandings(facts: Facts): Landing[] {
  return Object.entries(facts).flatMap(([k, v]): Landing[] => {
    if (!k.startsWith(LANDING) || typeof v !== "string") return [];
    try {
      const [place, name, rank] = JSON.parse(v) as [string, string, number];
      return [{ at: k.slice(LANDING.length), place, name, rank }];
    } catch { return []; }
  }).sort((a, b) => b.at.localeCompare(a.at));
}

export function readStats(value: Value | undefined): Stats | null {
  if (typeof value !== "string") return null;
  try { return JSON.parse(value) as Stats; } catch { return null; }
}

/** Places to pick from. "Fresh" leaves out the last three you landed at, as long as something is left. */
export function candidates(places: readonly Place[], landings: readonly Landing[], { landmarks, fresh }: { landmarks: boolean; fresh: boolean }): Place[] {
  const open = places.filter((p) => !p.avoid && (landmarks || !p.landmark));
  const lately = new Set(landings.slice(0, 3).map((l) => l.place)), rest = open.filter((p) => !lately.has(p.id));
  return fresh && rest.length > 0 ? rest : open;
}
export function draw<T>(from: readonly T[], not: T | null, random = Math.random): T | null {
  const others = from.length > 1 ? from.filter((p) => p !== not) : from;
  return others[Math.floor(random() * others.length)] ?? null;
}

/** In the order the groups first appear. */
export function grouped<T>(all: readonly T[], by: (t: T) => string): [string, T[]][] {
  const out = new Map<string, T[]>();
  for (const t of all) out.set(by(t), [...(out.get(by(t)) ?? []), t]);
  return [...out];
}

/** How long an offer stays, in words. */
export function left(until: string, now = Date.now()): string {
  const hours = Math.max(1, Math.round((Date.parse(until) - now) / 3_600_000));
  return hours < 48 ? `Leaves in ${hours} h` : `Leaves in ${Math.round(hours / 24)} days`;
}

export interface Tally { place: string; name: string; times: number; average: number; wins: number }
export function records(landings: readonly Landing[]): Tally[] {
  return grouped(landings, (l) => l.place).map(([place, all]) => ({
    place, name: all[0]!.name, times: all.length, average: all.reduce((n, l) => n + l.rank, 0) / all.length, wins: all.filter((l) => l.rank === 1).length,
  })).sort((a, b) => a.average - b.average);
}

/** Eliminations for every time you were eliminated. A won match is one you weren't. */
export const ratio = (c: Counts): number => c.kills / Math.max(1, c.matches - c.wins);
export const MODES: [Mode, string][] = [["overall", "All"], ["solo", "Solo"], ["duo", "Duos"], ["squad", "Squads"]];
export const WINDOWS: [Window, string][] = [["season", "This season"], ["lifetime", "All time"]];

const PAGES = { map: "Map", drop: "Drop picker", shop: "Item shop", checklist: "Checklist", stats: "Stats" };
export function entities(files: Record<string, unknown>): Entity[] {
  const { map, shop } = files as unknown as Files, guides = (files.guides as { guides: { id: string; title: string }[] } | undefined)?.guides ?? [];
  return [
    ...Object.entries(PAGES).map(([id, name]): Entity => ({ kind: "page", id, name, to: `/fortnite/${id}`, label: "Page" })),
    ...guides.map((g): Entity => ({ kind: "read", id: g.id, name: g.title, to: `/fortnite/guides/${g.id}`, label: "Guide" })),
    ...map.places.map((p): Entity => ({ kind: "place", id: p.id, name: p.name, to: `/fortnite/map/${p.landmark ? "landmarks" : "named"}/${p.id}`, label: "On the map" })),
    ...shop.offers.map((o): Entity => ({ kind: "offer", id: o.item, name: o.name, to: "/fortnite/shop", label: "In the item shop" })),
  ];
}
