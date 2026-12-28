import type { GameContext, Req } from "@core/types";

export const SEASONS = ["spring", "summer", "fall", "winter"] as const;
export type Season = (typeof SEASONS)[number];
export type GroupId = "ship" | "fish" | "museum" | "cook" | "craft";
/** A text, and what has to be done before the player may read it. */
export type Gated = [string, Req?];

export interface RawThing {
  id: string; group: GroupId; /** What a save calls it. */ code: string; name: string; kind: string; price: number; image: string; text?: string; where: Gated[];
  seasons?: Season[]; weather?: "sunny" | "rainy"; time?: string; pot?: boolean; difficulty?: number; needs?: [string, number][]; req?: Req;
}
interface RawEvent { hearts: number; what: string; how: string; req?: Req }
export interface RawPerson {
  id: string; code: string; name: string; image: string; season: Season; day: number; home: string; single: boolean; /** The most hearts before a bouquet. */ hearts: number;
  loves: Gated[]; likes: Gated[]; hates: Gated[]; events: RawEvent[]; req?: Req;
}
export interface RawBundle { id: string; name: string; room: string; gold: number; items: [string, number, string][]; need: number; reward: string; req?: Req }
export interface Crop {
  id: string; code: string; name: string; image: string; seasons: Season[]; /** From seed to harvest. */ days: number; /** Days until it bears again, or 0. */ again: number;
  price: number; harvest: number; seed: number | null; shop: string; trellis: boolean; /** What has to happen before the shop sells the seeds. The view leaves it out once it has. */ opens?: Gated; req?: Req;
}
interface RawHunt { id: string; name: string; goal: number; reward: string; kills: string[]; where: string; req?: Req }
interface RawPart { id: string; name: string; about: string; weight: number; goal?: number; req?: Req }
export interface News { id: string; title: string; at: string; url: string; added: string[] }
export interface Festival { name: string; season: Season; from: number; to: number }
export interface Files {
  valley: {
    version: string; things: RawThing[]; people: RawPerson[]; bundles: RawBundle[]; crops: Crop[]; festivals: Festival[]; slayer: RawHunt[]; everyone: string[];
    rewards: Record<string, string>; names: Record<string, string>;
  };
  rules: { perfection: RawPart[]; stardrops: { id: string; name: string; about: string; req?: Req }[] };
  news: News[];
}

export interface Thing extends Omit<RawThing, "where" | "req"> { where: string[]; got: boolean; /** The save says so. */ saved: boolean }
export interface Group { id: GroupId; things: Thing[]; hidden: number; /** With the hidden ones, for the game's own count. */ done: number; total: number }
/** One moment with somebody. Without `what`, the player hasn't got that far with them. */
export interface Moment { hearts: number; key: string; what?: string; how?: string }
export interface Person extends Pick<RawPerson, "id" | "name" | "image" | "season" | "day" | "home" | "single"> { have: number; full: number; loves: string[]; likes: string[]; hates: string[]; events: Moment[] }
export interface Slot { name: string; count: number; quality: string; got: boolean; saved: boolean; thing: Thing | null }
export interface Bundle { id: string; name: string; gold: number; slots: Slot[]; need: number; have: number; done: boolean; reward: string }
export interface Room { id: string; name: string; opens: string; bundles: Bundle[] }
export interface Part { id: string; name: string; about: string; weight: number; have: number; goal: number }
export interface Hunt { id: string; name: string; have: number; goal: number; reward: string; where: string }
export interface Drop { id: string; name: string; about: string; got: boolean; saved: boolean }
export interface Now { season: Season; day: number; year: number; rain: boolean }

/** What a save says about one farmer on a farm. */
export interface Farmer {
  name: string; shipped: string[]; fish: string[]; cooked: string[]; crafted: string[]; /** Points by name. */ friends: Record<string, number>; mail: string[]; events: number[];
  levels: number[]; kills: Record<string, number>; deepest: number; mastery: number;
}
export interface Farm {
  name: string; version: string; season: Season; day: number; year: number; farmers: Farmer[]; museum: string[]; walnuts: number; buildings: string[]; perfect: boolean;
  bundles: Record<string, boolean[]>; bundleData: Record<string, string>;
}

export interface View {
  version: string; ready: boolean; now: Now; farm: { name: string; farmer: string; at: string; version: string } | null;
  groups: Group[]; group(id: GroupId): Group; thing(id: string): Thing | null; named(name: string): Thing | null;
  people: Person[]; person(id: string): Person | null; strangers: number; everyone: string[];
  rooms: Room[]; remixed: boolean; crops: Crop[]; unknownCrops: number; festivals: Festival[];
  percent: number; parts: Part[]; hiddenParts: number; hunts: Hunt[]; hiddenHunts: number; drops: Drop[]; hiddenDrops: number; news: News[];
  bringIn(farm: Farm, farmer: Farmer): { changes: Record<string, string | number | null>; story: string[] };
}
export type Game = GameContext<View>;
