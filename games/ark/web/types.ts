import type { GameContext, Req } from "@core/types";
import type { GoalGroup } from "../../shared/web/checklist";

/** A food: its name, what it does for the bond, and how much hunger it stills. */
export type Meal = [string, number, number];
export interface Tame {
  /** What the bond takes, and more for each level. */ need: [number, number];
  /** How quickly eating makes the taming less effective. */ loss: number;
  /** Hunger lost in a second. */ hunger: number; eats: Meal[];
  /** Torpor at level 1, more for each level as a share of it, and how fast it wears off. Only for a creature that is knocked out. */ torpor?: [number, number, number];
}
/** All in seconds, at the game's own pace. */
export interface Raise { egg: number; belly: number; grow: number; rest: [number, number]; warm?: [number, number] }
export interface Creature {
  id: string; name: string; classes: string[]; from: string; flies: boolean; how: "knock" | "hand" | ""; images: string[];
  /** Health, stamina, oxygen, food, weight and melee damage: at level 1, and what a wild level adds as a share of it. */ stats: ([number, number] | null)[];
  tame?: Tame; raise?: Raise;
}
export interface Rates { tame: number; hatch: number; grow: number; cuddle: number }
export interface Server extends Rates { id: string; name: string }
export interface News { id: string; title: string; at: string; url: string; added: string[] }
interface Guardian { id: string; name: string; goal: number; needs?: string; req?: Req }
interface Artifact { id: string; name: string; cave?: string; at: string }
export interface Files {
  creatures: { version: string | null; items: Creature[] };
  checklist: { checked: string; source: { label: string; url: string }; groups: { id: string; name: string; guardians: Guardian[]; artifacts: Artifact[] }[] };
  rates: Server[]; news: News[];
}

/** An egg or a young one. Times are in milliseconds since 1970. */
export interface Baby { id: string; of: Creature; name: string; /** When it starts to grow, which for an egg is when it hatches. */ born: number; grown: number }
/** One of the player's own. The stats are in the order of a creature's, melee damage in percent. */
export interface Own {
  id: string; of: Creature; name: string; sex: "f" | "m" | ""; level: number; stats: (number | null)[]; mutations: number; imprint: number;
  /** Its six colours, as #rrggbb, or empty. */ colours: string[]; synced: boolean;
}
export interface View {
  version: string | null; creatures: Creature[]; creature(id: string): Creature | null;
  servers: Server[]; server: string; rates: Rates;
  babies: Baby[]; own: Own[]; goals: GoalGroup[]; checked: string; source: { label: string; url: string }; news: News[];
}
export type Game = GameContext<View>;
