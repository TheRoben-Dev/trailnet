import { SteamPanel } from "@core/steam-panel";
import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { ago, Notice, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import type { Game, Profile, View } from "./types";
import { accountId, markDone, OFFICIAL, OPERATOR } from "./view";

/** Whose profile, where they play, and when the game last answered. */
const WHO = "account", PLATFORM = "platform", AT = "account-at", NAME = "account-name";
const PLATFORMS = [["pc", "PC"], ["ps4", "PlayStation"], ["xb1", "Xbox"], ["swi", "Switch"], ["mob", "iPhone or iPad"], ["and", "Android"]] as const;
const DATA = "https://www.warframe.com/api/user-data";
const ERRORS: Record<string, string> = {
  invalid_id: "That isn't an account id. It has 24 letters and numbers.", not_found: "The game knows no player with that id there. Check where you play.",
  rate_limited: "The game's server wants TrailNet to slow down.", unavailable: "The game's server isn't answering. What you had here is unchanged.",
  changed: "The game's server answered in a form TrailNet can't read yet. What you had here is unchanged.",
};
const text = (value: unknown): string => (typeof value === "string" ? value : "");

export function SyncPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Sync");
  return (
    <section>
      <h1>Sync</h1>
      <p class="lead">Bring in what you've already done. TrailNet never asks for your password.</p>
      <Proof game={game} />
      <div class="wf-sync"><Account game={game} /><SteamPanel game={game.id}><p>These fill in <A to="/warframe/achievements">your achievements</A>.</p></SteamPanel></div>
    </section>
  );
}

/** Offers what the profile and Steam prove. Nothing in the story changes before the player says so. */
function Proof({ game }: { game: Game }): JSX.Element | null {
  const { titles, ids } = game.view.proof();
  if (ids.length === 0) return null;
  return (
    <div class="panel">
      <h2>You're further than TrailNet thinks</h2>
      <p>You've finished {titles.length > 1 ? `${titles.slice(0, -1).join(", ")} and ${titles.at(-1)!}` : titles[0]}. With what comes before, that marks {ids.length} {ids.length === 1 ? "quest" : "quests"}.</p>
      <div class="row"><button type="button" class="primary" onClick={() => game.set(markDone(ids))}>Set my progress</button><p class="muted">Then TrailNet shows you what belongs to them.</p></div>
    </div>
  );
}

function Account({ game }: { game: Game }): JSX.Element {
  const who = text(game.facts[WHO]), platform = text(game.facts[PLATFORM]) || "pc", at = text(game.facts[AT]);
  const [typed, type] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = async (id: string): Promise<void> => {
    setError(null);
    setBusy(true);
    try {
      const response = await fetch(`/api/games/warframe/account/${platform}~${id}`), body = (await response.json()) as Profile & { error?: string; retryAfter?: number };
      if (!response.ok) {
        const wait = body.error === "rate_limited" && body.retryAfter ? ` Try again in ${Math.max(1, Math.ceil(body.retryAfter / 60))} min.` : "";
        setError((ERRORS[body.error ?? ""] ?? "That didn't work this time.") + wait);
        return;
      }
      game.set({ ...game.view.read(body), [WHO]: id, [PLATFORM]: platform, [AT]: body.fetchedAt, [NAME]: body.name.slice(0, 100) });
      type("");
    } catch {
      setError(navigator.onLine ? "TrailNet's server can't be reached." : "You're offline. What you loaded before still works.");
    } finally {
      setBusy(false);
    }
  };
  const forget = (): void => game.set(Object.fromEntries(Object.keys(game.facts).filter((k) => /^(rank|node)\//.test(k) || [WHO, AT, NAME, OFFICIAL, OPERATOR].includes(k)).map((k) => [k, null])));
  if (who) {
    const ranked = Object.keys(game.facts).filter((k) => k.startsWith("rank/")).length, places = Object.keys(game.facts).filter((k) => k.startsWith("node/")).length;
    return (
      <div class="panel">
        <h2>From the game</h2>
        <p>Connected to <strong>{text(game.facts[NAME]) || "your account"}</strong>. <span class="muted" role="status">{busy ? "Asking the game…" : `Loaded ${ago(at)}: ${ranked} things you've used and ${places} places you've been to.`}</span></p>
        <div class="row"><button type="button" class="primary" disabled={busy} onClick={() => void load(who)}>Refresh</button><button type="button" class="quiet" onClick={forget}>Disconnect</button></div>
        <p class="muted">The game's server doesn't like to be asked often, so an answer counts for an hour. <A to="/warframe/mastery">See your mastery</A></p>
        {error && <Notice kind="bad">{error}</Notice>}
      </div>
    );
  }
  const id = accountId(typed);
  return (
    <div class="panel">
      <h2>From the game</h2>
      <p>Your public profile has the rank of everything you've used, and every place you've been to. TrailNet finds it with your account id.</p>
      <ol class="wf-steps">
        <li>Sign in at <a href="https://www.warframe.com/login" rel="noreferrer" target="_blank">warframe.com</a>, then open <a href={DATA} rel="noreferrer" target="_blank">your account's data</a> there.</li>
        <li>Copy the whole page and paste it here. TrailNet takes the id and drops the rest.</li>
      </ol>
      <form onSubmit={(e) => { e.preventDefault(); if (id) void load(id); else setError(ERRORS.invalid_id!); }}>
        <div class="row">
          <label class="grow">That page, or only the id<input autocomplete="off" autocapitalize="off" spellcheck={false} value={typed} onInput={(e) => { type(e.currentTarget.value); setError(null); }} /></label>
          <label>You play on<select value={platform} onChange={(e) => game.set({ [PLATFORM]: e.currentTarget.value })}>{PLATFORMS.map(([p, label]) => <option key={p} value={p}>{label}</option>)}</select></label>
        </div>
        <button class="primary" disabled={busy || !typed.trim()}>{busy ? "Asking the game…" : "Bring in my ranks"}</button>
      </form>
      {typed && id && <p class="good-text">Found your id.</p>}
      {error && <Notice kind="bad">{error}</Notice>}
      <details><summary>On a PC, without signing in</summary><p>Start the game once. Then open <code>%LOCALAPPDATA%\Warframe\EE.log</code>, find the line with “Logged in”, and paste that.</p></details>
    </div>
  );
}
