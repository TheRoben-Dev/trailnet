import type { Value } from "@core/types";
import { SLOTS, type Disc, type Gear, type Shown, type Slot } from "./types";

/** What the server's account endpoint returns. */
export interface Account {
  uid: string; nickname: string; level: number | null; source: { label: string; url: string };
  fetchedAt: string; refreshAfter: string; stale: boolean;
  characters: {
    id: string; level: number; ascension: number; eidolon: number; core: number;
    cone: { id: string; level: number; ascension: number; rank: number } | null; skills: Record<string, number>;
    discs: { id: string; slot: number; level: number; main: [property: string, value: number]; subs: [property: string, value: number, rolls: number][] }[];
  }[];
}
/** The time has to stay in eighth place: games/shared/web/history.ts compares what's before it. */
type Packed = [
  level: number, ascension: number, eidolon: number, core: number, cone: [id: string, level: number, ascension: number, rank: number] | 0, skills: string,
  discs: [id: string, slot: number, level: number, main: string, value: number, subs: [property: string, value: number, rolls: number][]][], at: string,
];

/** A fact per agent. It syncs and works offline, and a later import only replaces who's in it. */
export const shownKey = (id: string): string => `show/${id}`;
const CORE = "5";

export function pack(account: Account): Record<string, Value> {
  return Object.fromEntries(account.characters.map((c) => {
    const packed: Packed = [
      c.level, c.ascension, c.eidolon, c.core, c.cone ? [c.cone.id, c.cone.level, c.cone.ascension, c.cone.rank] : 0,
      Object.entries(c.skills).filter(([id]) => id !== CORE).map(([id, level]) => `${id}:${level}`).join("."),
      c.discs.map((d) => [d.id, d.slot, d.level, d.main[0], d.main[1], d.subs]), account.fetchedAt,
    ];
    return [shownKey(c.id), JSON.stringify(packed)];
  }));
}

/** A main stat gains a fifth, a quarter or three tenths of its base with each level, depending on the disc's rank. */
const GROWTH: Record<number, number> = { 5: 0.2, 4: 0.25, 3: 0.3 };
/** Percentages come in ten-thousandths. */
export const scale = (gear: Gear, property: string, value: number): number => (gear.properties[property]?.percent ? value / 10_000 : value);

export function unpack(value: Value | undefined, gear: Gear): Shown | null {
  if (typeof value !== "string") return null;
  try {
    const [level, ascension, eidolon, core, cone, skills, discs, at] = JSON.parse(value) as Packed;
    const known = discs.flatMap(([id, slot, discLevel, main, start, subs]): Disc[] => {
      const [set, rarity] = gear.discs[id] ?? [];
      const place = String(slot) as Slot;
      if (!set || !rarity || !SLOTS.includes(place)) return [];
      return [{
        id, slot: place, set, rarity, level: discLevel,
        main: { property: main, value: scale(gear, main, Math.floor(start + start * discLevel * (GROWTH[rarity] ?? 0) + 1e-6)) },
        subs: subs.map(([property, each, rolls]) => ({ property, value: scale(gear, property, each * rolls), rolls })),
      }];
    });
    return {
      level, ascension, eidolon, core, at, cone: cone ? { id: cone[0], level: cone[1], ascension: cone[2], rank: cone[3] } : null,
      discs: known, unknown: discs.length - known.length, traces: [],
      levels: { ...Object.fromEntries((skills ? skills.split(".") : []).map((s) => s.split(":")).map(([id, n]) => [id, Number(n)])), [CORE]: core },
    };
  } catch {
    return null;
  }
}

export const ERRORS: Record<string, string> = {
  invalid_id: "That isn't a valid UID. It has 8 to 10 digits and is shown on your Inter-Knot profile.",
  not_found: "No account has that UID. Check the digits.",
  maintenance: "The lookup service is down while the game updates. Try again later. Your saved agents still work.",
  rate_limited: "Too many lookups for now.",
  unavailable: "The lookup service isn't answering. Your saved agents still work.",
  changed: "The lookup service answered in a form TrailNet can't read yet. Your saved agents still work.",
};
