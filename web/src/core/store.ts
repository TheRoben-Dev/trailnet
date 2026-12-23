import type { Facts, Value } from "./types";

/**
 * Profiles and progress on this device. Every edit is applied here first and queued for the server, so the
 * app behaves the same offline. Conflicts are settled per fact: the latest edit wins (docs/SYNC.md).
 */
export interface Profile { id: string; name: string }
interface Fact { v: Value; at: number; by: string; pending?: true }
interface Stored { facts: Record<string, Fact>; cursor: number }
interface Remote { game: string; key: string; value: Value; editedAt: number; device: string }
/** The server refuses more than 2 MB at once. */
const BATCH = 1_000_000;
export type SyncState = "synced" | "pending" | "offline" | "paused";
/** Whether the server has accounts, and whether this device is signed in to one. Without accounts, everybody opens every profile. */
export type Access = "open" | "member" | "admin" | "out";

const KEY = { profiles: "tn.profiles", current: "tn.current", device: "tn.device", unsent: "tn.unsent", access: "tn.access", facts: (id: string) => `tn.facts.${id}` };
const headers = { "Content-Type": "application/json", "X-TrailNet": "1" };

export function hex(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export class Store {
  profiles: Profile[] = load(KEY.profiles, []);
  current: string | null = load(KEY.current, null);
  state: SyncState = "pending";
  /** Kept on the device, so that going offline doesn't open what signing out closed. */
  access: Access = load(KEY.access, "open");
  /** Whether the server has been asked yet. Until then a new device doesn't know if there is something to sign in to. */
  asked = false;
  private stored: Stored = { facts: {}, cursor: 0 };
  private unsentProfiles: Record<string, "save" | "delete"> = load(KEY.unsent, {});
  private readonly device: string;
  private readonly listeners = new Set<() => void>();
  private cache = new Map<string, Facts>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running: Promise<void> | null = null;
  private again = false;

  constructor() {
    this.device = load<string | null>(KEY.device, null) ?? hex();
    localStorage.setItem(KEY.device, JSON.stringify(this.device));
    this.open();
    window.addEventListener("storage", (e: StorageEvent) => {
      if (!e.key?.startsWith("tn.")) return;
      this.profiles = load(KEY.profiles, []);
      this.unsentProfiles = load(KEY.unsent, {});
      this.access = load(KEY.access, "open");
      this.open();
      this.changed();
    });
    addEventListener("online", () => void this.sync());
    document.addEventListener("visibilitychange", () => { if (!document.hidden) void this.sync(); });
    setInterval(() => { if (!document.hidden) void this.sync(); }, 30_000);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  get profile(): Profile | null { return this.profiles.find((p) => p.id === this.current) ?? null; }

  facts(game: string): Facts {
    let facts = this.cache.get(game);
    if (!facts) {
      const prefix = `${game}|`;
      facts = Object.fromEntries(
        Object.entries(this.stored.facts).filter(([k, f]) => k.startsWith(prefix) && f.v !== null)
          .map(([k, f]) => [k.slice(prefix.length), f.v]),
      );
      this.cache.set(game, facts);
    }
    return facts;
  }

  set(game: string, changes: Record<string, Value>): void {
    if (!this.current) return;
    const now = Date.now();
    for (const [key, v] of Object.entries(changes)) {
      const old = this.stored.facts[`${game}|${key}`];
      if (old ? old.v === v : v === null) continue;
      this.stored.facts[`${game}|${key}`] = { v, at: Math.max(now, (old?.at ?? 0) + 1), by: this.device, pending: true };
    }
    this.save();
    this.state = "pending";
    this.changed();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.sync(), 400);
  }

  select(id: string | null): void {
    this.current = id;
    localStorage.setItem(KEY.current, JSON.stringify(id));
    this.open();
    this.changed();
    void this.sync();
  }

  create(name: string): Profile {
    const profile = { id: hex(), name: name.trim() };
    this.profiles = [...this.profiles, profile];
    this.queue(profile.id, "save");
    this.select(profile.id);
    return profile;
  }

  rename(id: string, name: string): void {
    this.profiles = this.profiles.map((p) => (p.id === id ? { ...p, name: name.trim() } : p));
    this.queue(id, "save");
    this.changed();
    void this.sync();
  }

  remove(id: string): void {
    this.profiles = this.profiles.filter((p) => p.id !== id);
    localStorage.removeItem(KEY.facts(id));
    this.queue(id, "delete");
    this.select(this.current === id ? (this.profiles[0]?.id ?? null) : this.current);
  }

  export(): string {
    const games: Record<string, Record<string, Value>> = {};
    for (const [k, f] of Object.entries(this.stored.facts)) {
      const at = k.indexOf("|");
      if (f.v !== null) (games[k.slice(0, at)] ??= {})[k.slice(at + 1)] = f.v;
    }
    return JSON.stringify({ format: "trailnet-profile", version: 1, name: this.profile?.name ?? "", games }, null, 2);
  }

  /** Imports into a new profile, so it can never overwrite one. An account has only one, so there it goes on top of what's in it. */
  import(text: string): Profile {
    const data = JSON.parse(text) as { format?: string; version?: number; name?: unknown; games?: unknown };
    if (data.format !== "trailnet-profile" || data.version !== 1 || typeof data.games !== "object" || !data.games) {
      throw new Error("This isn't a TrailNet profile export.");
    }
    const profile = (this.access === "open" ? null : this.profile) ?? this.create((typeof data.name === "string" && data.name.slice(0, 40)) || "Imported");
    for (const [game, facts] of Object.entries(data.games as Record<string, unknown>)) {
      if (!/^[a-z][a-z0-9-]{1,30}$/.test(game) || typeof facts !== "object" || !facts) continue;
      this.set(game, Object.fromEntries(Object.entries(facts).filter(([k, v]) =>
        /^[A-Za-z0-9_./:-]{1,120}$/.test(k) && ["string", "number", "boolean"].includes(typeof v))) as Record<string, Value>);
    }
    return profile;
  }

  /** Resolves when the server has been asked, also about what changed while it was being asked. */
  sync(): Promise<void> {
    if (this.running) this.again = true;
    else this.running = this.exchanges();
    return this.running;
  }

  private async exchanges(): Promise<void> {
    do {
      this.again = false;
      try {
        await this.exchange();
      } catch {
        this.state = "offline";
      }
      // Also after a failure: somebody may have signed in while the last try was under way.
    } while (this.again);
    this.running = null;
    this.asked = true;
    this.changed();
  }

  private async exchange(): Promise<void> {
    for (const [id, action] of Object.entries(this.unsentProfiles)) {
      const profile = this.profiles.find((p) => p.id === id);
      const response = action === "delete"
        ? await fetch(`/api/profiles/${id}`, { method: "DELETE", headers })
        : await fetch("/api/profiles", { method: "POST", headers, body: JSON.stringify(profile) });
      // An account can't make or change another one, so a profile from before accounts would be refused for ever.
      if (response.status !== 403 && this.paused(response)) return;
      this.unsentProfiles = Object.fromEntries(Object.entries(this.unsentProfiles).filter(([k]) => k !== id));
      localStorage.setItem(KEY.unsent, JSON.stringify(this.unsentProfiles));
    }
    const response = await fetch("/api/profiles", { cache: "no-store" });
    if (this.paused(response)) return;
    const { profiles, accounts, admin } = (await response.json()) as { profiles: Profile[]; accounts: boolean; admin: boolean };
    this.allow(!accounts ? "open" : admin ? "admin" : "member");
    const unsent = new Set(Object.keys(this.unsentProfiles));
    this.profiles = [
      ...profiles.filter((p) => !unsent.has(p.id)).map(({ id, name }) => ({ id, name })),
      ...this.profiles.filter((p) => unsent.has(p.id)),
    ];
    localStorage.setItem(KEY.profiles, JSON.stringify(this.profiles));
    if (accounts) this.forgetOthers();
    if (this.current && !this.profile) this.select(this.profiles[0]?.id ?? null);
    if (!this.current && this.profiles[0]) this.select(this.profiles[0].id);
    const id = this.current;
    if (!id) { this.state = "synced"; return; }

    let size = 0;
    const sent = Object.entries(this.stored.facts).filter(([k, f]) => f.pending && (size += k.length + String(f.v).length + 150) <= BATCH);
    const result = await fetch(`/api/profiles/${id}/exchange`, {
      method: "POST", headers,
      body: JSON.stringify({
        now: Date.now(), since: this.stored.cursor,
        facts: sent.map(([k, f]) => {
          const at = k.indexOf("|");
          return { game: k.slice(0, at), key: k.slice(at + 1), value: f.v, editedAt: f.at, device: f.by };
        }),
      }),
    });
    if (this.paused(result)) return;
    const reply = (await result.json()) as { cursor: number; reset: boolean; facts: Remote[] };
    if (this.current !== id) { this.again = true; return; }
    for (const [k, f] of sent) if (this.stored.facts[k] === f) delete f.pending;
    if (reply.reset) {
      // The server went back to a backup. Offer it everything we know; the latest edit still wins.
      for (const f of Object.values(this.stored.facts)) f.pending = true;
      this.again = true;
    }
    for (const r of reply.facts) {
      const local = this.stored.facts[`${r.game}|${r.key}`];
      if (!local?.pending) this.stored.facts[`${r.game}|${r.key}`] = { v: r.value, at: r.editedAt, by: r.device };
    }
    this.stored.cursor = reply.cursor;
    this.save();
    if (Object.values(this.stored.facts).some((f) => f.pending)) this.again = true;
    this.state = "synced";
  }

  private paused(response: Response): boolean {
    if (response.ok) return false;
    if (response.status === 401) this.allow("out");
    // 503 means an update is in progress. Anything else is a fault. Edits stay queued either way.
    this.state = response.status === 503 ? "paused" : "offline";
    return true;
  }

  /** After signing in. Whoever used this device before may have been someone else. */
  async enter(): Promise<void> {
    this.allow("member");
    this.asked = false;
    this.profiles = [];
    this.unsentProfiles = {};
    localStorage.setItem(KEY.unsent, "{}");
    this.select(null);
    await this.sync();
  }

  /** After signing out. Nothing of the account stays on the device. */
  leave(): void {
    this.allow("out");
    this.profiles = [];
    localStorage.setItem(KEY.profiles, "[]");
    this.forgetOthers(true);
    this.select(null);
  }

  private allow(access: Access): void {
    this.access = access;
    localStorage.setItem(KEY.access, JSON.stringify(access));
  }

  /** Drops other profiles' progress from this device, except edits the server doesn't have. Those are sent when their owner signs in here. */
  private forgetOthers(all = false): void {
    const prefix = KEY.facts("");
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix) || this.profiles.some((p) => KEY.facts(p.id) === key)) continue;
      const { facts } = load<Stored>(key, { facts: {}, cursor: 0 });
      if (all || !Object.values(facts).some((f) => f.pending)) localStorage.removeItem(key);
    }
  }

  private queue(id: string, action: "save" | "delete"): void {
    this.unsentProfiles[id] = action;
    localStorage.setItem(KEY.unsent, JSON.stringify(this.unsentProfiles));
    localStorage.setItem(KEY.profiles, JSON.stringify(this.profiles));
  }

  private open(): void {
    this.stored = this.current ? load<Stored>(KEY.facts(this.current), { facts: {}, cursor: 0 }) : { facts: {}, cursor: 0 };
    this.cache.clear();
  }

  private save(): void {
    if (this.current) localStorage.setItem(KEY.facts(this.current), JSON.stringify(this.stored));
    this.cache.clear();
  }

  private changed(): void { for (const l of this.listeners) l(); }
}
