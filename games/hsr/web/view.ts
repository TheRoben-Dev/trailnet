import type { Entity, Facts, Hidden, Req, See } from "@core/types";
import { image, type ImageKind } from "./images";
import { newsView } from "../../shared/web/news";
import { base, unpack } from "./showcase";
import type {
  Activity, Banner, Build, Files, Gear, Job, SafeCharacter, SafeSet, Seen, Materials, SetChoice, Shown, Team, Upgrades, Variant, View,
} from "./types";

export const speedKey = (id: string): string => `spd/${id}`;
export const ownKey = (id: string, detail?: "level" | "eidolon" | "cone" | "rank"): string => `own/${id}${detail ? `/${detail}` : ""}`;
const hidden = (kind: string, id: string): Hidden => ({ t: "hidden", key: `${kind}:${id}` });

/** Someone in this many times more teams of others than teams of their own is a supporter. */
const HELPER = 5;
const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);

/** A tag that says who or what may be shown. Data without one is open, and null means the same. */
function tag(req: Req | null | undefined): Req | undefined { return req ?? undefined; }

function equipped(facts: Facts, gear: Gear): Map<string, Shown> {
  const out = new Map<string, Shown>();
  for (const key of Object.keys(facts)) {
    if (!key.startsWith("show/")) continue;
    const shown = unpack(facts[key], gear);
    if (shown) out.set(key.slice(5), shown);
  }
  return out;
}

/** What the player has in hand can't be a spoiler: their characters, and the gear those wear. */
function possessions(facts: Facts, gear: Gear): { characters: Set<string>; cones: Set<string>; sets: Set<string>; shown: Map<string, Shown> } {
  const shown = equipped(facts, gear);
  const characters = new Set([...shown.keys(), ...Object.keys(facts).flatMap((k) => /^own\/(\d+)$/.exec(k)?.[1] ?? [])]);
  const cones = new Set([...shown.values()].flatMap((s) => (s.cone ? [s.cone.id] : [])));
  for (const [k, v] of Object.entries(facts)) if (/^own\/\d+\/cone$/.test(k) && typeof v === "string") cones.add(v);
  return { characters, cones, sets: new Set([...shown.values()].flatMap((s) => s.relics.map((r) => r.set))), shown };
}

