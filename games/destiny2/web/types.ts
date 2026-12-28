import type { GameContext, Req } from "@core/types";

/** The published files, with everything the player may not see still in them. */
export interface Files {
  titles: { groups: Group[]; seals: RawSeal[] };
  exotics: { groups: Group[]; items: RawExotic[] };
  weapons: { items: Weapon[]; perks: Record<string, Perk>; elements: Record<string, string | null> };
  week: { raids: Activity[]; dungeons: Activity[] };
  /** Triumphs that only somebody who finished a mission can have. */ proof: Record<string, string>;
  news: { id: string; title: string; at: string; url: string; added: string[] }[];
}
export interface Group { id: string; name: string }
/** What a Triumph counts, and how many it takes. */
export type Goal = [string, number];
export interface RawTriumph { id: string; name: string; about: string; goals: Goal[]; /** The game hides it until it's done. */ secret?: true; /** For gilding a title that's already earned. */ gild?: true; req?: Req }
interface RawSeal { id: string; name: string; title: string; about: string; /** The Triumph for finishing all of it. */ record: string; icon: string | null; group: string; during?: string; items: RawTriumph[] }
interface RawExotic {
  id: string; name: string; kind: string; element: string | null; group: string; /** The numbers it has in the game's Collections. */ got: string[]; from: string | null; icon: string | null; since: number | null;
  catalyst?: { id: string; about: string; goals: Goal[]; how: string; req?: Req };
}

export interface Triumph extends Omit<RawTriumph, "req" | "secret"> { done: boolean; /** Said by Bungie, so it can't be unticked here. */ synced: boolean; /** How far it is, from 0 to 100, as far as Bungie said. */ share: number }
export interface Seal extends Omit<RawSeal, "items"> {
  /** What the title asks for. */ items: Triumph[]; /** What gilds it again every season. */ gilding: Triumph[];
  /** Out of everything the title asks for, also what's hidden. */ total: number; done: number; earned: boolean;
  /** Not in the lists: what's beyond the player's trail, and what the game keeps secret. */ beyond: number; secret: number;
}
export interface Catalyst { id: string; about: string; how: string; goals: Goal[]; done: boolean; synced: boolean; share: number }
export interface Exotic extends Omit<RawExotic, "catalyst" | "got"> { done: boolean; synced: boolean; catalyst: Catalyst | null }
export interface Weapon { id: string; name: string; kind: string; element: string | null; slot: string; frame: string | null; /** One list for every column of perks. */ perks: string[][]; from: string | null; icon: string | null }
export interface Perk { about: string; icon: string | null; kind: "trait" | "origin" | "frame" }
export interface Activity { id: string; name: string; place: string; milestone?: string; seal?: string }

/** What the server passes on. The numbers are the game's. */
export interface RawLive { milestones: Record<string, string | null>; xur: string[] | null; fetchedAt?: string; stale?: boolean }
export interface Live { /** Raids with a weekly challenge, by our ids. */ raids: string[]; /** Null when he isn't here. */ xur: Exotic[] | null }
/** What the server found for a Bungie Name: true for what's done, or how far it is in percent. */
export interface Profile { name: string; records: Record<string, true | number>; items: string[]; fetchedAt: string }

export interface View {
  groups: Group[]; seals: Seal[]; /** The seal to go for next: the one with the least left, that doesn't have to wait for an event. */ near: Seal | null;
  exoticGroups: Group[]; exotics: Exotic[];
  weapons: Weapon[]; perks: Record<string, Perk>; elements: Record<string, string | null>;
  week: Files["week"]; news: Files["news"];
  live(raw: RawLive): Live;
  /** What a looked up profile says, as facts. */ read(profile: Profile): Record<string, true | number | null>;
  /** Missions that Triumphs prove, and all that have to be marked for them. */ proof(): { titles: string[]; ids: string[] };
}
export type Game = GameContext<View>;
