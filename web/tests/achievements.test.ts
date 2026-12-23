import { achievementsView, beyondKey, isDone, secretKey, steamKey, tick, tickKey } from "@core/achievements";
import { mirror, steamName } from "@core/steam";
import type { AchievementData, Facts } from "@core/types";
import { describe, expect, it } from "vitest";
import { finished, published, seeFor } from "./data";

const lantern = published("testing/games/lanternfall"), data = lantern.achievements as AchievementData;
const view = (facts: Facts, revealed: string[] = [], refs: string[] = []) =>
  achievementsView(data, { facts, see: seeFor(lantern.progress, facts), revealed: new Set(revealed), visible: (r) => refs.includes(r) });
const names = (v: ReturnType<typeof view>): string[] => v.groups.flatMap((g) => g.items.map((i) => i.id));

describe("what a profile may see", () => {
  it("counts what's hidden, and says no more about it", () => {
    const v = view({});
    expect(names(v)).toEqual(["first_light", "all_lamps"]);
    expect(v.groups.map((g) => [g.beyond, g.secret, g.total])).toEqual([[0, 1, 3], [2, 0, 2]]);
    expect(JSON.stringify(v)).not.toContain("ZQ");
  });
  it("opens with progress and with the entries it names", () => {
    expect(names(view(finished(lantern.progress, "reef")))).toEqual(["first_light", "all_lamps", "crossing"]);
    expect(names(view({}, [], ["keeper:k2"]))).toContain("keeper");
  });
  it("reveals one kind at a time", () => {
    expect(names(view({}, [secretKey("harbor")]))).toContain("whisper");
    expect(names(view({}, [secretKey("sea")]))).toHaveLength(2);
    expect(names(view({}, [beyondKey("sea")]))).toEqual(expect.arrayContaining(["crossing", "keeper"]));
  });
  it("always shows what the player has", () => {
    expect(names(view({ [tickKey("whisper")]: true, [steamKey("crossing")]: "2024-01-02" }))).toEqual(["first_light", "all_lamps", "whisper", "crossing"]);
  });
  it("finds a hidden one only by its full name", () => {
    expect(view({}).named("zqcrossing  dry feet!")?.item.id).toBe("crossing");
    expect(view({}).named("ZQCROSSING")).toBeNull();
    expect(view({}).named("")).toBeNull();
  });
});

describe("Steam and ticks", () => {
  it("never overwrite each other", () => {
    let facts: Facts = { ...tick(["first_light", "all_lamps"], true), [steamKey("gone")]: "2020-01-01" };
    const apply = (changes: Record<string, unknown>): void => { facts = Object.fromEntries(Object.entries({ ...facts, ...changes }).filter(([, v]) => v !== null)) as Facts; };
    apply(mirror(facts, { first_light: "2024-05-01", new_one: null }));
    expect(facts).toEqual({ [tickKey("first_light")]: true, [tickKey("all_lamps")]: true, [steamKey("first_light")]: "2024-05-01", [steamKey("new_one")]: true });
    expect(view(facts)).toMatchObject({ done: 2, unlisted: 1 });
    apply(tick(["first_light"], false));
    expect(view(facts).groups[0]!.items.filter(isDone).map((i) => i.id)).toEqual(["first_light", "all_lamps"]);
    apply(mirror(facts, {}));
    expect(facts).toEqual({ [tickKey("all_lamps")]: true });
  });
  it("accept an address, a number or a name", () => {
    expect(["https://steamcommunity.com/id/made-up/", "steamcommunity.com/profiles/76561190000000000/games?x=1", " made-up "].map(steamName)).toEqual(["made-up", "76561190000000000", "made-up"]);
    expect(["", "a b", "https://example.com/id/x", "../x"].map(steamName)).toEqual([null, null, null, null]);
  });
});
