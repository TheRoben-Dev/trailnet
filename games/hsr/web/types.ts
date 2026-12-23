import type { Hidden, Req } from "@core/types";
import type { News, RawNews } from "./news";

export type Slot = "head" | "hands" | "body" | "feet" | "sphere" | "rope";
export const SLOTS: Slot[] = ["head", "hands", "body", "feet", "sphere", "rope"];
export const SLOT_NAMES: Record<Slot, string> = {
  head: "Head", hands: "Hands", body: "Body", feet: "Feet", sphere: "Planar Sphere", rope: "Link Rope",
};
/** Slots whose main stat never varies. */
export const FIXED: ReadonlySet<Slot> = new Set(["head", "hands"]);

type Curve = Record<string, [base: number, perLevel: number]>[];
export interface Character {
  name: string; path: string; element: string; rarity: number; base: Curve | null;
  traces: Record<string, [property: string, value: number]> | null; partial?: boolean; twin?: string;
}
export interface Cone { name: string; path: string; rarity: number; base: Curve; stats: Record<string, number>[] }
export interface GearSet { name: string; kind: "relic" | "planar"; effects: string[]; bonus: Record<string, number>[] }
interface RawPlace { name: string; req?: Req | null }
type Raw<T> = T & { req?: Req | null };

export interface RelicPiece { set: string; slot: Slot; rarity: number; name: string; main: string; sub: string; max: number }
type Affixes = Record<string, Record<string, [property: string, base: number, step: number]>>;
export interface Gear {
  relics: Record<string, RelicPiece>; main: Affixes; sub: Affixes;
  properties: Record<string, { name: string; percent: boolean }>;
}

interface RawSetChoice { sets: string[]; alternative: boolean; pairs?: string[]; pairStats?: string[] }
interface RawVariant {
  role: Role; substats: string[]; sets: RawSetChoice[]; planars: RawSetChoice[]; teams: { id: string; cones: string[] }[][];
  speed?: number | null;
}
export type Role = "dps" | "support" | "heal" | "shield";
export const ROLES: Record<Role, string> = { dps: "Damage", support: "Support", heal: "Healing", shield: "Shielding" };
/** What someone does in a team. Healers and shielders are one job: keeping the others standing. */
export type Job = "damage" | "support" | "sustain";
export const JOBS: Record<Job, string> = { damage: "Damage", support: "Support", sustain: "Sustain" };
interface RawBuild {
  weights: Record<string, number>; mains: Partial<Record<Slot, string[]>>; cone: string | null; variants: RawVariant[];
  overridden?: boolean; local?: boolean; note?: string;
}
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
interface RawBanner {
  id: string; type: string; characters?: string[]; cones?: string[]; from: string; /** null: no end announced. */ to: string | null;
  /** Instead of characters or cones, for one that isn't in the synced data yet. */ name?: string; req?: Req | null;
  /** The notice it was read from. Without one it was entered by hand, and `checked` says when. */ news?: string; checked?: string;
  source: { label: string; url?: string }; local?: boolean;
}
export interface Activity {
  id: string; kind: "endgame" | "echo" | "cavern"; name: string; from?: string; to?: string;
  /** Whether the game itself lists these weaknesses. If not, they're what most enemies there share. */
  listed?: boolean;
  /** For each stage, the elements to bring to each side. */
  stages: { stage: number; sides: string[][] }[];
}
export type Materials = [item: string, count: number][];
type Indexed = [index: number, count: number][];
interface Tree<M> { kind: "level" | "ability" | "stat"; name?: string; /** What each level takes, starting with the first. */ steps: [ascension: number, materials: M][] }
export type CostNode = Tree<Materials>;
export interface Cost { ascend: Materials[]; nodes: Record<string, CostNode> }
export interface Material { name: string; rarity: number; kind: "trace" | "enemy" | "exp" | "coneExp" | "credits" | "shadow" | "echo" | "reward" }
interface Levels {
  exp: number[]; books: Record<string, number>; expPerCredit: number; coneExp: Record<string, number[]>; coneBooks: Record<string, number>;
  coneExpPerCredit: number; power: { calyx: number; shadow: number; echo: number }; echoWeekly: number; secondsPerPower: number;
  compose: Record<string, [from: string, count: number]>;
}
/** Costs are shared: a table counts materials by their place in the list that comes with each character or light cone. */
interface RawUpgrades extends Levels {
  items: Record<string, Raw<Material> & { places: RawPlace[] }>; characters: Record<string, [table: number, items: string[]]>; cones: Record<string, [table: number, items: string[]]>;
  tables: { ascend: Indexed[]; nodes: Record<string, Tree<Indexed>> }[]; coneTables: { ascend: Indexed[] }[];
}
export interface Files {
  roster: {
    gameVersion: string | null; characters: Record<string, Raw<Character>>; cones: Record<string, Raw<Cone>>;
    sets: Record<string, Raw<GearSet> & { places: RawPlace[] }>; missing: string[];
  };
  gear: Gear; builds: Record<string, RawBuild>; rates: Rates; banners: RawBanner[]; news?: RawNews | null; overrides: Record<string, string>;
  activities?: Raw<Activity>[]; upgrades?: RawUpgrades | null;
}

