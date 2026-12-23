import type { Value } from "@core/types";
import type { Facts } from "./types";

/**
 * Earlier versions of each character. The newest import stays under `show/`. When a later one differs, the version
 * it replaces moves here, so an import that changed nothing costs nothing. The UID keeps two accounts apart.
 */
const KEEP = 20;
/** Where a packed character has its time. What comes before decides whether two versions differ. */
const AT = 7;
const prefix = (uid: Value | undefined, id: string): string => `past/${typeof uid === "string" ? uid : "0"}/${id}/`;
const read = (value: Value | undefined): { at: number; gear: string } | null => {
  if (typeof value !== "string") return null;
  try {
    const packed = JSON.parse(value) as unknown[], at = Date.parse(String(packed[AT]));
    return Number.isFinite(at) ? { at, gear: JSON.stringify(packed.slice(0, AT)) } : null;
  } catch {
    return null;
  }
};

/** What to save next to an import: the versions it replaces, and which old ones make room for them. */
export function remember(facts: Facts, imported: Record<string, Value>): Record<string, Value> {
  const out: Record<string, Value> = {};
  for (const [key, value] of Object.entries(imported)) {
    const old = read(facts[key]), now = read(value);
    if (!old || !now || old.gear === now.gear || old.at >= now.at) continue;
    const start = prefix(facts.uid, key.slice(5));
    out[start + String(Math.floor(old.at / 1000))] = facts[key]!;
    const times = [...new Set([...Object.keys(facts), ...Object.keys(out)].filter((k) => k.startsWith(start)))].map((k) => Number(k.slice(start.length))).sort((a, b) => a - b);
    while (times.length > KEEP) out[start + String(times.splice(crowded(times), 1)[0])] = null;
  }
  return out;
}

/** The one whose neighbours are closest together. The first and the latest always stay. */
function crowded(times: number[]): number {
  let best = 1;
  for (let i = 2; i < times.length - 1; i++) if (times[i + 1]! - times[i - 1]! < times[best + 1]! - times[best - 1]!) best = i;
  return best;
}

/** Earlier versions of one character, oldest first. */
export function past<T>(facts: Facts, id: string, unpack: (value: Value | undefined) => T | null): T[] {
  const start = prefix(facts.uid, id);
  return Object.keys(facts).filter((k) => k.startsWith(start)).sort((a, b) => Number(a.slice(start.length)) - Number(b.slice(start.length)))
    .flatMap((k) => unpack(facts[k]) ?? []);
}
