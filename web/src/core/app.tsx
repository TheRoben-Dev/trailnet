import { createContext, type ComponentChildren, type JSX } from "preact";
import { useCallback, useContext, useEffect, useMemo, useState } from "preact/hooks";
import modules from "virtual:games";
import { achievementsView, type Achievements } from "./achievements";
import { Progress } from "./progress";
import { guideText, makeSee, redactGuide, redactLore, redactText, type SpoilerSettings } from "./redact";
import { usePath, useVisit } from "./router";
import { SteamSync } from "./steam";
import { Store } from "./store";
import type {
  AchievementData, DataIndex, Entity, GameContext, GameIndex, GameModule, Manifest, ProgressData, RawGuide, RawLore, RawTexts, SafeBlock,
  SafeGuide, See, Shelf, Story, Value,
} from "./types";
import { applyIfSafe } from "./updates";

/** Everything the core knows about one game. Only redacted data leaves this module. */
export interface LoadedGame {
  manifest: Manifest; module: GameModule; index: GameIndex; ready: boolean; error: string | null;
  progress: Progress; guides: SafeGuide[]; shelves: Shelf[]; context: GameContext; see: See; entities: Entity[];
  /** The version of the game the data is from. */
  version: string | null;
  /** The game's own lore texts, not redacted: they are only for `show`. Null when they can't be loaded. */
  texts(): Promise<RawTexts | null>;
  /** One of those texts, as far as the player may see it now. Null when it isn't among them. */
  show(story: Story, texts: RawTexts): SafeBlock[] | null;
  /** Null when the game has none, or their names haven't arrived yet. */
  achievements: Achievements | null;
}
export interface Hit { to: string; title: string; label: string; icon?: string; snippet?: string }
interface AppState {
  store: Store; steam: SteamSync; games: LoadedGame[]; index: DataIndex | null; offline: boolean; settings: SpoilerSettings;
  setSetting(key: keyof SpoilerSettings, show: boolean): void;
  search(query: string): Hit[]; refresh(): Promise<void>;
}

const registry: [Manifest, GameModule][] = modules;
const Context = createContext<AppState | null>(null);
export function useApp(): AppState {
  const state = useContext(Context);
  if (!state) throw new Error("outside the app");
  return state;
}

type Files = Record<string, unknown>;
const NONE: ReadonlySet<string> = new Set();
const EMPTY: ProgressData = { points: [], chapters: [] };

async function fetchFiles(game: string, entry: GameIndex): Promise<Files> {
  const names = entry.files ?? [];
  const loaded = await Promise.all(names.map(async (name) => {
    const response = await fetch(`/data/${game}/${entry.version ?? ""}/${name}.json`);
    if (!response.ok) throw new Error(`${name}: ${response.status}`);
    return [name, await response.json()] as const;
  }));
  return Object.fromEntries(loaded);
}

interface Read { to: string; title: string; summary: string; refs: string[]; label: string; text: string }

/** Every guide and story the player may read. The game's own texts are found by their title and summary. */
function reads(game: string, guides: SafeGuide[], shelves: Shelf[]): Read[] {
  return [
    ...guides.filter((g) => !g.hidden).map((g) => ({ ...g, to: `/${game}/guides/${g.id}`, label: "Guide", text: guideText(g) })),
    ...shelves.flatMap((s) => s.stories).filter((s) => !s.hidden)
      .map((s) => ({ ...s, to: `/${game}/lore/${s.id}`, label: "Lore", text: s.guide ? guideText(s.guide) : s.summary })),
  ];
}

const textsAt = (game: string, version: string): string => `/data/${game}/${version}/texts.json`;
const loadedTexts = new Map<string, Promise<RawTexts | null>>();

/** The game's own lore texts. They are only read when someone opens one, and kept until the page closes. */
function texts(game: string, version: string | undefined): Promise<RawTexts | null> {
  if (!version) return Promise.resolve(null);
  const url = textsAt(game, version);
  const loading = loadedTexts.get(url) ?? fetch(url).then((r) => (r.ok ? r.json() as Promise<RawTexts> : null)).catch(() => null);
  loadedTexts.set(url, loading);
  void loading.then((t) => { if (!t) loadedTexts.delete(url); });
  return loading;
}

