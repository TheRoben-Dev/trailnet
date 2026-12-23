import type { Req } from "@core/types";
import type { RawNews } from "../../shared/web/news";
import type { PullView, Rates, RawBanner, Seen } from "../../shared/web/types";
import type { RawUpgrades, Upgrades } from "../../shared/web/upgrade-types";

export { isHidden, type Banner, type Rates, type Seen } from "../../shared/web/types";

/** Shared code says "character" and "cone". Here those are agents and W-Engines, and a path is a specialty. */
export type Slot = "1" | "2" | "3" | "4" | "5" | "6";
export const SLOTS: Slot[] = ["1", "2", "3", "4", "5", "6"];
export const slotName = (slot: Slot): string => `Disc ${slot}`;
/** Discs whose main stat never varies. */
export const FIXED: ReadonlySet<Slot> = new Set(["1", "2", "3"]);

type Totals = Record<string, number>;
export interface Stats { base: Totals; /** Per level, in ten-thousandths. */ growth: Totals; promotion: Totals[]; core: Totals[] }
export interface Character {
  name: string; path: string; element: string; /** The name of an attribute that counts as `element`. */ special?: string;
  /** 5 is S-Rank, 4 is A-Rank. */ rarity: number; stats: Stats; /** Their own W-Engine. */ cone: string | null; /** Their faction. */ camp: string | null;
}
type Stat = [property: string, value: number];
export interface Cone { name: string; path: string; rarity: number; main: Stat; second: Stat }
export interface DiscSet { name: string; bonus: Totals; effects: string[]; stages: string[] }
type Raw<T> = T & { req?: Req | null };

export interface Gear {
  discs: Record<string, [set: string, rarity: number]>; properties: Record<string, { name: string; percent: boolean }>;
  /** How a W-Engine's stats grow, by rarity: with each level, and with each modification. In ten-thousandths. */
  rates: { level: Record<string, number[]>; star: Record<string, [main: number, second: number][]> } | null;
}
/** Who has to be in the squad for an agent's Additional Ability. Any one of these is enough. */
export interface Partners { specialties: string[]; attribute: boolean; camp: boolean; defensive: boolean }
interface RawBuild {
  partners: Partners | null; skills: number[][] | null; subs?: string[]; mains?: Partial<Record<Slot, string[]>>; sets?: [four: string, two: string][];
  overridden?: boolean; note?: string;
}
/** A stage that drops drive discs. */
export interface Stage { id: string; kind: "cleanup"; name: string; weak: string[]; sets: string[] }
export interface Files {
  roster: { gameVersion: string | null; characters: Record<string, Raw<Character>>; cones: Record<string, Raw<Cone>>; sets: Record<string, Raw<DiscSet>> };
  gear: Gear; builds: Record<string, RawBuild>; rates: Rates; banners: RawBanner[]; news?: RawNews | null; activities: Raw<Stage>[]; upgrades?: RawUpgrades | null;
}

/** Everything below is what pages get: names and ids the player may see, or a neutral marker. */
export interface Build { subs: string[]; mains: Partial<Record<Slot, string[]>>; sets: { four: Seen<string>; two: Seen<string> }[]; overridden: boolean; note?: string }
export interface Disc {
  id: string; slot: Slot; set: string; rarity: number; level: number; main: { property: string; value: number };
  subs: { property: string; value: number; rolls: number }[];
}
export interface Shown {
  level: number; ascension: number; eidolon: number; core: number; cone: { id: string; level: number; ascension: number; rank: number } | null;
  discs: Disc[]; unknown: number; at: string; /** The level of every skill, with the Core Skill as "5". */ levels: Record<string, number>; traces: string[];
}
export interface SafeCharacter extends Omit<Character, "cone"> {
  id: string; owned: boolean; level?: number; eidolon?: number; cone?: string; rank?: number; shown: Shown | null;
  /** The W-Engine made for them. */ signature: Seen<string> | null;
  build: Build | null; skills: number[][] | null; partners: Partners | null;
}
export interface View extends PullView {
  characters: Map<string, SafeCharacter>; hiddenCharacters: number; cones: Map<string, Cone>; sets: Map<string, DiscSet>; gear: Gear;
  stages: Stage[]; upgrades: Upgrades | null; byFullName(name: string): string | null;
}
