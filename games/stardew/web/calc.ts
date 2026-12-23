import { SEASONS, type Crop, type Now, type Season } from "./types";

export const LAST = 28;
export const nextSeason = (s: Season): Season => SEASONS[(SEASONS.indexOf(s) + 1) % 4]!;
/** Days from today until then, in this year or the next. */
export function daysUntil(now: Pick<Now, "season" | "day">, season: Season, day: number): number {
  const at = (s: Season, d: number): number => SEASONS.indexOf(s) * LAST + d;
  return (at(season, day) - at(now.season, now.day) + 4 * LAST) % (4 * LAST);
}
/** The first day of a week is a Monday, in every season. */
export const weekday = (day: number): string => ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][(day - 1) % 7]!;

export interface Yield { crop: Crop; /** Days in the ground. */ grow: number; ripe: number; harvests: number; gold: number; lastDay: number }

/**
 * What one plant brings if it's planted today and watered every day. `speed` is what fertilizer and skills take off the growing time, `more` what the
 * farmer's skills add to the price. Null when it wouldn't ripen in time.
 */
export function harvest(crop: Crop, now: Pick<Now, "season" | "day">, speed: number, more: number): Yield | null {
  if (!crop.seasons.includes(now.season)) return null;
  let left = LAST - now.day;
  for (let s = nextSeason(now.season); crop.seasons.includes(s) && s !== now.season; s = nextSeason(s)) left += LAST;
  const grow = Math.max(1, crop.days - Math.ceil(crop.days * speed));
  if (grow > left) return null;
  const harvests = crop.again > 0 ? 1 + Math.floor((left - grow) / crop.again) : Math.floor(left / grow);
  const seeds = (crop.seed ?? 0) * (crop.again > 0 ? 1 : harvests);
  return { crop, grow, ripe: now.day + grow, harvests, gold: Math.round(harvests * crop.harvest * Math.floor(crop.price * more) - seeds), lastDay: now.day + left - grow };
}

/** A day counted from the start of this season, as the game would say it. */
export function dayName(season: Season, day: number): string {
  let s = season, d = day;
  while (d > LAST) { d -= LAST; s = nextSeason(s); }
  return `${s} ${d}`;
}
