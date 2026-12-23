import { STEAM } from "@core/achievements";
import { pointKey, Progress } from "@core/progress";
import type { Entity, Facts, ProgressData, See } from "@core/types";
import { dropsView } from "./drops";
import type { Files, Group, Hunt, Item, Live, Mode, Profile, RawHunt, RawItem, Skill, System, Trader, View } from "./types";

/** Ticked by hand, and what the game's profile says. They're apart, so neither can ever overwrite the other. */
export const ownKey = (id: string): string => `own/${id}`;
export const rankKey = (id: string): string => `rank/${id}`;
export const spotKey = (tag: string): string => `spot/${tag}`;
export const nodeKey = (tag: string): string => `node/${tag}`;
export const skillKey = (id: string): string => `skill/${id}`;
export const OFFICIAL = "mastery-rank", OPERATOR = "operator";
const NORMAL = 1, STEEL = 2;
const TIERS = ["", "Lith", "Meso", "Neo", "Axi", "Requiem", "Omnia"];
export const TIER_NAMES: readonly string[] = TIERS.slice(1);

/** How far some affinity gets a thing. Weapons need half of what everything else needs. */
export const rankOf = (xp: number, each: number, cap: number): number => Math.min(cap, Math.floor(Math.sqrt(xp / (each === 200 ? 1000 : 500))));
/** The mastery a rank starts at. After 30 come the Legendary ranks, which are all the same size. */
export const startOf = (rank: number): number => (rank <= 30 ? 2500 * rank ** 2 : 2_250_000 + 147_500 * (rank - 30));
export function masteryRank(points: number): number {
  return points < startOf(30) ? Math.floor(Math.sqrt(points / 2500)) : 30 + Math.floor((points - startOf(30)) / 147_500);
}
export const rankName = (rank: number): string => (rank > 30 ? `Legendary ${rank - 30}` : `Mastery Rank ${rank}`);

const number = (value: unknown): number => (typeof value === "number" ? value : 0);
const plain = (code: string): string => code.replace(/^(MT|SORTIE_MODIFIER|SORTIE_BOSS)_/, "").toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** What the player may see of one thing, with how far they are. */
function shown({ req: _, ways, ...raw }: RawItem, facts: Facts, see: See): Item {
  const reached = number(facts[rankKey(raw.id)]), ticked = facts[ownKey(raw.id)] === true;
  const done = ticked || reached >= raw.cap;
  return { ...raw, have: ticked ? raw.cap : Math.min(raw.cap, reached), done, synced: reached >= raw.cap, ways: ways.filter((w) => see(w.req)).map((w) => w.text) };
}

export function makeView(files: Record<string, unknown>, { see, facts }: { see: See; facts: Facts }): View {
  const raw = files as unknown as Files, progress = new Progress(files.progress as ProgressData, facts);
  // Whoever has levelled something or been somewhere knows its name.
  const items = new Map<string, Item>(), groups = raw.mastery.groups.map((g): Group => {
    const all = raw.mastery.items.filter((i) => i.group === g.id);
    const list = all.filter((i) => see(i.req) || facts[ownKey(i.id)] === true || number(facts[rankKey(i.id)]) > 0).map((i) => shown(i, facts, see));
    for (const i of list) items.set(i.id, i);
    return { ...g, items: list.sort((a, b) => a.name.localeCompare(b.name)), hidden: all.length - list.length, done: list.filter((i) => i.done).length };
  });

  const systems = new Map<string, System>();
  let hiddenSpots = 0;
  for (const [tag, n] of Object.entries(raw.nodes.nodes)) {
    if (n.exp === 0) continue;
    const synced = number(facts[nodeKey(tag)]), been = synced | number(facts[spotKey(tag)]);
    if (!see(n.req) && been === 0) { hiddenSpots++; continue; }
    const system = systems.get(n.system) ?? { name: n.system, spots: [] };
    system.spots.push({ tag, name: n.name, exp: n.exp, normal: (been & NORMAL) > 0, steel: (been & STEEL) > 0, synced });
    systems.set(n.system, system);
  }
  const skills = raw.mastery.skills.flatMap((s): Skill[] => {
    const rank = number(facts[skillKey(s.id)]);
    return see(s.req) || rank > 0 ? [{ id: s.id, name: s.name, group: s.group, rank }] : [];
  });

  const points = [...items.values()].reduce((n, i) => n + i.have * i.each, 0) + skills.reduce((n, s) => n + s.rank * 1500, 0)
    + [...systems.values()].flatMap((s) => s.spots).reduce((n, s) => n + s.exp * (Number(s.normal) + Number(s.steel)), 0);
  const official = typeof facts[OFFICIAL] === "number" ? facts[OFFICIAL] : null, rank = masteryRank(points);

  const node = (tag: string): string | null => {
    const n = raw.nodes.nodes[tag];
    return n && see(n.req) ? `${n.name}${n.system ? `, ${n.system}` : ""}` : null;
  };
  const mission = (code: string | null): string => (code ? raw.nodes.missions[code] ?? plain(code) : "Void Storm");
  const hunt = (h: RawHunt | null, now: number): Hunt | null => h && h.until > now ? {
    boss: raw.nodes.bosses[h.boss]?.[0] ?? null, until: h.until,
    missions: h.missions.map((m) => {
      const [name, about] = m.modifier ? raw.nodes.modifiers[m.modifier] ?? [plain(m.modifier), ""] : [null, ""];
      return { place: node(m.node) ?? "A place beyond your trail", mission: mission(m.mission), modifier: name, about };
    }),
  } : null;
  const trader = (t: { node: string; from: number; until: number; stock: [string, number, number][] } | null, now: number): Trader | null => t && t.until > now ? {
    place: node(t.node) ?? "A relay", from: t.from, until: t.until, listed: t.stock.length > 0,
    stock: t.stock.flatMap(([id, ducats, credits]) => { const item = items.get(id); return item ? [{ item, ducats, credits }] : []; }),
  } : null;

  const proven = (): string[] => {
    const nodes = Object.entries(raw.nodes.nodes).flatMap(([tag, n]) => (n.proves && number(facts[nodeKey(tag)]) > 0 ? [n.proves] : []));
    const steam = Object.keys(facts).flatMap((k) => (k.startsWith(STEAM) ? raw.proof.steam[k.slice(STEAM.length)] ?? [] : []));
    return [...new Set([...nodes, ...steam, ...(facts[OPERATOR] === 1 ? [raw.proof.operator] : [])])];
  };

  const news = raw.news.map(({ id, title, at, url, added, req }) => {
    const open = added.filter((a) => see(a.req));
    return { id, title: see(req) ? title : "A new update", at, url, added: open.map((a) => a.text), hidden: added.length - open.length };
  });

  return {
    news, groups, systems: [...systems.values()].sort((a, b) => a.name.localeCompare(b.name)), hiddenSpots, skills, points, rank, floor: startOf(rank), next: startOf(rank + 1), official,
    item: (id) => items.get(id) ?? null,
    live: (l, now): Live => {
      const running = l.fissures.filter((f) => f.from <= now && f.until > now);
      const fissures = running.flatMap((f) => {
        const place = node(f.node), mode: Mode = f.storm ? "storm" : f.hard ? "steel" : "normal";
        return place ? [{ id: f.id, tier: TIERS[f.tier] ?? `Tier ${f.tier}`, mission: mission(f.mission), place, mode, until: f.until }] : [];
      });
      // Even the name of this hunt is a part of the story.
      const archon = see("q18") ? hunt(l.archon, now) : l.archon && "beyond";
      return { fissures, hidden: running.length - fissures.length, sortie: hunt(l.sortie, now), archon, trader: trader(l.trader, now) };
    },
    drops: dropsView(raw.drops, see, [...items.values()]),
    read: (p) => read(raw, facts, p),
    proof: () => {
      const found = proven().flatMap((id) => progress.point(id) ?? []).filter((p) => !progress.done.has(p.id)).sort((a, b) => a.order - b.order);
      const ids = [...new Set(found.flatMap((p) => [...progress.missingBefore(p.id), p.id]))];
      return { titles: found.map((p) => p.title), ids };
    },
  };
}

