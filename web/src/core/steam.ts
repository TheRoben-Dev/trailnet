import { STEAM, steamKey } from "./achievements";
import type { Store } from "./store";
import type { Value } from "./types";

/** How old an answer may get before TrailNet asks again by itself, and how often it looks. */
const FRESH = 60 * 60_000, LOOK = 10 * 60_000;
/** Kept for the whole profile: whose Steam it is. */
const WHO = "steam";
/** Kept for each game: when Steam last answered. */
const CHECKED = "steam-checked";

const ERRORS: Record<string, string> = {
  invalid_id: "That isn't a Steam profile. Copy the address of your profile page.",
  not_found: "Steam knows no profile with that name.",
  private: "Steam doesn't show this profile's achievements. In Steam, open Edit Profile, then Privacy Settings, and set “Game details” to Public. The profile also has to own the game.",
  unavailable: "Steam didn't answer in a way TrailNet understands. What you had here is unchanged.",
  rate_limited: "Steam wants us to slow down.",
};

/** Accepts a profile's address, its number, or its custom name. */
export function steamName(typed: string): string | null {
  const text = typed.trim(), link = /steamcommunity\.com\/(?:id|profiles)\/([^/?#\s]+)/i.exec(text);
  const name = link ? link[1]! : text;
  return /^[A-Za-z0-9_-]{2,32}$/.test(name) ? name : null;
}

/** What has to change so that the facts say what Steam says. Ticks made by hand have keys of their own and stay. */
export function mirror(facts: Readonly<Record<string, Value>>, earned: Record<string, string | null>): Record<string, Value> {
  const gone = Object.keys(facts).filter((k) => k.startsWith(STEAM) && !(k.slice(STEAM.length) in earned));
  return { ...Object.fromEntries(gone.map((k) => [k, null])), ...Object.fromEntries(Object.entries(earned).map(([id, at]) => [steamKey(id), at ?? true])) };
}

/** Reads the achievements of every game that's on Steam, when the app opens and then about once an hour. */
export class SteamSync {
  /** By profile and game: what is being asked about now, what went wrong with the last try, and when to try again. */
  private readonly asking = new Set<string>();
  private readonly errors = new Map<string, string>();
  private readonly listeners = new Set<() => void>();
  private readonly retry = new Map<string, number>();
  private unsubscribe: (() => void) | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly look = (): void => { if (!document.hidden) void this.refresh(); };

  constructor(private readonly store: Store, private readonly games: string[]) {}

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  start(): void {
    this.stop();
    // Another profile, or a name that arrives from another device, is a reason to look too.
    this.unsubscribe = this.store.subscribe(this.look);
    this.look();
    this.timer = setInterval(this.look, LOOK);
    document.addEventListener("visibilitychange", this.look);
    addEventListener("online", this.look);
  }
  stop(): void {
    this.unsubscribe?.();
    clearInterval(this.timer);
    document.removeEventListener("visibilitychange", this.look);
    removeEventListener("online", this.look);
  }

  get who(): string | null {
    // Version 0.6 kept the name with the game it was entered for.
    return ["core", ...this.games].map((g) => this.store.facts(g)[WHO]).find((v) => typeof v === "string") as string | undefined ?? null;
  }
  busy(game: string): boolean { return this.asking.has(this.key(game)); }
  error(game: string): string | null { return this.errors.get(this.key(game)) ?? null; }
  private key(game: string): string { return `${this.store.current ?? ""}/${game}`; }
  checked(game: string): string | null {
    const at = this.store.facts(game)[CHECKED];
    return typeof at === "string" ? at : null;
  }

  /** Another profile's achievements aren't this player's, so what the old one had goes. False if it isn't a name. */
  connect(typed: string): boolean {
    const who = steamName(typed);
    if (!who) return false;
    if (who !== this.who) {
      this.disconnect();
      this.store.set("core", { [WHO]: who });
    }
    void this.refresh(true);
    return true;
  }
  disconnect(): void {
    for (const game of this.games) this.store.set(game, { ...mirror(this.store.facts(game), {}), [CHECKED]: null, [WHO]: null });
    this.store.set("core", { [WHO]: null });
    this.errors.clear();
    this.retry.clear();
    this.changed();
  }

  /** Asks about each game whose answer has got old, or about all of them. */
  async refresh(now = false): Promise<void> {
    const { who } = this, profile = this.store.current;
    if (!who || !profile || !navigator.onLine) return;
    const due = this.games.filter((g) => !this.busy(g) && (now || (Date.now() - Date.parse(this.checked(g) ?? "1970-01-01") > FRESH && (this.retry.get(this.key(g)) ?? 0) < Date.now())));
    await Promise.all(due.map((game) => this.ask(game, who, profile)));
  }

  private async ask(game: string, who: string, profile: string): Promise<void> {
    const key = this.key(game);
    this.asking.add(key);
    this.changed();
    const failed = (text: string, seconds = 0): void => {
      this.errors.set(key, text);
      this.retry.set(key, Date.now() + Math.max(LOOK, seconds * 1000));
    };
    // The player may have changed profiles, or disconnected, while Steam was answering.
    const same = (): boolean => this.store.current === profile && this.who === who;
    try {
      const response = await fetch(`/api/games/${game}/steam/${who}`);
      const body = (await response.json()) as { achievements: Record<string, string | null>; stale: boolean; fetchedAt: string; error?: string; retryAfter?: number };
      if (!same()) return;
      if (!response.ok) {
        failed((ERRORS[body.error ?? ""] ?? "That didn't work this time.") + (body.error === "rate_limited" && body.retryAfter ? ` Next try in ${Math.max(1, Math.ceil(body.retryAfter / 60))} min.` : ""), body.retryAfter);
        return;
      }
      if (body.stale) failed("Steam didn't answer now, so this is an earlier copy.");
      else { this.errors.delete(key); this.retry.delete(key); }
      this.store.set(game, { ...mirror(this.store.facts(game), body.achievements), [CHECKED]: body.fetchedAt });
    } catch {
      if (same()) failed(navigator.onLine ? "TrailNet's server can't be reached." : "You're offline. TrailNet asks again when you're back.");
    } finally {
      this.asking.delete(key);
      this.changed();
    }
  }

  private changed(): void { for (const l of this.listeners) l(); }
}
