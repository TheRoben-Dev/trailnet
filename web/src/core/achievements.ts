import type { AchievementData, Facts, RawAchievement, See, Value } from "./types";

/** What the player ticked, and what Steam says. They're apart, so neither can ever overwrite the other. */
export const tickKey = (id: string): string => `ach/${id}`;
export const STEAM = "steam/";
export const steamKey = (id: string): string => `${STEAM}${id}`;

export interface Achievement {
  id: string; name: string; about?: string;
  /** Ticked by hand. */ ticked: boolean;
  /** Steam has it. The date it was earned, or true when Steam gives none. */ steam: string | true | null;
}
export interface AchievementGroup {
  id: string; name: string; items: Achievement[]; total: number; done: number;
  /** Not in `items`: what's beyond the player's progress, and what the game keeps secret until it's earned. */
  beyond: number; secret: number;
}
export interface Achievements {
  groups: AchievementGroup[]; done: number; total: number;
  /** What Steam has that isn't on the list. */ unlisted: number;
  manual?: string; version?: string; list?: AchievementData["list"];
  /** Finds a hidden one by its full name, so nothing comes up that the player didn't name. */
  named(name: string): { group: string; item: Achievement } | null;
}

export const isDone = (a: Achievement): boolean => a.ticked || a.steam !== null;
export const beyondKey = (group: string): string => `achievements/${group}/beyond`;
export const secretKey = (group: string): string => `achievements/${group}/secret`;
export const plainName = (name: string): string => name.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const tick = (ids: string[], done: boolean): Record<string, Value> => Object.fromEntries(ids.map((id) => [tickKey(id), done ? true : null]));

interface Context { see: See; facts: Facts; revealed: ReadonlySet<string>; visible(ref: string): boolean }

/** The only place that reads achievements with everything still in them. One the player has is never a spoiler. */
export function achievementsView(data: AchievementData, { see, facts, revealed, visible }: Context): Achievements {
  const safe = (raw: RawAchievement): Achievement => {
    const at = facts[steamKey(raw.id)];
    return { id: raw.id, name: raw.name, ...(raw.about ? { about: raw.about } : {}), ticked: facts[tickKey(raw.id)] === true, steam: typeof at === "string" || at === true ? at : null };
  };
  const hidden = new Map<string, { group: string; raw: RawAchievement }>();
  const groups = data.groups.map((g): AchievementGroup => {
    const items: Achievement[] = [], all = data.items.filter((i) => i.group === g.id);
    let beyond = 0, secret = 0;
    for (const raw of all) {
      const item = safe(raw), reached = see(raw.req) && (raw.refs ?? []).every(visible);
      if (isDone(item) || ((reached || revealed.has(beyondKey(g.id))) && (!raw.secret || revealed.has(secretKey(g.id))))) items.push(item);
      else {
        if (reached || revealed.has(beyondKey(g.id))) secret++;
        else beyond++;
        hidden.set(plainName(raw.name), { group: g.id, raw });
      }
    }
    return { id: g.id, name: g.name, items, total: all.length, done: items.filter(isDone).length, beyond, secret };
  });
  const listed = new Set(data.items.map((i) => steamKey(i.id)));
  return {
    groups, done: groups.reduce((n, g) => n + g.done, 0), total: groups.reduce((n, g) => n + g.total, 0),
    unlisted: Object.keys(facts).filter((k) => k.startsWith(STEAM) && !listed.has(k)).length, ...(data.manual ? { manual: data.manual } : {}), ...(data.version ? { version: data.version } : {}), ...(data.list ? { list: data.list } : {}),
    named: (name) => {
      const found = hidden.get(plainName(name));
      return found ? { group: found.group, item: safe(found.raw) } : null;
    },
  };
}
