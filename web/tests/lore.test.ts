import { describe, expect, it } from "vitest";
import { guideText, minutes, redactLore, type RedactContext } from "@core/redact";
import type { Entity, Facts, RawLore, Req } from "@core/types";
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
const markers = (value: unknown): string[] => [...new Set(JSON.stringify(value).match(/ZQ[A-Z]+/g) ?? [])].sort();

describe("lore", () => {
  it("hides a shelf's name, a story and parts of a story on their own", () => {
    const start = shelves(lantern, {});
    expect(markers(start)).toEqual([]);
    expect(start.map((s) => s.title)).toEqual(["The harbor", null]);
    expect(start[0]!.stories.map((s) => s.hidden)).toEqual([false, true]);
    expect(markers(shelves(lantern, finished(lantern.progress, "reef")))).not.toContain("ZQLOREBLOCK");
    expect(markers(shelves(lantern, finished(lantern.progress, "ending")))).toEqual(markers(lantern.lore));
  });

  it("estimates reading time from what is shown", () => {
    const story = shelves(hsr, {})[0]!.stories[0]!;
    expect(minutes(story)).toBeGreaterThan(0);
    expect(minutes({ ...story, blocks: [] })).toBe(1);
  });
});

/** Every mission a shelf, a story or a part of one waits for. */
function gates(lore: RawLore): string[] {
  const found = new Set<string>();
  const add = (req: Req): void => { if (typeof req === "string") found.add(req); else for (const r of "all" in req ? req.all : req.any) add(r); };
  JSON.stringify(lore, (key, value: unknown) => { if (key === "req" && value) add(value as Req); return value; });
  return [...found];
}

// A story is read right after the mission that opens it, so it must not name anything that opens later. The one exception is
// Sunbringer: the game speaks of her as a figure from history from q41651 on, long before the agent of that name is out.
describe.each([["Star Rail", hsr], ["Zenless Zone Zero", zzz]] as const)("%s stories", (_, game) => {
  it.each(["", ...gates(game.lore)])("name nothing that is still ahead after %s", (mission) => {
    const facts = mission ? finished(game.progress, mission) : {};
    const said = (text: string): string[] => {
      if (game === zzz) return zzzSecrets(zzz, facts).filter(zzzSaid(zzz, hsr, facts, text)).filter((n) => n !== "Sunbringer" || !facts["q/q41651"]);
      const low = text.toLowerCase();
      return hsrSecrets(hsr, facts).filter((n) => low.includes(n.toLowerCase()));
    };
    const wrong = shelves(game, facts).flatMap((shelf) => [
      ...said(`${shelf.title ?? ""} ${shelf.about}`).map((n) => `${shelf.id}: ${n}`),
      ...shelf.stories.filter((s) => !s.hidden).flatMap((s) => said(`${s.title} ${s.summary} ${guideText(s)}`).map((n) => `${s.id}: ${n}`)),
    ]);
    expect(wrong).toEqual([]);
  });

  it("link only to characters the player may see by then", () => {
    const wrong = game.lore.stories.flatMap((s) => {
      const open = shelves(game, s.req ? finished(game.progress, s.req as string) : {}).flatMap((x) => x.stories).find((x) => x.id === s.id)!;
      return [...JSON.stringify(open.blocks).matchAll(/"key":"(char:\d+)"/g)].map((m) => `${s.id}: ${m[1]}`);
    });
    expect(wrong).toEqual([]);
  });
});
