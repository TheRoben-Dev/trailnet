import { check, MAIN, pickBuild, POINTS, SUBS, TARGET, type Check } from "./score";
import { isHidden, SLOTS, type SafeCharacter, type SetChoice, type Slot, type View } from "./types";

export interface Need { character: string; set: string; slots: Slot[]; gain: number; wearing: boolean }
/** Relic sets share a cavern. A planar set can come from several places, so it has a stop of its own. */
export interface Stop { key: string; places: string[]; sets: string[]; gain: number; needs: Need[] }
export interface Plan {
  stops: Stop[]; upgrades: { character: string; slots: Slot[]; gain: number }[]; unscored: string[]; locked: number;
}

/** The sets worth farming: those already worn and accepted, or else the source's first choice. */
function goal(choices: SetChoice[], worn: ReadonlySet<string>): string[] {
  const named = choices.filter((c) => c.sets.length > 0 && !c.sets.some(isHidden)).map((c) => c.sets as string[]);
  return named.find((sets) => sets.every((s) => worn.has(s))) ?? named[0] ?? [];
}

/**
 * Ranks places by the build check points they could still add, over every imported character. Drop odds aren't
 * included, because there's no official number for them.
 */
export function plan(view: View, skip: ReadonlySet<string> = new Set()): Plan {
  const stops = new Map<string, Stop>();
  const upgrades: Plan["upgrades"] = [];
  const unscored: string[] = [];
  const locked = new Set<string>();
  for (const c of view.characters.values()) {
    if (!c.shown || skip.has(c.id)) continue;
    const build = pickBuild(c);
    if (!build) { unscored.push(c.id); continue; }
    const result = check(view.gear, view.cones, c, build, c.shown);
    const cheap = result.fixes.filter((f) => f.kind === "upgrade");
    if (cheap.length > 0) upgrades.push({ character: c.id, slots: cheap.map((f) => f.slot!), gain: sum(cheap.map((f) => f.gain)) });
    if (!result.variant) { unscored.push(c.id); continue; }
    const worn = new Set(c.shown.relics.map((r) => r.set));
    for (const planar of [false, true]) {
      const wanted = goal(planar ? result.variant.planars : result.variant.sets, worn);
      const slots = SLOTS.filter((s) => (s === "sphere" || s === "rope") === planar);
      for (const set of wanted) {
        const need = shortfall(c, result, set, slots, planar, wanted.length);
        if (need.gain < 0.5) continue;
        const places = (view.sets.get(set)?.places ?? []).filter((p): p is string => !isHidden(p));
        if (places.length === 0) locked.add(set);
        else if (planar) addStop(stops, set, places, need);
        else for (const place of places) addStop(stops, place, [place], need);
      }
    }
  }
  return {
    stops: [...stops.values()].sort((a, b) => b.gain - a.gain), upgrades: upgrades.sort((a, b) => b.gain - a.gain),
    unscored, locked: locked.size,
  };
}

function shortfall(c: SafeCharacter, result: Check, set: string, slots: Slot[], planar: boolean, parts: number): Need {
  const per = POINTS.relics / SLOTS.length / 100;
  const complete = planar ? result.planarSet : result.relicSet;
  const gaps = result.slots.filter((s) => slots.includes(s.slot)).map((s) => {
    // Leveling a relic you already have isn't farming, so a right main stat counts as if it were finished.
    const main = s.relic && s.main.right ? MAIN : 0;
    const subs = Math.min(SUBS / 2, s.score - s.main.points);
    const offSet = !s.relic || (!complete && s.relic.set !== set);
    return { slot: s.slot, gain: (TARGET - (s.relic ? main + subs : 0)) * per, offSet };
  }).filter((g) => g.gain > 0.5 || g.offSet);
  const bonus = complete ? 0 : (planar ? POINTS.planarSet : POINTS.relicSet) / parts;
  return {
    character: c.id, set, slots: gaps.map((g) => g.slot), gain: sum(gaps.map((g) => g.gain)) / parts + bonus,
    wearing: c.shown?.relics.some((r) => r.set === set) ?? false,
  };
}

function addStop(stops: Map<string, Stop>, key: string, places: string[], need: Need): void {
  const stop = stops.get(key) ?? { key, places, sets: [], gain: 0, needs: [] };
  if (!stop.sets.includes(need.set)) stop.sets.push(need.set);
  stop.gain += need.gain;
  stop.needs.push(need);
  stop.needs.sort((a, b) => b.gain - a.gain);
  stops.set(key, stop);
}

function sum(values: number[]): number { return values.reduce((a, b) => a + b, 0); }
