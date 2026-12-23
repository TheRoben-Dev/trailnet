import type { See } from "@core/types";
import type { Drops, Files, Item, Line, Relic } from "./types";

const RELIC = /^(Lith|Meso|Neo|Axi|Requiem|Vanguard) .+ Relic$/;
const ROOT = "/warframe/drops";
export const slug = (name: string): string => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const thingAt = (name: string): string => `${ROOT}/thing/${slug(name)}`, placeAt = (name: string): string => `${ROOT}/place/${slug(name)}`;

/** Refining a relic moves the chances by fixed steps. In percent for one common, uncommon and rare reward, from Intact to Radiant. */
export const REFINED = { Intact: [25.33, 11, 2], Exceptional: [23.33, 13, 4], Flawless: [20, 17, 6], Radiant: [16.67, 20, 10] } as const;
export type Refinement = keyof typeof REFINED;
/** A chance as it is once the relic is refined. The table has only the intact one. */
export function refined(chance: number, to: Refinement): number {
  const step = REFINED.Intact.findIndex((c) => Math.abs(c - chance) < .5);
  return step < 0 ? chance : REFINED[to][step]!;
}

/** "Mercury/Apollodorus (Survival), Rotation A" is a place, and which part of it. */
export function split(place: string): { name: string; detail: string } {
  const [, whole = place, part = ""] = /^(.*?)(?:, ((?:Rotation|Stage) .+))?$/.exec(place) ?? [];
  const spot = /^([^/]+)\/(.+)$/.exec(whole);
  return { name: spot ? `${spot[2]}, ${spot[1]}` : whole, detail: part };
}
const percent = (n: number): string => `${n >= 10 ? n.toFixed(0) : n >= 1 ? n.toFixed(1).replace(/\.0$/, "") : n.toFixed(2)}%`;
export const chanceText = (n: number): string => (n >= 99.5 ? "Always" : `${percent(n)}, ${n >= 66 ? "most times" : `about 1 in ${Math.max(2, Math.round(100 / n))}`}`);

/** The drop table as this player may see it. It's large, so nothing is worked out before a page asks. */
export function dropsView(raw: Files["drops"], see: See, items: Item[]): Drops {
  const placeOpen = (n: number): boolean => see(raw.ahead.places[String(n)]), thingOpen = (name: string): boolean => see(raw.ahead.items[name]);
  const lazy = <T,>(make: () => T): (() => T) => { let made: { value: T } | null = null; return () => (made ??= { value: make() }).value; };
  const things = lazy(() => new Map(Object.keys(raw.items).filter(thingOpen).map((n) => [slug(n), n])));
  /** Everything that a place drops, by its full name. A relic counts as a place. */
  const byPlace = lazy(() => {
    const found = new Map<number, [string, number, string?][]>();
    for (const [name, lines] of Object.entries(raw.items)) {
      if (!thingOpen(name)) continue;
      for (const [n, chance, stage] of lines) if (placeOpen(n)) found.set(n, [...(found.get(n) ?? []), [name, chance, stage]]);
    }
    return found;
  });
  const places = lazy(() => {
    const found = new Map<string, { name: string; parts: { name: string; number: number }[] }>();
    raw.places.forEach((text, number) => {
      if (!placeOpen(number)) return;
      const { name, detail } = split(text), key = slug(name), entry = found.get(key) ?? { name, parts: [] };
      entry.parts.push({ name: detail, number });
      found.set(key, entry);
    });
    return found;
  });
  const open = (relic: string): boolean => relic in raw.items;
  const owner = lazy(() => new Map(items.flatMap((i) => [...i.parts.flatMap((p) => (p.drop ? [[p.drop, i] as const] : [])), ...(i.dropped ? [[i.dropped, i] as const] : [])])));
  const line = (n: number, chance: number, stage?: string): Line => {
    const { name, detail } = split(raw.places[n]!), relic = RELIC.test(name);
    return { name, to: placeAt(name), detail: [detail, stage ? `stage ${stage}` : ""].filter(Boolean).join(", "), chance, ...(relic ? { relic: open(name) ? "open" as const : "vaulted" as const } : {}) };
  };
  const wanted = (rewards: string[]): string[] => rewards.filter((r) => { const i = owner().get(r); return i !== undefined && !i.done; });
  const relicOf = (name: string): Relic | null => {
    if (!RELIC.test(name)) return null;
    const rewards = places().get(slug(name))?.parts.flatMap((p) => byPlace().get(p.number) ?? []).map(([n]) => n) ?? [];
    return { name, to: placeAt(name), tier: name.split(" ")[0]!, wanted: wanted(rewards) };
  };

  return {
    known: raw.places.length > 0, modified: raw.modified, count: raw.places.length,
    search: (query) => {
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      const fits = (name: string): boolean => words.every((w) => name.toLowerCase().includes(w));
      const near = (a: { name: string }, b: { name: string }): number => Number(b.name.toLowerCase().startsWith(words[0]!)) - Number(a.name.toLowerCase().startsWith(words[0]!)) || a.name.localeCompare(b.name);
      if (words.length === 0) return { things: [], places: [] };
      return {
        // A relic is on both lists, and its rewards are what people look for.
        things: [...things().values()].filter((n) => fits(n) && !RELIC.test(n)).map((name) => {
          const count = raw.items[name]!.filter(([n]) => placeOpen(n)).length;
          return { name, to: thingAt(name), about: count === 0 ? "Beyond your trail" : `Drops in ${count} ${count === 1 ? "place" : "places"}` };
        }).sort(near),
        places: [...places().values()].filter((p) => fits(p.name)).map((p) => ({
          name: p.name, to: placeAt(p.name), about: RELIC.test(p.name) ? (open(p.name) ? "Drops now" : "Vaulted") : p.parts.length > 1 ? `${p.parts.length} rotations` : "Everything it drops",
        })).sort(near),
      };
    },
    thing: (key) => {
      const name = things().get(key);
      if (name === undefined) return null;
      const all = raw.items[name]!, lines = all.filter(([n]) => placeOpen(n)).map(([n, c, stage]) => line(n, c, stage));
      // What can be had now comes before what's in the vault, and then the best chance.
      lines.sort((a, b) => Number(a.relic === "vaulted") - Number(b.relic === "vaulted") || b.chance - a.chance || a.name.localeCompare(b.name));
      return { name, lines, hidden: all.length - lines.length, item: owner().get(name) ?? null, relic: relicOf(name), vaulted: lines.length > 0 && lines.every((l) => l.relic === "vaulted") };
    },
    place: (key) => {
      const found = places().get(key);
      if (!found) return null;
      return {
        name: found.name, relic: RELIC.test(found.name),
        parts: found.parts.map((p) => ({
          name: p.name, lines: (byPlace().get(p.number) ?? []).map(([name, chance, stage]): Line => ({ name, to: thingAt(name), detail: stage ? `Stage ${stage}` : "", chance }))
            .sort((a, b) => a.detail.localeCompare(b.detail) || b.chance - a.chance || a.name.localeCompare(b.name)),
        })),
      };
    },
    worth: () => {
      const names = [...places().values()].map((p) => p.name).filter((n) => RELIC.test(n) && open(n) && thingOpen(n));
      return names.flatMap((n) => relicOf(n) ?? []).filter((r) => r.wanted.length > 0).sort((a, b) => b.wanted.length - a.wanted.length || a.name.localeCompare(b.name));
    },
  };
}
