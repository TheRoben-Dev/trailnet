import type { Ingredient } from "./types";

/** What comes out of the pot: the ingredients in it, and the effects that at least two of them share. */
export interface Potion { of: Ingredient[]; effects: string[]; /** Drink it, or put it on a blade. */ poison: boolean }

const BAD = /^(Damage|Ravage|Lingering|Weakness|Slow|Paralysis|Fear|Frenzy)/;
export const harmful = (effect: string): boolean => BAD.test(effect);

/** The effects these make together. The game wants every ingredient to add something. */
export function mix(of: Ingredient[]): Potion | null {
  const count = new Map<string, number>();
  for (const i of of) for (const e of new Set(i.effects)) count.set(e, (count.get(e) ?? 0) + 1);
  const effects = [...count].filter(([, n]) => n > 1).map(([e]) => e).sort();
  if (effects.length === 0 || !of.every((i) => i.effects.some((e) => effects.includes(e)))) return null;
  return { of, effects, poison: effects.filter(harmful).length * 2 > effects.length };
}

/** Every potion of two or three of these. A third ingredient only counts when it brings an effect that no two of the others make already. */
export function brew(have: Ingredient[], wanted?: string): Potion[] {
  const out: Potion[] = [], pairs = new Map<string, Potion>();
  for (let a = 0; a < have.length; a++) for (let b = a + 1; b < have.length; b++) {
    const p = mix([have[a]!, have[b]!]);
    if (p) { pairs.set(`${a},${b}`, p); out.push(p); }
  }
  for (let a = 0; a < have.length; a++) for (let b = a + 1; b < have.length; b++) for (let c = b + 1; c < have.length; c++) {
    const p = mix([have[a]!, have[b]!, have[c]!]);
    const least = Math.max(...[`${a},${b}`, `${a},${c}`, `${b},${c}`].map((k) => pairs.get(k)?.effects.length ?? 0));
    if (p && p.effects.length > least) out.push(p);
  }
  return out.filter((p) => !wanted || p.effects.includes(wanted)).sort((x, y) => y.effects.length - x.effects.length || x.of.length - y.of.length || x.of[0]!.name.localeCompare(y.of[0]!.name));
}
