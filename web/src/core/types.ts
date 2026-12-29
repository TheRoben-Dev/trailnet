import type { ComponentType } from "preact";

/** A spoiler requirement: progress points, combined with "all of" and "any of". */
export type Req = string | { all: Req[] } | { any: Req[] };
/** Which setting governs a requirement: the story, or characters the player hasn't met. */
export type Scope = "story" | "roster";
export type See = (req: Req | undefined, scope?: Scope) => boolean;

export type Value = string | number | boolean | null;
export type Facts = Readonly<Record<string, Value>>;

export interface Point {
  id: string;
  title: string;
  kind: string;
  chapter: string | null;
  order: number;
  /** Every one of these must be done first, or just one of them if `any` is set. */
  requires: string[];
  any?: boolean;
  /** Points with a minimum account level can't be offered automatically. */
  level?: number;
}
export interface Chapter { id: string; title: string; order: number; kind: string }
export interface ProgressData { points: Point[]; chapters: Chapter[]; kinds?: Record<string, string> }

export type Inline =
  | { t: "text" | "code"; v: string }
  | { t: "br" }
  | { t: "b" | "i"; c: Inline[] }
  | { t: "a"; href: string; c: Inline[] }
  | { t: "ref"; kind: string; id: string; c?: Inline[] };
export type Align = "center" | "right";
export type Block =
  | { t: "h"; level: number; id: string; c: Inline[] }
  | { t: "p"; c: Inline[]; align?: Align }
  | { t: "ul" | "ol"; items: Inline[][] }
  | { t: "table"; head: Inline[][]; rows: Inline[][][] }
  | { t: "img"; alt: string; src: string };
/** What a spoiler leaves behind. It carries nothing that came from the hidden content. */
export interface Hidden { t: "hidden"; key: string; hint?: string; important?: boolean }

interface Gate { t: "gate"; req: Req; hint?: string; important?: boolean }
export type RawInline =
  | Extract<Inline, { t: "text" | "code" | "br" }>
  | { t: "b" | "i"; c: RawInline[] }
  | { t: "a"; href: string; c: RawInline[] }
  | { t: "ref"; kind: string; id: string; c?: RawInline[] }
  | (Gate & { c: RawInline[] });
export type RawBlock =
  | { t: "h"; level: number; id: string; c: RawInline[] }
  | { t: "p"; c: RawInline[]; align?: Align }
  | { t: "ul" | "ol"; items: RawInline[][] }
  | { t: "table"; head: RawInline[][]; rows: RawInline[][][] }
  | { t: "img"; alt: string; src: string }
  | (Gate & { blocks: RawBlock[] });

export interface GuideMeta {
  id: string; topic: string; title: string; summary: string; gameVersion: string;
  sources: { label: string; url?: string }[]; author: string; reviewed: string; status: "draft" | "reviewed";
  related: string[]; refs: string[]; external: { label: string; url: string }[]; local?: boolean;
}
export interface RawGuide extends GuideMeta { req?: Req; safeTitle?: string; blocks: RawBlock[] }

export type SafeInline =
  | Extract<Inline, { t: "text" | "code" | "br" }>
  | { t: "b" | "i"; c: SafeInline[] }
  | { t: "a"; href: string; c: SafeInline[] }
  | { t: "link"; to: string; c: SafeInline[] }
  | Hidden;
export type SafeBlock =
  | { t: "h"; level: number; id: string; c: SafeInline[] }
  | { t: "p"; c: SafeInline[]; align?: Align }
  | { t: "ul" | "ol"; items: SafeInline[][] }
  | { t: "table"; head: SafeInline[][]; rows: SafeInline[][][] }
  | { t: "img"; alt: string; src: string }
  | Hidden;
export interface SafeGuide extends GuideMeta { blocks: SafeBlock[]; hidden: boolean; missing: boolean; outdated: boolean }

/** A story written for TrailNet: a guide whose topic is the shelf it stands on. */
/** An official video on YouTube. */
export interface Video { id: string; seconds: number }
export interface RawStory extends RawGuide { order: number; video?: Video }
export interface RawShelf { id: string; title: string; about: string; req?: Req }
/** One of the game's own texts. Its blocks are in a file of their own, because all of them together are large. */
export interface RawEntry { id: string; topic: string; title: string; summary: string; minutes: number; refs: string[]; req?: Req }
export type RawTexts = Record<string, RawBlock[]>;
export interface RawLore { shelves: RawShelf[]; stories: RawStory[]; entries?: RawEntry[] }
/** Something to read on a shelf. `guide` is there when it was written for TrailNet, and missing when it's from the game. */
export interface Story { id: string; title: string; summary: string; minutes: number; refs: string[]; hidden: boolean; guide?: SafeGuide; video?: Video }
export interface Shelf { id: string; /** Null while even its name is a spoiler. */ title: string | null; about: string; stories: Story[] }

/** Something with a name that guides can link to and search can find. */
export interface Entity {
  kind: string; id: string; name: string; to: string; label: string; icon?: string; keywords?: string; req?: Req;
  scope?: Scope;
}

