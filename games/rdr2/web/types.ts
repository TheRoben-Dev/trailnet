import type { GameContext, Req } from "@core/types";
import type { GoalGroup } from "../../shared/web/checklist";
import type { Heat } from "../../shared/web/map-view";
import type { MapData, Place } from "../../shared/web/map";

/** The published files, with everything the player may not see still in them. */
export interface Files {
  map: {
    land: string; roads: string; rails: string; late: { req: Req; right: number; below: number; /** Its regions and towns, which an announcement may name. */ names: string[] }; groups: { id: string; name: string }[];
    places: (Place & { req?: Req })[]; layers: RawLayer[];
  };
  wildlife: { species: { id: string; name: string; kind: Kind; cells: number[] }[] };
  checklist: { checked: string; source: { label: string; url: string }; groups: { id: string; name: string; items: RawGoal[] }[] };
  news: { items: Announcement[] };
  steam: { story: Record<string, string>; checklist: Record<string, string> };
}
export interface Announcement { id: string; title: string; at: string; url: string }
export interface RawLayer {
  id: string; group: string; name: string; one?: string; icon: string; hue: number; start?: boolean; area?: boolean; note?: string; req?: Req;
  points: { id: string; x: number; y: number; name?: string }[];
}
export interface RawGoal { id: string; name: string; goal: number; note?: string; req?: Req; layer?: string; seen?: Kind[]; point?: string }

export type Kind = "animal" | "bird" | "fish" | "plant";
export interface Species { id: string; name: string; kind: Kind; seen: boolean; spots: Heat[]; /** Some of its places are in a part of the map the player can't see yet. */ more: boolean }
export interface Mission { id: string; title: string }
export interface View {
  map: MapData; news: Announcement[]; species: Species[]; goals: GoalGroup[]; source: { label: string; url: string }; checked: string;
  /** Finds a mission by its full title, as the progress page does, so nothing comes up that the player didn't name. */
  mission(title: string): Mission | null;
  /** The unfinished missions up to and including this one. */
  upTo(id: string): string[];
  /** What a list of Steam achievements proves, and the profile doesn't have yet. */
  proof(achievements: string[]): { story: Mission | null; goals: { id: string; name: string; goal: number }[] };
}
export type Game = GameContext<View>;
