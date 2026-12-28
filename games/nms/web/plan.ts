import type { Item, Need, Plan, Step, Wanted, Way } from "./types";

/** Gathering is always possible, so a plan never fails. This is the value of `way/<id>` for it. */
export const GATHER = "gather";

/** What a player most likely does: craft what can only be crafted, and gather what can be found. Refining is a choice, since it needs a machine and time. */
export function usual(item: Item, ways: Way[]): Way | null {
  if (item.group === "material") return null;
  return ways.find((w) => w.how === "craft") ?? (item.group === "food" ? ways.filter((w) => w.how === "cook").at(0) ?? null : null);
}

/**
 * Goes from what's wanted down to what has to be gathered. What the player has counts first, and what one run makes too much of goes into the next.
 * `chosen` may lead in a circle, because refining can turn things back. A thing that's already being made further up is gathered instead.
 */
export function makePlan(wanted: Wanted[], item: (id: string) => Item | null, chosen: (id: string) => Way | null): Plan {
  const stock = new Map<string, number>(), gather = new Map<string, [amount: number, have: number]>(), steps = new Map<string, { way: Way; runs: number }>();
  const need = (id: string, amount: number, above: ReadonlySet<string>, own: boolean): void => {
    const known = item(id), kept = stock.get(id) ?? (known?.have ?? 0), way = above.has(id) ? null : chosen(id), used = own && way ? 0 : Math.min(kept, amount);
    const left = amount - used;
    if (!way) {
      const [so, far] = gather.get(id) ?? [0, 0];
      gather.set(id, [so + amount, far + used]);
      stock.set(id, kept - used);
      return;
    }
    stock.set(id, kept - used);
    if (left === 0) return;
    const runs = Math.ceil(left / way.n), next = new Set(above).add(id);
    for (const [part, n] of way.from) need(part, n * runs, next, false);
    stock.set(id, (stock.get(id) ?? 0) + runs * way.n - left);
    const seen = steps.get(id);
    if (seen) seen.runs += runs;
    else steps.set(id, { way, runs });
  };
  for (const w of wanted) need(w.item.id, w.count, new Set(), true);
  const list = [...gather].flatMap(([id, [amount, have]]): Need[] => { const known = item(id); return known ? [{ item: known, amount, have, missing: amount - have }] : []; });
  return {
    gather: list.sort((a, b) => Number(a.missing === 0) - Number(b.missing === 0) || a.item.name.localeCompare(b.item.name)),
    steps: sorted(steps, wanted.map((w) => w.item.id)).flatMap((id): Step[] => { const known = item(id), s = steps.get(id)!; return known ? [{ item: known, way: s.way, runs: s.runs, amount: s.runs * s.way.n }] : []; }),
    time: [...steps.values()].reduce((n, s) => n + s.runs * s.way.time, 0),
  };
}

/** Every step after the ones it needs, for one wanted thing after another. */
function sorted(steps: ReadonlyMap<string, { way: Way }>, wanted: string[]): string[] {
  const out: string[] = [], done = new Set<string>();
  const visit = (id: string): void => {
    if (done.has(id) || !steps.has(id)) return;
    done.add(id);
    for (const [part] of steps.get(id)!.way.from) visit(part);
    out.push(id);
  };
  wanted.forEach(visit);
  return out;
}

export function duration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
}
