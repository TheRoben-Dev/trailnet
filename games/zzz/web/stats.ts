import type { Cone, Gear, SafeCharacter, Shown } from "./types";
import type { DiscSet } from "./types";
import { scale } from "./showcase";

type Totals = Record<string, number>;
const TEN = 10_000;

/** An agent's own stats at their level, before W-Engine and discs. The game rounds each one down. */
export function baseStats({ stats }: SafeCharacter, shown: Shown): Totals {
  return Object.fromEntries(Object.entries(stats.base).map(([id, base]) => [id, Math.floor(
    base + ((stats.growth[id] ?? 0) * (shown.level - 1)) / TEN + (stats.promotion[shown.ascension]?.[id] ?? 0) + (stats.core[shown.core]?.[id] ?? 0) + 1e-6)]));
}

/** The two stats of a W-Engine, or null for one whose growth isn't known. */
export function engineStats(cone: Cone, worn: NonNullable<Shown["cone"]>, gear: Gear): Totals | null {
  const level = gear.rates?.level[cone.rarity]?.[worn.level], star = gear.rates?.star[cone.rarity]?.[worn.ascension];
  if (level === undefined || !star) return null;
  return {
    [cone.main[0]]: Math.floor(cone.main[1] * (1 + level / TEN + star[0] / TEN) + 1e-6),
    [cone.second[0]]: Math.floor(cone.second[1] * (1 + star[1] / TEN) + 1e-6),
  };
}

export interface Line { label: string; value: number; percent: boolean }
const ELEMENTS: Record<string, string> = { Physical: "31503", Fire: "31603", Ice: "31703", Electric: "31803", Ether: "31903", Wind: "32303" };

/** The stat sheet outside battle: levels, W-Engine, discs, and the bonuses of two discs. */
export function statSheet(character: SafeCharacter, shown: Shown, cone: Cone | undefined, sets: ReadonlyMap<string, DiscSet>, gear: Gear): Line[] {
  const base = baseStats(character, shown);
  const add: Totals = {};
  const put = (property: string, value: number): void => { add[property] = (add[property] ?? 0) + value; };
  for (const [p, v] of Object.entries((cone && shown.cone && engineStats(cone, shown.cone, gear)) || {})) put(p, scale(gear, p, v));
  const count = new Map<string, number>();
  for (const d of shown.discs) {
    put(d.main.property, d.main.value);
    for (const s of d.subs) put(s.property, s.value);
    count.set(d.set, (count.get(d.set) ?? 0) + 1);
  }
  for (const [id, n] of count) if (n >= 2) for (const [p, v] of Object.entries(sets.get(id)?.bonus ?? {})) put(p, scale(gear, p, v));
  const get = (p: string): number => add[p] ?? 0, own = (p: string): number => base[p] ?? 0;
  const element = ELEMENTS[character.element];
  const lines: Line[] = [
    { label: "HP", value: own("11101") * (1 + get("11102")) + get("11103"), percent: false },
    { label: "ATK", value: (own("12101") + get("12101")) * (1 + get("12102")) + get("12103"), percent: false },
    { label: "DEF", value: own("13101") * (1 + get("13102")) + get("13103"), percent: false },
    { label: "Impact", value: own("12201") * (1 + get("12202")), percent: false },
    { label: "CRIT Rate", value: own("20101") / TEN + get("20103"), percent: true },
    { label: "CRIT DMG", value: own("21101") / TEN + get("21103"), percent: true },
    { label: "Anomaly Mastery", value: own("31401") * (1 + get("31402")), percent: false },
    { label: "Anomaly Proficiency", value: own("31201") + get("31203"), percent: false },
    { label: "PEN Ratio", value: own("23101") / TEN + get("23103"), percent: true },
    { label: "Energy Regen", value: (own("30501") / 100) * (1 + get("30502")), percent: false },
  ];
  if (get("23203") > 0) lines.push({ label: "PEN", value: get("23203"), percent: false });
  if (element && get(element) > 0) lines.push({ label: `${character.element} DMG Bonus`, value: get(element), percent: true });
  return lines;
}

/** Rounds down like the game does. Energy Regen is the only plain number with decimals. */
export function show({ label, value, percent }: Line): string {
  if (percent) return `${(Math.floor(value * 1000 + 1e-6) / 10).toFixed(1)}%`;
  return label === "Energy Regen" ? (Math.floor(value * 100 + 1e-6) / 100).toFixed(2) : String(Math.floor(value + 1e-6));
}
