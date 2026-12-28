import type { Entity, Facts, See } from "@core/types";
import { GATHER, makePlan, usual } from "./plan";
import { hash, readSave } from "./save";
import type { Files, Item, Place, RawItem, Save, Spot, View, Way } from "./types";

/** What the player typed, and what the last save said. They're apart, and what was typed counts. */
export const haveKey = (id: string): string => `have/${id}`;
export const stockKey = (id: string): string => `stock/${id}`;
export const knowKey = (id: string): string => `know/${id}`;
export const wantKey = (id: string): string => `want/${id}`;
export const wayKey = (id: string): string => `way/${id}`;
export const glyphKey = (hex: string): string => `glyph/${hex}`;
/** A place the player wrote down, a base from a save, and the player's note on one of those. */
export const spotKey = (id: string): string => `spot/${id}`;
export const baseKey = (id: string): string => `base/${id}`;
export const noteKey = (id: string): string => `note/${id}`;
/** What the last save was, for the Sync page. */
export const SAVE = "save";
/** Everything a save brings in. Loading another one replaces all of it. */
const SYNCED = /^(?:stock|know|base)\//;
/** The server keeps texts up to 2,000 characters. */
export const NOTE = 1200;

const amount = (value: unknown): number | null => (typeof value === "number" && value >= 0 ? value : null);
const text = (value: unknown): string => (typeof value === "string" ? value : "");

export function parsed(value: unknown): Record<string, unknown> {
  try {
    const found: unknown = JSON.parse(text(value));
    return typeof found === "object" && found !== null ? found as Record<string, unknown> : {};
  } catch { return {}; }
}

function place(raw: Record<string, unknown>): Place | null {
  return typeof raw.code === "string" && /^[0-9A-F]{12}$/.test(raw.code) ? { code: raw.code, galaxy: amount(raw.galaxy) ?? 1 } : null;
}

