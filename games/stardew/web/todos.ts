import { dayName, harvest, nextSeason } from "./calc";
import type { Season, Thing, View } from "./types";
import { birthdays, forSale } from "./view";

export const thingTo = (t: Thing): string => `/stardew/collection/${t.id}`;
/** "6:00 AM – 7:00 PM" as people say it. */
export const hours = (time: string): string => (time === "6:00 AM – 2:00 AM" ? "All day" : time.replaceAll(":00", "").replaceAll("AM", "am").replaceAll("PM", "pm").replaceAll("–", "to").replaceAll("12 am", "midnight").replaceAll("12 pm", "noon"));

export interface Todo { key: string; image: string; title: string; text: string; to: string }
export const soon = (days: number): string => (days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);

/** When a fish bites. */
const bite = (t: Thing): string[] => [...(t.time ? [hours(t.time)] : []), ...(t.weather ? [t.weather === "rainy" ? "only in rain" : "only when it's dry"] : [])];

/** What's worth doing before the season ends: birthdays first, then what bundles still need, then fish that leave. Trees take a month, so their fruit isn't here. */
export function todos(view: View): Todo[] {
  const { now } = view, next = nextSeason(now.season), leaving = (s?: Season[]): boolean => s !== undefined && s.length > 0 && s.includes(now.season) && !s.includes(next);
  const out = new Map<string, Todo>(), add = (t: Todo): void => { if (!out.has(t.key)) out.set(t.key, t); };
  for (const { person: p, days } of birthdays(view, 3)) {
    add({ key: p.id, image: p.image, title: `${p.name}'s birthday is ${soon(days)}`, text: p.loves.length ? `Loves ${p.loves.slice(0, 3).join(", ").replace(/, ([^,]*)$/, " and $1")}` : "Any good gift counts eight times", to: `/stardew/villagers/${p.id}` });
  }
  for (const b of view.rooms.flatMap((r) => r.bundles).filter((x) => !x.done)) {
    for (const s of b.slots.filter((x) => !x.got && x.thing && x.thing.kind !== "fruit" || view.crops.some((c) => !x.got && c.name === x.name))) {
      const t = s.thing!, crop = view.crops.find((c) => c.name === s.name), grown = crop && forSale(view, crop, now) && !crop.seasons.includes(next) ? harvest(crop, now, 0, 1) : null, many = s.count > 1 ? `${s.count} ` : "";
      if (grown) add({ key: t.id, image: t.image, title: `Plant ${s.name.toLowerCase()} by ${dayName(now.season, grown.lastDay)}`, text: `Ripe on ${dayName(now.season, grown.ripe)} if you plant it today. The ${b.name} bundle needs ${many || "one"}`.trim(), to: thingTo(t) });
      else if (!crop && leaving(t.seasons)) add({ key: t.id, image: t.image, title: `${t.group === "fish" ? "Catch" : "Find"}: ${many}${s.name}`, text: `${[t.where.slice(0, 3).join(", "), ...bite(t)].join(" · ")}. For the ${b.name} bundle`, to: thingTo(t) });
    }
  }
  for (const t of view.group("fish").things.filter((f) => !f.got && !f.pot && leaving(f.seasons))) {
    add({ key: t.id, image: t.image, title: `Catch: ${t.name}`, text: [t.where.join(", "), ...bite(t)].join(" · "), to: thingTo(t) });
  }
  return [...out.values()];
}