/** Everything below is what pages get: names and ids the player may see, or a neutral marker. */
export type Seen<T> = T | Hidden;
export function isHidden(value: unknown): value is Hidden {
  return typeof value === "object" && value !== null && (value as { t?: unknown }).t === "hidden";
}
export interface SetChoice { sets: Seen<string>[]; alternative: boolean; pairStats?: string[]; pairs?: string[] }
export interface Variant { role: Role; substats: string[]; sets: SetChoice[]; planars: SetChoice[]; teams: Team[]; speed: number | null }
export interface Team { members: Seen<{ id: string; cones: string[] }>[]; owned: number; jobs: Job[] }
export interface Build {
  weights: Record<string, number>; mains: Partial<Record<Slot, string[]>>; cones: Seen<string>[]; variants: Variant[];
  overridden: boolean; note?: string;
}
export interface Substat { property: string; value: number; rolls: number }
export interface Relic {
  id: string; slot: Slot; set: string; name: string; rarity: number; level: number; max: number;
  main: { property: string; value: number }; subs: Substat[];
}
export interface Shown {
  level: number; ascension: number; eidolon: number; enhanced: boolean;
  cone: { id: string; level: number; ascension: number; rank: number } | null;
  traces: string[]; relics: Relic[]; unknown: number; at: string;
  /** The level of every trace. Empty for characters imported before these were kept. */
  levels: Record<string, number>;
}
export interface SafeCharacter extends Character {
  id: string; owned: boolean; level?: number; eidolon?: number; cone?: string; rank?: number; shown: Shown | null;
  /** The speed the player wants. 0 means none, and without it the source's own target counts. */
  speedGoal?: number;
  build: Build | null; enhanced: Build | null; job: Job;
}
export interface SafeSet extends GearSet { places: Seen<string>[] }
export interface Banner {
  id: string; type: string; kind: "character" | "cone"; name: Seen<string>; featured: string | null; from: string; to: string | null;
  source: { label: string; url?: string }; news?: string; checked?: string; local: boolean;
}
export interface SafeMaterial extends Omit<Material, "name"> { id: string; name: Seen<string>; places: Seen<string>[] }
export interface Upgrades extends Levels {
  items: Map<string, SafeMaterial>; character(id: string): Cost | null; cone(id: string): { rarity: number; ascend: Materials[] } | null;
}
export interface View {
  gameVersion: string | null; characters: Map<string, SafeCharacter>; hiddenCharacters: number;
  cones: Map<string, Cone>; sets: Map<string, SafeSet>; gear: Gear; rates: Rates; banners: Banner[]; news: News | null;
  activities: Activity[]; hiddenActivities: number; upgrades: Upgrades | null;
  missing: { names: string[]; hidden: number }; unreadable: string[]; overrides: Record<string, string>;
  /** Finds a character by its full name, so a player can add one that's still hidden from them. */
  byFullName(name: string): string | null;
}
