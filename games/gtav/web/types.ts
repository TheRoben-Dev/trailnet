import type { GameContext, Req } from "@core/types";
import type { GoalGroup } from "../../shared/web/checklist";
import type { MapData, Place } from "../../shared/web/map";

/** The published files, with everything the player may not see still in them. */
export interface Files {
  map: { land: string; roads: string; streets: string; rails: string; groups: { id: string; name: string }[]; places: Place[]; layers: RawLayer[] };
  garage: { vehicles: Omit<Vehicle, "owned">[] };
  checklist: { checked: string; source: { label: string; url: string }; groups: { id: string; name: string; items: RawGoal[] }[] };
  news: { items: Announcement[] };
  steam: { story: Record<string, string>; checklist: Record<string, string[]> };
}
export interface Announcement { id: string; title: string; at: string; url: string; added: string[] }
export interface RawLayer {
  id: string; group: string; name: string; one: string; icon: string; hue: number; start?: boolean; tick?: string; note?: string; req?: Req;
  points: { id: string; x: number; y: number }[];
}
export interface RawGoal { id: string; name: string; goal: number; note?: string; req?: Req; /** Map layers whose ticks count. */ layers?: string[]; /** Missions that count. */ points?: string[] }

export interface Vehicle { id: string; name: string; maker: string; kind: string; seats: number; owned: boolean }
export interface Mission { id: string; title: string }
export interface View {
  map: MapData; vehicles: Vehicle[]; news: Announcement[]; goals: GoalGroup[]; source: { label: string; url: string }; checked: string;
  /** Finds a mission by its full title, as the progress page does, so nothing comes up that the player didn't name. */
  mission(title: string): Mission | null;
  /** The unfinished missions up to and including this one. */
  upTo(id: string): string[];
  /** What a list of Steam achievements proves, and the profile doesn't have yet. `found` are keys of whole map layers. */
  proof(achievements: string[]): { story: Mission | null; layers: { name: string; keys: string[] }[] };
}
export type Game = GameContext<View>;
