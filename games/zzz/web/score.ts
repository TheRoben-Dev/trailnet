import { FIXED, isHidden, SLOTS, type Build, type Disc, type SafeCharacter, type Shown, type Slot, type View } from "./types";

/**
 * Build scores, as described in docs/SCORING.md. What a good build has comes from the game's own recommendations.
 * The points below are TrailNet's own choices, the same as for Star Rail.
 */
export const POINTS = { discs: 75, four: 10, two: 5, level: 5, cone: 5 };
export const MAIN = 40;
export const SUBS = 60;
/** A finished main stat plus substats at half of perfect. Past this, better discs are rare. */
export const TARGET = 70;
/** An S-Rank disc starts with up to 4 substats and gains 5 upgrades by +15. */
const START = 4, UPGRADES = 5;
export const MAX_LEVEL = 60, MAX_DISC = 15, BEST = 5;

export interface SlotScore {
  slot: Slot; disc: Disc | null; score: number;
  main: { points: number; right: boolean; wanted: string[] }; subs: { property: string; value: number; rolls: number; wanted: boolean }[]; useful: number; ideal: number;
}
export type FixKind = "missing" | "main" | "upgrade" | "sets" | "subs" | "level" | "cone";
export interface Fix { kind: FixKind; slot?: Slot; gain: number }
export type Pair = Build["sets"][number];
export interface Check {
  total: number; slots: SlotScore[]; /** The recommended pair the agent is closest to, and which parts of it they wear. */ pair: Pair | null; four: boolean; two: boolean;
  level: number; cone: number; fits: boolean; fixes: Fix[]; /** What a slot at 100 adds to the total, divided by 100. */ per: number;
}

/** The most useful rolls a disc could have: one in each wanted substat, and every upgrade in one of them. */
export function idealSubs(wanted: string[], main: string): number {
  const possible = Math.min(START, wanted.filter((p) => p !== main).length);
  return possible === 0 ? 0 : possible + UPGRADES;
}

export function scoreSlot(build: Build, slot: Slot, disc: Disc | null): SlotScore {
  const wanted = FIXED.has(slot) ? [] : build.mains[slot] ?? [];
  if (!disc) return { slot, disc, score: 0, main: { points: 0, right: false, wanted }, subs: [], useful: 0, ideal: 0 };
  const right = wanted.length === 0 || wanted.includes(disc.main.property);
  const points = right ? MAIN * Math.min(1, disc.level / MAX_DISC) * (disc.rarity / BEST) : 0;
  const subs = disc.subs.map((s) => ({ ...s, wanted: build.subs.includes(s.property) }));
  const useful = subs.reduce((sum, s) => sum + (s.wanted ? s.rolls : 0), 0);
  const ideal = idealSubs(build.subs, disc.main.property);
  return { slot, disc, score: points + (ideal > 0 ? SUBS * Math.min(1, useful / ideal) : 0), main: { points, right, wanted }, subs, useful, ideal };
}

/** The check for an agent as they are, or as they were in an earlier import. Null if there's nothing to compare with. */
export function rate(view: Pick<View, "cones">, c: SafeCharacter, shown: Shown | null = c.shown): Check | null {
  return c.build && shown ? check(view, c, c.build, shown) : null;
}

export function check({ cones }: Pick<View, "cones">, character: SafeCharacter, build: Build, shown: Shown): Check {
  const slots = SLOTS.map((slot) => scoreSlot(build, slot, shown.discs.find((d) => d.slot === slot) ?? null));
  const count = new Map<string, number>();
  for (const d of shown.discs) count.set(d.set, (count.get(d.set) ?? 0) + 1);
  const has = (set: Pair["four"], n: number): boolean => !isHidden(set) && (count.get(set) ?? 0) >= n;
  const near = (set: Pair["four"], n: number): number => (isHidden(set) ? 0 : Math.min(n, count.get(set) ?? 0));
  // Several pairs can be right. The one the agent is closest to is used, and the game's first choice if they tie.
  const best = build.sets.map((pair) => ({ pair, four: has(pair.four, 4), two: has(pair.two, 2), worn: near(pair.four, 4) + near(pair.two, 2) }))
    .sort((a, b) => Number(b.four) * 2 + Number(b.two) - Number(a.four) * 2 - Number(a.two) || b.worn - a.worn)[0];
  const four = best?.four ?? false, two = best?.two ?? false;
  // Without a recommended set there's nothing to hold against the build, so those points move to the discs.
  const per = (POINTS.discs + (best ? 0 : POINTS.four + POINTS.two)) / SLOTS.length / 100;
  const engine = shown.cone ? cones.get(shown.cone.id) : undefined;
  const fits = engine !== undefined && engine.path === character.path;
  const level = POINTS.level * Math.min(1, shown.level / MAX_LEVEL);
  const cone = fits && shown.cone ? POINTS.cone * Math.min(1, shown.cone.level / MAX_LEVEL) : 0;

  const fixes: Fix[] = [];
  for (const s of slots) {
    if (!s.disc) { fixes.push({ kind: "missing", slot: s.slot, gain: TARGET * per }); continue; }
    if (!s.main.right) fixes.push({ kind: "main", slot: s.slot, gain: MAIN * per });
    else if (s.main.points < MAIN) fixes.push({ kind: "upgrade", slot: s.slot, gain: (MAIN - s.main.points) * per });
    const subs = s.score - s.main.points;
    if (subs < SUBS / 2 && s.disc.level >= MAX_DISC && s.ideal > 0) fixes.push({ kind: "subs", slot: s.slot, gain: (SUBS / 2 - subs) * per });
  }
  if (best && !(four && two)) fixes.push({ kind: "sets", gain: (four ? 0 : POINTS.four) + (two ? 0 : POINTS.two) });
  if (level < POINTS.level) fixes.push({ kind: "level", gain: POINTS.level - level });
  if (cone < POINTS.cone) fixes.push({ kind: "cone", gain: POINTS.cone - cone });
  fixes.sort((a, b) => b.gain - a.gain);
  const total = slots.reduce((sum, s) => sum + s.score * per, 0) + level + cone + (four ? POINTS.four : 0) + (two ? POINTS.two : 0);
  return { total, slots, pair: best?.pair ?? null, four, two, level, cone, fits, fixes, per };
}
