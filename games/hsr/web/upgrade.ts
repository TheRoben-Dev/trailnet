import type { Facts, Value } from "@core/types";
import type { Cost, CostNode, Materials, SafeCharacter, Upgrades } from "./types";

/** Where a character is, or should get to. A trace that isn't listed is at its lowest level. */
export interface Stage { level: number; ascension: number; nodes: Record<string, number>; cone: { id: string; level: number; ascension: number } | null }
export interface Plan { now: Stage; goal: Stage }
export interface Need { items: Map<string, number>; exp: number; coneExp: number; coneRarity: number }

export const TOP = 80;
const LAST = 6;
/** The ascension a level needs: 20 is the last without one, and each one after adds ten levels. */
export const least = (level: number): number => Math.min(LAST, Math.max(0, Math.ceil((level - 20) / 10)));
/** The level an ascension needs. */
export const opensAt = (ascension: number): number => (ascension === 0 ? 1 : 10 + ascension * 10);
/** At 20, 30 and so on, the level alone doesn't say whether the ascension is done. */
export const atCap = (level: number): boolean => level >= 20 && level < TOP && level % 10 === 0;
const settle = (level: number, ascension: number): number => (atCap(level) ? Math.min(least(level) + 1, Math.max(least(level), ascension)) : least(level));

export const lowest = (node: CostNode): number => (node.kind === "level" ? 1 : 0);
export const highest = (node: CostNode): number => node.steps.length;
const at = (stage: Stage, id: string, node: CostNode): number => Math.min(highest(node), Math.max(lowest(node), stage.nodes[id] ?? 0));

/** Stat boosts and bonus abilities, in the order the game lets you unlock them. */
export function group(cost: Cost, kind: CostNode["kind"]): string[] {
  return Object.entries(cost.nodes).filter(([, n]) => n.kind === kind)
    .sort(([a, x], [b, y]) => x.steps[0]![0] - y.steps[0]![0] || a.localeCompare(b)).map(([id]) => id);
}
/** Unlocks the first ones until there are `count`, starting from those already there. */
export function unlock(ids: string[], count: number, has: ReadonlySet<string> = new Set()): Record<string, number> {
  const on = new Set(ids.filter((id) => has.has(id)));
  for (const id of ids) if (on.size < count) on.add(id);
  return Object.fromEntries(ids.map((id) => [id, on.has(id) ? 1 : 0]));
}

/** What the import and the profile say about a character. */
export function current(c: SafeCharacter, cost: Cost): Stage {
  const nodes = Object.fromEntries(Object.entries(cost.nodes).map(([id, n]) => {
    const known = c.shown?.levels[id] ?? (n.kind === "stat" && c.shown?.traces.includes(id) ? 1 : 0);
    return [id, Math.min(highest(n), Math.max(lowest(n), known))];
  }));
  const cone = c.shown?.cone ?? (c.cone ? { id: c.cone, level: 1, ascension: 0 } : null);
  const level = c.shown?.level ?? c.level ?? 1;
  return { level, ascension: settle(level, c.shown?.ascension ?? 0), nodes, cone: cone && { id: cone.id, level: cone.level, ascension: settle(cone.level, cone.ascension) } };
}

export type Preset = "eight" | "all" | "next";
export function preset(which: Preset, now: Stage, cost: Cost): Stage {
  if (which === "next") {
    const ascension = Math.min(LAST, now.ascension + 1);
    return { level: Math.max(now.level, opensAt(ascension)), ascension, nodes: now.nodes, cone: now.cone };
  }
  const nodes = Object.fromEntries(Object.entries(cost.nodes).map(([id, n]) => [id, which === "all" ? highest(n) : Math.min(highest(n), 8)]));
  return { level: TOP, ascension: LAST, nodes, cone: now.cone && { id: now.cone.id, level: TOP, ascension: LAST } };
}

