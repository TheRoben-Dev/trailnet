import { describe, expect, it } from "vitest";
import { published } from "../../../web/tests/data";
import { MOST, planned, planOdds, pullsBy, type PlanGoal } from "../../shared/web/planner";
import type { Banner, Files } from "./types";
import { cumulative, hazard, pullsFor, rule, within, worstCase, type State } from "../../shared/web/warp";

const { rates } = published("games/hsr") as unknown as Files;
const character = rule(rates.types.character!), cone = rule(rates.types.cone!);
const goal = (pool: string, copies: number, budget: number): PlanGoal => ({ pool, rule: pool === "cone" ? cone : character, copies, budget });
const fresh: State = { pity: 0, guaranteed: false };

/** Plays the plan pull by pull, with a fixed seed. */
function simulate(goals: PlanGoal[], counters: Record<string, State>, runs: number): number[] {
  let a = 11;
  const roll = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const hits = [...goals.map(() => 0), 0];
  for (let run = 0; run < runs; run++) {
    const pools = Object.fromEntries(Object.entries(counters).map(([k, s]) => [k, { ...s }]));
    let spent = 0, all = true;
    goals.forEach((g, i) => {
      const s = pools[g.pool]!;
      let copies = 0;
      while (copies < g.copies && spent < g.budget) {
        spent++;
        s.pity++;
        if (roll() >= hazard(g.rule, s.pity)) continue;
        s.pity = 0;
        if (s.guaranteed || roll() < g.rule.featured) { copies++; s.guaranteed = false; } else s.guaranteed = true;
      }
      if (copies >= g.copies) hits[i]!++; else all = false;
    });
    if (all) hits[goals.length]!++;
  }
  return hits.map((h) => h / runs);
}

describe("plan", () => {
  it("equals the calculator for one banner", () => {
    for (const [pool, state, copies, budget] of [["character", fresh, 1, 80], ["character", { pity: 62, guaranteed: true }, 2, 170], ["cone", { pity: 10, guaranteed: false }, 3, 200]] as const) {
      const g = goal(pool, copies, budget), { goals, all } = planOdds([g], { [pool]: state });
      expect(goals[0]).toBeCloseTo(within(cumulative(pullsFor(g.rule, state, copies)), budget), 10);
      expect(all).toBeCloseTo(goals[0]!, 12);
    }
  });
  it("gives everything together the calculator's chance when all goals share one deadline", () => {
    const list = [goal("character", 1, 150), goal("cone", 1, 150)];
    const together = cumulative(pullsFor(character, fresh, 1)).length + cumulative(pullsFor(cone, fresh, 1)).length;
    expect(together).toBe(342);
    const [a, b] = [pullsFor(character, fresh, 1), pullsFor(cone, fresh, 1)];
    let sum = 0;
    for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length && i + j <= 150; j++) sum += a[i]! * b[j]!;
    expect(planOdds(list, {}).all).toBeCloseTo(sum, 10);
  });
  it("matches playing it out, with counters carried between banners", () => {
    const plans: [PlanGoal[], Record<string, State>][] = [
      [[goal("character", 1, 60), goal("character", 1, 130), goal("character", 1, 200)], { character: { pity: 20, guaranteed: false } }],
      [[goal("character", 1, 70), goal("cone", 1, 110), goal("character", 2, 260), goal("cone", 1, 300)], { character: fresh, cone: { pity: 40, guaranteed: true } }],
    ];
    for (const [goals, counters] of plans) {
      const exact = planOdds(goals, counters), played = simulate(goals, counters, 60_000);
      [...exact.goals, exact.all].forEach((p, i) => { expect(Math.abs(p - played[i]!)).toBeLessThan(0.009); });
    }
  });
  it("is certain with enough for the worst luck, and impossible with nothing", () => {
    const most = worstCase(character, fresh, 1);
    expect(planOdds([goal("character", 1, most), goal("character", 1, most * 2)], {})).toEqual({ goals: [1, 1], all: 1 });
    expect(planOdds([goal("character", 1, 0), goal("character", 0, 0)], {})).toEqual({ goals: [0, 1], all: 0 });
  });
  it("stays quick for the largest plan", () => {
    const pools = ["character", "cone", "collabCharacter"];
    const start = performance.now();
    planOdds(Array.from({ length: MOST }, (_, i) => goal(pools[i % 3]!, 7, (i + 1) * 400)), {});
    expect(performance.now() - start).toBeLessThan(4000);
  });
});

describe("goals and income", () => {
  const now = Date.parse("2026-12-23T12:00:00Z"), at = (days: number): number => now + days * 86_400_000;
  it("counts whole days and weeks", () => {
    const income = { jade: 100, passes: 3, daily: 60, weekly: 225 };
    expect(pullsBy(income, 0, now, rates, now)).toBe(3);
    expect(pullsBy(income, 40, at(15.5), rates, now)).toBe(3 + Math.floor((100 + 40 + 900 + 450) / 160));
    expect(pullsBy(income, 0, at(-4), rates, now)).toBe(3);
  });
  it("sorts by deadline, then by the player's order, and drops what's over", () => {
    const banner = (id: string, to: string | null): Banner => ({ id, type: "character", kind: "character", name: id, featured: null, from: "2026-12-23T03:00:00Z", to, source: { label: "x" }, local: false });
    const banners = [banner("late", "2027-01-31T19:59:00Z"), banner("over", "2026-12-20T00:00:00Z"), banner("b", "2027-01-13T10:59:00Z"), banner("a", "2027-01-13T10:59:00Z"), banner("open", null), banner("unpicked", null)];
    const facts = { "plan/goal/late": 1, "plan/goal/over": 1, "plan/goal/b": 3, "plan/goal/a": 2, "plan/goal/open": 4, "plan/by/open": "2027-01-20", "plan/mine/mine-1": "cone", "plan/by/mine-1": "2027-03-01", "plan/mine/mine-2": "cone" };
    expect(planned({ banners }, facts, now).map((g) => g.id)).toEqual(["a", "b", "open", "late", "mine-1"]);
  });
});
