/** When a game starts its day or its week over, as the next moment after `now`. All of them give an ISO stamp. */
const DAY = 86_400_000;
const iso = (at: number): string => new Date(at).toISOString();

/** `hour` is in UTC. */
export function daily(now: number, hour: number): string {
  const today = Math.floor(now / DAY) * DAY + hour * 3_600_000;
  // An hour below zero belongs to the day before, so the next one can be two days on.
  return iso(today + Math.max(0, Math.floor((now - today) / DAY) + 1) * DAY);
}

/** `day` counts from Sunday, 0, as in `getUTCDay`, and `hour` is in UTC. */
export function weekly(now: number, day: number, hour: number): string {
  const next = Date.parse(daily(now, hour)), at = next - hour * 3_600_000;
  return iso(next + ((day - new Date(at).getUTCDay() + 7) % 7) * DAY);
}

/** An hour in New York on a date, for games that follow its clock through summer time. `day` is midnight UTC of that date. */
export function newYork(day: number, hour: number): number {
  const winter = day + (hour + 5) * 3_600_000;
  const there = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(winter));
  return there === hour ? winter : winter - 3_600_000;
}
