import type { Value } from "@core/types";
import type { Gear, Relic, Shown } from "./types";

/** What the server's account endpoint returns. */
export interface Account {
  uid: string; nickname: string; level: number | null; source: { label: string; url: string };
  fetchedAt: string; refreshAfter: string; stale: boolean;
  characters: {
    id: string; enhanced: boolean; level: number; ascension: number; eidolon: number;
    cone: { id: string; level: number; ascension: number; rank: number } | null;
    traces: Record<string, number>;
    relics: { id: string; level: number; main: string; subs: { id: string; count: number; step: number }[] }[];
  }[];
}
type Packed = [
  level: number, ascension: number, eidolon: number, enhanced: 0 | 1,
  cone: [id: string, level: number, ascension: number, rank: number] | 0, traces: string,
  relics: [id: string, level: number, main: string, subs: [id: string, count: number, step: number][]][], at: string,
  /** Added after the first release, so older facts end before it. */ levels?: string,
];

/** A fact per character. It syncs and works offline, and a later import only replaces who's in it. */
export const shownKey = (id: string): string => `show/${id}`;

export function pack(account: Account): Record<string, Value> {
  return Object.fromEntries(account.characters.map((c) => {
    const traces = Object.entries(c.traces).filter(([, level]) => level > 0).map(([id]) => id.slice(-3)).filter((id) => /^2/.test(id));
    const levels = Object.entries(c.traces).filter(([, level]) => level > 0).map(([id, level]) => `${id.slice(-3)}:${level}`).join(".");
    const packed: Packed = [
      c.level, c.ascension, c.eidolon, c.enhanced ? 1 : 0,
      c.cone ? [c.cone.id, c.cone.level, c.cone.ascension, c.cone.rank] : 0, traces.join("."),
      c.relics.map((r) => [r.id, r.level, r.main, r.subs.map((s) => [s.id, s.count, s.step])]), account.fetchedAt, levels,
    ];
    return [shownKey(base(c.id)), JSON.stringify(packed)];
  }));
}

/** Both versions of the Trailblazer are one character here, and so are a character's original and enhanced kits. */
export function base(full: string): string {
  const id = full.replace(/b1$/, "");
  return id.startsWith("80") && Number(id) % 2 === 0 ? String(Number(id) - 1) : id;
}

export function unpack(value: Value | undefined, gear: Gear): Shown | null {
  if (typeof value !== "string") return null;
  try {
    const [level, ascension, eidolon, enhanced, cone, traces, relics, at, levels] = JSON.parse(value) as Packed;
    const known = relics.flatMap(([id, relicLevel, main, subs]): Relic[] => {
      const piece = gear.relics[id];
      const mainStat = piece && gear.main[piece.main]?.[main];
      if (!piece || !mainStat) return [];
      return [{
        id, slot: piece.slot, set: piece.set, name: piece.name, rarity: piece.rarity, level: relicLevel, max: piece.max,
        main: { property: mainStat[0], value: mainStat[1] + mainStat[2] * relicLevel },
        subs: subs.flatMap(([sub, count, step]) => {
          const affix = gear.sub[piece.sub]?.[sub];
          return affix ? [{ property: affix[0], value: affix[1] * count + affix[2] * step, rolls: count }] : [];
        }),
      }];
    });
    return {
      level, ascension, eidolon, enhanced: enhanced === 1, at,
      cone: cone ? { id: cone[0], level: cone[1], ascension: cone[2], rank: cone[3] } : null,
      traces: traces ? traces.split(".") : [], relics: known, unknown: relics.length - known.length,
      levels: Object.fromEntries((levels ? levels.split(".") : []).map((l) => [l.slice(0, 3), Number(l.slice(4))])),
    };
  } catch {
    return null;
  }
}

export const ERRORS: Record<string, string> = {
  invalid_id: "That isn't a valid UID. It has 9 or 10 digits and is shown in the corner of the game screen.",
  not_found: "No account has that UID. Check the digits.",
  maintenance: "The lookup service is down while the game updates. Try again later. Your saved characters still work.",
  rate_limited: "Too many lookups for now.",
  unavailable: "The lookup service isn't answering. Your saved characters still work.",
  changed: "The lookup service answered in a form TrailNet can't read yet. Your saved characters still work.",
};