function spots(facts: Facts): Spot[] {
  const found = Object.entries(facts).flatMap(([key, value]): Spot[] => {
    const [kind, id] = key.split("/");
    if (!id || value === null || (kind !== "spot" && kind !== "base")) return [];
    const raw = parsed(value), synced = kind === "base", more = synced ? parsed(facts[noteKey(id)]) : raw;
    return [{
      id, synced, base: synced || raw.base === true, name: text(raw.name), place: place(raw), kind: text(more.kind), note: text(more.note),
      freighter: raw.freighter === true, parts: amount(raw.parts) ?? 0, at: amount(raw.at) ?? 0,
    }];
  });
  return found.sort((a, b) => Number(b.freighter) - Number(a.freighter) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export function makeView(files: Record<string, unknown>, { see, facts }: { see: See; facts: Facts }): View {
  const raw = files as unknown as Files;
  // Whoever has something, or wrote down how much of it they have, knows its name.
  const met = (i: RawItem): boolean => see(i.req) || (amount(facts[haveKey(i.id)]) ?? 0) > 0 || (amount(facts[stockKey(i.id)]) ?? 0) > 0 || facts[knowKey(i.id)] === true;
  const items = new Map(raw.things.items.filter(met).map((i): [string, Item] => {
    const { id, name, group, kind, value, image, colour, symbol } = i, typed = amount(facts[haveKey(id)]), stock = amount(facts[stockKey(id)]);
    return [id, { id, name, group, kind, value, image, colour, ...(symbol ? { symbol } : {}), ...(i.text && see(i.textReq) ? { text: i.text } : {}), have: typed ?? stock ?? 0, synced: typed === null && stock !== null, known: facts[knowKey(id)] === true }];
  }));
  const item = (id: string): Item | null => items.get(id) ?? null;
  const open = (w: Way): boolean => items.has(w.out) && w.from.every(([id]) => items.has(id));
  const made = new Map<string, Way[]>(), used = new Map<string, Way[]>();
  const push = (map: Map<string, Way[]>, id: string, way: Way): void => { const list = map.get(id); if (list) list.push(way); else map.set(id, [way]); };
  for (const w of raw.things.ways) {
    push(made, w.out, w);
    for (const [id] of w.from) push(used, id, w);
  }
  const ways = (id: string): { ways: Way[]; held: number } => {
    const all = made.get(id) ?? [], shown = all.filter(open);
    return { ways: shown, held: all.length - shown.length };
  };
  const chosen = (id: string): Way | null => {
    const known = item(id), list = ways(id).ways, own = facts[wayKey(id)];
    if (!known || own === GATHER) return null;
    return list.find((w) => w.id === own) ?? usual(known, list);
  };
  const wanted = Object.entries(facts).flatMap(([key, n]) => {
    const known = key.startsWith("want/") ? item(key.slice(5)) : null;
    return known && typeof n === "number" && n > 0 ? [{ item: known, count: n }] : [];
  }).sort((a, b) => a.item.name.localeCompare(b.item.name));

  return {
    version: raw.things.version, items: [...items.values()], hidden: raw.things.items.length - items.size,
    item, ways, uses: (id) => (used.get(id) ?? []).filter(open), chosen, wanted, plan: makePlan(wanted, item, chosen),
    glyphs: raw.glyphs.map((g) => ({ ...g, known: facts[glyphKey(g.hex)] === true })),
    spots: spots(facts),
    news: raw.news.map(({ id, title, at, url, added, req }) => (see(req) ? { id, title, at, url, added } : { id, title: "A new update", at, url, added: [] })),
    read: (bytes) => { const save = readSave(bytes, raw.save); return save && { save, ...changes(raw, facts, save) }; },
  };
}

/** Only the save's own facts change, and glyphs are only ever added. What the player typed or wrote stays. */
function changes(raw: Files, facts: Facts, save: Save): { changes: Record<string, string | number | true | null>; things: number } {
  const now: Record<string, string | number | true> = {}, known = new Set(save.known);
  let things = 0;
  for (const i of raw.things.items) {
    const total = i.codes.reduce((n, c) => n + (save.stock[c] ?? 0), 0);
    if (total > 0) { now[stockKey(i.id)] = total; things++; }
    if (i.codes.some((c) => known.has(c))) now[knowKey(i.id)] = true;
  }
  for (const { id, place: at, ...b } of save.bases) now[baseKey(id)] = JSON.stringify({ ...b, ...at });
  raw.glyphs.forEach((g, n) => { if (save.glyphs & (1 << n)) now[glyphKey(g.hex)] = true; });
  now[SAVE] = JSON.stringify({ name: save.name, hours: save.hours, units: save.units, nanites: save.nanites, quicksilver: save.quicksilver, things, bases: save.bases.length, at: Date.now() });
  const gone = Object.keys(facts).filter((k) => SYNCED.test(k) && !(k in now));
  return { changes: { ...Object.fromEntries(gone.map((k) => [k, null])), ...now }, things };
}

/** Forgets what came from a save, except the glyphs: the player has those. */
export const forget = (facts: Facts): Record<string, null> => Object.fromEntries(Object.keys(facts).filter((k) => SYNCED.test(k) || k === SAVE).map((k) => [k, null]));

export const newSpot = (name: string): string => hash(`${name}/${Date.now()}/${Math.random()}`);

export function matches(items: Item[], query: string): Item[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean), whole = words.join(" ");
  const rank = (i: Item): number => { const name = i.name.toLowerCase(); return name === whole ? 0 : name.startsWith(whole) ? 1 : name.includes(whole) ? 2 : 3; };
  return items.filter((i) => words.every((w) => `${i.name} ${i.kind} ${i.symbol ?? ""}`.toLowerCase().includes(w))).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

export function entities(files: Record<string, unknown>): Entity[] {
  return (files as unknown as Files).things.items.map((i): Entity => ({
    kind: "item", id: i.id, name: i.name, to: `/nms/recipes/${i.id}`, label: i.kind || "Item", ...(i.symbol ? { keywords: i.symbol } : {}),
    ...(i.image ? { icon: `/data/assets/nms/${i.image}` } : {}), ...(i.req ? { req: i.req } : {}),
  }));
}
