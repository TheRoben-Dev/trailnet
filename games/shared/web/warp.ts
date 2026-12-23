import type { Rates, WarpType } from "./types";

/**
 * The pull calculator. Pure and exact: no UI, no network and no randomness.
 *
 * It works with the distribution of "how many pulls until X". The next 5★ from a given pity has one, a missed
 * featured roll adds another 5★ from zero pity, and further copies add more of the same. Since every 5★ resets
 * the state, those waits are independent, so their distributions convolve. That gives the same numbers as
 * stepping through every pity, guarantee and copy state, which the tests check.
 */
export interface Rule { base: number; softStart: number; softStep: number; hardPity: number; featured: number }
export interface State { pity: number; guaranteed: boolean }
/** Index k holds the chance that the thing happens on exactly pull k. */
export type Distribution = Float64Array;

export function rule(type: WarpType, alternative = false): Rule {
  return {
    base: type.base.value, softStart: type.softPity.start, softStep: type.softPity.step, hardPity: type.hardPity.value,
    featured: alternative && type.featuredAlternative ? type.featuredAlternative.value : type.featured.value,
  };
}

/** Chance that pull number `n` since the last 5★ is a 5★. */
export function hazard(r: Rule, n: number): number {
  if (n >= r.hardPity) return 1;
  return Math.min(1, n < r.softStart ? r.base : r.base + r.softStep * (n - r.softStart + 1));
}

/** Pulls until the next 5★ of any kind, from a pity count. */
export function nextFiveStar(r: Rule, pity: number): Distribution {
  const from = Math.min(Math.max(0, Math.floor(pity)), r.hardPity - 1);
  const out = new Float64Array(r.hardPity - from + 1);
  let left = 1;
  for (let k = 1; k < out.length; k++) {
    const p = hazard(r, from + k);
    out[k] = left * p;
    left *= 1 - p;
  }
  return out;
}

export function convolve(a: Distribution, b: Distribution): Distribution {
  const out = new Float64Array(a.length + b.length - 1);
  for (let i = 0; i < a.length; i++) {
    const p = a[i]!;
    if (p > 0) for (let j = 0; j < b.length; j++) out[i + j]! += p * b[j]!;
  }
  return out;
}

function mix(a: Distribution, share: number, b: Distribution): Distribution {
  const out = new Float64Array(Math.max(a.length, b.length));
  for (let i = 0; i < out.length; i++) out[i] = share * (a[i] ?? 0) + (1 - share) * (b[i] ?? 0);
  return out;
}

const NOTHING: Distribution = Float64Array.of(1);

/** Pulls until `copies` featured items, stopping at the last one. */
export function pullsFor(r: Rule, state: State, copies: number): Distribution {
  if (copies <= 0) return NOTHING;
  const fresh = nextFiveStar(r, 0);
  const first = nextFiveStar(r, state.pity);
  let total = state.guaranteed ? first : mix(first, r.featured, convolve(first, fresh));
  const again = mix(fresh, r.featured, convolve(fresh, fresh));
  for (let i = 1; i < copies; i++) total = convolve(total, again);
  return total;
}

/** Chance that it has happened within k pulls, for every k. */
export function cumulative(d: Distribution): Float64Array {
  const out = new Float64Array(d.length);
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    sum += d[i]!;
    out[i] = Math.min(1, sum);
  }
  out[out.length - 1] = 1; // The worst case is certain. This removes the last rounding error.
  return out;
}

export function within(curve: Float64Array, pulls: number): number {
  return curve[Math.min(Math.max(0, Math.floor(pulls)), curve.length - 1)]!;
}

/** The fewest pulls that reach a chance. */
export function pullsNeeded(curve: Float64Array, chance: number): number {
  const at = curve.findIndex((p) => p >= chance);
  return at === -1 ? curve.length - 1 : at;
}

export function worstCase(r: Rule, state: State, copies: number): number {
  return copies <= 0 ? 0 : pullsFor(r, state, copies).length - 1;
}

export interface Goal { rule: Rule; state: State; copies: number }
export interface Outcome {
  /** Chance of each goal by a pull count when they're done in this order, then of all of them together. */
  steps: Float64Array[]; all: Float64Array;
}

/** Works through goals in order. Pulls move on to the next goal as soon as one is finished. */
export function inOrder(goals: Goal[]): Outcome {
  let sofar: Distribution = NOTHING;
  const steps = goals.map((g) => {
    sofar = convolve(sofar, pullsFor(g.rule, g.state, g.copies));
    return cumulative(sofar);
  });
  return { steps, all: steps.at(-1) ?? cumulative(NOTHING) };
}

export interface Funds { jade: number; passes: number; income: number }
export function pullsFrom(funds: Funds, rates: Rates): number {
  const jade = Math.max(0, funds.jade) + Math.max(0, funds.income);
  return Math.floor(jade / rates.jadePerPull.value) + Math.max(0, Math.floor(funds.passes));
}

/** Copies still needed to get from what's owned (-1 for none, else Eidolon or superimposition minus one) to a target. */
export function copiesNeeded(owned: number, target: number): number { return Math.max(0, target - owned); }

/** Jade still missing for a number of pulls. */
export function shortfall(pulls: number, funds: Funds, rates: Rates): { pulls: number; jade: number } {
  const missing = Math.max(0, pulls - pullsFrom(funds, rates));
  const loose = (Math.max(0, funds.jade) + Math.max(0, funds.income)) % rates.jadePerPull.value;
  return { pulls: missing, jade: missing === 0 ? 0 : missing * rates.jadePerPull.value - loose };
}

/** Mean pulls per 5★, for checking the soft pity model against the official consolidated rate. */
export function meanPulls(r: Rule): number { return nextFiveStar(r, 0).reduce((sum, p, k) => sum + p * k, 0); }