export function makeView(raw: Record<string, unknown>, { see, facts, revealed }: { see: See; facts: Facts; revealed: ReadonlySet<string> }): View {
  const files = raw as unknown as Files;
  const { roster, gear, builds } = files;
  const mine = possessions(facts, gear);
  const may = (kind: string, id: string, req: Req | null | undefined, owned: ReadonlySet<string>): boolean =>
    owned.has(id) || revealed.has(`${kind}:${id}`) || see(tag(req), kind === "set" ? "story" : "roster");
  const charSeen = (id: string): boolean => {
    const c = roster.characters[id];
    return c !== undefined && may("char", id, c.req, mine.characters);
  };
  const cones = new Map(Object.entries(roster.cones).filter(([id, c]) => may("cone", id, c.req, mine.cones))
    .map(([id, { req: _, ...c }]) => [id, c]));
  const sets = new Map(Object.entries(roster.sets).filter(([id, s]) => may("set", id, s.req, mine.sets))
    .map(([id, { req: _, places, ...s }]): [string, SafeSet] => [id, {
      ...s, places: places.map((p, i) => (see(tag(p.req)) ? p.name : hidden("place", `${id}-${i}`))),
    }]));

  const choice = (c: Files["builds"][string]["variants"][number]["sets"][number]): SetChoice => ({
    sets: c.sets.map((id) => (sets.has(id) ? id : hidden("set", id))), alternative: c.alternative,
    ...(c.pairStats ? { pairStats: c.pairStats, pairs: (c.pairs ?? []).filter((id) => sets.has(id)) } : {}),
  });
  const guest = new Map<string, number>();
  for (const m of Object.values(builds).flatMap((b) => b.variants.flatMap((v) => v.teams.flat()))) guest.set(base(m.id), (guest.get(base(m.id)) ?? 0) + 1);
  const job = (id: string): Job => {
    const variants = [id, `${id}b1`].flatMap((k) => builds[k]?.variants ?? []), roles = variants.map((v) => v.role);
    const path = roster.characters[id]?.path;
    if (path === "Abundance" || path === "Preservation" || roles.includes("heal") || roles.includes("shield")) return "sustain";
    if (path === "Harmony" || roles.includes("support") || !roles.includes("dps")) return "support";
    // The source simulates some characters for their own damage, but nearly always plays them to help another.
    return (guest.get(id) ?? 0) >= HELPER * sum(variants.map((v) => v.teams.length)) ? "support" : "damage";
  };
  const team = (members: { id: string; cones: string[] }[]): Team => ({
    members: members.map((m) => {
      const id = base(m.id);
      return charSeen(id) ? { id, cones: m.cones.filter((c) => cones.has(c)) } : hidden("char", id);
    }),
    owned: members.filter((m) => mine.characters.has(base(m.id))).length,
    jobs: members.map((m) => job(base(m.id))),
  });
  /** Light cones the source pairs with a character: its default, then those used when it's in a team. */
  const conesOf = new Map<string, Set<string>>();
  const addCone = (id: string, cone: string): void => void conesOf.set(id, (conesOf.get(id) ?? new Set()).add(cone));
  for (const [id, b] of Object.entries(builds)) if (b.cone) addCone(id, b.cone);
  for (const b of Object.values(builds)) {
    for (const m of b.variants.flatMap((v) => v.teams.flat())) for (const c of m.cones) addCone(m.id, c);
  }
  const build = (id: string): Build | null => {
    const b = builds[id];
    if (!b) return null;
    return {
      weights: b.weights, mains: b.mains, overridden: b.overridden === true, ...(b.note ? { note: b.note } : {}),
      cones: [...(conesOf.get(id) ?? [])].map((c): Seen<string> => (cones.has(c) ? c : hidden("cone", c))),
      variants: b.variants.map((v): Variant => ({
        role: v.role, substats: v.substats, speed: v.speed ?? null, sets: v.sets.map(choice), planars: v.planars.map(choice),
        teams: v.teams.map(team).sort((x, y) => y.owned - x.owned),
      })),
    };
  };

  const characters = new Map<string, SafeCharacter>();
  let hiddenCharacters = 0;
  for (const [id, { req, ...c }] of Object.entries(roster.characters)) {
    void req; // Pages never get to see why something is hidden.
    if (c.twin) continue;
    if (!charSeen(id)) { hiddenCharacters++; continue; }
    const number = (k: "level" | "eidolon" | "rank"): object => (typeof facts[ownKey(id, k)] === "number" ? { [k]: facts[ownKey(id, k)] } : {});
    const cone = facts[ownKey(id, "cone")], goal = facts[speedKey(id)];
    characters.set(id, {
      ...c, id, owned: facts[ownKey(id)] === true, ...number("level"), ...number("eidolon"), ...number("rank"),
      ...(typeof cone === "string" && cones.has(cone) ? { cone } : {}),
      ...(typeof goal === "number" ? { speedGoal: goal } : {}),
      shown: mine.shown.get(id) ?? null, build: build(id), enhanced: build(`${id}b1`), job: job(id),
    });
  }

  const banners = files.banners.map((b): Banner => {
    const kind = b.type.toLowerCase().endsWith("cone") ? "cone" : "character";
    const id = (kind === "cone" ? b.cones : b.characters)?.[0] ?? null, key = kind === "cone" ? "cone" : "char";
    const known = id === null ? undefined : kind === "cone" ? cones.get(id)?.name : characters.get(id)?.name;
    const unlisted = b.name && (see(tag(b.req), "roster") || revealed.has(`${key}:${b.id}`)) ? b.name : undefined;
    return {
      id: b.id, type: b.type, kind, name: known ?? unlisted ?? hidden(key, id ?? b.id), featured: known ? id : null,
      from: b.from, to: b.to, source: b.source, local: b.local === true, ...(b.news ? { news: b.news } : {}), ...(b.checked ? { checked: b.checked } : {}),
    };
  });
  const activities = (files.activities ?? []).filter((a) => see(tag(a.req))).map(({ req: _, ...a }): Activity => a);
  const maySee = (ref: string): boolean => {
    const [kind, id = ""] = ref.split(":");
    return kind === "char" ? charSeen(id) : kind === "cone" ? cones.has(id) : kind === "set" && sets.has(id);
  };
  const clean = (s: string): string => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");
  return {
    gameVersion: roster.gameVersion, characters, hiddenCharacters, cones, sets, gear, rates: files.rates, banners,
    news: files.news ? newsView(files.news, { see, revealed, maySee }) : null,
    activities, hiddenActivities: (files.activities ?? []).length - activities.length,
    upgrades: files.upgrades ? upgradesView(files.upgrades, roster, see, revealed) : null,
    missing: {
      names: roster.missing.filter((id) => characters.has(id)).map((id) => characters.get(id)!.name),
      hidden: roster.missing.filter((id) => !characters.has(id)).length,
    },
    unreadable: [...characters.values()].filter((c) => !c.build).map((c) => c.name),
    overrides: files.overrides,
    byFullName: (name) => {
      const wanted = clean(name);
      return wanted ? Object.entries(roster.characters).find(([, c]) => !c.twin && clean(c.name) === wanted)?.[0] ?? null : null;
    },
  };
}

