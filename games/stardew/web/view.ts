import { pointKey } from "@core/progress";
import type { Entity, Facts, Req, See, Value } from "@core/types";
import { SEASONS, type Bundle, type Crop, type Drop, type Farm, type Farmer, type Files, type Gated, type Group, type GroupId, type Hunt, type Now, type Part, type Person, type RawBundle, type Room, type Season, type Slot, type Thing, type View } from "./types";

export const GROUPS: [GroupId, string, string][] = [["ship", "Shipped", "shipped"], ["fish", "Fish", "caught"], ["museum", "Museum", "given"], ["cook", "Cooking", "cooked"], ["craft", "Crafting", "crafted"]];
export const NOW = { season: "now/season", day: "now/day", year: "now/year", rain: "now/rain" } as const;
export const gotKey = (group: GroupId, id: string): string => `got/${group}/${id}`;
export const heartsKey = (id: string): string => `hearts/${id}`;
export const slotKey = (bundle: string, slot: number): string => `bundle/${bundle}/${slot}`;
export const dropKey = (id: string): string => `drop/${id}`;
export const huntKey = (id: string): string => `hunt/${id}`;
export const partKey = (id: string): string => `part/${id}`;
/** What a save leaves behind. Everything under it is replaced by the next one. */
const SAVE = "save/", FARM = "save/farm";
/** A fact holds at most 2,000 characters. */
const ROOM_FOR = 1900;
export const POINTS = 250;
/** Somebody comes home and Pierre sells more seeds then. */
const SECOND_YEAR = "s11";

const ROOMS: [string, string, string, string][] = [
  ["crafts-room", "Crafts Room", "The bridge to the quarry gets repaired", "ccCraftsRoom"], ["pantry", "Pantry", "The greenhouse on your farm gets repaired", "ccPantry"],
  ["fish-tank", "Fish Tank", "The glittering boulder by the mines goes away, and you can pan for ore", "ccFishTank"], ["boiler-room", "Boiler Room", "The minecarts run again", "ccBoilerRoom"],
  ["vault", "Vault", "The bus runs again", "ccVault"], ["bulletin-board", "Bulletin Board", "Two hearts with everybody in town you don't court", "ccBulletin"],
  ["abandoned-joja-mart", "Abandoned JojaMart", "Somebody opens a business there", "ccMovieTheater"],
];
const QUALITY = ["", "silver", "gold", "", "iridium"];
/** Where a bundle takes anything of a kind, its number is below zero. */
const KINDS: Record<string, string> = { "-4": "Any fish", "-5": "Any egg", "-6": "Any milk", "-28": "Any monster loot", "-75": "Any vegetable", "-79": "Any fruit", "-80": "Any flower", "-81": "Anything foraged" };

const parsed = <T>(value: Value | undefined, otherwise: T): T => { try { return JSON.parse(String(value)) as T ?? otherwise; } catch { return otherwise; } };
const listed = (value: Value | undefined): string[] => (typeof value === "string" && value ? value.split(",") : []);
const numbers = (value: Value | undefined): Record<string, number> => Object.fromEntries(listed(value).map((p) => { const [k, n] = p.split(":"); return [k!, Number(n) || 0]; }));
const whole = (value: Value | undefined, low: number, high: number): number | null => (typeof value === "number" && Number.isFinite(value) ? Math.min(high, Math.max(low, Math.round(value))) : null);

