import { MAIN, POINTS, rate, SUBS, TARGET, type Check } from "./score";
import { isHidden, SLOTS, type SafeCharacter, type Slot, type Stage, type View } from "./types";

export interface Need { character: string; set: string; slots: Slot[]; gain: number; wearing: boolean }
export interface Stop { stage: Stage; gain: number; needs: Need[] }
export interface Plan { stops: Stop[]; upgrades: { character: string; slots: Slot[]; gain: number }[]; unscored: string[]; /** Sets that no known stage drops. */ elsewhere: string[] }

const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);

/**
 * Ranks Routine Cleanup stages by the build check points they could still add, over every imported agent. Drop odds
 * aren't included, because there's no official number for them.
 */
export function plan(view: View, skip: ReadonlySet<string> = new Set()): Plan {
  const stops = new Map<string, Stop>();
  const upgrades: Plan["upgrades"] = [], unscored: string[] = [], elsewhere = new Set<string>();
  for (const c of view.characters.values()) {
    if (!c.shown || skip.has(c.id)) continue;
    const result = rate(view, c);
    if (!result) { unscored.push(c.id); continue; }
    const cheap = result.fixes.filter((f) => f.kind === "upgrade");
    if (cheap.length > 0) upgrades.push({ character: c.id, slots: cheap.map((f) => f.slot!), gain: sum(cheap.map((f) => f.gain)) });
    if (!result.pair) { unscored.push(c.id); continue; }
    for (const part of ["four", "two"] as const) {
      const need = shortfall(c, result, part);
      if (!need || need.gain < 0.5) continue;
      const stages = view.stages.filter((s) => s.sets.includes(need.set));
      if (stages.length === 0) elsewhere.add(need.set);
      for (const stage of stages) {
        const stop = stops.get(stage.id) ?? { stage, gain: 0, needs: [] };
        stop.gain += need.gain;
        stop.needs = [...stop.needs, need].sort((a, b) => b.gain - a.gain);
        stops.set(stage.id, stop);
      }
    }
  }
  return { stops: [...stops.values()].sort((a, b) => b.gain - a.gain), upgrades: upgrades.sort((a, b) => b.gain - a.gain), unscored, elsewhere: [...elsewhere] };
}

/** Any disc of a set can go in any slot, so the open slots are shared out: four for one set, two for the other. */
function shortfall(c: SafeCharacter, result: Check, part: "four" | "two"): Need | null {
  const set = result.pair![part], size = part === "four" ? 4 : 2;
  if (isHidden(set)) return null;
  const { per } = result, pair = result.pair!;
  const gaps = result.slots.map((s) => {
    // Leveling a disc you already have isn't farming, so a right main stat counts as if it were finished.
    const now = s.disc ? (s.main.right ? MAIN : 0) + Math.min(SUBS / 2, s.score - s.main.points) : 0;
    const own = s.disc?.set === set, other = !own && (s.disc?.set === pair.four || s.disc?.set === pair.two);
    return { slot: s.slot, gain: (TARGET - now) * per, own, other };
  });
  const worn = gaps.filter((g) => g.own).length;
  const open = gaps.filter((g) => !g.own && !g.other).sort((a, b) => b.gain - a.gain).slice(0, Math.max(0, size - worn));
  const weak = gaps.filter((g) => g.own && g.gain > 0.5);
  const slots = [...open, ...weak].map((g) => g.slot).sort((a, b) => SLOTS.indexOf(a) - SLOTS.indexOf(b));
  const bonus = result[part] ? 0 : POINTS[part];
  return { character: c.id, set, slots, gain: sum([...open, ...weak].map((g) => g.gain)) + bonus, wearing: worn > 0 };
}
