import { pointKey, Progress } from "@core/progress";
import type { Entity, Facts, ProgressData, See, Value } from "@core/types";
import type { Catalyst, Exotic, Files, Live, Profile, RawTriumph, Seal, Triumph, View, Weapon } from "./types";

/** Ticked by hand, and what Bungie says. They're apart, so neither can ever overwrite the other. */
export const doneKey = (id: string): string => `t/${id}`;
export const recordKey = (id: string): string => `s/${id}`;
export const ownKey = (id: string): string => `own/${id}`;
export const hasKey = (id: string): string => `has/${id}`;
export const weekKey = (id: string): string => `week/${id}`;
export const beyondKey = (seal: string): string => `titles/${seal}/beyond`;
export const secretKey = (seal: string): string => `titles/${seal}/secret`;

const DAY = 86_400_000, TUESDAY = Date.UTC(2024, 0, 2, 17);
/** The week starts on Tuesday at 17:00 UTC, all year round. Xûr comes on Friday at the same time and stays until it ends. */
export const weekStart = (now: number): number => TUESDAY + Math.floor((now - TUESDAY) / (7 * DAY)) * 7 * DAY;
export const weekEnd = (now: number): number => weekStart(now) + 7 * DAY;
export const xurComes = (now: number): number => weekStart(now) + 3 * DAY;
/** A tick for this week is the day the week began, so next week it's no longer one. */
export const weekMark = (now: number): string => new Date(weekStart(now)).toISOString().slice(0, 10);

const state = (id: string, facts: Facts): { done: boolean; synced: boolean; share: number } => {
  const said = facts[recordKey(id)], synced = said === true, done = synced || facts[doneKey(id)] === true;
  return { done, synced, share: done ? 100 : typeof said === "number" ? said : 0 };
};

export function makeView(files: Record<string, unknown>, { see, facts, revealed }: { see: See; facts: Facts; revealed: ReadonlySet<string> }): View {
  const raw = files as unknown as Files, progress = new Progress(files.progress as ProgressData, facts);
  const seals = raw.titles.seals.map(({ items: all, ...s }): Seal => {
    let beyond = 0, secret = 0;
    const shown = all.flatMap(({ req, secret: kept, ...t }: RawTriumph): Triumph[] => {
      const now = state(t.id, facts);
      // Whoever has done it knows what it says.
      if (!now.done && !see(req) && !revealed.has(beyondKey(s.id))) { beyond++; return []; }
      if (!now.done && kept && !revealed.has(secretKey(s.id))) { secret++; return []; }
      return [{ ...t, ...now }];
    });
    const asked = all.filter((t) => !t.gild), done = asked.filter((t) => state(t.id, facts).done).length;
    return { ...s, items: shown.filter((t) => !t.gild), gilding: shown.filter((t) => t.gild), total: asked.length, done, earned: done === asked.length || state(s.record, facts).done, beyond, secret };
  });
  const near = seals.filter((s) => !s.earned && !s.during && s.done > 0).sort((a, b) => b.done / b.total - a.done / a.total || a.total - b.total)[0] ?? null;

  const byItem = new Map<string, Exotic>();
  const exotics = raw.exotics.items.map(({ got, catalyst: c, ...e }): Exotic => {
    const synced = got.some((g) => facts[hasKey(g)] === true);
    const now = c && state(c.id, facts);
    const catalyst: Catalyst | null = c && now && (see(c.req) || now.done) ? { id: c.id, about: c.about, how: c.how, goals: c.goals, ...now } : null;
    const item = { ...e, synced, done: synced || facts[ownKey(e.id)] === true, catalyst };
    byItem.set(e.id, item);
    return item;
  }).sort((a, b) => sorted(a.name).localeCompare(sorted(b.name)));

  return {
    groups: raw.titles.groups, seals, near, exoticGroups: raw.exotics.groups, exotics,
    weapons: raw.weapons.items, perks: raw.weapons.perks, elements: raw.weapons.elements, week: raw.week, news: raw.news,
    live: (l): Live => ({
      raids: raw.week.raids.filter((r) => r.milestone && r.milestone in l.milestones).map((r) => r.id),
      xur: l.xur && l.xur.flatMap((id) => byItem.get(id) ?? []),
    }),
    read: (p) => read(raw, facts, p),
    proof: () => {
      const found = Object.entries(raw.proof).flatMap(([record, point]) => (facts[recordKey(record)] === true ? progress.point(point) ?? [] : [])).filter((p) => !progress.done.has(p.id)).sort((a, b) => a.order - b.order);
      const chapters = new Map(progress.data.chapters.map((c) => [c.id, c.title]));
      const ids = [...new Set(found.flatMap((p) => [...progress.missingBefore(p.id), p.id]))];
      return { titles: [...new Set(found.map((p) => (p.kind === "past" ? p.title : chapters.get(p.chapter ?? "") ?? p.title)))], ids };
    },
  };
}
const sorted = (name: string): string => name.replace(/^The /, "");