export function makeView(files: Record<string, unknown>, { see: marked, facts, revealed }: { see: See; facts: Facts; revealed: ReadonlySet<string> }): View {
  const { valley, rules, news } = files as unknown as Files;
  const season = SEASONS.find((s) => s === facts[NOW.season]) ?? "spring";
  const now: Now = { season, day: whole(facts[NOW.day], 1, 28) ?? 1, year: whole(facts[NOW.year], 1, 999) ?? 1, rain: facts[NOW.rain] === true };
  // The date says as much as a tick on the Progress page.
  const see = (req?: Req): boolean => (typeof req === "object" ? ("all" in req ? req.all.every(see) : req.any.some(see)) : (req === SECOND_YEAR && now.year >= 2) || marked(req));
  const told = (list: Gated[]): string[] => list.filter(([, req]) => see(req)).map(([t]) => t);

  const things = new Map<string, Thing>(), byName = new Map<string, Thing>();
  const groups = GROUPS.map(([id]): Group => {
    const from = new Set(listed(facts[SAVE + id])), all = valley.things.filter((t) => t.group === id), shown: Thing[] = [];
    let done = 0;
    for (const { where, req, ...t } of all) {
      const saved = from.has(t.id), hand = facts[gotKey(id, t.id)], got = typeof hand === "boolean" ? hand : saved;
      if (got) done++;
      if (!see(req)) continue;
      const thing = { ...t, where: told(where), got, saved };
      shown.push(thing);
      things.set(t.id, thing);
      if (!byName.has(t.name)) byName.set(t.name, thing);
    }
    return { id, things: shown, hidden: all.length - shown.length, done, total: all.length };
  });
  const group = (id: GroupId): Group => groups.find((g) => g.id === id)!;

  const points = numbers(facts["save/hearts"]);
  const heartsOf = (id: string): number => whole(facts[heartsKey(id)], 0, 14) ?? Math.floor((points[id] ?? 0) / POINTS);
  const met = valley.people.filter((p) => see(p.req));
  const people = met.map((p): Person => {
    const have = heartsOf(p.id);
    return {
      id: p.id, name: p.name, image: p.image, season: p.season, day: p.day, home: p.home, single: p.single, have, full: p.hearts, loves: told(p.loves), likes: told(p.likes), hates: told(p.hates),
      // What happens with somebody is a story too. It opens with the hearts it asks for, and until then the page only says that there is one.
      events: p.events.map((e, n) => { const key = `event/${p.id}/${n}`; return { hearts: e.hearts, key, ...((e.hearts <= have || revealed.has(key)) && (see(e.req) || revealed.has(key)) ? { what: e.what, how: e.how } : {}) }; }),
    };
  });

  const own = Object.keys(facts).filter((k) => k.startsWith("save/room/")).sort().flatMap((k) => parsed<unknown[]>(facts[k], []));
  const farmBundles = own.map((b) => ownBundle(b, valley.names, valley.rewards)).filter((b) => b !== null), usual = valley.bundles;
  const bits = Object.fromEntries(listed(facts["save/bundles"]).map((p) => p.split(":") as [string, string]));
  const bundle = (b: RawBundle): Bundle => {
    const slots = (b.gold ? [[`${b.gold.toLocaleString("en")} g`, 1, ""] as [string, number, string]] : b.items).map(([name, count, quality], n): Slot => {
      const saved = bits[b.id]?.[n] === "1", hand = facts[slotKey(b.id, n)];
      return { name, count, quality, saved, got: typeof hand === "boolean" ? hand : saved, thing: byName.get(name) ?? null };
    });
    const have = slots.filter((s) => s.got).length, need = Math.min(b.need, slots.length);
    return { id: b.id, name: b.name, gold: b.gold, slots, need, have: Math.min(have, need), done: have >= need, reward: b.reward };
  };
  const shownBundles = (farmBundles.length ? [...farmBundles, ...usual.filter((u) => u.req && !farmBundles.some((b) => b.id === u.id))] : usual).filter((b) => see(usual.find((u) => u.id === b.id)?.req));
  const rooms = ROOMS.map(([id, name, opens]): Room => ({ id, name, opens, bundles: shownBundles.filter((b) => b.room === id).map(bundle) })).filter((r) => r.bundles.length > 0);
  const standard = new Map(usual.map((b) => [b.id, b])), remixed = farmBundles.some((b) => { const u = standard.get(b.id); return u !== undefined && (u.name !== b.name || u.items.length !== b.items.length); });

  const kills = numbers(facts["save/kills"]), hunted = valley.slayer.map((h) => ({ h, have: Math.min(h.goal, facts[huntKey(h.id)] === true ? h.goal : h.kills.reduce((n, k) => n + (kills[k] ?? 0), 0)) }));
  const mail = new Set(listed(facts["save/drops"])), drops = rules.stardrops.map((d) => { const saved = mail.has(d.id), hand = facts[dropKey(d.id)]; return { d, got: typeof hand === "boolean" ? hand : saved, saved }; });
  const counted: Record<string, [number, number]> = {
    ...Object.fromEntries(groups.map((g) => [g.id, [g.done, g.total]])), slayer: [hunted.filter((x) => x.have === x.h.goal).length, hunted.length],
    friends: [valley.people.filter((p) => heartsOf(p.id) >= p.hearts).length, valley.people.length], stardrops: [drops.filter((d) => d.got).length, drops.length],
  };
  const parts = rules.perfection.map((p) => {
    const goal = p.goal ?? counted[p.id]?.[1] ?? 0, have = p.goal === undefined ? counted[p.id]?.[0] ?? 0 : whole(facts[partKey(p.id)], 0, goal) ?? whole(facts[`save/${p.id}`], 0, goal) ?? 0;
    return { req: p.req, part: { id: p.id, name: p.name, about: p.about, weight: p.weight, have, goal } satisfies Part };
  });
  const farm = parsed<{ name?: string; farmer?: string; at?: string; version?: string } | null>(facts[FARM], null);

  return {
    version: valley.version, ready: valley.things.length > 0, now, farm: farm?.at ? { name: farm.name ?? "", farmer: farm.farmer ?? "", at: farm.at, version: farm.version ?? "" } : null,
    groups, group, thing: (id) => things.get(id) ?? null, named: (name) => byName.get(name) ?? null,
    people, person: (id) => people.find((p) => p.id === id) ?? null, strangers: valley.people.length - met.length, everyone: valley.everyone,
    rooms, remixed, crops: valley.crops.filter((c) => see(c.req)).map(({ opens, ...c }) => (opens && !see(opens[1]) ? { ...c, opens } : c)), unknownCrops: valley.crops.filter((c) => !see(c.req)).length, festivals: valley.festivals,
    percent: parts.reduce((sum, { part }) => sum + (part.goal ? part.weight * part.have / part.goal : 0), 0), parts: parts.filter((p) => see(p.req)).map((p) => p.part), hiddenParts: parts.filter((p) => !see(p.req)).length,
    hunts: hunted.filter(({ h }) => see(h.req)).map(({ h, have }): Hunt => ({ id: h.id, name: h.name, have, goal: h.goal, reward: h.reward, where: h.where })), hiddenHunts: valley.slayer.filter((h) => !see(h.req)).length,
    drops: drops.filter(({ d }) => see(d.req)).map(({ d, got, saved }): Drop => ({ id: d.id, name: d.name, about: d.about, got, saved })), hiddenDrops: rules.stardrops.filter((d) => !see(d.req)).length, news,
    bringIn(from, farmer) { return { changes: bringIn(files as unknown as Files, facts, from, farmer), story: proven(from, farmer).filter((id) => facts[pointKey(id)] !== true) }; },
  };
}

