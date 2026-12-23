import type { ComponentType } from "preact";
import type { GameContext, Req } from "@core/types";
import type { Seen } from "./types";

export type Materials = [item: string, count: number][];
type Indexed = [index: number, count: number][];
/** `level` nodes start at 1 and are leveled one by one, `rank` nodes start at 0, and the others are single unlocks. */
interface Tree<M> { kind: "level" | "rank" | "ability" | "stat"; name?: string; /** What each level takes, starting with the first. */ steps: [needs: number, materials: M][] }
export type CostNode = Tree<Materials>;
export interface Cost { ascend: Materials[]; nodes: Record<string, CostNode> }
export interface Material { name: string; rarity: number; kind: string }
interface Levels {
  exp: number[]; books: Record<string, number>; /** Null if a level costs none. */ expPerCredit: number | null; coneExp: Record<string, number[]>;
  coneBooks: Record<string, number>; coneExpPerCredit: number | null; /** What a run costs, for the kinds of run a source has it for. */ power: Record<string, number>;
  /** How often a week bosses give rewards. */ echoWeekly: number | null; secondsPerPower: number;
  compose: Record<string, [from: string, count: number]>;
}
/** Costs are shared: a table counts materials by their place in the list that comes with each character or weapon. */
export interface RawUpgrades extends Levels {
  items: Record<string, Material & { req?: Req | null; places: { name: string; req?: Req | null }[] }>;
  characters: Record<string, [table: number, items: string[]]>; cones: Record<string, [table: number, items: string[]]>;
  tables: { ascend: Indexed[]; nodes: Record<string, Tree<Indexed>> }[]; coneTables: { ascend: Indexed[] }[];
}
export interface SafeMaterial extends Omit<Material, "name"> { id: string; name: Seen<string>; places: Seen<string>[] }
export interface Upgrades extends Levels {
  items: Map<string, SafeMaterial>; character(id: string): Cost | null; cone(id: string): { rarity: number; ascend: Materials[] } | null;
}

/** The parts of a character that a plan needs. */
export interface Unit {
  id: string; name: string; element: string; path: string; owned: boolean; level?: number; cone?: string;
  shown: { level: number; ascension: number; at: string; traces: string[]; levels: Record<string, number>; cone: { id: string; level: number; ascension: number } | null } | null;
}
export interface UpgradeView { gameVersion: string | null; upgrades: Upgrades | null; characters: ReadonlyMap<string, Unit>; cones: ReadonlyMap<string, { name: string; path: string }> }
export type UpgradeGame = GameContext<UpgradeView>;

/** How levels work in a game, and which materials cost a run. */
export interface UpgradeRules {
  top: number; /** The last level that needs no ascension. Each ascension after it adds ten. */ first: number; last: number;
  /** What a step of a node asks for: an ascension, or a level. */ needs: "ascension" | "level";
  /** The level of nodes in the preset between "next" and "all". */ middle: number;
  credits: string;
  /** Titles name the materials and not the kind of place, because someone new may not have met it yet. In the order they're shown. */
  farmed: Record<string, { title: string; run: string; /** Where, if the materials don't come with places of their own. */ where?: string; /** Materials of several rarities, lowest first. */ tiers?: string[] }>;
  /** Materials that no run gives. */ elsewhere: Record<string, { title: string; text: string }>;
}
export interface UpgradeWords {
  base: string; Picture: ComponentType<{ kind: "character" | "item"; id: string; name?: string; size: number; class?: string }>;
  one: string; a: string; /** The address of a character's own page. */ page: string; cone: string;
  presets: Record<"middle" | "all" | "next", string>; ascended: string;
  groups: { ability: string; stat: string }; raised(goal: { level: number; ascension: number }): string;
  old: string; power: string; /** Its short name. */ spent: string; weekly: string; drops: string;
}
