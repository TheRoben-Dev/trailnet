import { A } from "@core/router";
import { SteamPanel } from "@core/steam-panel";
import type { PageProps } from "@core/types";
import { ago, Notice, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import type { Game, Profile, View } from "./types";
import { bungieName, markDone } from "./view";

/** Whose profile, and when Bungie last answered. */
const WHO = "account", AT = "account-at";
const ERRORS: Record<string, string> = {
  invalid_id: "That isn't a Bungie Name. It ends with # and up to four digits.", not_found: "Bungie knows nobody with that name. Check the digits after the #.",
  private: "This player's progress is private. At bungie.net, open Settings, then Privacy, and let others see your progression and your non-equipped inventory.",
  rate_limited: "Bungie wants TrailNet to slow down.", unavailable: "Bungie's servers aren't answering. What you had here is unchanged.",
  changed: "Bungie answered in a form TrailNet can't read yet. What you had here is unchanged.",
};
const text = (value: unknown): string => (typeof value === "string" ? value : "");

export function SyncPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Sync");
  return (
    <section>
      <h1>Sync</h1>
      <p class="lead">Bring in what you've already done. TrailNet never asks for your password.</p>
      <Proof game={game} />
      <div class="d2-sync"><Account game={game} /><SteamPanel game={game.id}><p>These fill in <A to="/destiny2/achievements">your achievements</A>.</p></SteamPanel></div>
    </section>
  );
}

/** Offers what Triumphs prove. Nothing in the story changes before the player says so. */
function Proof({ game }: { game: Game }): JSX.Element | null {
  const { titles, ids } = game.view.proof();
  if (ids.length === 0) return null;
  return (
    <div class="panel aims-top">
      <h2>You're further than TrailNet thinks</h2>
      <p>Your Triumphs say you've been through {titles.length > 1 ? `${titles.slice(0, -1).join(", ")} and ${titles.at(-1)!}` : titles[0]}. That marks {ids.length} {ids.length === 1 ? "mission" : "missions"}.</p>
      <div class="row"><button type="button" class="primary" onClick={() => game.set(markDone(ids))}>Set my progress</button><p class="muted">Then TrailNet shows you what belongs to them.</p></div>
    </div>
  );
}

function Account({ game }: { game: Game }): JSX.Element {
  const who = text(game.facts[WHO]), at = text(game.facts[AT]);
  const [typed, type] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [key, askKey] = useState<"no_key" | "bad_key" | null>(null);
  const load = async (name: string): Promise<void> => {
    setError(null);
    setBusy(true);
    try {
      const response = await fetch(`/api/games/destiny2/account/${encodeURIComponent(name)}`), body = (await response.json()) as Profile & { error?: string; retryAfter?: number };
      if (!response.ok) {
        const wait = body.error === "rate_limited" && body.retryAfter ? ` Try again in ${Math.max(1, Math.ceil(body.retryAfter / 60))} min.` : "";
        if (body.error === "no_key" || body.error === "bad_key") askKey(body.error);
        else setError((ERRORS[body.error ?? ""] ?? "That didn't work this time.") + wait);
        return;
      }
      askKey(null);
      game.set({ ...game.view.read(body), [WHO]: name, [AT]: body.fetchedAt });
      type("");
    } catch {
      setError(navigator.onLine ? "TrailNet's server can't be reached." : "You're offline. What you loaded before still works.");
    } finally {
      setBusy(false);
    }
  };
  const forget = (): void => game.set(Object.fromEntries(Object.keys(game.facts).filter((k) => /^(s|has)\//.test(k) || k === WHO || k === AT).map((k) => [k, null])));
  const name = bungieName(typed), problem = <>{key && <Key wrong={key === "bad_key"} saved={() => { askKey(null); if (name ?? who) void load(name ?? who); }} />}{error && <Notice kind="bad">{error}</Notice>}</>;
  if (who) {
    const { seals, exotics } = game.view, triumphs = seals.flatMap((s) => s.items).filter((t) => t.synced).length, have = exotics.filter((e) => e.synced).length;
    return (
      <div class="panel">
        <h2>From Bungie</h2>
        <p>Connected to <strong>{who}</strong>. <span class="muted" role="status">{busy ? "Asking Bungie…" : `Loaded ${ago(at)}: ${triumphs} Triumphs for titles, and ${have} Exotics.`}</span></p>
        <div class="row"><button type="button" class="primary" disabled={busy} onClick={() => void load(who)}>Refresh</button><button type="button" class="quiet" onClick={forget}>Disconnect</button></div>
        <p class="muted">What you ticked by hand stays when you disconnect. <A to="/destiny2/titles">See your titles</A></p>
        {problem}
      </div>
    );
  }
  return (
    <div class="panel">
      <h2>From Bungie</h2>
      <p>Your Triumphs, Exotics and catalysts, on any platform. TrailNet finds them by your Bungie Name.</p>
      <form class="row" onSubmit={(e) => { e.preventDefault(); if (name) void load(name); else setError(ERRORS.invalid_id!); }}>
        <label class="grow">Your Bungie Name<input autocomplete="off" autocapitalize="off" spellcheck={false} maxLength={40} placeholder="Guardian#1234" value={typed} onInput={(e) => { type(e.currentTarget.value); setError(null); }} /></label>
        <button class="primary" disabled={busy || !typed.trim()}>{busy ? "Asking Bungie…" : "Bring in my progress"}</button>
      </form>
      <p class="muted">It's at the top of your profile at bungie.net, and in the game under your character's name.</p>
      {problem}
    </div>
  );
}

function Key({ wrong, saved }: { wrong: boolean; saved(): void }): JSX.Element {
  const [key, setKey] = useState(""), [failed, fail] = useState<"refused" | "admin" | null>(null);
  const save = async (): Promise<void> => {
    fail(null);
    const response = await fetch("/api/games/destiny2/key", { method: "POST", headers: { "Content-Type": "application/json", "X-TrailNet": "1" }, body: JSON.stringify({ key: key.trim() }) }).catch(() => null);
    if (response?.ok) saved(); else fail(response?.status === 403 ? "admin" : "refused");
  };
  return (
    <div class="suggest d2-key">
      <Notice kind="warn">{wrong ? "Bungie didn't accept the server's key. Enter it again." : "Your server needs a free key from Bungie, once for everyone who uses it."}</Notice>
      <ol>
        <li>Sign in at <a href="https://www.bungie.net/en/Application" rel="noreferrer" target="_blank">bungie.net/en/Application</a> and press Create New App.</li>
        <li>Give it any name, choose “Not Applicable” as the OAuth client type, accept the terms and create it.</li>
        <li>Copy the API key and paste it here. It stays on your server, and TrailNet never shows it again.</li>
      </ol>
      <form class="row" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label class="grow">API key<input type="password" autocomplete="off" value={key} onInput={(e) => setKey(e.currentTarget.value)} /></label>
        <button disabled={!key.trim()}>Save the key</button>
      </form>
      {failed && <Notice kind="bad">{failed === "admin" ? "Only an admin of this TrailNet can save the key. Ask them to do it on this page." : "The server didn't take that key. Check that you copied all of it."}</Notice>}
    </div>
  );
}