/** One bundle of a farm that mixes them, as `bringIn` stored it. */
function ownBundle(value: unknown, names: Record<string, string>, rewards: Record<string, string>): RawBundle | null {
  if (!Array.isArray(value)) return null;
  const [id, room, name, items, need] = value as [string, string, string, [string, number, number][], number];
  if (typeof id !== "string" || typeof name !== "string" || !Array.isArray(items)) return null;
  const gold = items[0]?.[0] === "-1" ? items[0][1] : 0;
  return { id, room, name, gold, need, reward: rewards[name] ?? "", items: gold ? [] : items.map(([code, count, quality]) => [names[code] ?? KINDS[code] ?? "Something TrailNet can't name", count, QUALITY[quality] ?? ""]) };
}

/** What to store for a save. What was ticked by hand stays, unless the save knows better. */
function bringIn({ valley }: Files, facts: Facts, farm: Farm, farmer: Farmer): Record<string, string | number | null> {
  const changes: Record<string, string | number | null> = {};
  for (const key of Object.keys(facts)) {
    if (key.startsWith(SAVE) || key.startsWith("hearts/") || key.startsWith("part/") || (/^(got|bundle|drop)\//.test(key) && facts[key] === false)) changes[key] = null;
  }
  const codes: Record<GroupId, string[]> = { ship: farmer.shipped, fish: farmer.fish, museum: farm.museum, cook: farmer.cooked, craft: farmer.crafted };
  for (const [id] of GROUPS) {
    const have = new Set(codes[id]);
    changes[SAVE + id] = valley.things.filter((t) => t.group === id && have.has(t.code)).map((t) => t.id).join();
  }
  const own: unknown[][] = [];
  for (const [key, value] of Object.entries(farm.bundleData)) {
    const [room, id] = key.split("/"), [name, , items, , need] = value.split("/"), words = (items ?? "").split(" ").filter(Boolean), at = ROOMS.find(([, title]) => title.replace("JojaMart", "Joja Mart") === room);
    if (!id || !name || !at || words.length < 3) continue;
    const list = Array.from({ length: Math.floor(words.length / 3) }, (_, n) => [words[n * 3]!, Number(words[n * 3 + 1]) || 1, Number(words[n * 3 + 2]) || 0]);
    own.push([id, at[0], name, list, Number(need) || list.length]);
  }
  // Split so that each part fits in a fact.
  let part: unknown[][] = [], n = 0;
  const store = (): void => { if (part.length) changes[`save/room/${String(n++).padStart(2, "0")}`] = JSON.stringify(part); part = []; };
  for (const b of own) { if (JSON.stringify([...part, b]).length > ROOM_FOR) store(); part.push(b); }
  store();
  const slots = Object.fromEntries([...valley.bundles.map((b) => [b.id, b.items.length || 1] as const), ...own.map((b) => [b[0] as string, (b[3] as unknown[]).length] as const)]);
  changes["save/bundles"] = Object.entries(farm.bundles).flatMap(([id, got]) => (slots[id] ? [`${id}:${got.slice(0, slots[id]).map(Number).join("")}`] : [])).join();
  const of = (list: [string, number][]): string => list.filter(([, v]) => v > 0).map(([k, v]) => `${k}:${v}`).join();
  changes["save/hearts"] = of(valley.people.map((p) => [p.id, farmer.friends[p.code] ?? 0]));
  changes["save/kills"] = of(valley.slayer.flatMap((h) => h.kills).map((k) => [k, farmer.kills[k] ?? 0]));
  changes["save/drops"] = farmer.mail.filter((m) => m.startsWith("CF_") || m === "museumComplete").join();
  changes["save/levels"] = farmer.levels.reduce((a, b) => a + b, 0);
  changes["save/walnuts"] = farm.walnuts;
  changes["save/obelisks"] = new Set(farm.buildings.filter((b) => b.endsWith("Obelisk"))).size;
  changes["save/clock"] = Number(farm.buildings.includes("Gold Clock"));
  changes[FARM] = JSON.stringify({ name: farm.name, farmer: farmer.name, at: new Date().toISOString(), version: farm.version });
  return { ...changes, [NOW.season]: farm.season, [NOW.day]: farm.day, [NOW.year]: farm.year };
}

/** Points of the story a save proves. The player still has to say yes. */
function proven(farm: Farm, f: Farmer): string[] {
  const mail = new Set(f.mail), all = (list: string[]): boolean => list.every((m) => mail.has(m)), rooms = ["CraftsRoom", "Pantry", "FishTank", "BoilerRoom", "Vault"];
  const facts: [string, boolean][] = [
    ["s01", true], ["s02", mail.has("canReadJunimoText")], ["s03", mail.has("ccVault") || mail.has("jojaVault")], ["s04", f.deepest >= 120],
    ["s05", mail.has("ccIsComplete") || f.events.includes(191393) || f.events.includes(502261) || all([...rooms, "Bulletin"].map((r) => `cc${r}`)) || all(rooms.map((r) => `joja${r}`))],
    ["s11", farm.year >= 2], ["s06", farm.year >= 3], ["s07", mail.has("Visited_Island")], ["s08", mail.has("reachedCaldera")], ["s09", farm.walnuts >= 100], ["s10", farm.perfect],
    ["w01", mail.has("HasRustyKey")], ["w02", f.deepest >= 220], ["w03", mail.has("HasMagicInk")], ["w04", f.mastery > 0], ["w05", f.friends.Dwarf !== undefined],
  ];
  return facts.filter(([, yes]) => yes).map(([id]) => id);
}

/** Everything a player told TrailNet about a farm, by hand or from a save. The story stays, because guides and the library go by it. */
export const forget = (facts: Facts): Record<string, null> =>
  Object.fromEntries(Object.keys(facts).filter((k) => /^(save|got|hearts|bundle|drop|hunt|part|now)\//.test(k)).map((k) => [k, null]));

/** The bundle with the least left to bring, among those that have been started or need little. */
export function nextBundle(rooms: Room[]): Bundle | null {
  return rooms.flatMap((r) => r.bundles).filter((b) => !b.done && !b.gold).sort((a, b) => (a.need - a.have) - (b.need - b.have) || b.have - a.have)[0] ?? null;
}

/** Fish that bite in this season and weather and aren't caught yet. The rarest season comes first. */
export function biting(view: View): Thing[] {
  const { season, rain } = view.now, inSeason = (t: Thing): boolean => !t.seasons?.length || t.seasons.includes(season);
  return view.group("fish").things.filter((t) => !t.got && !t.pot && inSeason(t) && (!t.weather || t.weather === (rain ? "rainy" : "sunny"))).sort((a, b) => (a.seasons?.length || 4) - (b.seasons?.length || 4) || a.name.localeCompare(b.name));
}

/** Whether the seeds are for sale on that day. A festival has them only on its own, and some are in no shop at all. */
export const forSale = (view: View, crop: Crop, now: Pick<Now, "season" | "day">): boolean =>
  crop.seed !== null && !crop.opens && (!crop.shop.includes("Festival") || view.festivals.some((f) => f.name === crop.shop && f.season === now.season && f.from === now.day));

export interface Birthday { person: Person; days: number }
export function birthdays(view: View, within: number): Birthday[] {
  const at = (s: Season, d: number): number => SEASONS.indexOf(s) * 28 + d, today = at(view.now.season, view.now.day);
  return view.people.map((person) => ({ person, days: (at(person.season, person.day) - today + 112) % 112 })).filter((b) => b.days <= within).sort((a, b) => a.days - b.days);
}

export function entities(files: Record<string, unknown>): Entity[] {
  const { things, people } = (files as unknown as Files).valley, seen = new Set<string>(), icon = (image: string): string => `/data/assets/stardew/${image}`;
  const label = Object.fromEntries(GROUPS.map(([id, title]) => [id, title]));
  return [
    ...people.map((p): Entity => ({ kind: "person", id: p.id, name: p.name, to: `/stardew/villagers/${p.id}`, label: "Villager", icon: icon(p.image), ...(p.req ? { req: p.req } : {}) })),
    // A fish or a gem can be in two collections, and one answer is enough.
    ...things.filter((t) => !seen.has(t.name) && seen.add(t.name)).map((t): Entity => ({ kind: "thing", id: t.id, name: t.name, to: `/stardew/collection/${t.id}`, label: label[t.group]!, icon: icon(t.image), ...(t.req ? { req: t.req } : {}) })),
  ];
}
