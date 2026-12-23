import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { ago, Notice, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import type { Game, Mode, Stats, View, Window } from "./types";
import { MODES, ratio, STATS, WINDOWS } from "./view";

const NAME = "name", PLATFORM = "platform";
const PLATFORMS = [["epic", "Epic"], ["psn", "PlayStation"], ["xbl", "Xbox"]] as const;
const ERRORS: Record<string, string> = {
  not_found: "Nobody has that name there. Check the spelling, and whether it's your Epic, PlayStation or Xbox name.",
  private: "Fortnite doesn't share this player's stats. In the game, open Settings, then Account and Privacy, and turn on Public Game Stats.",
  bad_key: "The stats service didn't accept the server's key. Enter it again below.",
  rate_limited: "The stats service wants us to slow down.",
  unavailable: "The stats service isn't answering. What you loaded before is unchanged.",
  changed: "The stats service answered in a form TrailNet can't read yet.",
};
interface Answer { name: string; level: number | null; stats: Stats["stats"]; fetchedAt: string; stale: boolean; error?: string; retryAfter?: number }

export function StatsPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Stats");
  const saved = typeof game.facts[NAME] === "string" ? game.facts[NAME] : "", { stats } = game.view;
  const [typed, type] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = typed ?? saved, platform = typeof game.facts[PLATFORM] === "string" ? game.facts[PLATFORM] : "epic";
  const load = async (): Promise<void> => {
    const who = name.trim();
    setError(null);
    setBusy(true);
    try {
      const response = await fetch(`/api/games/fortnite/account/${encodeURIComponent(`${platform}~${who}`)}`);
      const body = (await response.json()) as Answer;
      if (!response.ok) {
        const wait = body.error === "rate_limited" && body.retryAfter ? ` Try again in ${Math.max(1, Math.ceil(body.retryAfter / 60))} min.` : "";
        setError(body.error === "no_key" ? "no_key" : (ERRORS[body.error ?? ""] ?? "That didn't work this time.") + wait);
        if (body.error === "bad_key") setError("bad_key");
        return;
      }
      game.set({ [NAME]: who, [STATS]: JSON.stringify({ name: body.name, level: body.level, at: body.fetchedAt, stats: body.stats } satisfies Stats) });
    } catch {
      setError(navigator.onLine ? "TrailNet's server can't be reached." : "You're offline. What you loaded before still works.");
    } finally {
      setBusy(false);
    }
  };
  const key = error === "no_key" || error === "bad_key";
  return (
    <section>
      <h1>Stats</h1>
      <p class="lead">Your matches, wins and eliminations. No login, only what you've made public.</p>
      <div class="panel">
        <form class="row" onSubmit={(e) => { e.preventDefault(); void load(); }}>
          <label class="grow">Your display name<input autocomplete="off" autocapitalize="off" spellcheck={false} maxLength={64} value={name} onInput={(e) => type(e.currentTarget.value)} /></label>
          <label>From<select value={platform} onChange={(e) => game.set({ [PLATFORM]: e.currentTarget.value })}>{PLATFORMS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <button class="primary" disabled={busy || !name.trim()}>{busy ? "Loading…" : stats ? "Refresh" : "Show my stats"}</button>
        </form>
        <p class="muted">Public Game Stats has to be on in Fortnite, under Settings, then Account and Privacy. <A to="/fortnite/guides/guide-012">How it works</A></p>
        {error && !key && <Notice kind="bad">{error}</Notice>}
        {key && <Key wrong={error === "bad_key"} saved={() => { setError(null); void load(); }} />}
      </div>
      {stats && <Shown game={game} stats={stats} />}
    </section>
  );
}

function Shown({ game, stats }: { game: Game; stats: Stats }): JSX.Element {
  const [window, setWindow] = useState<Window>("season");
  const [mode, setMode] = useState<Mode>("overall");
  const c = stats.stats[window][mode];
  const facts = c && c.matches > 0 ? [
    [c.wins.toLocaleString("en"), c.wins === 1 ? "win" : "wins"], [`${((c.wins / c.matches) * 100).toFixed(1)}%`, "of matches won"], [c.matches.toLocaleString("en"), "matches"],
    [c.kills.toLocaleString("en"), "eliminations"], [ratio(c).toFixed(2), "eliminations per loss"], [Math.round(c.minutes / 60).toLocaleString("en"), "hours played"],
  ] : null;
  return (
    <>
      <h2>{stats.name}{stats.level !== null && <small>Battle Pass level {stats.level}</small>}</h2>
      <div class="chips" role="group" aria-label="Period">{WINDOWS.map(([id, label]) => <button type="button" key={id} aria-pressed={id === window} onClick={() => setWindow(id)}>{label}</button>)}</div>
      <div class="chips" role="group" aria-label="Mode">{MODES.map(([id, label]) => <button type="button" key={id} aria-pressed={id === mode} onClick={() => setMode(id)}>{label}</button>)}</div>
      {facts ? <dl class="fn-stats">{facts.map(([n, label]) => <div key={label}><dt>{label}</dt><dd class="num">{n}</dd></div>)}</dl> : <p class="empty">No matches here{window === "season" ? " this season" : ""}.</p>}
      <p class="provenance">Source: <a href="https://fortnite-api.com" rel="noreferrer" target="_blank">Fortnite-API.com</a> · loaded {ago(stats.at)}. <button type="button" class="link" onClick={() => game.set({ [STATS]: null, [NAME]: null })}>Forget these</button></p>
    </>
  );
}

function Key({ wrong, saved }: { wrong: boolean; saved(): void }): JSX.Element {
  const [key, setKey] = useState("");
  const [failed, fail] = useState<"refused" | "admin" | null>(null);
  const save = async (): Promise<void> => {
    fail(null);
    const response = await fetch("/api/games/fortnite/key", { method: "POST", headers: { "Content-Type": "application/json", "X-TrailNet": "1" }, body: JSON.stringify({ key: key.trim() }) }).catch(() => null);
    if (response?.ok) saved(); else fail(response?.status === 403 ? "admin" : "refused");
  };
  return (
    <div class="suggest">
      <Notice kind="warn">{wrong ? ERRORS.bad_key : "Your server needs a free key for the stats service, once for everyone who uses it."}</Notice>
      <ol><li>Sign in at <a href="https://dash.fortnite-api.com/account" rel="noreferrer" target="_blank">dash.fortnite-api.com</a> and create a key.</li><li>Paste it here. It stays on your server, and TrailNet never shows it again.</li></ol>
      <form class="row" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label class="grow">Key<input type="password" autocomplete="off" value={key} onInput={(e) => setKey(e.currentTarget.value)} /></label>
        <button disabled={!key.trim()}>Save the key</button>
      </form>
      {failed && <Notice kind="bad">{failed === "admin" ? "Only an admin of this TrailNet can save the key. Ask them to do it on this page." : "The server didn't take that key. Check that you copied all of it."}</Notice>}
    </div>
  );
}