/** Makes a goal reachable: never below what's there, and with the ascension its traces need. `raised` says if that took more levels. */
export function reachable({ now, goal }: Plan, cost: Cost): { goal: Stage; raised: boolean } {
  const nodes: Record<string, number> = {};
  let ascension = Math.max(now.ascension, settle(goal.level, goal.ascension));
  let wanted = 0;
  for (const [id, n] of Object.entries(cost.nodes)) {
    const from = at(now, id, n);
    const to = nodes[id] = Math.max(from, at(goal, id, n));
    if (to > from) wanted = Math.max(wanted, ...n.steps.slice(from, to).map(([a]) => a));
  }
  ascension = Math.max(ascension, wanted);
  const asked = Math.max(now.level, goal.level), level = Math.max(asked, opensAt(ascension));
  const cone = goal.cone && now.cone?.id === goal.cone.id ? {
    id: goal.cone.id, level: Math.max(goal.cone.level, now.cone.level),
    ascension: Math.max(now.cone.ascension, settle(Math.max(goal.cone.level, now.cone.level), goal.cone.ascension)),
  } : now.cone;
  return { goal: { level, ascension, nodes, cone }, raised: level > asked };
}

const between = (curve: number[], from: number, to: number): number => curve.slice(from - 1, to - 1).reduce((a, b) => a + b, 0);

/** Everything used up on the way from one stage to another, Credits included. The goal has to be reachable. */
export function need(up: Upgrades, cost: Cost, now: Stage, goal: Stage): Need {
  const items = new Map<string, number>();
  const add = (materials: Materials): void => { for (const [id, n] of materials) items.set(id, (items.get(id) ?? 0) + n); };
  cost.ascend.slice(now.ascension, goal.ascension).forEach(add);
  for (const [id, n] of Object.entries(cost.nodes)) n.steps.slice(at(now, id, n), at(goal, id, n)).forEach(([, m]) => add(m));
  const exp = between(up.exp, now.level, goal.level);
  let coneExp = 0, coneRarity = 0;
  const cone = now.cone && goal.cone && now.cone.id === goal.cone.id ? up.cone(now.cone.id) : null;
  if (cone) {
    coneRarity = cone.rarity;
    cone.ascend.slice(now.cone!.ascension, goal.cone!.ascension).forEach(add);
    coneExp = between(up.coneExp[String(cone.rarity)] ?? [], now.cone!.level, goal.cone!.level);
  }
  add([[CREDITS, Math.ceil(exp / up.expPerCredit) + Math.ceil(coneExp / up.coneExpPerCredit)]]);
  for (const [id, n] of items) if (n === 0) items.delete(id);
  return { items, exp, coneExp, coneRarity };
}
const CREDITS = "2";

/**
 * What one kind of run gives. Amounts are the player's own count: no permitted source has them. Titles name the materials
 * and not the kind of place, because someone new may not have met it yet.
 */
export type Kind = "trace" | "shadow" | "echo" | "exp" | "coneExp" | "credits";
export const FARMED: Record<Kind, { title: string; run: "calyx" | "shadow" | "echo" }> = {
  trace: { title: "Trace materials", run: "calyx" }, shadow: { title: "Ascension materials", run: "shadow" }, echo: { title: "Boss materials", run: "echo" },
  exp: { title: "Character EXP", run: "calyx" }, coneExp: { title: "Light cone EXP", run: "calyx" }, credits: { title: "Credits", run: "calyx" },
};
export const haveKey = (item: string): string => `have/${item}`;
export const planKey = (id: string): string => `plan/${id}`;
export const dropKey = (kind: Kind, part: "power" | number): string => `drop/${kind}/${part}`;
const count = (v: Value | undefined): number => (typeof v === "number" && v > 0 ? v : 0);

export interface Row { id: string; /** Nothing if any mix will do, as for EXP. */ need: number | null; have: number; missing: number | null }
export interface Stop { key: string; kind: Kind | "enemy" | "reward"; rows: Row[]; done: boolean; runs: number | null; power: number | null }

/** Fills each tier from what's there, and turns what's left over into the next one. */
export function fill(needs: number[], haves: number[], per: number[]): number[] {
  let spare = 0;
  return needs.map((n, i) => {
    const there = haves[i]! + spare;
    spare = Math.floor(Math.max(0, there - n) / (per[i] ?? Infinity));
    return Math.max(0, n - there);
  });
}

/**
 * The Trailblaze Power until every tier is covered. A low tier can become a higher one but not the other way round, so
 * for each tier, it and everything below has to be enough on its own. Null if the drops counted can't get there.
 */
export function powerFor(needs: number[], haves: number[], per: number[], drops: number[], spent: number): number | null {
  if (spent <= 0) return null;
  let worth = 1, wanted = 0, dropped = 0, most = 0;
  for (let i = 0; i < needs.length; i++) {
    wanted += worth * (needs[i]! - haves[i]!);
    dropped += worth * drops[i]!;
    if (wanted > 0) {
      if (dropped <= 0) return null;
      most = Math.max(most, (wanted / dropped) * spent);
    }
    worth *= per[i] ?? 1;
  }
  return most;
}