/** One achievement as published. Only `core/achievements.ts` may read these. */
export interface RawAchievement {
  id: string; group: string; name: string; about?: string; req?: Req;
  /** Entries it names, like `char:1308`. Every one of them has to be visible to the player. */
  refs?: string[];
  /** The game itself doesn't show it before it's earned. */
  secret?: boolean;
}
export interface AchievementData {
  groups: { id: string; name: string }[]; items: RawAchievement[];
  /** Why these can only be ticked by hand. */ manual?: string;
  /** The game version of the names, when a source called `achievements` syncs them. */ version?: string;
  /** Where the names are from, when they're written in the repository. */ list?: { label: string; url: string; checked: string };
}

export interface SourceStatus {
  name: string; label: string; url: string; license: string; ok: boolean; stale: boolean;
  syncedAt?: string; checkedAt?: string; error?: string | null;
}
export interface GameIndex {
  version?: string; files?: string[]; /** The version of the game's own lore texts. */ texts?: string; publishedAt?: string; error?: string | null; sources: SourceStatus[];
}
export interface DataIndex { generatedAt: string | null; appVersion: string; games: Record<string, GameIndex> }

export type Capability =
  | "roster" | "build-check" | "account-import" | "pull-calculator" | "pull-planner" | "farming" | "upgrade-planner" | "team-builder" | "guides"
  | "lore" | "news" | "progress" | "map" | "checklist" | "finder" | "achievements" | "drop-picker" | "item-shop"
  | "live" | "mastery" | "drops" | "recipes" | "recipe-planner" | "portals" | "bases" | "creatures" | "nursery" | "garage"
  | "calendar" | "collection" | "bundles" | "villagers" | "crops";
export interface Manifest {
  id: string; name: string; capabilities: Capability[]; /** The game's app on Steam, if achievements can be read there. */ steam?: number | number[]; theme: { accent: string }; notice: string;
}
export interface Tracker {
  key: string; group: string; label: string; type: "number" | "flag"; max?: number; req?: Req;
}

export interface PageProps<V> { game: GameContext<V>; params: string[] }
export interface GameContext<V = unknown> {
  id: string; manifest: Manifest; view: V; facts: Facts; see: See; base: string; index: GameIndex;
  set(changes: Record<string, Value>): void;
  resolve(kind: string, id: string): Entity | null;
  /** Guides and stories about one entity that the player may read. */
  guidesFor(kind: string, id: string): { to: string; title: string; summary: string }[];
  /** Shows one hidden thing until the player leaves the page. */
  reveal(key: string): void;
  asset(path: string | undefined): string | undefined;
}
export interface GamePage<V> {
  path: string; title: string; capability: Capability; nav?: boolean; /** One line for the start page. */ about?: string; component: ComponentType<PageProps<V>>;
}

/** Something with a date that the player may want to know about on the start page. */
export interface Dated { name: string; /** What happens then, as in "ends". */ verb: string; at: string; to: string }
/** An update of the game for the feed on the start page: what came with it, in a few short lines. */
export interface Update {
  id: string; title: string; at: string; /** A page of ours, or an https address elsewhere. */ to: string;
  added: { label?: string; text: string }[];
}
/** Something to do now, for Today on the start page. */
export interface Todo {
  /** The same every time it comes back. */ id: string; name: string; note?: string; to: string;
  /** When it starts over, leaves or happens. */ until?: string;
  /** What everybody who plays has to do again, such as a daily. It can be ticked off until `until`, and shows for the games somebody plays. */
  routine?: boolean;
}
/** What a game says on the start page. Every game's card has the same shape, so a module gives content and no markup. */
export interface Glance {
  /** The card shows the first three that load, side by side, and one alone fills the width. Only what the player may see. */
  pictures: string[];
  /** The part to keep when a picture is cut to size, as in CSS `object-position`. */ focus?: string;
  /** What's worth knowing now, the most useful first. The card shows two, and fills up with its own. */
  lines: { label: string; text: string; to: string }[];
  /** What ends or comes, for Coming up. Something that's in `today` isn't here too. */
  dates: Dated[];
  updates: Update[];
  /** What to do today, only what the player may see. */
  today?: Todo[];
}

/** The web half of a game module. `view` is the only place that sees unredacted data. */
export interface GameModule<V = unknown> {
  pages: GamePage<V>[];
  /** Turns raw published files into what the player may see. Everything rendered comes from this. */
  view(files: Record<string, unknown>, ctx: { see: See; facts: Facts; revealed: ReadonlySet<string> }): V;
  entities(files: Record<string, unknown>, facts: Facts): Entity[];
  gameVersion(files: Record<string, unknown>): string | null;
  trackers: Tracker[];
  /** What the server half can remind of. Each is on unless the fact `remind/<key>` is false. */
  reminders?: { key: string; label: string; about: string }[];
  /** Lets the player mark single things to be reminded of. Shown below those. */
  Marks?: ComponentType<{ game: GameContext<V> }>;
  /** Moving line art in the light behind every page of the game. Decoration only, and has to look finished standing still. */
  Backdrop?: ComponentType;
  /** The module's part of the game's home screen. */
  Summary?: ComponentType<{ game: GameContext<V> }>;
  /** The module's part of the start page. */
  glance?(game: GameContext<V>): Glance;
  /** Extra controls on the progress page, such as marking owned characters. */
  Setup?: ComponentType<{ game: GameContext<V> }>;
}
export function defineGame<V>(module: GameModule<V>): GameModule {
  return module as unknown as GameModule;
}
