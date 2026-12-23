import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";
import { useApp } from "./app";
import { ago, Notice } from "./ui";

/** Connects a Steam profile, once for every game that's on Steam. `children` is what a game makes of its achievements. */
export function SteamPanel({ game, children }: { game: string; children?: ComponentChildren }): JSX.Element {
  const { steam } = useApp();
  const [typed, type] = useState("");
  const [wrong, setWrong] = useState(false);
  const { who } = steam, busy = steam.busy(game), error = steam.error(game), checked = steam.checked(game);
  if (!who) {
    return (
      <div class="panel steam">
        <h2>Fill in from Steam</h2>
        <p>Do you play on Steam? TrailNet can read your public achievements and keep them up to date by itself.</p>
        <form class="row" onSubmit={(e) => { e.preventDefault(); setWrong(!steam.connect(typed)); }}>
          <label class="grow">Your Steam profile's address or name<input autocomplete="off" autocapitalize="off" spellcheck={false} value={typed} onInput={(e) => { type(e.currentTarget.value); setWrong(false); }} /></label>
          <button class="primary" disabled={!typed.trim()}>Connect</button>
        </form>
        <p class="muted">No login. It needs “Game details” set to Public in Steam's privacy settings.</p>
        {wrong && <Notice kind="bad">That isn't a Steam profile. Copy the address of your profile page.</Notice>}
      </div>
    );
  }
  return (
    <div class="panel steam">
      <h2>From Steam</h2>
      <div class="row">
        <p class="grow">Connected to <strong>{who}</strong>. <span class="muted" role="status">{busy ? "Asking Steam…" : checked ? `Steam answered ${ago(checked)}.` : "No answer yet."}</span></p>
        <button type="button" disabled={busy} onClick={() => void steam.refresh(true)}>Refresh</button>
        <button type="button" class="quiet" onClick={() => { type(""); steam.disconnect(); }}>Disconnect</button>
      </div>
      {error && <Notice kind="warn">{error}</Notice>}
      {children}
    </div>
  );
}
