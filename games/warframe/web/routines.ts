import type { Glance } from "@core/types";
import { newYork, weekly } from "../../shared/web/resets";

const DAY = 86_400_000, TO = "/warframe/fissures";
/** A Friday when Baro Ki'Teer came. He comes every second Friday at nine in New York, and stays for two days. */
const BARO = Date.UTC(2027, 0, 8);

/** What starts over in Warframe. It follows the clock, so the start page doesn't have to ask the game. `archon` is whether the hunt may be named. */
export function routines(now: number, archon: boolean): Required<Pick<Glance, "today" | "dates">> {
  const today = Math.floor(now / DAY) * DAY, noon = newYork(today, 12), week = weekly(now, 1, 0);
  const visit = (n: number): number => newYork(BARO + n * 14 * DAY, 9), last = Math.floor((now - BARO) / (14 * DAY));
  const from = [visit(last), visit(last + 1)].find((at) => at + 2 * DAY > now)!, stamp = (at: number): string => new Date(at).toISOString();
  return {
    today: [
      { id: "sortie", name: "Sortie", to: TO, until: stamp(noon > now ? noon : newYork(today + DAY, 12)), routine: true },
      ...(from <= now ? [{ id: "baro", name: "Baro Ki'Teer is here", to: TO, until: stamp(from + 2 * DAY), routine: true }] : []),
      { id: "nightwave", name: "Nightwave's weekly acts", to: TO, until: week, routine: true },
      ...(archon ? [{ id: "archon", name: "Archon Hunt", to: TO, until: week, routine: true }] : []),
    ],
    dates: from > now ? [{ name: "Baro Ki'Teer", verb: "comes", at: stamp(from), to: TO }] : [],
  };
}
