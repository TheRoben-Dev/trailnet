import { describe, expect, it } from "vitest";
import { minutes, redactLore, redactText, type RedactContext } from "@core/redact";
import type { Entity, Facts, Req, Story } from "@core/types";
import { finished, hsrSecrets, published, seeFor, zzzSaid, zzzSecrets, type Published } from "./data";

const hsr = published("games/hsr"), zzz = published("games/zzz"), lantern = published("testing/games/lanternfall");

function context(game: Published, facts: Facts): RedactContext {
  const see = seeFor(game.progress, facts);
  const characters = (game.roster as { characters?: Record<string, { name: string; req?: Req }> } | undefined)?.characters ?? {};
  return {
    see, revealed: new Set(), currentVersion: null,
    resolve: (kind, id) => {
      // The saved roster is a part of the real one. Someone who isn't in it counts as shown.
      const c = characters[id] ?? { name: "Someone" };
      return !c.req || see(c.req, "roster") ? { kind, id, name: c.name, to: "", label: "" } as Entity : null;
    },
  };
}
const shelves = (game: Published, facts: Facts) => redactLore(game.lore, context(game, facts));
/** All that a story says to this player. */
const words = (game: Published, facts: Facts, s: Story): string =>
  `${s.title} ${s.summary} ${JSON.stringify(s.guide?.blocks ?? redactText(s, game.texts[s.id] ?? [], context(game, facts)))}`;
const markers = (value: unknown): string[] => [...new Set(JSON.stringify(value).match(/ZQ[A-Z]+/g) ?? [])].sort();

describe("lore", () => {
  it("hides a shelf's name, a story and parts of a story on their own", () => {
    const start = shelves(lantern, {});
    expect(markers(start)).toEqual([]);
    expect(start.map((s) => s.title)).toEqual(["The harbor", null]);
    expect(start[0]!.stories.map((s) => s.hidden)).toEqual([false, true, false, true]);
    expect(markers(shelves(lantern, finished(lantern.progress, "reef")))).not.toContain("ZQLOREBLOCK");
    expect(markers(shelves(lantern, finished(lantern.progress, "ending")))).toEqual(markers(lantern.lore));
  });

  it("shows the game's own texts only as far as the player has come", () => {
    const said = (facts: Facts): string[] => markers(shelves(lantern, facts).flatMap((x) => x.stories).filter((s) => !s.guide).map((s) => words(lantern, facts, s)));
    expect(said({})).toEqual([]);
    expect(said(finished(lantern.progress, "reef"))).toEqual(["ZQENTRYABOUT", "ZQENTRYBODY", "ZQENTRYLATER", "ZQENTRYPART", "ZQENTRYTITLE"]);
    expect(said(finished(lantern.progress, "ending"))).toEqual(markers([lantern.lore.entries, lantern.texts]));
  });

  it("opens one hidden entry when it's revealed, and nothing else in it that waits for more", () => {
    const raw = lantern.lore.entries!.find((e) => e.title === "ZQENTRYLAST")!, ctx = { ...context(lantern, {}), revealed: new Set([raw.id]) };
    const shown = redactLore(lantern.lore, ctx).flatMap((s) => s.stories);
    expect(markers(shown)).toEqual(["ZQENTRYLAST"]);
    const story = shown.find((s) => s.id === raw.id)!;
    expect(markers(redactText(story, lantern.texts[raw.id]!, ctx))).toEqual(["ZQENTRYEND"]);
    expect(markers(redactText(story, [{ t: "gate", req: "ending", c: [{ t: "p", c: [{ t: "text", v: "ZQMORE" }] }] }] as never, ctx))).toEqual([]);
  });

  it("keeps a video to itself until its story opens", () => {
    const films = (facts: Facts) => shelves(lantern, facts).flatMap((s) => s.stories).flatMap((s) => (s.video ? [s.video.id] : []));
    expect(films({})).toEqual(["lampfilm-01"]);
    expect(films(finished(lantern.progress, "reef"))).toEqual(["lampfilm-01", "ZQFILMID901"]);
  });

  it("estimates reading time from what is shown", () => {
    const story = shelves(lantern, {})[0]!.stories[0]!.guide!;
    expect(minutes(story)).toBeGreaterThan(0);
    expect(minutes({ ...story, blocks: [] })).toBe(1);
  });
});

/** Every mission a shelf, a story or a part of one waits for. */
function gates(lore: unknown): string[] {
  const found = new Set<string>();
  const add = (req: Req): void => { if (typeof req === "string") found.add(req); else for (const r of "all" in req ? req.all : req.any) add(r); };
  JSON.stringify(lore, (key, value: unknown) => { if (key === "req" && value) add(value as Req); return value; });
  return [...found];
}

// A story is read right after the mission that opens it, so it must not name anything that opens later. The one exception is
// Sunbringer: the game speaks of her as a figure from history from q41651 on, long before the agent of that name is out.
describe.each([["Star Rail", hsr], ["Zenless Zone Zero", zzz]] as const)("%s stories", (_, game) => {
  it.each(["", ...gates([game.lore, game.texts])])("name nothing that is still ahead after %s", (mission) => {
    const facts = mission ? finished(game.progress, mission) : {};
    const said = (text: string): string[] => {
      if (game === zzz) return zzzSecrets(zzz, facts).filter(zzzSaid(zzz, hsr, facts, text)).filter((n) => n !== "Sunbringer" || !facts["q/q41651"]);
      const low = text.toLowerCase();
      return hsrSecrets(hsr, facts).filter((n) => low.includes(n.toLowerCase()));
    };
    const wrong = shelves(game, facts).flatMap((shelf) => [
      ...said(`${shelf.title ?? ""} ${shelf.about}`).map((n) => `${shelf.id}: ${n}`),
      ...shelf.stories.filter((s) => !s.hidden).flatMap((s) => said(words(game, facts, s)).map((n) => `${s.id}: ${n}`)),
    ]);
    expect(wrong).toEqual([]);
  });

  it("link only to characters the player may see by then", () => {
    const wrong = game.lore.stories.flatMap((s) => {
      const open = shelves(game, s.req ? finished(game.progress, s.req as string) : {}).flatMap((x) => x.stories).find((x) => x.id === s.id)!;
      return [...JSON.stringify(open.guide!.blocks).matchAll(/"key":"(char:\d+)"/g)].map((m) => `${s.id}: ${m[1]}`);
    });
    expect(wrong).toEqual([]);
  });
});
