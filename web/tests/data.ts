import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Progress, pointKey } from "@core/progress";
import { makeSee } from "@core/redact";
import type { Facts, ProgressData, RawGuide, RawLore, RawTexts, Req, See } from "@core/types";

const root = resolve(import.meta.dirname, "../..");
const venv = resolve(root, ".venv/bin/python");
export const python = existsSync(venv) ? venv : "python3";

export type Published = Record<string, unknown> & { progress: ProgressData; guides: { guides: RawGuide[] }; lore: RawLore; texts: RawTexts };
export function published(game: string): Published {
  return JSON.parse(execFileSync(python, [resolve(root, "testing/published.py"), game], { encoding: "utf8", maxBuffer: 1e8 })) as Published;
}

/** A profile that has finished everything up to and including these missions. */
export function finished(data: ProgressData, ...ids: string[]): Record<string, true> {
  const facts: Record<string, true> = {};
  for (const id of ids) {
    for (const before of [...new Progress(data, facts).missingBefore(id), id]) facts[pointKey(before)] = true;
  }
  return facts;
}

export function seeFor(data: ProgressData, facts: Facts, show = { story: false, roster: false }): See {
  const p = new Progress(data, facts);
  return makeSee(show, p.done, p.known);
}

/** The address of every page to read: guides and stories. */
export function reading(game: Published): string[] {
  return ["/guides", ...game.guides.guides.map((g) => `/guides/${g.id}`), "/lore", ...[...game.lore.stories, ...game.lore.entries ?? []].map((s) => `/lore/${s.id}`)];
}

interface Named { name: string; req?: Req }
interface Roster { characters: Record<string, Named>; cones: Record<string, Named>; sets: Record<string, Named & { places: Named[] }> }
const names = (list: Named[], see: See, scope?: "roster"): string[] => list.filter((x) => x.name && x.req && !see(x.req, scope)).map((x) => x.name);
const texts = (game: Published, see: See): string[] => {
  const entries = game.lore.entries ?? [], open = new Set(entries.filter((e) => !e.req || see(e.req)).map((e) => e.summary));
  return [
    ...[...game.guides.guides, ...game.lore.stories].filter((g) => g.req && !see(g.req)).flatMap((g) => [g.title, g.summary]),
    // An entry of the game is often named after its subject, which other pages may name, so only its summary counts. Volumes of one series share theirs, and a character's says only their Path or faction.
    ...entries.filter((e) => !open.has(e.summary) && e.summary && e.refs.length === 0).map((e) => e.summary),
    ...game.lore.shelves.filter((s) => s.req && !see(s.req)).map((s) => s.about),
  ];
};

/** Every Star Rail name a profile must not see. Mission titles count once the mission can't be started yet. */
export function hsrSecrets(hsr: Published, facts: Facts): string[] {
  const roster = hsr.roster as Roster, materials = (hsr.upgrades as { items: Roster["sets"] }).items;
  const see = seeFor(hsr.progress, facts), done = new Set(Object.keys(facts).map((k) => k.slice(2)));
  const closed = hsr.progress.points.filter((p) => !done.has(p.id) && (p.any ? !p.requires.some((r) => done.has(r)) : !p.requires.every((r) => done.has(r))));
  const gear = [...Object.values(materials), ...Object.values(roster.sets)];
  // Some missions are named after a kind of place. That word is fine once the player may see such a place.
  const open = new Set([...hsr.progress.points.filter((p) => !closed.includes(p)).map((p) => p.title), ...gear.flatMap((s) => s.places.filter((p) => !p.req || see(p.req)).map((p) => p.name))]);
  // Guest characters the content calls free of story. The saved roster is older than some, and then their banner falls back to a mission.
  const spoilers = readFileSync(resolve(root, "games/hsr/content/spoilers.yaml"), "utf8");
  const guests = new Set(hsr.guides.guides.filter((g) => g.refs.some((r) => spoilers.includes(`"${r.replace("char:", "")}": open`))).map((g) => g.title.split(":")[0]!));
  return [
    ...names(Object.values(roster.characters), see, "roster"),
    ...names(Object.values(roster.cones), see, "roster"),
    ...names(gear, see), ...names(gear.flatMap((s) => s.places), see),
    ...names((hsr.banners as Named[]).filter((b) => !guests.has(b.name)), see, "roster"),
    ...closed.map((p) => p.title).filter((t) => t.length > 5 && ![...open].some((o) => o.includes(t))),
    ...texts(hsr, see),
  ];
}

export function zzzSecrets(zzz: Published, facts: Facts): string[] {
  const { characters, cones, sets } = zzz.roster as Roster, see = seeFor(zzz.progress, facts);
  const items = (zzz.upgrades as { items: Record<string, Named> }).items;
  return [
    ...[characters, cones].flatMap((t) => names(Object.values(t), see, "roster")), ...[sets, items].flatMap((t) => names(Object.values(t), see)),
    ...texts(zzz, see),
  ];
}

/** Whether a text says a name. As whole words, because some are ordinary words or part of another agent's name. */
export function zzzSaid(zzz: Published, hsr: Published, facts: Facts, text: string): (name: string) => boolean {
  const see = seeFor(zzz.progress, facts), hidden = zzzSecrets(zzz, facts);
  // Names the player may see can hold a hidden one, like Shining Aria. And search covers Star Rail, which has two of the agents as guests.
  const open = [...Object.values((zzz.roster as Roster).sets).filter((s) => !s.req || see(s.req)), ...Object.values((hsr.roster as Roster).characters).filter((c) => !c.req)]
    .map((x) => x.name).filter((n) => hidden.some((h) => n.includes(h)));
  if (open.length > 3) throw new Error(`Too many names are left out of the check: ${open.join(", ")}`);
  const rest = open.reduce((all, n) => all.replaceAll(n, ""), text);
  return (n) => new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^$()|[\]{}\\/]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(rest);
}
