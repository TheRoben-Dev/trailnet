import type { Entity, Facts, See, Value } from "@core/types";
import { goalKey, type Goal, type GoalGroup } from "../../shared/web/checklist";
import { growing } from "./calc";
import type { Exported } from "./exported";
import type { Baby, Creature, Files, Own, Rates, Server, View } from "./types";

export const babyKey = (id: string): string => `baby/${id}`;
export const ownKey = (id: string): string => `tame/${id}`;
/** Which server's rates count, or OWN for the four numbers below it. */
export const SERVER = "rate/server", OWN = "own";
export const rateKey = (name: keyof Rates): string => `rate/${name}`;
export const NAME = 60;

export function parsed(value: unknown): Record<string, unknown> {
  try {
    const found: unknown = JSON.parse(typeof value === "string" ? value : "");
    return typeof found === "object" && found !== null ? found as Record<string, unknown> : {};
  } catch { return {}; }
}
const number = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const text = (v: unknown): string => (typeof v === "string" ? v.slice(0, NAME) : "");

/** The game says "of Chaos", but "of the Hunter". */
const BARE = new Set(["Chaos", "Growth"]);
const PLAIN: Server = { id: "official", name: "Official servers", tame: 1, hatch: 1, grow: 1, cuddle: 1 };

export function makeView(files: Record<string, unknown>, { see, facts }: { see: See; facts: Facts }): View {
  const raw = files as unknown as Files, creatures = raw.creatures.items, byId = new Map(creatures.map((c) => [c.id, c]));
  const servers = raw.rates.length ? raw.rates : [PLAIN], chosen = servers.find((s) => s.id === facts[SERVER]) ?? servers[0]!;
  const typed = (name: keyof Rates): number => { const v = number(facts[rateKey(name)]); return v !== null && v > 0 ? v : 1; };
  const own = facts[SERVER] === OWN, rates: Rates = own ? { tame: typed("tame"), hatch: typed("hatch"), grow: typed("grow"), cuddle: typed("cuddle") } : chosen;

  const babies: Baby[] = [], tames: Own[] = [];
  for (const [key, value] of Object.entries(facts)) {
    const [kind, id] = key.split("/");
    if (!id || value === null || (kind !== "baby" && kind !== "tame")) continue;
    const it = parsed(value), of = byId.get(text(it.of));
    if (!of) continue;
    if (kind === "baby") {
      const born = number(it.born), grown = number(it.grown);
      if (born !== null && grown !== null) babies.push({ id, of, name: text(it.name), born, grown });
    } else {
      const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
      tames.push({
        id, of, name: text(it.name), sex: it.sex === "f" || it.sex === "m" ? it.sex : "", level: number(it.level) ?? 1, stats: Array.from({ length: 6 }, (_, n) => number(list(it.stats)[n])),
        mutations: number(it.mutations) ?? 0, imprint: number(it.imprint) ?? 0, colours: list(it.colours).map((c) => (/^#[0-9a-f]{6}$/.test(text(c)) ? text(c) : "")), synced: it.synced === true,
      });
    }
  }
  babies.sort((a, b) => a.grown - b.grown || a.id.localeCompare(b.id));
  tames.sort((a, b) => a.of.name.localeCompare(b.of.name) || b.level - a.level || a.id.localeCompare(b.id));

  const entered = (id: string): number => number(facts[goalKey(id)]) ?? 0;
  const goals = raw.checklist.groups.map((g): GoalGroup => {
    const met = g.guardians.filter((b) => see(b.req));
    return { id: g.id, name: g.name, hidden: g.guardians.length - met.length, goals: [
      ...met.map((b): Goal => ({ id: `${g.id}/${b.id}`, name: b.name, goal: b.goal, note: b.needs ? `Needs: ${b.needs}.` : "", entered: entered(`${g.id}/${b.id}`), counted: 0 })),
      ...g.artifacts.map((a): Goal => ({ id: `${g.id}/a/${a.id}`, name: `Artifact of ${BARE.has(a.name) ? "" : "the "}${a.name}`, goal: 1, note: `${a.cave ? `${a.cave} · ` : ""}${a.at}`, entered: entered(`${g.id}/a/${a.id}`), counted: 0 })),
    ] };
  });
  return {
    version: raw.creatures.version, creatures, creature: (id) => byId.get(id) ?? null, servers, server: own ? OWN : chosen.id, rates, babies, own: tames, goals,
    checked: raw.checklist.checked, source: raw.checklist.source, news: raw.news,
  };
}

/** An egg laid, or a young one born, at `from`. Its times are fixed here, so another rate later doesn't move them. */
export function newBaby(of: Creature, name: string, egg: boolean, rates: Rates, from: number): { [key: string]: Value } {
  const g = growing(of.raise!, rates), born = from + (egg ? g.before : 0);
  return { of: of.id, name, born: Math.round(born), grown: Math.round(born + g.grow) };
}

/** What to store for the files a player picked. The same creature again replaces what was there, and one that's still growing goes to the nursery too. */
export function bringIn(view: View, found: { it: Exported; at: number }[]): { changes: Record<string, string>; unknown: number; babies: number } {
  const byClass = new Map(view.creatures.flatMap((c) => c.classes.map((name) => [name.toLowerCase(), c]))), changes = new Map<string, string>();
  let unknown = 0;
  for (const { it, at } of [...found].sort((a, b) => a.at - b.at)) {
    const of = byClass.get(it.className.toLowerCase());
    if (!of) { unknown++; continue; }
    changes.set(ownKey(it.id), JSON.stringify({ of: of.id, name: it.name, sex: it.female ? "f" : "m", level: it.level, stats: it.stats, mutations: it.mutations, imprint: it.imprint, colours: it.colours, synced: true }));
    changes.delete(babyKey(it.id));
    if (it.age < 1 && of.raise) {
      const { grow } = growing(of.raise, view.rates), born = at - grow * it.age;
      if (born + grow > Date.now()) { changes.set(babyKey(it.id), JSON.stringify({ of: of.id, name: it.name, born: Math.round(born), grown: Math.round(born + grow) })); }
    }
  }
  return { changes: Object.fromEntries(changes), unknown, babies: [...changes.keys()].filter((k) => k.startsWith("baby/")).length };
}

export const fresh = (): string => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");

export function matches(creatures: Creature[], query: string): Creature[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean), whole = words.join(" ");
  const rank = (c: Creature): number => { const n = c.name.toLowerCase(); return n === whole ? 0 : n.startsWith(whole) ? 1 : 2; };
  return creatures.filter((c) => words.every((w) => `${c.name} ${c.from}`.toLowerCase().includes(w))).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

export function entities(files: Record<string, unknown>): Entity[] {
  return (files as unknown as Files).creatures.items.map((c): Entity => ({
    kind: "creature", id: c.id, name: c.name, to: `/ark/creatures/${c.id}`, label: "Creature", ...(c.images[0] ? { icon: `/data/assets/ark/${c.images[0]}` } : {}),
  }));
}

/** The highest of each stat, when there's somebody to compare with. */
export function best(all: Own[]): (number | null)[] {
  return Array.from({ length: 6 }, (_, n) => { const have = all.flatMap((o) => o.stats[n] ?? []); return have.length > 1 ? Math.max(...have) : null; });
}
