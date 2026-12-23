import type { Cone, GearSet, SafeCharacter, Shown } from "./types";

type Totals = Record<string, number>;
const at = (curve: SafeCharacter["base"], ascension: number, level: number, stat: string): number => {
  const [base = 0, step = 0] = curve?.[Math.min(ascension, curve.length - 1)]?.[stat] ?? [];
  return base + step * (level - 1);
};

/** Base HP, ATK and DEF of the character and light cone together, before any bonus. */
export function baseStats(character: SafeCharacter, shown: Shown, cone: Cone | undefined): Totals {
  return Object.fromEntries(["hp", "atk", "def", "spd"].map((stat) => [stat,
    at(character.base, shown.ascension, shown.level, stat)
    + (cone && shown.cone ? at(cone.base, shown.cone.ascension, shown.cone.level, stat) : 0)]));
}

export interface Line { label: string; value: number; percent: boolean }
const EXTRA: [property: string, label: string, always: boolean][] = [
  ["BreakDamageAddedRatioBase", "Break Effect", false], ["StatusProbabilityBase", "Effect Hit Rate", false],
  ["StatusResistanceBase", "Effect RES", false], ["HealRatioBase", "Outgoing Healing Boost", false],
  ["ElationDamageAddedRatioBase", "Elation", false],
];
const ELEMENTS: Record<string, string> = {
  Physical: "PhysicalAddedRatio", Fire: "FireAddedRatio", Ice: "IceAddedRatio", Lightning: "ThunderAddedRatio",
  Wind: "WindAddedRatio", Quantum: "QuantumAddedRatio", Imaginary: "ImaginaryAddedRatio",
};

/** The stat sheet outside battle: levels, light cone, relics, always-on set bonuses and stat traces. */
export function statSheet(character: SafeCharacter, shown: Shown, cone: Cone | undefined, sets: ReadonlyMap<string, GearSet>): Line[] {
  const base = baseStats(character, shown, cone);
  const add: Totals = {};
  const put = (property: string, value: number): void => { add[property] = (add[property] ?? 0) + value; };
  for (const [id, [property, value]] of Object.entries(character.traces ?? {})) if (shown.traces.includes(id.slice(-3))) put(property, value);
  for (const [p, v] of Object.entries((cone && shown.cone && cone.path === character.path && cone.stats[shown.cone.rank - 1]) || {})) put(p, v);
  const count = new Map<string, number>();
  for (const r of shown.relics) {
    put(r.main.property, r.main.value);
    for (const s of r.subs) put(s.property, s.value);
    count.set(r.set, (count.get(r.set) ?? 0) + 1);
  }
  for (const [id, n] of count) {
    const bonus = sets.get(id)?.bonus ?? [];
    for (const [i, pieces] of [2, 4].entries()) if (n >= pieces) for (const [p, v] of Object.entries(bonus[i] ?? {})) put(p, v);
  }
  const get = (p: string): number => add[p] ?? 0;
  const element = ELEMENTS[character.element];
  const lines: Line[] = [
    { label: "HP", value: base.hp! * (1 + get("HPAddedRatio")) + get("HPDelta"), percent: false },
    { label: "ATK", value: base.atk! * (1 + get("AttackAddedRatio")) + get("AttackDelta"), percent: false },
    { label: "DEF", value: base.def! * (1 + get("DefenceAddedRatio")) + get("DefenceDelta"), percent: false },
    { label: "SPD", value: base.spd! * (1 + get("SpeedAddedRatio")) + get("SpeedDelta"), percent: false },
    { label: "CRIT Rate", value: 0.05 + get("CriticalChanceBase"), percent: true },
    { label: "CRIT DMG", value: 0.5 + get("CriticalDamageBase"), percent: true },
    { label: "Energy Regeneration", value: 1 + get("SPRatioBase"), percent: true },
  ];
  if (element && get(element) > 0) lines.push({ label: `${character.element} DMG Boost`, value: get(element) + get("AllDamageTypeAddedRatio"), percent: true });
  for (const [property, label, always] of EXTRA) if (always || get(property) > 0) lines.push({ label, value: get(property), percent: true });
  return lines;
}

/** Speed outside battle, and what it would be without any relic, trace or bonus. Null for a character without data. */
export function speedOf(character: SafeCharacter, shown: Shown, cone: Cone | undefined, sets: ReadonlyMap<string, GearSet>): { base: number; now: number } | null {
  if (!character.base) return null;
  const now = statSheet(character, shown, cone, sets).find((l) => l.label === "SPD")!.value;
  return { base: baseStats(character, shown, cone).spd!, now };
}

/** Truncates like the game does, so numbers match the in-game sheet. */
export function show(value: number, percent: boolean): string {
  return percent ? `${(Math.floor(value * 1000 + 1e-6) / 10).toFixed(1)}%` : String(Math.floor(value + 1e-6));
}
