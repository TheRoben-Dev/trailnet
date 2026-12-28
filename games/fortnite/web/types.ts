import type { GameContext } from "@core/types";
import type { GoalGroup } from "../../shared/web/checklist";
import type { MapData } from "../../shared/web/map";

export interface Season { id: string; name: string; version: string; island: string; ends: string; source: { label: string; url: string } }
export interface RawPlace { id: string; name: string; /** Percent of the map's width and height. */ x: number; y: number; landmark: boolean }
export interface Offer {
  /** What the offer is about, the same whenever it returns. */ item: string; name: string; kind: string; section: string;
  price: number; /** The price before a discount. */ was: number | null; until: string | null; image: string | null; /** What else is in it. */ holds: string[];
}
export interface RawGoal { id: string; name: string; goal?: number; note?: string; /** Counts the named places ticked on the map. */ places?: boolean }
/** What the game says is new. */
export interface News { date: string | null; items: { title: string; text: string }[] }
export interface Files {
  map: { picture: string | null; places: RawPlace[] };
  shop: { date: string | null; offers: Offer[] };
  news: News;
  season: Season;
  checklist: { checked: string; source: { label: string; url: string }; groups: { id: string; name: string; until?: string; items: RawGoal[] }[] };
}

export interface Landing { at: string; place: string; name: string; rank: number }
export interface Place extends RawPlace { avoid: boolean; landings: Landing[] }
export interface ShopItem extends Offer { wished: boolean }
export interface Wish { item: string; name: string; offer: ShopItem | null }
export interface Counts { matches: number; wins: number; kills: number; minutes: number }
export type Mode = "overall" | "solo" | "duo" | "squad";
export type Window = "season" | "lifetime";
export interface Stats { name: string; level: number | null; at: string; stats: Record<Window, Partial<Record<Mode, Counts>>> }
export interface View {
  map: MapData; places: Place[]; landings: Landing[]; shop: { date: string | null; items: ShopItem[]; wishes: Wish[] };
  news: News; goals: GoalGroup[]; season: Season; over: boolean; checked: string; source: { label: string; url: string }; stats: Stats | null;
}
export type Game = GameContext<View>;
