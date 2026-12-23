import type { PullView, Rates } from "./types";
import { hazard, type Rule, type State } from "./warp";

/**
 * Pulls spread over several banners. Pure and exact, like warp.ts.
 *
 * The rule: goals are pulled in order, each until it's done or until everything earned by its deadline is spent.
 * Then the next one goes on, with the pull count and guarantee the last one left behind.
 *
 * That keeps the problem small. After a goal that worked, the number of pulls spent varies but the counter is back at
 * zero. After one that didn't, the counter varies but exactly everything was spent. Either way the two are
 * independent, so a case is a spread of pulls spent, plus a spread of states for each counter.
 */
export interface PlanGoal { pool: string; rule: Rule; copies: number; /** Pulls earned in total by its deadline. */ budget: number }
export interface PlanResult { /** Chance of each goal. */ goals: number[]; /** Chance of all of them. */ all: number }

/** Index is guaranteed × hard pity + pity. */
type States = Float64Array;
interface Case { spent: Float64Array; pools: Map<string, States>; clean: boolean }
const TINY = 1e-12;

function states(rule: Rule, s: State): States {
  const out = new Float64Array(rule.hardPity * 2);
  out[(s.guaranteed ? rule.hardPity : 0) + Math.min(Math.max(0, Math.floor(s.pity)), rule.hardPity - 1)] = 1;
  return out;
}
/** Removes the rounding error, so that a sure thing is shown as one. */
const certain = (p: number): number => (p > 1 - 1e-9 ? 1 : p);
const total = (a: Float64Array): number => a.reduce((x, y) => x + y, 0);

function pull(c: Case, g: PlanGoal, budget: number): { won: Case | null; lost: Case | null } {
  const { hardPity: hard, featured } = g.rule, size = hard * 2, before = c.pools.get(g.pool)!;
  const odds = Float64Array.from({ length: hard }, (_, p) => hazard(g.rule, p + 1));
  const start = c.spent.findIndex((p) => p > 0);
  const latest = Math.min(budget, c.spent.length - 1 + g.copies * 2 * hard);
  const won = new Float64Array(latest + 1);
  let now = new Float64Array(size * g.copies), waiting = total(c.spent), inside = 0;
  for (let t = start; ; t++) {
    const arriving = c.spent[t] ?? 0;
    if (arriving > 0) {
      for (let s = 0; s < size; s++) now[s]! += arriving * before[s]!;
      waiting -= arriving;
      inside += arriving;
    }
    if (t >= latest || (waiting < TINY && inside < TINY)) break;
    const next = new Float64Array(now.length);
    for (let i = 0; i < now.length; i++) {
      const mass = now[i]!;
      if (mass === 0) continue;
      const pity = i % hard, sure = i % size >= hard, copy = i - (i % size), h = odds[pity]!, hit = mass * h;
      if (h < 1) next[i + 1]! += mass - hit;
      const win = sure ? hit : hit * featured;
      if (copy + size === now.length) { won[t + 1]! += win; inside -= win; } else next[copy + size]! += win;
      if (!sure) next[copy + hard]! += hit - win;
    }
    now = next;
  }
  const left = new Float64Array(size);
  now.forEach((mass, i) => { left[i % size]! += mass; });
  const lost = total(left), all = new Float64Array(budget + 1);
  all[budget] = lost;
  const pools = (s: States): Map<string, States> => new Map(c.pools).set(g.pool, s);
  return {
    won: total(won) > TINY ? { spent: won, pools: pools(states(g.rule, { pity: 0, guaranteed: false })), clean: c.clean } : null,
    lost: lost > TINY ? { spent: all, pools: pools(left.map((m) => m / lost)), clean: false } : null,
  };
}

