import type { Hidden, Req, See } from "@core/types";
import type { Materials, RawUpgrades, Upgrades } from "./upgrade-types";

/** A tag that says who or what may be shown. Data without one is open, and null means the same. */
export const tag = (req: Req | null | undefined): Req | undefined => req ?? undefined;
export const hidden = (kind: string, id: string): Hidden => ({ t: "hidden", key: `${kind}:${id}` });

/** Material names wait for the place or the world they come from. How many are needed is no secret. */
export function upgradesView(raw: RawUpgrades, rarity: (cone: string) => number | undefined, see: See, revealed: ReadonlySet<string>): Upgrades {
  const { items, characters, cones, tables, coneTables, ...levels } = raw;
  const fill = (ids: string[], step: [index: number, count: number][]): Materials => step.map(([i, n]) => [ids[i]!, n]);
  return {
    ...levels,
    items: new Map(Object.entries(items).map(([id, i]) => [id, {
      id, rarity: i.rarity, kind: i.kind, name: see(tag(i.req)) || revealed.has(`item:${id}`) ? i.name : hidden("item", id),
      places: i.places.map((p, n) => (see(tag(p.req)) || revealed.has(`place:item-${id}-${n}`) ? p.name : hidden("place", `item-${id}-${n}`))),
    }])),
    character: (id) => {
      const [table, ids] = characters[id] ?? [-1, []];
      const cost = tables[table];
      return cost ? {
        ascend: cost.ascend.map((s) => fill(ids, s)),
        nodes: Object.fromEntries(Object.entries(cost.nodes).map(([k, n]) => [k, { ...n, steps: n.steps.map(([a, s]) => [a, fill(ids, s)]) }])),
      } : null;
    },
    cone: (id) => {
      const [table, ids] = cones[id] ?? [-1, []];
      const cost = coneTables[table], stars = rarity(id);
      return cost && stars ? { rarity: stars, ascend: cost.ascend.map((s) => fill(ids, s)) } : null;
    },
  };
}