/** Sorts what's needed by where it comes from, takes off what the player has, and estimates runs from the drops they counted. */
export function stops(up: Upgrades, needed: Need, facts: Facts): Stop[] {
  const have = (id: string): number => count(facts[haveKey(id)]);
  const out: Stop[] = [];
  const finish = (key: string, kind: Stop["kind"], rows: Row[], power: number | null, done: boolean): void => {
    const cost = kind === "enemy" || kind === "reward" ? null : up.power[FARMED[kind].run];
    // The small allowance keeps rounding from adding a run.
    const runs = cost === null || power === null ? null : Math.max(done ? 0 : 1, Math.ceil(power / cost - 1e-9));
    out.push({ key, kind, rows, done, runs, power: runs === null ? null : runs * cost! });
  };
  const books = (kind: "exp" | "coneExp", total: number, worth: Record<string, number>): void => {
    if (total <= 0) return;
    const ids = Object.keys(worth).sort((a, b) => worth[a]! - worth[b]!);
    const left = Math.max(0, total - ids.reduce((sum, id) => sum + have(id) * worth[id]!, 0));
    const best = ids[ids.length - 1]!;
    const gained = ids.reduce((sum, id, i) => sum + count(facts[dropKey(kind, i)]) * worth[id]!, 0);
    const rows = ids.map((id): Row => ({ id, have: have(id), need: id === best ? Math.ceil(total / worth[id]!) : null, missing: id === best ? Math.ceil(left / worth[id]!) : null }));
    finish(kind, kind, rows.reverse(), left === 0 ? 0 : powerFor([left], [0], [], [gained], count(facts[dropKey(kind, "power")])), left === 0);
  };
  books("exp", needed.exp, up.books);
  books("coneExp", needed.coneExp, up.coneBooks);

  const seen = new Set<string>();
  const above = new Map(Object.entries(up.compose).map(([to, [from, n]]) => [from, { to, n }]));
  for (const start of needed.items.keys()) {
    if (seen.has(start)) continue;
    let low = start;
    while (up.compose[low]) low = up.compose[low]![0];
    const ids = [low], per: number[] = [];
    for (let next = above.get(low); next; next = above.get(next.to)) { ids.push(next.to); per.push(next.n); }
    ids.forEach((id) => seen.add(id));
    const kind = up.items.get(start)?.kind ?? "reward";
    const needs = ids.map((id) => needed.items.get(id) ?? 0), haves = ids.map(have);
    const missing = fill(needs, haves, per);
    const done = missing.every((m) => m === 0);
    const rows = ids.map((id, i): Row => ({ id, need: needs[i]!, have: haves[i]!, missing: missing[i]! })).filter((r) => r.need! > 0 || r.have > 0);
    const power = done ? 0 : kind === "enemy" || kind === "reward" ? null
      : powerFor(needs, haves, per, ids.map((_, i) => count(facts[dropKey(kind, i)])), count(facts[dropKey(kind, "power")]));
    finish(low, kind, rows.reverse(), power, done);
  }
  const order: Stop["kind"][] = ["exp", "trace", "shadow", "echo", "coneExp", "credits", "enemy", "reward"];
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

/** A plan is one fact. The import it was made with is noted, so a newer import replaces the starting point but not the goal. */
export function savePlan(plan: Plan, c: SafeCharacter): string { return JSON.stringify({ ...plan, at: c.shown?.at ?? null }); }
export function loadPlan(value: Value | undefined, c: SafeCharacter, cost: Cost): Plan {
  const now = current(c, cost);
  try {
    const saved = JSON.parse(typeof value === "string" ? value : "") as Plan & { at: string | null };
    if (!saved.goal.nodes || !saved.now.nodes) throw new Error("not a plan");
    if (saved.at === (c.shown?.at ?? null)) return { now: saved.now, goal: saved.goal };
    // A different light cone needs a goal of its own.
    const cone = now.cone && (saved.goal.cone?.id === now.cone.id ? saved.goal.cone : { ...now.cone, level: saved.goal.cone?.level ?? now.cone.level });
    return { now, goal: { ...saved.goal, cone } };
  } catch {
    return { now, goal: preset("eight", now, cost) };
  }
}
