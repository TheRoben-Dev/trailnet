import { reaches } from "./speed";
import { baseStats, speedOf } from "./stats";
import {
  FIXED, isHidden, SLOTS, type Build, type Gear, type Relic, type SafeCharacter, type SetChoice, type Shown, type Slot, type Variant, type View,
} from "./types";

/**
 * Build scores, as described in docs/SCORING.md. Every number the page shows can be recomputed from the parts
 * returned here. Weights come from the synced source. The points below are TrailNet's own choices.
 */
export const POINTS = { relics: 75, relicSet: 10, planarSet: 5, level: 5, cone: 5 };
/** Only with a speed target. These points come off the relics' share. */
export const SPEED = 10;
export const MAIN = 40;
export const SUBS = 60;
/** A finished main stat plus substats at half of perfect. Past this, better relics are rare. */
export const TARGET = 70;
/** A 5★ relic starts with 4 substats and gains 5 upgrades by +15. */
const START = 4, UPGRADES = 5;
const REFERENCE = "5";
export const MAX_LEVEL = 80;

/** The percent stat that a flat substat adds to. */
const FLAT: Record<string, [percent: string, base: string]> = {
  HPDelta: ["HPAddedRatio", "hp"], AttackDelta: ["AttackAddedRatio", "atk"], DefenceDelta: ["DefenceAddedRatio", "def"],
};

export interface SubScore { property: string; value: number; rolls: number; weight: number; points: number; as?: { property: string; value: number } }
export interface SlotScore {
  slot: Slot; relic: Relic | null; score: number;
  main: { points: number; right: boolean; wanted: string[] }; subs: SubScore[]; useful: number; ideal: number;
}
export type FixKind = "missing" | "main" | "upgrade" | "relicSet" | "planarSet" | "subs" | "level" | "cone" | "speed";
export interface Fix { kind: FixKind; slot?: Slot; gain: number }
export interface Check {
  total: number; slots: SlotScore[]; relicSet: boolean; planarSet: boolean; variant: Variant | null;
  level: number; cone: number; conePath: boolean; fixes: Fix[];
  /** What a relic slot at 100 adds to the total, divided by 100. */
  per: number;
  speed: { now: number; want: number; points: number } | null;
}

/** The biggest value one roll of a substat can have on a 5★ relic. */
export function maxRoll(gear: Gear, property: string): number {
  const affix = Object.values(gear.sub[REFERENCE] ?? {}).find(([p]) => p === property);
  return affix ? affix[1] + 2 * affix[2] : 0;
}

function substats(gear: Gear): string[] { return Object.values(gear.sub[REFERENCE] ?? {}).map(([p]) => p); }

/** Flat HP, ATK and DEF count as the percentage of the wearer's base stat they add. */
export function scoreSub(gear: Gear, weights: Record<string, number>, base: Record<string, number>, property: string, value: number): SubScore {
  const flat = FLAT[property];
  const as = flat ? { property: flat[0], value: base[flat[1]] ? value / base[flat[1]]! : 0 } : undefined;
  const weight = weights[as?.property ?? property] ?? 0;
  const roll = maxRoll(gear, as?.property ?? property);
  const rolls = roll > 0 ? (as?.value ?? value) / roll : 0;
  return { property, value, rolls, weight, points: rolls * weight, ...(as ? { as } : {}) };
}

/** Best possible: the four most useful substats, with every upgrade in the best one. */
export function idealSubs(gear: Gear, weights: Record<string, number>, main: string): number {
  const best = substats(gear).filter((p) => p !== main && !(p in FLAT)).map((p) => weights[p] ?? 0).sort((a, b) => b - a).slice(0, START);
  return best.reduce((a, b) => a + b, 0) + UPGRADES * (best[0] ?? 0);
}

export function scoreSlot(gear: Gear, build: Build, base: Record<string, number>, slot: Slot, relic: Relic | null): SlotScore {
  const wanted = FIXED.has(slot) ? [] : build.mains[slot] ?? [];
  if (!relic) return { slot, relic, score: 0, main: { points: 0, right: false, wanted }, subs: [], useful: 0, ideal: 0 };
  const right = wanted.length === 0 || wanted.includes(relic.main.property);
  const points = right ? MAIN * (relic.level / 15) * (relic.rarity >= 5 ? 1 : relic.rarity / 5) : 0;
  const subs = relic.subs.map((s) => scoreSub(gear, build.weights, base, s.property, s.value));
  const useful = subs.reduce((sum, s) => sum + s.points, 0);
  const ideal = idealSubs(gear, build.weights, relic.main.property);
  const score = points + (ideal > 0 ? SUBS * Math.min(1, useful / ideal) : 0);
  return { slot, relic, score, main: { points, right, wanted }, subs, useful, ideal };
}

