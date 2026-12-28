import type { Entity, Facts, Req, See } from "@core/types";
import { newsView } from "../../shared/web/news";
import { hidden, tag, upgradesView } from "../../shared/web/upgrades-view";
import { image, type ImageKind } from "./images";
import { unpack } from "./showcase";
import type { Banner, Build, Files, Gear, SafeCharacter, Seen, Shown, View } from "./types";

export const ownKey = (id: string, detail?: "level" | "eidolon" | "cone" | "rank"): string => `own/${id}${detail ? `/${detail}` : ""}`;

/** What the player has in hand can't be a spoiler: their agents, and the gear those wear. */
function possessions(facts: Facts, gear: Gear): { characters: Set<string>; cones: Set<string>; sets: Set<string>; shown: Map<string, Shown> } {
  const shown = new Map<string, Shown>();
  for (const key of Object.keys(facts)) {
    const found = key.startsWith("show/") && unpack(facts[key], gear);
    if (found) shown.set(key.slice(5), found);
  }
  const characters = new Set([...shown.keys(), ...Object.keys(facts).flatMap((k) => /^own\/(\d+)$/.exec(k)?.[1] ?? [])]);
  const cones = new Set([...shown.values()].flatMap((s) => (s.cone ? [s.cone.id] : [])));
  for (const [k, v] of Object.entries(facts)) if (/^own\/\d+\/cone$/.test(k) && typeof v === "string") cones.add(v);
  return { characters, cones, sets: new Set([...shown.values()].flatMap((s) => s.discs.map((d) => d.set))), shown };
}

export function makeView(raw: Record<string, unknown>, { see, facts, revealed }: { see: See; facts: Facts; revealed: ReadonlySet<string> }): View {
  const files = raw as unknown as Files;
  const { roster, gear, builds } = files;
  const mine = possessions(facts, gear);
  const may = (kind: string, id: string, req: Req | null | undefined, owned: ReadonlySet<string>): boolean =>
    owned.has(id) || revealed.has(`${kind}:${id}`) || see(tag(req), kind === "set" ? "story" : "roster");
  const met = <T extends { req?: Req | null }>(kind: string, table: Record<string, T>, owned: ReadonlySet<string>): Map<string, Omit<T, "req">> =>
    new Map(Object.entries(table).filter(([id, x]) => may(kind, id, x.req, owned)).map(([id, { req: _, ...x }]) => [id, x]));
  const cones = met("cone", roster.cones, mine.cones), sets = met("set", roster.sets, mine.sets), agents = met("char", roster.characters, mine.characters);
  const seen = (kind: string, table: ReadonlyMap<string, unknown>, id: string): Seen<string> => (table.has(id) ? id : hidden(kind, id));

  const build = (id: string): Build | null => {
    const b = builds[id];
    if (!b?.subs || !b.mains) return null;
    return {
      subs: b.subs, mains: b.mains, sets: (b.sets ?? []).map(([four, two]) => ({ four: seen("set", sets, four), two: seen("set", sets, two) })),
      overridden: b.overridden === true, ...(b.note ? { note: b.note } : {}),
    };
  };
  const characters = new Map([...agents].map(([id, { cone, ...c }]): [string, SafeCharacter] => {
    const number = (k: "level" | "eidolon" | "rank"): object => (typeof facts[ownKey(id, k)] === "number" ? { [k]: facts[ownKey(id, k)] } : {});
    const chosen = facts[ownKey(id, "cone")];
    return [id, {
      ...c, id, owned: facts[ownKey(id)] === true, ...number("level"), ...number("eidolon"), ...number("rank"),
      ...(typeof chosen === "string" && cones.has(chosen) ? { cone: chosen } : {}), signature: cone === null ? null : seen("cone", cones, cone),
      shown: mine.shown.get(id) ?? null, build: build(id), skills: builds[id]?.skills ?? null, partners: builds[id]?.partners ?? null,
    }];
  }));

  const banners = files.banners.map((b): Banner => {
    const kind = b.type.toLowerCase().endsWith("cone") ? "cone" : "character";
    const id = (kind === "cone" ? b.cones : b.characters)?.[0] ?? null, key = kind === "cone" ? "cone" : "char";
    const known = id === null ? undefined : (kind === "cone" ? cones : characters).get(id)?.name;
    const unlisted = b.name && (see(tag(b.req), "roster") || revealed.has(`${key}:${b.id}`)) ? b.name : undefined;
    return {
      id: b.id, type: b.type, kind, name: known ?? unlisted ?? hidden(key, id ?? b.id), featured: known ? id : null,
      from: b.from, to: b.to, source: b.source, local: b.local === true, ...(b.news ? { news: b.news } : {}), ...(b.checked ? { checked: b.checked } : {}),
    };
  });
  const maySee = (ref: string): boolean => {
    const [kind, id = ""] = ref.split(":");
    return kind === "char" ? characters.has(id) : kind === "cone" ? cones.has(id) : kind === "set" && sets.has(id);
  };
  const clean = (s: string): string => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");
  return {
    gameVersion: roster.gameVersion, characters, hiddenCharacters: Object.keys(roster.characters).length - characters.size, cones, sets, gear,
    rates: files.rates, banners, news: files.news ? newsView(files.news, { see, revealed, maySee }) : null,
    stages: files.activities.filter((a) => see(tag(a.req))).map(({ req: _, ...a }) => ({ ...a, sets: a.sets.filter((s) => sets.has(s)) })),
    upgrades: files.upgrades ? upgradesView(files.upgrades, (id) => roster.cones[id]?.rarity, see, revealed) : null,
    byFullName: (name) => {
      const wanted = clean(name);
      return wanted ? Object.entries(roster.characters).find(([, c]) => clean(c.name) === wanted)?.[0] ?? null : null;
    },
  };
}

export const rank = (rarity: number): string => ["B", "A", "S"][rarity - 3] ?? "";

export function entities(raw: Record<string, unknown>, facts: Facts): Entity[] {
  const { roster, gear } = raw as unknown as Files;
  const mine = possessions(facts, gear);
  const entry = (kind: string, id: string, x: { name: string; req?: Req | null }, to: string, label: string, picture: ImageKind, owned: ReadonlySet<string>): Entity => {
    const req = owned.has(id) ? undefined : tag(x.req), icon = image(picture, id);
    return { kind, id, name: x.name, to: `/zzz/${to}`, label, ...(icon ? { icon } : {}), ...(kind === "set" ? {} : { scope: "roster" as const }), ...(req ? { req } : {}) };
  };
  return [
    ...Object.entries(roster.characters).map(([id, c]) => entry("char", id, c, `agents/${id}`, `${rank(c.rarity)}-Rank ${c.element} · ${c.path}`, "character", mine.characters)),
    ...Object.entries(roster.cones).map(([id, c]) => entry("cone", id, c, `gear/cone-${id}`, `${rank(c.rarity)}-Rank W-Engine · ${c.path}`, "cone", mine.cones)),
    ...Object.entries(roster.sets).map(([id, s]) => entry("set", id, s, `gear/set-${id}`, "Drive disc set", "set", mine.sets)),
  ];
}
