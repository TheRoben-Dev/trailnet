import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Rates } from "./types";
import {
  copiesNeeded, cumulative, hazard, inOrder, meanPulls, nextFiveStar, pullsFor, pullsFrom, pullsNeeded, rule, shortfall, within, worstCase,
  type Goal, type Rule, type State,
} from "./warp";

// The real config, so these tests also guard the numbers in rates.yaml.
const root = resolve(import.meta.dirname, "../../..");
const python = process.env.TRAILNET_PYTHON ?? resolve(root, ".venv/bin/python");
const rates = JSON.parse(execFileSync(python, ["-c", "import json,yaml,sys;print(json.dumps(yaml.safe_load(open(sys.argv[1])),default=str))",
  resolve(root, "games/hsr/content/rates.yaml")], { encoding: "utf8" })) as Rates;
const character = rule(rates.types.character!), cone = rule(rates.types.cone!);
const fresh: State = { pity: 0, guaranteed: false };

/** Small fast generator with a fixed seed, so a failure can be repeated. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function simulate(goals: Goal[], checks: number[], runs: number, seed: number): number[] {
  const roll = random(seed);
  const tables = goals.map((g) => Float64Array.from({ length: g.rule.hardPity + 1 }, (_, n) => hazard(g.rule, n)));
  const hits = checks.map(() => 0);
  for (let run = 0; run < runs; run++) {
    let pulls = 0;
    goals.forEach((g, i) => {
      let { pity, guaranteed } = g.state, copies = 0;
      while (copies < g.copies) {
        pulls++;
        pity++;
        if (roll() >= tables[i]![pity]!) continue;
        pity = 0;
        if (guaranteed || roll() < g.rule.featured) { copies++; guaranteed = false; } else guaranteed = true;
      }
    });
    checks.forEach((n, i) => { if (pulls <= n) hits[i]!++; });
  }
  return hits.map((h) => h / runs);
}

/** The same chance by stepping through every pity, guarantee and copy state, one pull at a time. */
function stepwise(r: Rule, state: State, copies: number, pulls: number): number {
  const size = r.hardPity * 2 * copies;
  const at = (pity: number, g: number, c: number): number => (c * 2 + g) * r.hardPity + pity;
  let now = new Float64Array(size), done = 0;
  now[at(state.pity, Number(state.guaranteed), 0)] = 1;
  for (let i = 0; i < pulls; i++) {
    const next = new Float64Array(size);
    for (let c = 0; c < copies; c++) for (const g of [0, 1]) for (let p = 0; p < r.hardPity; p++) {
      const mass = now[at(p, g, c)]!;
      if (mass === 0) continue;
      const h = hazard(r, p + 1), win = g === 1 ? 1 : r.featured;
      if (h < 1) next[at(p + 1, g, c)]! += mass * (1 - h);
      if (c + 1 === copies) done += mass * h * win;
      else next[at(0, 0, c + 1)]! += mass * h * win;
      if (win < 1) next[at(0, 1, c)]! += mass * h * (1 - win);
    }
    now = next;
  }
  return done;
}

describe("guarantees", () => {
  it("a featured character is certain by pull 180 and a light cone by 160, from nothing", () => {
    const c = cumulative(pullsFor(character, fresh, 1)), l = cumulative(pullsFor(cone, fresh, 1));
    expect([c.length - 1, worstCase(character, fresh, 1)]).toEqual([180, 180]);
    expect([l.length - 1, worstCase(cone, fresh, 1)]).toEqual([160, 160]);
    expect(within(c, 180)).toBe(1);
    expect(within(c, 179)).toBeLessThan(1);
    expect(within(l, 160)).toBe(1);
    expect(within(l, 159)).toBeLessThan(1);
  });
  it("at 89 pity the next pull is certain with the guarantee, and the featured rate without", () => {
    expect(within(cumulative(pullsFor(character, { pity: 89, guaranteed: true }, 1)), 1)).toBe(1);
    expect(within(cumulative(pullsFor(character, { pity: 89, guaranteed: false }, 1)), 1)).toBeCloseTo(0.5, 12);
    expect(within(cumulative(pullsFor(cone, { pity: 79, guaranteed: false }, 1)), 1)).toBeCloseTo(0.75, 12);
  });
  it("worst cases for more copies count every lost roll", () => {
    expect(worstCase(character, fresh, 7)).toBe(7 * 180);
    expect(worstCase(character, { pity: 30, guaranteed: true }, 2)).toBe(60 + 180);
    expect(worstCase(character, fresh, 0)).toBe(0);
  });
});