/** Material names wait for the place or the world they come from. How many are needed is no secret. */
function upgradesView(raw: NonNullable<Files["upgrades"]>, roster: Files["roster"], see: See, revealed: ReadonlySet<string>): Upgrades {
  const { items, characters, cones, tables, coneTables, ...levels } = raw;
  const fill = (ids: string[], step: [number, number][]): Materials => step.map(([i, n]) => [ids[i]!, n]);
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
      const cost = coneTables[table], cone = roster.cones[id];
      return cost && cone ? { rarity: cone.rarity, ascend: cost.ascend.map((s) => fill(ids, s)) } : null;
    },
  };
}

export function entities(raw: Record<string, unknown>, facts: Facts): Entity[] {
  const { roster, gear } = raw as unknown as Files;
  const mine = possessions(facts, gear);
  const gate = (req: Req | null | undefined, owned: boolean): { req?: Req } => (req && !owned ? { req } : {});
  const icon = (kind: ImageKind, id: string): { icon?: string } => {
    const src = image(kind, id);
    return src ? { icon: src } : {};
  };
  return [
    ...Object.entries(roster.characters).filter(([, c]) => !c.twin).map(([id, c]): Entity => ({
      kind: "char", id, name: c.name, to: `/hsr/characters/${id}`, label: `${c.rarity}★ ${c.element} · ${c.path}`,
      ...(c.partial ? {} : icon("character", id)), scope: "roster", ...gate(c.req, mine.characters.has(id)),
    })),
    ...Object.entries(roster.cones).map(([id, c]): Entity => ({
      kind: "cone", id, name: c.name, to: `/hsr/gear/cone-${id}`, label: `${c.rarity}★ light cone · ${c.path}`,
      ...icon("cone", id), scope: "roster", ...gate(c.req, mine.cones.has(id)),
    })),
    ...Object.entries(roster.sets).map(([id, s]): Entity => ({
      kind: "set", id, name: s.name, to: `/hsr/gear/set-${id}`, label: s.kind === "relic" ? "Relic set" : "Planar ornament",
      ...icon("set", id), ...gate(s.req, mine.sets.has(id)),
    })),
  ];
}
