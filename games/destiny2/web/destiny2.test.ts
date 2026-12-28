import { describe, expect, it } from "vitest";
import type { Facts } from "@core/types";
import { makeSee } from "@core/redact";
import { published } from "../../../web/tests/data";
import type { Files, Profile } from "./types";
import { beyondKey, bungieName, canRoll, doneKey, entities, hasKey, left, makeView, markDone, ownKey, recordKey, secretKey, weekEnd, weekMark, weekStart, xurComes } from "./view";

const all = published("games/destiny2"), files = all as unknown as Files;
const open = (): boolean => true;
const see = (done: string[]) => makeSee({ story: false, roster: false }, new Set(done), new Set(all.progress.points.map((p) => p.id)));
const view = (facts: Facts = {}, done: string[] | null = null, revealed: string[] = []) => makeView(all, { see: done ? see(done) : open, facts, revealed: new Set(revealed) });
const seal = (name: string) => files.titles.seals.find((s) => s.name === name)!;
const exotic = (name: string) => files.exotics.items.find((e) => e.name === name)!;
const MOON = seal("Shadowkeep"), ids = MOON.items.map((t) => t.id);

describe("titles", () => {
  it("count what's ticked and what Bungie says as one, and don't mix them up", () => {
    const facts = { [doneKey(ids[0]!)]: true, [recordKey(ids[0]!)]: true, [recordKey(ids[1]!)]: true, [recordKey(ids[2]!)]: 40 };
    const s = view(facts).seals.find((x) => x.id === MOON.id)!;
    expect([s.done, s.total, s.earned]).toEqual([2, ids.length, false]);
    expect(s.items.slice(0, 3).map((t) => [t.done, t.synced, t.share])).toEqual([[true, true, 100], [true, true, 100], [false, false, 40]]);
  });
  it("are earned with every Triumph or with the title's own, and gilding isn't asked for", () => {
    const ghost = seal("Ghost Writer"), asked = ghost.items.filter((t) => !t.gild);
    const s = view(Object.fromEntries(asked.map((t) => [doneKey(t.id), true]))).seals.find((x) => x.id === ghost.id)!;
    expect([s.earned, s.total, s.gilding.length]).toEqual([true, asked.length, ghost.items.length - asked.length]);
    expect(view({ [recordKey(MOON.record)]: true }).seals.find((x) => x.id === MOON.id)!.earned).toBe(true);
  });
  it("the closest one has the least left, was begun, and doesn't wait for an event", () => {
    const glass = seal("Vault of Glass").items.map((t) => t.id), ghost = seal("Ghost Writer").items.map((t) => t.id);
    expect(view().near).toBeNull();
    const facts = Object.fromEntries([glass[0]!, ...ids.slice(0, 4), ...ghost.slice(0, 7)].map((id) => [doneKey(id), true]));
    expect(view(facts).near?.id).toBe(MOON.id);
    expect(view(Object.fromEntries(ids.map((id) => [doneKey(id), true]))).near).toBeNull();
  });
  it("only count what is beyond the player's trail, and what the game keeps secret", () => {
    const end = seal("Salvation's Edge"), ahead = end.items.filter((t) => t.req), find = (v: ReturnType<typeof view>) => v.seals.find((s) => s.id === end.id)!;
    expect(ahead.length).toBeGreaterThan(3);
    const closed = find(view({}, []));
    expect(closed.beyond).toBe(ahead.length);
    expect(JSON.stringify(closed)).not.toContain("Witness");
    expect(find(view({}, ["wq8"])).beyond).toBe(0);
    expect(find(view({}, [], [beyondKey(end.id)])).beyond).toBe(0);
    expect(find(view({ [doneKey(ahead[0]!.id)]: true }, [])).items.map((t) => t.id)).toContain(ahead[0]!.id);
  });
  it("what the game itself keeps secret is only counted until it's asked for", () => {
    const [first, ...rest] = files.titles.seals, secret = { ...first!, items: first!.items.map((t, i) => i < 2 ? { ...t, secret: true as const } : t) };
    const data = { ...all, titles: { ...files.titles, seals: [secret, ...rest] } };
    const of = (revealed: string[]) => makeView(data, { see: open, facts: {}, revealed: new Set(revealed) }).seals.find((x) => x.id === secret.id)!;
    expect([of([]).secret, of([]).items.length]).toEqual([2, secret.items.filter((t) => !t.gild).length - 2]);
    expect(of([secretKey(secret.id)]).secret).toBe(0);
  });
});

