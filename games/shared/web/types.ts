import type { ComponentType } from "preact";
import type { GameContext, Hidden, Value as Fact } from "@core/types";
import type { News } from "./news";

/** What games with a warp or signal search have in common. A game's own `View` has at least these parts. */
export interface Value<T> { value: T; status: string; source: string; note?: string }
export interface WarpType {
  label: string; target: "character" | "cone"; pityGroup: string; base: Value<number>; consolidated: Value<number>;
  hardPity: Value<number>; featured: Value<number>; featuredAlternative?: Value<number>; guarantee: Value<boolean>;
  softPity: { start: number; step: number; status: string; source: string }; local?: boolean;
}
export interface Rates {
  checked: string; sources: Record<string, { label: string; url?: string }>; jadePerPull: Value<number>;
  types: Record<string, WarpType>;
}
export interface RawBanner {
  id: string; type: string; characters?: string[]; cones?: string[]; from: string; /** null: no end announced. */ to: string | null;
  /** Instead of characters or cones, for one that isn't in the synced data yet. */ name?: string; req?: import("@core/types").Req | null;
  /** The notice it was read from. Without one it was entered by hand, and `checked` says when. */ news?: string; checked?: string;
  source: { label: string; url?: string }; local?: boolean;
}
export type Seen<T> = T | Hidden;
export function isHidden(value: unknown): value is Hidden {
  return typeof value === "object" && value !== null && (value as { t?: unknown }).t === "hidden";
}
/** `cone` is whatever weapon a game has banners for: a light cone, or a W-Engine. */
export type Kind = "character" | "cone";
export interface Banner {
  id: string; type: string; kind: Kind; name: Seen<string>; featured: string | null; from: string; to: string | null;
  source: { label: string; url?: string }; news?: string; checked?: string; local: boolean;
}
export interface PullView { gameVersion: string | null; rates: Rates; banners: Banner[]; news: News | null }
export type PullGame = GameContext<PullView>;
export type Facts = Readonly<Record<string, Fact>>;

/** A game's own words for the shared pages, and the few things they can't know. */
export interface Words {
  /** The address of the game's pages, such as `/hsr`. */ base: string;
  Picture: ComponentType<{ kind: Kind; id: string; name?: string; size: number; class?: string }>;
  /** How many copies the profile says the player has. -1 is none. */ owned(game: PullGame, id: string): number;
  /** Lower case, as in "a light cone beyond your trail". */ one: Record<Kind, string>; many: Record<Kind, string>;
  /** "Eidolon 2", or "E2" where there's little room. The first copy is 0. */ copies(kind: Kind, n: number): string; short(kind: Kind, n: number): string;
  most: Record<Kind, number>;
  /** The best rarity, "5★". */ top: string; warp: string; warps: string;
  currency: string; /** In a sentence, "jade". */ money: string; passes: string;
  daily: { amount: number; source: string };
  records: string[]; refund: string;
  collab: { label: string; note: string; group: string };
  /** The account level that notices ask for. */ level: string;
  newsNote: string;
}
