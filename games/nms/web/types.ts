import type { GameContext, Req } from "@core/types";

export type Group = "material" | "product" | "curiosity" | "food" | "technology" | "building";
export interface RawItem {
  id: string; name: string; group: Group; kind: string; value: number; image: string | null; colour: string | null; /** The game's own names for it, as in a save. */ codes: string[];
  symbol?: string; text?: string; req?: Req; textReq?: Req;
}
export type How = "craft" | "refine" | "cook";
/** One way to make something. `n` come out of what goes in, and `time` is in seconds. */
export interface Way { id: string; how: How; out: string; n: number; from: [string, number][]; time: number; name: string }
export interface RawGlyph { hex: string; box: string; transform: string; paths: string[] }
export interface News { id: string; title: string; at: string; url: string; added: string[] }
export interface Files {
  things: { version: string | null; items: RawItem[]; ways: Way[] };
  glyphs: RawGlyph[];
  save: Record<string, string>;
  news: (News & { req?: Req })[];
}

export interface Item extends Omit<RawItem, "req" | "textReq" | "codes"> {
  have: number; /** The save says so, not the player. */ synced: boolean; /** The player knows the blueprint. */ known: boolean;
}

export interface Place { /** Counted from 1. */ galaxy: number; /** Twelve glyphs, as letters and numbers. */ code: string }
/** Somewhere worth going back to. `synced` ones come from the save: only their note belongs to the player. */
export interface Spot { id: string; base: boolean; name: string; place: Place | null; kind: string; note: string; synced: boolean; freighter: boolean; parts: number; at: number }

export type Inventory = Record<string, number>;
export interface SavedBase { id: string; name: string; freighter: boolean; place: Place; parts: number; at: number }
export interface Save {
  name: string; hours: number; stock: Inventory; known: string[]; glyphs: number; units: number; nanites: number; quicksilver: number; bases: SavedBase[];
}

/** One thing on the plan, with everything that's still needed of it. */
export interface Need { item: Item; amount: number; have: number; missing: number }
export interface Step { item: Item; way: Way; runs: number; amount: number }
export interface Plan { gather: Need[]; steps: Step[]; /** Seconds in refiners and processors, one after another. */ time: number }
export interface Wanted { item: Item; count: number }

export interface View {
  version: string | null; items: Item[]; hidden: number;
  item(id: string): Item | null;
  /** The ways to make it that the player may see. `held` more are beyond their trail. */
  ways(id: string): { ways: Way[]; held: number };
  uses(id: string): Way[];
  chosen(id: string): Way | null;
  wanted: Wanted[]; plan: Plan;
  glyphs: { hex: string; box: string; transform: string; paths: string[]; known: boolean }[];
  spots: Spot[]; news: News[];
  /** What has to change so that TrailNet says what the save says. Null when it isn't a save. */
  read(bytes: Uint8Array): { save: Save; changes: Record<string, string | number | true | null>; things: number } | null;
}
export type Game = GameContext<View>;
