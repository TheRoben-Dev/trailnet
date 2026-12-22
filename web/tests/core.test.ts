import { describe, expect, it } from "vitest";
import { Progress, pointKey } from "@core/progress";
import { guideText, makeSee, met, redactGuide, type RedactContext } from "@core/redact";
import type { Entity, Facts, Point, Req } from "@core/types";
import { finished, published, seeFor } from "./data";

const known = new Set(["a", "b", "c"]);
describe("requirements", () => {
  const done = new Set(["a"]);
  it.each<[Req, boolean]>([
    ["a", true], ["b", false], [{ all: ["a", "b"] }, false], [{ any: ["a", "b"] }, true], [{ all: ["a", { any: ["b", "a"] }] }, true],
  ])("%j is %s", (req, expected) => expect(met(req, done, known)).toBe(expected));
  it.each<unknown>(["typo", "", { all: [] }, { any: [] }, {}, null, [], 7, { all: "a" }, { any: "a" }, { not: ["a"] }, { any: [null] }])(
    "%j fails closed", (req) => expect(met(req as Req, new Set(["a", "typo"]), known)).toBe(false));
  it("only shows everything when that setting is on, one setting at a time", () => {
    const see = makeSee({ story: true, roster: false }, new Set(), known);
    expect([see("b"), see("b", "roster"), see("typo"), see(undefined)]).toEqual([true, false, true, true]);
  });
});

const point = (id: string, requires: string[] = [], any = false): Point => ({ id, title: id, kind: "main", chapter: null, order: Number(id.slice(1)), requires, ...(any ? { any } : {}) });
const facts = (...ids: string[]): Facts => Object.fromEntries(ids.map((id) => [pointKey(id), true]));
describe("mission graph", () => {
  const data = { chapters: [], points: [point("p1"), point("p2", ["p1"]), point("p3", ["p2"]), point("p4", ["p1"]), point("p5", ["p3", "p4"], true), point("p6", ["p5"])] };
  it("completes everything before a mission, in order", () => {
    expect(new Progress(data, {}).missingBefore("p3")).toEqual(["p1", "p2"]);
    expect(new Progress(data, facts("p1", "p2")).missingBefore("p3")).toEqual([]);
  });
  it("needs only one branch where one is enough", () => {
    expect(new Progress(data, facts("p1", "p4")).missingBefore("p5")).toEqual([]);
    expect(new Progress(data, facts("p1", "p4")).available(point("p5", ["p3", "p4"], true))).toBe(true);
  });
  it("unmarks what can't be done without a mission, but keeps what another branch still allows", () => {
    const all = new Progress(data, facts("p1", "p2", "p3", "p4", "p5", "p6"));
    expect(all.doneAfter("p3")).toEqual([]);
    expect(all.doneAfter("p1")).toEqual(["p2", "p3", "p4", "p5", "p6"]);
    expect(new Progress(data, facts("p1", "p2", "p3", "p5", "p6")).doneAfter("p2")).toEqual(["p3", "p5", "p6"]);
  });
  it("never suggests a title from part of its name", () => {
    const p = new Progress({ chapters: [], points: [{ ...point("p1"), title: "The Sun Also Rises" }] }, {});
    expect(p.byTitle("the sun")).toEqual([]);
    expect(p.byTitle(" the SUN also rises! ").map((x) => x.id)).toEqual(["p1"]);
  });
});

describe("guide redaction", () => {
  const files = published("testing/games/lanternfall");
  const keepers = files.keepers as { id: string; name: string; req?: Req }[];
  const at = (facts: Facts, revealed: string[] = [], show = { story: false, roster: false }): RedactContext => {
    const see = seeFor(files.progress, facts, show);
    return {
      see, revealed: new Set(revealed), currentVersion: "1.2",
      resolve: (kind, id): Entity | null => {
        const k = keepers.find((x) => x.id === id);
        return k && see(k.req, "roster") ? { kind, id, name: k.name, to: `/k/${id}`, label: "" } : null;
      },
    };
  };
  const redacted = (ctx: RedactContext): string => JSON.stringify(files.guides.guides.map((g) => redactGuide(g, ctx)));
  const markers = (text: string): string[] => [...new Set((text.match(/zq[a-z]+/gi) ?? []).map((m) => m.toUpperCase()))].sort();
  const every = markers(JSON.stringify([files.guides, keepers.map((k) => k.name)]));

  it("has a marker in every place a guide can leak from", () => {
    expect(every).toEqual(["ZQALT", "ZQANY", "ZQBARE", "ZQBLOCK", "ZQBODY", "ZQCELL", "ZQEXTERNAL", "ZQHEADING", "ZQIMAGE", "ZQINLINE",
      "ZQKEEPER", "ZQLINK", "ZQSECTION", "ZQSOURCE", "ZQSUMMARY", "ZQTITLE", "ZQURL"]);
  });
  it("leaves no trace for a new profile", () => {
    const text = redacted(at({}));
    expect(markers(text)).toEqual([]);
    expect(text).toContain("A voyage guide for later");
    expect(text).toContain("has a secret");
  });
  it("shows a midway profile only what it has reached", () => {
    const text = redacted(at(finished(files.progress, "reef")));
    expect(markers(text)).toEqual(["ZQANY", "ZQBARE", "ZQHEADING", "ZQINLINE", "ZQKEEPER", "ZQSECTION"]);
  });
  it("shows a finished profile everything, and so does the setting", () => {
    expect(markers(redacted(at(finished(files.progress, "ending"))))).toEqual(every);
    expect(markers(redacted(at({}, [], { story: true, roster: true })))).toEqual(every);
  });
  it("reveals one thing without the rest", () => {
    const guide = files.guides.guides[0]!;
    const first = redactGuide(guide, at({}));
    const key = JSON.stringify(first).match(/guide-001#\d+/)![0];
    expect(markers(JSON.stringify(redactGuide(guide, at({}, [key]))))).toEqual(["ZQINLINE"]);
  });
  it("says when something important is hidden", () => {
    expect(redactGuide(files.guides.guides[0]!, at({})).missing).toBe(true);
    expect(redactGuide(files.guides.guides[0]!, at(finished(files.progress, "ending"))).missing).toBe(false);
  });
  it("keeps hidden text out of what search reads", () => {
    const text = files.guides.guides.map((g) => guideText(redactGuide(g, at({})))).join(" ");
    expect(markers(text)).toEqual([]);
    expect(text).toContain("Oil burns faster");
  });
  it("marks guides for an older version", () => {
    expect(files.guides.guides.map((g) => redactGuide(g, at({})).outdated)).toEqual([false, true]);
  });
});
