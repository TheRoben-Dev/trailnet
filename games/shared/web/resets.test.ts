import { describe, expect, it } from "vitest";
import { routines } from "../../warframe/web/routines";
import { daily, newYork, weekly } from "./resets";

const at = (stamp: string): number => Date.parse(stamp);

describe("when things start over", () => {
  it("finds the next day, also for an hour that is the evening before in UTC", () => {
    expect(daily(at("2026-12-28T02:59:00Z"), 3)).toBe("2026-12-28T03:00:00.000Z");
    expect(daily(at("2026-12-28T03:00:00Z"), 3)).toBe("2026-12-29T03:00:00.000Z");
    expect(daily(at("2026-12-28T21:00:00Z"), -4)).toBe("2026-12-29T20:00:00.000Z");
  });
  it("finds the next Monday", () => {
    expect(weekly(at("2026-12-28T02:00:00Z"), 1, 3)).toBe("2026-12-28T03:00:00.000Z"); // A Monday.
    expect(weekly(at("2026-12-28T04:00:00Z"), 1, 3)).toBe("2027-01-04T03:00:00.000Z");
    expect(weekly(at("2027-01-03T23:59:00Z"), 1, 0)).toBe("2027-01-04T00:00:00.000Z");
  });
  it("follows New York through summer time", () => {
    expect(newYork(Date.UTC(2026, 11, 28), 12)).toBe(at("2026-12-28T17:00:00Z"));
    expect(newYork(Date.UTC(2026, 6, 1), 12)).toBe(at("2026-07-01T16:00:00Z"));
  });
  it("knows when Baro is here, and names the Archon Hunt only to whoever may know", () => {
    // From the game itself on 2026-12-28: the sortie ends on the 29th at 17, and he comes on 8 January at 14.
    const away = routines(at("2026-12-28T23:00:00Z"), false), here = routines(at("2027-01-09T00:00:00Z"), true);
    expect(away.today.map((t) => [t.id, t.until])).toEqual([["sortie", "2026-12-29T17:00:00.000Z"], ["nightwave", "2027-01-04T00:00:00.000Z"]]);
    expect(away.dates.map((d) => d.at)).toEqual(["2027-01-08T14:00:00.000Z"]);
    expect(here.today.map((t) => t.id)).toEqual(["sortie", "baro", "nightwave", "archon"]);
    expect(here.today[1]!.until).toBe("2027-01-10T14:00:00.000Z");
    expect(here.dates).toEqual([]);
  });
});