describe("model", () => {
  it("matches the official consolidated rates within 1%", () => {
    for (const [r, type] of [[character, "character"], [cone, "cone"]] as const) {
      const official = rates.types[type]!.consolidated.value;
      expect(Math.abs(1 / meanPulls(r) - official) / official).toBeLessThan(0.01);
    }
  });
  it("gives chances that never drop and stay between 0 and 1", () => {
    for (const r of [character, cone]) for (const pity of [0, 40, 74, r.hardPity - 1]) for (const guaranteed of [true, false]) for (const copies of [1, 3]) {
      const d = pullsFor(r, { pity, guaranteed }, copies);
      expect(d.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
      const curve = cumulative(d);
      curve.forEach((p, i) => {
        expect(p).toBeGreaterThanOrEqual(i ? curve[i - 1]! : 0);
        expect(p).toBeLessThanOrEqual(1);
      });
    }
  });
  it("equals stepping through every state", () => {
    const states: [Rule, State, number, number][] = [
      [character, fresh, 1, 80], [character, { pity: 62, guaranteed: false }, 2, 170], [cone, { pity: 10, guaranteed: true }, 3, 200],
      [character, { pity: 5, guaranteed: true }, 7, 600],
    ];
    for (const [r, s, copies, pulls] of states) expect(within(cumulative(pullsFor(r, s, copies)), pulls)).toBeCloseTo(stepwise(r, s, copies, pulls), 10);
  });
  it("treats pity beyond the hard limit as the last pull before it", () => {
    expect(nextFiveStar(character, 500)[1]).toBe(1);
  });
});

describe("simulation", () => {
  const RUNS = 1_000_000;
  const cases: [string, Goal[], number[]][] = [
    ["one character from nothing", [{ rule: character, state: fresh, copies: 1 }], [40, 80, 120, 160]],
    ["character then cone, with pity", [{ rule: character, state: { pity: 45, guaranteed: true }, copies: 1 }, { rule: cone, state: { pity: 20, guaranteed: false }, copies: 1 }], [60, 100, 150]],
    ["cone S2 then two characters", [{ rule: cone, state: fresh, copies: 2 }, { rule: character, state: { pity: 70, guaranteed: false }, copies: 2 }], [150, 250, 350]],
  ];
  it.each(cases)("%s matches a million simulated runs", (_, goals, checks) => {
    const { all } = inOrder(goals);
    simulate(goals, checks, RUNS, 20261222).forEach((seen, i) => {
      const exact = within(all, checks[i]!);
      const error = Math.sqrt((exact * (1 - exact)) / RUNS);
      expect(Math.abs(seen - exact)).toBeLessThan(4 * error);
    });
  }, 60_000);
});

describe("combined goals and funds", () => {
  const a: Goal = { rule: character, state: { pity: 20, guaranteed: false }, copies: 1 }, b: Goal = { rule: cone, state: fresh, copies: 1 };
  it("the chance of both doesn't depend on the order, but the chance of each does", () => {
    const ab = inOrder([a, b]), ba = inOrder([b, a]);
    ab.all.forEach((p, i) => expect(p).toBeCloseTo(ba.all[i]!, 12));
    expect(within(ab.steps[0]!, 80)).toBeGreaterThan(within(ba.steps[1]!, 80));
    expect(ab.all.length - 1).toBe(160 + 160);
  });
  it("finds the pulls for a chance", () => {
    const { all } = inOrder([a]);
    for (const p of [0.5, 0.75, 0.9]) {
      const n = pullsNeeded(all, p);
      expect(within(all, n)).toBeGreaterThanOrEqual(p);
      expect(within(all, n - 1)).toBeLessThan(p);
    }
    expect(pullsNeeded(all, 1)).toBe(all.length - 1);
  });
  it("counts whole pulls and the Jade that's missing", () => {
    const funds = { jade: 1700, passes: 5, income: 0 };
    expect(pullsFrom(funds, rates)).toBe(15);
    expect(shortfall(20, funds, rates)).toEqual({ pulls: 5, jade: 700 });
    expect(shortfall(10, funds, rates)).toEqual({ pulls: 0, jade: 0 });
  });
  it("counts owned copies", () => {
    expect(copiesNeeded(-1, 0)).toBe(1);
    expect(copiesNeeded(-1, 6)).toBe(7);
    expect(copiesNeeded(2, 2)).toBe(0);
    expect(within(inOrder([{ ...a, copies: 0 }]).all, 0)).toBe(1);
  });
  it("has no numbers of its own", () => {
    expect(rule(rates.types.character!, true).featured).toBe(rates.types.character!.featuredAlternative!.value);
    expect(rule(rates.types.cone!, true).featured).toBe(0.75);
  });
});