/** Whether worn sets satisfy one accepted choice: one 4-piece, two 2-pieces, or any pair with the right bonus. */
export function wears(choice: SetChoice, count: ReadonlyMap<string, number>, pieces: number): boolean {
  const named = choice.sets.filter((s): s is string => !isHidden(s));
  if (named.length !== choice.sets.length) return false;
  if (choice.pairs) {
    const pairs = choice.pairs.filter((s) => (count.get(s) ?? 0) >= 2 && !named.includes(s));
    return named.every((s) => (count.get(s) ?? 0) >= 2) && pairs.length + named.length >= 2;
  }
  if (named.length === 0) return false;
  return named.length === 1 ? (count.get(named[0]!) ?? 0) >= pieces : named.every((s) => (count.get(s) ?? 0) >= 2);
}

/** Half for getting closer, half for arriving, because being just short of a breakpoint gives no extra turn. */
export function scoreSpeed(base: number, now: number, want: number): number {
  if (reaches(now, want)) return SPEED;
  return (SPEED / 2) * Math.min(1, Math.max(0, (now - base) / (want - base)));
}

/** The check for a character as they are, or as they were in an earlier import. Null if there's nothing to compare with. */
export function rate(view: Scales, c: SafeCharacter, shown: Shown | null = c.shown): Check | null {
  const build = pickBuild({ ...c, shown });
  return build && shown ? check(view, c, build, shown) : null;
}

type Scales = Pick<View, "gear" | "cones" | "sets">;
export function check({ gear, cones, sets }: Scales, character: SafeCharacter, build: Build, shown: Shown): Check {
  const cone = shown.cone ? cones.get(shown.cone.id) : undefined;
  const base = baseStats(character, shown, cone);
  const slots = SLOTS.map((slot) => scoreSlot(gear, build, base, slot, shown.relics.find((r) => r.slot === slot) ?? null));
  const count = new Map<string, number>();
  for (const r of shown.relics) count.set(r.set, (count.get(r.set) ?? 0) + 1);
  const fits = (v: Variant): [boolean, boolean] =>
    [v.sets.some((c) => wears(c, count, 4)), v.planars.some((c) => wears(c, count, 2))];
  // Several builds can be valid. The one the character is closest to is used.
  const ranked = build.variants.map((v) => ({ v, fit: fits(v) }))
    .sort((a, b) => Number(b.fit[0]) * 2 + Number(b.fit[1]) - Number(a.fit[0]) * 2 - Number(a.fit[1]));
  const variant = ranked[0]?.v ?? null;
  const [relicSet, planarSet] = ranked[0]?.fit ?? [false, false];
  // Without a set recommendation there's nothing to hold against the build, so those points move to the relics.
  const want = character.speedGoal ?? variant?.speed ?? 0;
  const pace = want > 0 ? speedOf(character, shown, cone, sets) : null;
  const speed = pace && { now: pace.now, want, points: scoreSpeed(pace.base, pace.now, want) };
  const relicPoints = POINTS.relics + (variant ? 0 : POINTS.relicSet + POINTS.planarSet) - (speed ? SPEED : 0);
  const per = relicPoints / SLOTS.length / 100;
  const conePath = cone !== undefined && cone.path === character.path;
  const level = POINTS.level * Math.min(1, shown.level / MAX_LEVEL);
  const coneScore = conePath && shown.cone ? POINTS.cone * Math.min(1, shown.cone.level / MAX_LEVEL) : 0;

  const fixes: Fix[] = [];
  for (const s of slots) {
    if (!s.relic) { fixes.push({ kind: "missing", slot: s.slot, gain: TARGET * per }); continue; }
    if (!s.main.right) fixes.push({ kind: "main", slot: s.slot, gain: MAIN * per });
    else if (s.main.points < MAIN) fixes.push({ kind: "upgrade", slot: s.slot, gain: (MAIN - s.main.points) * per });
    const subs = s.score - s.main.points;
    if (subs < SUBS / 2 && s.relic.level >= s.relic.max) fixes.push({ kind: "subs", slot: s.slot, gain: (SUBS / 2 - subs) * per });
  }
  if (variant && !relicSet && variant.sets.length > 0) fixes.push({ kind: "relicSet", gain: POINTS.relicSet });
  if (variant && !planarSet && variant.planars.length > 0) fixes.push({ kind: "planarSet", gain: POINTS.planarSet });
  if (level < POINTS.level) fixes.push({ kind: "level", gain: POINTS.level - level });
  if (coneScore < POINTS.cone) fixes.push({ kind: "cone", gain: POINTS.cone - coneScore });
  if (speed && speed.points < SPEED) fixes.push({ kind: "speed", gain: SPEED - speed.points });
  fixes.sort((a, b) => b.gain - a.gain);

  const total = slots.reduce((sum, s) => sum + s.score * per, 0) + level + coneScore + (speed?.points ?? 0)
    + (relicSet ? POINTS.relicSet : 0) + (planarSet ? POINTS.planarSet : 0);
  return { total, slots, relicSet, planarSet, variant, level, cone: coneScore, conePath, fixes, per, speed };
}

export function pickBuild(c: SafeCharacter): Build | null {
  return c.shown?.enhanced ? c.enhanced ?? c.build : c.build;
}