/** What has to change so that the facts say what the profile says. Ticks made by hand have keys of their own and stay. */
function read(raw: Files, facts: Facts, p: Profile): Record<string, true | number | null> {
  const now: Record<string, true | number> = {}, has = new Set(p.items);
  const records = [...raw.titles.seals.flatMap((s) => [s.record, ...s.items.map((t) => t.id)]), ...raw.exotics.items.flatMap((e) => e.catalyst?.id ?? []), ...Object.keys(raw.proof)];
  for (const id of records) if (p.records[id] !== undefined) now[recordKey(id)] = p.records[id];
  for (const got of raw.exotics.items.flatMap((e) => e.got)) if (has.has(got)) now[hasKey(got)] = true;
  const gone = Object.keys(facts).filter((k) => /^(s|has)\//.test(k) && !(k in now));
  return { ...Object.fromEntries(gone.map((k) => [k, null])), ...now };
}

export const markDone = (ids: string[]): Record<string, Value> => Object.fromEntries(ids.map((id) => [pointKey(id), true]));

/** Weapons that can roll all of these perks at once, so each in a column of its own. */
export function canRoll(weapon: Weapon, wanted: readonly string[]): boolean {
  const fits = (left: readonly string[], columns: string[][]): boolean =>
    left.length === 0 || columns.some((c, i) => c.includes(left[0]!) && fits(left.slice(1), columns.filter((_, at) => at !== i)));
  return fits(wanted, weapon.perks);
}

/** "3 days, 4 h", "4 h", "12 min". Never zero, because it isn't over yet. */
export function left(until: number, now: number): string {
  const minutes = Math.max(1, Math.ceil((until - now) / 60_000)), hours = Math.floor(minutes / 60), days = Math.floor(hours / 24);
  if (days > 0) return `${days} ${days === 1 ? "day" : "days"}${hours % 24 ? `, ${hours % 24} h` : ""}`;
  return hours > 0 ? `${hours} h${hours < 6 && minutes % 60 ? ` ${minutes % 60} min` : ""}` : `${minutes} min`;
}

/** A Bungie Name as the server wants it, or null. Spaces around the name are easy to copy by accident. */
export function bungieName(text: string): string | null {
  const found = /^\s*([^/#]{1,26}?)\s*#\s*(\d{1,4})\s*$/.exec(text);
  return found ? `${found[1]!}#${found[2]!}` : null;
}

export function entities(files: Record<string, unknown>): Entity[] {
  const { titles, exotics, weapons } = files as unknown as Files, icon = (i: string | null): { icon?: string } => (i ? { icon: `/data/assets/destiny2/${i}` } : {});
  return [
    ...titles.seals.map((s): Entity => ({ kind: "seal", id: s.id, name: s.name, to: `/destiny2/titles/${s.id}`, label: "Title", keywords: s.title, ...icon(s.icon) })),
    ...exotics.items.map((e): Entity => ({ kind: "exotic", id: e.id, name: e.name, to: `/destiny2/exotics/${e.id}`, label: "Exotic", keywords: e.kind, ...icon(e.icon) })),
    ...weapons.items.map((w): Entity => ({ kind: "weapon", id: w.id, name: w.name, to: `/destiny2/weapons/${w.id}`, label: "Weapon", keywords: w.kind, ...icon(w.icon) })),
  ];
}