/** What has to change so that the facts say what the profile says. Ticks made by hand have keys of their own and stay. */
function read(raw: Files, facts: Facts, p: Profile): Record<string, number | null> {
  const now: Record<string, number> = { [OFFICIAL]: p.rank, [OPERATOR]: p.operator ? 1 : 0 };
  for (const i of raw.mastery.items) {
    const rank = rankOf(p.xp[i.id] ?? 0, i.each, i.cap);
    if (rank > 0) now[rankKey(i.id)] = rank;
  }
  for (const [tag, runs] of Object.entries(p.nodes)) if (raw.nodes.nodes[tag]) now[nodeKey(tag)] = runs;
  for (const s of raw.mastery.skills) if (p.skills[s.id]) now[skillKey(s.id)] = p.skills[s.id]!;
  const gone = Object.keys(facts).filter((k) => /^(rank|node)\//.test(k) && !(k in now));
  return { ...Object.fromEntries(gone.map((k) => [k, null])), ...now };
}

export const markDone = (ids: string[]): Record<string, true> => Object.fromEntries(ids.map((id) => [pointKey(id), true]));

/** The account id in whatever the player pasted: the id itself, the page with their account's data, or a line of the game's log. */
export function accountId(text: string): string | null {
  const named = /"user_id"\s*:\s*"([0-9a-f]{24})"/i.exec(text) ?? /Logged in .*\(([0-9a-f]{24})\)/i.exec(text);
  const found = named ? [named[1]!] : [...new Set(text.match(/(?<![0-9a-f])[0-9a-f]{24}(?![0-9a-f])/gi) ?? [])];
  return found.length === 1 ? found[0]!.toLowerCase() : null;
}

/** "42 min", "3 h 5 min", "2 days". Never zero, because the thing is still there. */
export function left(until: number, now: number): string {
  const minutes = Math.max(1, Math.ceil((until - now) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h${minutes % 60 && minutes < 600 ? ` ${minutes % 60} min` : ""}`;
  return `${Math.floor(minutes / 1440)} days`;
}

export function entities(files: Record<string, unknown>): Entity[] {
  const { mastery } = files as unknown as Files, names = new Map(mastery.groups.map((g) => [g.id, g.name]));
  return mastery.items.map((i): Entity => ({
    kind: "item", id: i.id, name: i.name, to: `/warframe/mastery/${i.id}`, label: names.get(i.group) ?? "Mastery",
    ...(i.image ? { icon: `/data/assets/warframe/${i.image}` } : {}), ...(i.kind ? { keywords: i.kind } : {}), ...(i.req ? { req: i.req } : {}),
  }));
}