/** Puts cases together that differ in one thing only, which is exact. Without it their number doubles with every goal. */
function merge(cases: Case[]): Case[] {
  const out: Case[] = [];
  for (const c of cases) {
    let done = false;
    for (const o of out) {
      if (o.clean !== c.clean) continue;
      const differ = [...c.pools].filter(([k, s]) => o.pools.get(k)!.some((p, i) => Math.abs(p - s[i]!) > TINY)).map(([k]) => k);
      if (differ.length === 0) {
        const [long, short] = o.spent.length >= c.spent.length ? [o.spent, c.spent] : [c.spent, o.spent];
        o.spent = long.map((p, i) => p + (short[i] ?? 0));
      } else {
        const a = total(o.spent), b = total(c.spent), last = o.spent.length - 1;
        // Only when both have spent exactly the same.
        if (differ.length > 1 || c.spent.length !== o.spent.length || o.spent[last] !== a || c.spent[last] !== b) continue;
        const key = differ[0]!, theirs = c.pools.get(key)!;
        o.pools = new Map(o.pools).set(key, o.pools.get(key)!.map((p, i) => (p * a + theirs[i]! * b) / (a + b)));
        o.spent = o.spent.map((p, i) => p + c.spent[i]!);
      }
      done = true;
      break;
    }
    if (!done) out.push(c);
  }
  return out;
}

export function planOdds(goals: PlanGoal[], counters: Record<string, State>): PlanResult {
  const pools = new Map(goals.map((g) => [g.pool, states(g.rule, counters[g.pool] ?? { pity: 0, guaranteed: false })]));
  let cases: Case[] = [{ spent: Float64Array.of(1), pools, clean: true }], budget = 0;
  const chances = goals.map((g) => {
    if (g.copies <= 0) return 1;
    budget = Math.max(budget, Math.floor(g.budget)); // What's been earned can't become less.
    let chance = 0;
    cases = merge(cases.flatMap((c) => {
      const { won, lost } = pull(c, g, budget);
      if (won) chance += total(won.spent);
      return [won, lost].filter((x) => x !== null);
    }));
    return certain(chance);
  });
  return { goals: chances, all: certain(cases.filter((c) => c.clean).reduce((sum, c) => sum + total(c.spent), 0)) };
}

export interface Income { jade: number; passes: number; daily: number; weekly: number }
/** Pulls there will be by a moment, with what's expected on top. */
export function pullsBy(income: Income, extra: number, until: number, rates: Rates, now = Date.now()): number {
  const days = Math.max(0, Math.floor((until - now) / 86_400_000));
  const jade = income.jade + income.daily * days + income.weekly * Math.floor(days / 7) + extra;
  return Math.floor(jade / rates.jadePerPull.value) + income.passes;
}

/** Something to save for: a listed banner, or one the player expects. */
export interface Planned {
  id: string; kind: "character" | "cone"; type: string; from: string | null; to: string; open: boolean; mine: boolean; order: number;
}
export const MOST = 8;
const WEEKS = 6;
export const dayEnd = (date: string): string => { const d = new Date(`${date}T23:59:00`); return Number.isNaN(d.getTime()) ? "" : d.toISOString(); };
export const dayOf = (at: number): string => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/** The player's goals, first deadline first. Those with the same deadline are in the order the player gave them. */
export function planned(view: Pick<PullView, "banners">, facts: Readonly<Record<string, unknown>>, now = Date.now()): Planned[] {
  const text = (key: string): string | null => (typeof facts[key] === "string" ? facts[key] : null);
  const out: Planned[] = [];
  for (const b of view.banners) {
    const order = facts[`plan/goal/${b.id}`];
    if (typeof order !== "number") continue;
    const to = b.to ? new Date(b.to).toISOString() : (dayEnd(text(`plan/by/${b.id}`) ?? "") || dayEnd(dayOf(now + WEEKS * 7 * 86_400_000)));
    out.push({ id: b.id, kind: b.kind, type: b.type, from: b.from, to, open: b.to === null, mine: false, order });
  }
  for (const [key, value] of Object.entries(facts)) {
    if (!key.startsWith("plan/mine/") || typeof value !== "string") continue;
    const id = key.slice("plan/mine/".length), kind = value === "cone" ? "cone" : "character", order = facts[`plan/goal/${id}`];
    const to = dayEnd(text(`plan/by/${id}`) ?? "");
    if (to) out.push({ id, kind, type: kind, from: null, to, open: true, mine: true, order: typeof order === "number" ? order : 0 });
  }
  return out.filter((g) => Date.parse(g.to) > now).sort((a, b) => Date.parse(a.to) - Date.parse(b.to) || a.order - b.order).slice(0, MOST);
}