/** Saves the index only after its files are saved, then drops older ones. Offline use never sees half a sync. */
async function keepOffline(response: Response, index: DataIndex): Promise<void> {
  if (!("caches" in window)) return;
  const cache = await caches.open("trailnet-data-v1");
  await cache.put("/data/index.json", response);
  const current = new Set(Object.entries(index.games).flatMap(([game, g]) => [`${game}/${g.version ?? ""}`, `${game}/${g.texts ?? ""}`]));
  for (const request of await cache.keys()) {
    const version = /^\/data\/([^/]+\/[^/]+)\//.exec(new URL(request.url).pathname)?.[1];
    if (version && !current.has(version)) await cache.delete(request);
  }
  // Last, because these are large: everything else already works offline by now.
  for (const [game, { texts: version }] of Object.entries(index.games)) {
    if (version && !(await cache.match(textsAt(game, version)))) await cache.add(textsAt(game, version));
  }
}

export function Provider({ children }: { children: ComponentChildren }): JSX.Element {
  const [store] = useState(() => new Store());
  const [steam] = useState(() => new SteamSync(store, registry.flatMap(([m]) => (m.steam ? [m.id] : []))));
  const [tick, bump] = useState(0);
  const [index, setIndex] = useState<DataIndex | null>(null);
  const [offline, setOffline] = useState(false);
  const [files, setFiles] = useState<Record<string, { version: string; files: Files } | { error: string }>>({});
  const path = usePath();
  // "Reveal once" belongs to one visit by one profile. Any other visit starts with everything hidden, from its first frame.
  const here = `${useVisit()}/${store.current ?? ""}`;
  const [reveals, setReveals] = useState<{ here: string; keys: ReadonlySet<string> }>({ here, keys: NONE });
  const revealed = reveals.here === here ? reveals.keys : NONE;

  useEffect(() => store.subscribe(() => bump((n) => n + 1)), [store]);
  useEffect(() => steam.subscribe(() => bump((n) => n + 1)), [steam]);
  useEffect(() => void store.sync(), [store]);
  useEffect(() => { steam.start(); return () => steam.stop(); }, [steam]);
  useEffect(() => { applyIfSafe(); }, [path, store.current]);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/data/index.json");
      if (!response.ok) throw new Error(String(response.status));
      const copy = response.clone();
      const next = (await response.json()) as DataIndex;
      let complete = true;
      setIndex(next);
      setOffline(!navigator.onLine);
      for (const [manifest] of registry) {
        const entry = next.games[manifest.id];
        if (!entry?.version) continue;
        const version = entry.version;
        try {
          const loaded = await fetchFiles(manifest.id, entry);
          setFiles((f) => {
            const old = f[manifest.id];
            return old && "version" in old && old.version === version ? f : { ...f, [manifest.id]: { version, files: loaded } };
          });
        } catch (error) {
          complete = false;
          setFiles((f) => (f[manifest.id] && "files" in f[manifest.id]! ? f : { ...f, [manifest.id]: { error: String(error) } }));
        }
      }
      if (complete) await keepOffline(copy, next).catch(() => undefined);
    } catch {
      setOffline(true);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const again = (): void => void refresh();
    const timer = setInterval(again, 10 * 60_000);
    addEventListener("online", again);
    return () => { clearInterval(timer); removeEventListener("online", again); };
  }, [refresh]);

  const core = store.facts("core");
  const settings = useMemo<SpoilerSettings>(
    () => ({ story: core["show/story"] === true, roster: core["show/roster"] === true }), [core],
  );

  const games = useMemo(() => registry.map(([manifest, module]): LoadedGame => {
    const entry: GameIndex = index?.games[manifest.id] ?? { sources: [] };
    const loaded = files[manifest.id];
    const raw: Files = loaded && "files" in loaded ? loaded.files : {};
    let error = loaded && "error" in loaded ? loaded.error : null;
    const facts = store.facts(manifest.id);
    const progress = new Progress((raw.progress as ProgressData | undefined) ?? EMPTY, facts);
    const see = makeSee(settings, progress.done, progress.known);
    let view: unknown = null;
    let entities: Entity[] = [];
    let guides: SafeGuide[] = [];
    let shelves: Shelf[] = [];
    let version: string | null = null;
    let show: LoadedGame["show"] = () => null;
    let achievements: Achievements | null = null;
    const ready = Object.keys(raw).length > 0;
    if (ready) {
      try {
        view = module.view(raw, { see, facts, revealed });
        entities = module.entities(raw, facts).filter((e) => see(e.req, e.scope) || revealed.has(`${e.kind}:${e.id}`));
        const lookup = new Map(entities.map((e) => [`${e.kind}:${e.id}`, e]));
        const currentVersion = version = module.gameVersion(raw);
        const ctx = { see, revealed, currentVersion, resolve: (k: string, id: string) => lookup.get(`${k}:${id}`) ?? null };
        guides = ((raw.guides as { guides: RawGuide[] }).guides ?? []).map((g) => redactGuide(g, ctx));
        shelves = redactLore((raw.lore as RawLore | undefined) ?? { shelves: [], stories: [] }, ctx);
        show = (story, all) => (all[story.id] ? redactText(story, all[story.id]!, ctx) : null);
        if (raw.achievements) achievements = achievementsView(raw.achievements as AchievementData, { see, facts, revealed, visible: (ref) => lookup.has(ref) });
      } catch (e) {
        console.error(`${manifest.id} failed`, e);
        error = "This game's data couldn't be read.";
      }
    }
    const lookup = new Map(entities.map((e) => [`${e.kind}:${e.id}`, e]));
    const context: GameContext = {
      id: manifest.id, manifest, view, facts, see, base: `/${manifest.id}`, index: entry,
      set: (changes: Record<string, Value>) => store.set(manifest.id, changes),
      resolve: (kind, id) => lookup.get(`${kind}:${id}`) ?? null,
      guidesFor: (kind, id) => reads(manifest.id, guides, shelves).filter((r) => r.refs.includes(`${kind}:${id}`))
        .map((r) => ({ to: r.to, title: r.title, summary: r.summary || r.label })),
      reveal: (key) => setReveals({ here, keys: new Set([...revealed, key]) }),
      asset: (p) => (p ? `/data/assets/${manifest.id}/${p}` : undefined),
    };
    return { manifest, module, index: entry, ready: ready && !error, error, progress, guides, shelves, context, see, entities, achievements, version, show, texts: () => texts(manifest.id, entry.texts) };
  }), [index, files, settings, revealed, here, store, tick]);

  const search = useCallback((query: string): Hit[] => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const scored: [number, Hit][] = [];
    const add = (title: string, text: string, hit: Hit): void => {
      const t = title.toLowerCase(), all = `${t}\n${text.toLowerCase()}`;
      if (!words.every((w) => all.includes(w))) return;
      const first = words[0]!;
      scored.push([(t.startsWith(first) ? 0 : t.includes(first) ? 1 : 2), hit]);
    };
    for (const game of games) {
      if (!game.ready) continue;
      for (const e of game.entities) {
        add(e.name, `${e.keywords ?? ""} ${e.label}`, { to: e.to, title: e.name, label: e.label, ...(e.icon ? { icon: e.icon } : {}) });
      }
      for (const { to, title, label, text } of reads(game.manifest.id, game.guides, game.shelves)) {
        const at = text.toLowerCase().indexOf(words[0]!);
        add(title, text, {
          to, title, label,
          snippet: text.slice(Math.max(0, at - 40), at + 80).replace(/\s+/g, " ").trim(),
        });
      }
    }
    return scored.sort((a, b) => a[0] - b[0]).slice(0, 30).map(([, hit]) => hit);
  }, [games]);

  const value: AppState = {
    store, steam, games, index, offline, settings, search, refresh,
    setSetting: (key, show) => store.set("core", { [`show/${key}`]: show }),
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