describe("Exotics and weapons", () => {
  it("either version of an Exotic counts", () => {
    const e = exotic("Outbreak Perfected"), owned = (facts: Facts) => view(facts).exotics.find((x) => x.id === e.id)!;
    expect(e.got.map((g) => owned({ [hasKey(g)]: true }).synced)).toEqual([true, true]);
    expect([owned({ [ownKey(e.id)]: true }).done, owned({ [ownKey(e.id)]: true }).synced, owned({}).done]).toEqual([true, false, false]);
  });
  it("perks have to fit next to each other", () => {
    const w = files.weapons.items.find((x) => x.name === "Fatebringer")!;
    expect(canRoll(w, [])).toBe(true);
    expect(canRoll(w, ["Firefly", "Explosive Payload"])).toBe(true);
    expect(canRoll(w, ["Firefly", "Frenzy"])).toBe(false);
    expect(canRoll({ ...w, perks: [["A", "B"], ["A"]] }, ["A", "B"])).toBe(true);
    expect(canRoll({ ...w, perks: [["A"], ["A", "B"]] }, ["A", "B"])).toBe(true);
    expect(canRoll({ ...w, perks: [["A", "B"], ["C"]] }, ["A", "B"])).toBe(false);
  });
  it("everything search finds has a page", () => {
    const v = view(), known = new Set([...v.seals, ...v.exotics, ...v.weapons].map((x) => x.id));
    expect(entities(all).every((e) => known.has(e.id) && e.to.endsWith(`/${e.id}`))).toBe(true);
  });
});

describe("the week", () => {
  const at = (s: string): number => Date.parse(s);
  it("starts on Tuesday at 17:00 UTC", () => {
    expect(weekStart(at("2026-12-22T16:59:59Z"))).toBe(at("2026-12-15T17:00:00Z"));
    expect(weekStart(at("2026-12-22T17:00:00Z"))).toBe(at("2026-12-22T17:00:00Z"));
    expect(weekEnd(at("2026-12-24T10:00:00Z"))).toBe(at("2026-12-29T17:00:00Z"));
    expect(xurComes(at("2026-12-24T10:00:00Z"))).toBe(at("2026-12-25T17:00:00Z"));
    expect(weekMark(at("2026-12-29T16:00:00Z"))).toBe("2026-12-22");
    expect(weekMark(at("2026-12-29T18:00:00Z"))).toBe("2026-12-29");
  });
  it("says how long is left", () => {
    const h = 3_600_000;
    expect([left(77 * h, 0), left(48 * h, 0), left(25 * h, 0), left(9.5 * h, 0), left(1.5 * h, 0), left(60_000, 0), left(0, 5)]).toEqual(["3 days, 5 h", "2 days", "1 day, 1 h", "9 h", "1 h 30 min", "1 min", "1 min"]);
  });
  it("turns Bungie's numbers into raids and Exotics, and leaves out what it doesn't know", () => {
    const live = view().live({ milestones: { "1888320892": null, "1": null }, xur: [exotic("Sunshot").id, "12345"] });
    expect(live.raids).toEqual(["r4"]);
    expect(live.xur?.map((e) => e.name)).toEqual(["Sunshot"]);
    expect(view().live({ milestones: {}, xur: null }).xur).toBeNull();
  });
});

describe("a profile", () => {
  const profile: Profile = { name: "Made-up", fetchedAt: "", items: [exotic("Sunshot").got[0]!, "1"], records: { [ids[0]!]: true, [ids[1]!]: 50, "2253402840": true, "999": true } };
  it("becomes facts, without what no page shows, and removes what's no longer true", () => {
    const facts = { [recordKey(ids[3]!)]: true, [hasKey("7")]: true, [doneKey(ids[4]!)]: true } as Facts;
    expect(view(facts).read(profile)).toEqual({ [recordKey(ids[3]!)]: null, [hasKey("7")]: null, [recordKey(ids[0]!)]: true, [recordKey(ids[1]!)]: 50, [recordKey("2253402840")]: true, [hasKey(exotic("Sunshot").got[0]!)]: true });
  });
  it("proves campaigns, and says so only until they're marked", () => {
    const facts = { [recordKey("2253402840")]: true, [recordKey("3003120420")]: true, [recordKey("587536046")]: 50 } as Facts, { titles, ids: points } = view(facts).proof();
    expect(titles).toEqual(["Forsaken", "The Witch Queen"]);
    expect(points).toEqual(["p4", ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `wq${n}`)]);
    expect(view({ ...facts, ...markDone(points) } as Facts).proof().ids).toEqual([]);
  });
  it.each([["Guardian#1234", "Guardian#1234"], ["  A b #0042 ", "A b#0042"], ["Guardian", null], ["#1234", null], ["a#12345", null], ["a/b#1", null]])("reads the name %j", (text, name) => {
    expect(bungieName(text)).toBe(name);
  });
});
