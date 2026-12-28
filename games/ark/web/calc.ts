import type { Creature, Meal, Raise, Rates, Tame } from "./types";

export const HOUR = 3600_000;
/** The game doubled taming twice since its numbers were set, in patches 253 and 313.5. */
const PACE = 4;
/** What one gives, and for how many seconds. Torpor doesn't wear off meanwhile. */
const NARCOTIC = [40, 8] as const, BERRY = [7.5, 3] as const;

export interface Fed { meal: string; pieces: number; /** Seconds until it's tame. */ time: number; /** From 0 to 1. */ effect: number; bonus: number; narcotics: number; berries: number }

/** Torpor lost in a second. The curve is measured, as in ARK Smart Breeding. */
const wearsOff = (base: number, level: number): number => (base > 0 ? base + (level - 1) ** 0.800403041 / (22.39671632 / base) : 0);

/** The torpor a wild one of this level can take before it falls, and for how many seconds it sleeps from there. */
export function sleep(tame: Tame, level: number): { torpor: number; time: number } | null {
  if (!tame.torpor) return null;
  const [base, more, off] = tame.torpor, torpor = base * (1 + more * (level - 1)), lost = wearsOff(off, level);
  return { torpor, time: lost > 0 ? torpor / lost : 0 };
}

/** Taming with one kind of food and nothing hitting it meanwhile. */
export function feed(c: Creature, tame: Tame, [meal, bond, hunger]: Meal, level: number, speed: number): Fed {
  const each = bond * speed * PACE, pieces = Math.ceil((tame.need[0] + tame.need[1] * level) / each);
  // A mantis eats once every three minutes, whatever its level.
  const time = c.id === "mantis" ? pieces * 180 : Math.ceil(pieces * hunger / tame.hunger);
  const effect = 1 / (1 + tame.loss * pieces / each), out = sleep(tame, level);
  const lost = tame.torpor ? wearsOff(tame.torpor[2], level) : 0, short = out ? Math.max(0, lost * time - out.torpor) : 0;
  const doses = ([gives, takes]: readonly [number, number]): number => Math.ceil(short / (gives + takes * lost));
  return { meal, pieces, time, effect, bonus: Math.floor(level * effect / 2), narcotics: doses(NARCOTIC), berries: doses(BERRY) };
}

/** Every food it takes, the best for its level first, and the quickest where that's equal. */
export function meals(c: Creature, level: number, speed: number): Fed[] {
  const { tame } = c;
  return tame ? tame.eats.map((m) => feed(c, tame, m, level, speed)).sort((a, b) => b.effect - a.effect || a.time - b.time) : [];
}

/** How long each part of growing up takes on a server, in milliseconds. */
export function growing(raise: Raise, rates: Rates): { before: number; baby: number; young: number; teen: number; grow: number; cuddles: number; each: number } {
  const grow = raise.grow * 1000 / rates.grow, before = (raise.egg || raise.belly) * 1000 / rates.hatch, gap = 8 * HOUR * rates.cuddle;
  return { before, grow, baby: grow * 0.1, young: grow * 0.4, teen: grow * 0.5, cuddles: Math.floor(grow / gap), each: Math.min(1, gap / grow) };
}

export type Stage = "egg" | "baby" | "young" | "teen" | "grown";
export function stage(born: number, grown: number, now: number): { stage: Stage; share: number; next: number } {
  const share = grown > born ? (now - born) / (grown - born) : 1, at = (part: number): number => born + (grown - born) * part;
  if (now < born) return { stage: "egg", share: 0, next: born };
  if (share < 0.1) return { stage: "baby", share, next: at(0.1) };
  if (share < 0.5) return { stage: "young", share, next: at(0.5) };
  return share < 1 ? { stage: "teen", share, next: grown } : { stage: "grown", share: 1, next: grown };
}

/** "2 d 4 h", "3 h 20 min", "45 min". */
export function span(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000)), [d, h, m] = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24, minutes % 60];
  if (minutes === 0) return "under a minute";
  return d > 0 ? `${d} d${h ? ` ${h} h` : ""}` : h > 0 ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}
