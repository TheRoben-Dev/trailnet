import type { GameContext, Req } from "@core/types";
import type { GoalGroup } from "../../shared/web/checklist";
import type { MapData, Place } from "../../shared/web/map";

/** The published files, with everything the player may not see still in them. */
export interface Files {
  map: { land: string; roads: string; streets: string; rails: string; groups: { id: string; name: string }[]; places: Place[]; layers: RawLayer[] };
  checklist: { checked: string; source: { label: string; url: string }; groups: { id: string; name: string; items: RawGoal[] }[] };
  updates: { items: GameUpdate[] };
}
export interface RawLayer {
  id: string; group: string; name: string; /** What each of them is called, when they have no names of their own. */ one?: string;
  icon: string; hue: number; start?: boolean; area?: boolean; note?: string; tick?: string; req?: Req;
  points: { id: string; x: number; y: number; name?: string }[];
}
export interface RawGoal {
  id: string; name: string; goal: number; note?: string; req?: Req;
  /** Ticks in these layers count towards it. */ layers?: string[];
  /** The layer that shows where to go, but whose ticks aren't what the game counts. */ map?: string;
  /** A finished mission is all of it. */ point?: string;
}
export interface GameUpdate { id: string; title: string; at: string; url: string; added: string[] }
export interface View { map: MapData; goals: GoalGroup[]; updates: GameUpdate[]; source: { label: string; url: string }; checked: string }
export type Game = GameContext<View>;
