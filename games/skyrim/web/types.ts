import type { GameContext, Req } from "@core/types";
import type { GoalGroup } from "../../shared/web/checklist";
import type { MapData, Place } from "../../shared/web/map";

export interface Ingredient { id: string; name: string; /** The add-on it came with, or nothing. */ from: string; effects: string[]; value: number }
export interface Announcement { id: string; title: string; at: string; url: string; added?: string[] }
export interface RawLayer { id: string; group: string; name: string; one?: string; icon: string; hue: number; start?: boolean; tick?: string; note?: string; points: { id: string; name: string; x: number; y: number }[] }
export interface RawGoal { id: string; name: string; note?: string; at?: string; req?: Req; goal?: number }

/** The published files, with everything the player may not see still in them. */
export interface Files {
  map: { land: string; groups: { id: string; name: string }[]; places: Place[]; layers: RawLayer[] };
  alchemy: { ingredients: Ingredient[] };
  checklist: { checked: string; source: { label: string; url: string }; groups: { id: string; name: string; items: RawGoal[] }[] };
  news: { items: Announcement[] };
}
export interface View {
  map: MapData; goals: GoalGroup[]; checked: string; source: { label: string; url: string }; news: Announcement[];
  ingredients: Ingredient[];
}
export type Game = GameContext<View>;
