import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import { useApp } from "../core/app";
import { ago, Notice, useTitle, when } from "../core/ui";
import { SettingsNav } from "./settings";

interface History { at: string; from: string | null; to: string; result: string; detail: string | null }
interface Updates {
  installed: string; auto: boolean; pending: string[]; latest?: string | null; changelog?: string | null;
  lastCheck?: string | null; history?: History[] | null; lastError?: string | null; retryAt?: string | null; busy?: boolean | null;
}

const CHECK = "update check failed: ";

/** The server only says when it tries again after a failed check or download. A version that didn't start waits for the player. */
function Problem({ state }: { state: Updates }): JSX.Element | null {
  if (!state.lastError) return null;
  const check = state.lastError.startsWith(CHECK);
  return (
    <Notice kind="bad">
      {check ? `Couldn't check for updates: ${state.lastError.slice(CHECK.length)}.` : `The last update didn't work: ${state.lastError}.`}
      {state.retryAt && ` TrailNet tries again by itself around ${new Date(state.retryAt).toLocaleTimeString(undefined, { timeStyle: "short" })}.`}
      {` It's still running ${state.installed}.`}
    </Notice>
  );
}

export function UpdatesPage(): JSX.Element {
  const { games, refresh, store } = useApp(), manage = store.access !== "member";
  const [state, setState] = useState<Updates | null>(null);
  const [failed, setFailed] = useState(false);
  const [changelog, setChangelog] = useState("");
  useTitle("Updates");
  const load = async (): Promise<void> => {
    try {
      const response = await fetch("/api/updates");
      if (!response.ok) throw new Error();
      setState((await response.json()) as Updates);
      setFailed(false);
    } catch { setFailed(true); }
  };
  useEffect(() => {
    void load();
    void fetch("/api/changelog").then((r) => r.json()).then((c: { text: string }) => setChangelog(c.text)).catch(() => undefined);
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, []);
  // The app looks for new game data every 10 minutes. Here it should show up while someone is waiting for it.
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 15_000);
    return () => clearInterval(timer);
  }, [refresh]);
  const post = async (action: string, body?: unknown): Promise<void> => {
    await fetch(`/api/updates/${action}`, {
      method: "POST", headers: { "X-TrailNet": "1", "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}),
    }).catch(() => undefined);
    await load();
  };
  const newer = state?.latest && state.latest !== state.installed ? state.latest : null;
  const waiting = (state?.pending.length ?? 0) > 0 || state?.busy === true;
  return (
    <section>
      <SettingsNav current="updates" />
      <h1>Updates</h1>
      {failed && <Notice>The server isn't answering. It may be restarting for an update.</Notice>}
      {state && (
        <>
          <Problem state={state} />
          <dl class="facts">
            <div><dt>Installed</dt><dd>{state.installed}</dd></div>
            <div><dt>Latest</dt><dd>{state.latest ?? "not checked yet"}</dd></div>
            <div><dt>Last check</dt><dd>{ago(state.lastCheck)}</dd></div>
          </dl>
          <div class="row">
            {manage && <button type="button" disabled={waiting} onClick={() => void post("check")}>Check now</button>}
            {manage && newer && <button type="button" class="primary" disabled={waiting} onClick={() => void post("update")}>Update now</button>}
            {waiting && <span role="status">{state.busy ? "Updating…" : "Waiting for the server to pick this up…"}</span>}
          </div>
          {!manage && <p class="muted">An admin looks after updates.</p>}
          {manage && <label class="check switch"><input type="checkbox" checked={state.auto} onChange={(e) => void post("auto", { enabled: e.currentTarget.checked })} />
            <span><strong>Install updates automatically</strong><small>If an update fails, the previous version and its data come back by themselves.</small></span></label>}
          {newer && state.changelog && <><h2>What's new in {newer}</h2><pre class="changelog">{state.changelog}</pre></>}
          <h2>History</h2>
          {state.history?.length ? (
            <ul class="history">{state.history.map((h) => (
              <li key={h.at} class={h.result === "updated" ? "" : "bad"}>
                <strong>{h.result === "updated" ? `Updated to ${h.to}` : `${h.to} failed, back to ${h.from ?? "the previous version"}`}</strong>
                <span class="muted">{when(h.at)}</span>{h.detail && <span>{h.detail}</span>}
              </li>
            ))}</ul>
          ) : <p class="muted">No updates yet.</p>}
        </>
      )}
      <h2>Game data</h2>
      <p>New characters and builds arrive with the data sync, without an app update.</p>
      {games.map((g) => (
        <div key={g.manifest.id}>
          <h3>{g.manifest.name}</h3>
          <ul class="history">{g.index.sources.map((s) => (
            <li key={s.name} class={s.stale && s.checkedAt ? "bad" : ""}><strong>{s.label}</strong>
              <span class="muted">{s.syncedAt ? `Synced ${ago(s.syncedAt)}` : s.checkedAt ? "Never synced" : "New, waiting for its first sync"}</span>
              {s.error && <span>Last attempt failed: {s.error}</span>}</li>
          ))}</ul>
        </div>
      ))}
      {changelog && <details><summary>Changelog of the installed version</summary><pre class="changelog">{changelog}</pre></details>}
    </section>
  );
}
