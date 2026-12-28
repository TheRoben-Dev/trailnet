import { STEAM } from "@core/achievements";
import { pointKey } from "@core/progress";
import { A } from "@core/router";
import { SteamPanel } from "@core/steam-panel";
import type { PageProps } from "@core/types";
import { ago, Notice, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { Bar } from "./pages";
import { readSave } from "./save";
import type { Game, View } from "./types";
import { counts, SAVE, savedOf } from "./view";

export function SyncPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Sync");
  return (
    <section>
      <h1>Sync</h1>
      <p class="lead">Bring in what you've already done, so TrailNet knows what's safe to show you.</p>
      <div class="sky-sync"><SteamPanel game={game.id}><Proof game={game} /></SteamPanel><SaveFile game={game} /></div>
      <p class="muted">Consoles keep both to themselves. There, <A to="/skyrim/progress">tick off your quests by hand</A>. The last one you finished brings the ones before it along.</p>
    </section>
  );
}

/** Offers what the achievements prove. No quest is ticked before the player says so. */
function Proof({ game }: { game: Game }): JSX.Element | null {
  const names = Object.keys(game.facts).filter((k) => k.startsWith(STEAM)).map((k) => k.slice(STEAM.length));
  const { last, ids } = game.view.proof(names);
  if (names.length === 0) return null;
  if (ids.length === 0) return <p>Your progress already has every quest your achievements show. <A to="/skyrim/achievements">See them all</A></p>;
  return (
    <div class="suggest">
      <div class="row">
        <p class="grow">You've finished {last.map((q, n) => <>{n > 0 && ", "}<strong>{q.title}</strong></>)}. That marks {ids.length} {ids.length === 1 ? "quest" : "quests"}.</p>
        <button type="button" class="primary" onClick={() => game.set(Object.fromEntries(ids.map((id) => [pointKey(id), true])))}>Set my progress</button>
      </div>
      <p class="muted">Steam keeps achievements from every character. If you're playing a new one, leave this alone.</p>
    </div>
  );
}

function SaveFile({ game }: { game: Game }): JSX.Element {
  const [state, setState] = useState<"" | "busy" | "failed">("");
  const saved = savedOf(game.facts);
  const pick = async (files: FileList | null): Promise<void> => {
    const newest = [...(files ?? [])].filter((f) => !f.name.endsWith(".skse")).sort((a, b) => b.lastModified - a.lastModified)[0];
    if (!files?.length) return;
    setState("busy");
    // Reading takes a moment, and the page should say so first.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const read = newest ? await newest.arrayBuffer().then((b) => readSave(new Uint8Array(b)), () => null) : null;
    if (read) game.set({ [SAVE]: JSON.stringify({ name: read.name, level: read.level, location: read.location, at: Date.now(), stats: kept(read.stats) }) });
    setState(read ? "" : "failed");
  };
  return (
    <div class="panel">
      <h2>From a PC save</h2>
      {saved ? (
        <>
          <p><strong>{saved.name}</strong>, level {saved.level}{saved.location && <>, in {saved.location}</>}. Loaded {ago(new Date(saved.at).toISOString())}.</p>
          <ul class="sky-counts" aria-label="How far you are">
            {counts(saved).map((c) => (
              <li key={c.name}><span><span>{c.name}</span><span class="num">{Math.min(c.have, c.goal)} of {c.goal}</span></span><Bar kind={c.have >= c.goal ? "stamina" : "magicka"} part={c.have / c.goal} /></li>
            ))}
          </ul>
          <p class="muted">Each of these numbers is one of <A to="/skyrim/achievements">the achievements</A>.</p>
        </>
      ) : <p>Choose a save and TrailNet reads your level and the numbers from the game's statistics, and shows how far each achievement is. The file stays on your computer.</p>}
      <div class="row">
        <label class="button sky-file">{state === "busy" ? "Reading…" : saved ? "Load it again" : "Choose a save"}<input type="file" multiple class="visually-hidden" disabled={state === "busy"} onChange={(e) => { const input = e.currentTarget; void pick(input.files).finally(() => { input.value = ""; }); }} /></label>
        {saved && <button type="button" class="quiet" onClick={() => game.set({ [SAVE]: null })}>Forget it</button>}
      </div>
      {state === "failed" && <Notice kind="bad">TrailNet can't read that as a Skyrim save. Nothing was changed. Choose a file whose name ends in <code>.ess</code>.</Notice>}
      <details><summary>Where saves are</summary>
        <ul>
          <li>Windows: <code>Documents\My Games\Skyrim Special Edition\Saves</code></li>
          <li>Linux and Steam Deck: <code>steamapps/compatdata/489830/pfx/drive_c/users/steamuser/Documents</code>, and from there the same folders</li>
        </ul>
        <p class="muted">Pick several and the newest counts. A save doesn't tell TrailNet which quests or places are done.</p>
      </details>
    </div>
  );
}

/** Only the numbers this page shows are kept. */
const kept = (stats: Record<string, number>): Record<string, number> => {
  const used = new Set(counts({ name: "", level: 0, location: "", stats }).map((c) => c.stat));
  return Object.fromEntries(Object.entries(stats).filter(([k]) => used.has(k)));
};
