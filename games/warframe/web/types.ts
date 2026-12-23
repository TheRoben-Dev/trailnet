import type { GameContext, Req } from "@core/types";

/** The published files, with everything the player may not see still in them. */
export interface Files {
  mastery: {
    groups: { id: string; name: string }[]; items: RawItem[];
    skills: { id: string; name: string; group: string; req?: Req }[];
  };
  nodes: {
    nodes: Record<string, { name: string; system: string; exp: number; req?: Req; /** The quest that whoever finished this place has behind them. */ proves?: string }>;
    missions: Record<string, string>; modifiers: Record<string, [string, string]>; bosses: Record<string, [string, string]>;
  };
  drops: {
    modified: number | null; places: string[]; /** By name: the number of a place, the chance in percent, and the stage of a bounty. */ items: Record<string, [number, number, string?][]>;
    ahead: { places: Record<string, Req>; items: Record<string, Req> };
  };
  news: RawNews[];
  proof: { operator: string; steam: Record<string, string> };
}
interface RawNews { id: string; title: string; at: string; url: string; added: { text: string; req?: Req }[]; req?: Req }
/** An update of the game. What's hidden in it is only counted. */
export interface News { id: string; title: string; at: string; url: string; added: string[]; hidden: number }
export interface Way { text: string; req?: Req }
export interface Part { name: string; count: number; /** Something that gives mastery itself. */ item?: string; /** Its name in the drop table. */ drop?: string }
export interface RawItem {
  id: string; name: string; group: string; kind: string; /** Mastery for one rank. */ each: number; /** The highest rank. */ cap: number; /** The Mastery Rank it asks for. */ rank: number;
  since: string | null; wiki: string | null; image: string | null; prime?: true; vaulted?: true; /** Nobody can get it any more. */ gone?: true;
  parts: Part[]; dropped: string | null; ways: Way[]; req?: Req;
}

/** Something that gives mastery, as this player may see it. */
export interface Item extends Omit<RawItem, "req" | "ways"> {
  /** The rank the player has reached with it. */ have: number; done: boolean; /** Said by the game's own profile, so it can't be unticked here. */ synced: boolean; ways: string[];
}
export interface Group { id: string; name: string; items: Item[]; hidden: number; done: number }
/** One place on the star chart. The second run is on the Steel Path. */
export interface Spot { tag: string; name: string; exp: number; normal: boolean; steel: boolean; /** The same as numbers, 1 and 2, from the profile. */ synced: number }
export interface System { name: string; spots: Spot[] }
export interface Skill { id: string; name: string; group: string; rank: number }

export type Mode = "normal" | "steel" | "storm";
export interface Fissure { id: string; tier: string; mission: string; place: string; mode: Mode; until: number }
export interface Hunt { boss: string | null; until: number; missions: { place: string; mission: string; modifier: string | null; about: string }[] }
export interface Trader { place: string; from: number; until: number; /** What he has that gives mastery. */ stock: { item: Item; ducats: number; credits: number }[]; /** Whether his list is known at all. */ listed: boolean }
/** What runs right now. `hidden` counts what's in places beyond the player's trail. */
export interface Live { fissures: Fissure[]; hidden: number; sortie: Hunt | null; archon: Hunt | "beyond" | null; trader: Trader | null }
/** What the server passes on. The names are the game's codes. */
export interface RawLive {
  fissures: { id: string; node: string; mission: string | null; tier: number; hard: boolean; storm: boolean; from: number; until: number }[];
  sortie: RawHunt | null; archon: RawHunt | null; trader: { node: string; from: number; until: number; stock: [string, number, number][] } | null;
  fetchedAt?: string; stale?: boolean;
}
export interface RawHunt { boss: string; from: number; until: number; missions: { node: string; mission: string; modifier: string | null }[] }

/** What the server found for an account id. */
export interface Profile { name: string; rank: number; xp: Record<string, number>; nodes: Record<string, number>; skills: Record<string, number>; operator: boolean; fetchedAt: string }

/** Where something drops, or what a place drops. */
export interface Line { name: string; to: string; detail: string; chance: number; relic?: "open" | "vaulted" }
export interface Relic { name: string; to: string; tier: string; wanted: string[] }
export interface Drops {
  known: boolean; modified: number | null; count: number;
  search(query: string): { things: { name: string; to: string; about: string }[]; places: { name: string; to: string; about: string }[] };
  thing(slug: string): { name: string; lines: Line[]; hidden: number; item: Item | null; relic: Relic | null; vaulted: boolean } | null;
  place(slug: string): { name: string; parts: { name: string; lines: Line[] }[]; relic: boolean } | null;
  /** Relics that drop now and hold a part the player still needs, the fullest first. */
  worth(): Relic[];
}

export interface View {
  news: News[];
  groups: Group[]; systems: System[]; hiddenSpots: number; skills: Skill[];
  /** Mastery points from everything above, the rank they make, and where the next one starts. */
  points: number; rank: number; floor: number; next: number; /** What the game's own profile says. */ official: number | null;
  item(id: string): Item | null;
  live(raw: RawLive, now: number): Live;
  drops: Drops;
  /** What a looked up profile says, as facts. */
  read(profile: Profile): Record<string, number | null>;
  /** Quests that the profile or Steam proves, and all quests that have to be marked for them. */
  proof(): { titles: string[]; ids: string[] };
}
export type Game = GameContext<View>;
