import { A } from "@core/router";
import { SteamPanel } from "@core/steam-panel";
import type { PageProps } from "@core/types";
import { Notice, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { decode, readExported } from "./exported";
import type { Game, View } from "./types";
import { bringIn, ownKey } from "./view";

export function SyncPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Sync");
  return (
    <section>
      <h1>Sync</h1>
      <p class="lead">Bring in your creatures. Nothing in your game is changed.</p>
      <div class="ark-sync"><ExportedFiles game={game} /><SteamPanel game={game.id}><p>These fill in <A to="/ark/achievements">your achievements</A>.</p></SteamPanel></div>
      <p class="muted">On a console the game keeps its files to itself, so <A to="/ark/tames">write your tames down</A> there. The game shows nobody else's creatures or progress to other apps, on official servers either.</p>
    </section>
  );
}

function ExportedFiles({ game }: { game: Game }): JSX.Element {
  const [said, say] = useState<{ good: number; unknown: number; babies: number; unread: number } | null>(null), [busy, setBusy] = useState(false);
  const synced = game.view.own.filter((o) => o.synced);
  const pick = async (files: FileList | null): Promise<void> => {
    if (!files?.length) return;
    setBusy(true);
    const read = await Promise.all([...files].filter((f) => f.size < 200_000).map(async (f) => ({ it: await f.arrayBuffer().then((b) => readExported(decode(new Uint8Array(b))), () => null), at: f.lastModified })));
    const found = read.flatMap((r) => (r.it ? [{ it: r.it, at: r.at }] : [])), { changes, unknown, babies } = bringIn(game.view, found);
    if (Object.keys(changes).length > 0) game.set(changes);
    say({ good: Object.keys(changes).filter((k) => k.startsWith("tame/")).length, unknown, babies, unread: files.length - found.length });
    setBusy(false);
  };
  return (
    <div class="panel">
      <h2>From the game, on a PC</h2>
      <p>The game can write a creature to a small file. Hold the use key on one of yours, and pick the option that <strong>exports</strong> it from its menu. Then choose the files here. They're read in your browser and never uploaded.</p>
      <div class="row">
        <label class="button primary">{busy ? "Reading…" : "Choose the files"}<input type="file" multiple accept=".ini" class="visually-hidden" disabled={busy} onChange={(e) => { const input = e.currentTarget; void pick(input.files).finally(() => { input.value = ""; }); }} /></label>
        {synced.length > 0 && <button type="button" class="quiet" onClick={() => { game.set(Object.fromEntries(synced.map((o) => [ownKey(o.id), null]))); say(null); }}>Forget all {synced.length}</button>}
      </div>
      <div role="status">{said && said.good > 0 && <p class="good-text">{said.good} {said.good === 1 ? "creature is" : "creatures are"} in <A to="/ark/tames">your tames</A>.{said.babies > 0 && <> {said.babies} still growing {said.babies === 1 ? "is" : "are"} in <A to="/ark/nursery">the nursery</A> too.</>}</p>}</div>
      {said && said.unknown > 0 && <Notice kind="warn">{said.unknown} {said.unknown === 1 ? "is" : "are"} of a kind TrailNet doesn't know, most likely from a mod.</Notice>}
      {said && said.unread > 0 && <Notice kind="bad">{said.unread} {said.unread === 1 ? "file isn't" : "files aren't"} a creature the game exported. Nothing was changed for {said.unread === 1 ? "it" : "them"}.</Notice>}
      <details><summary>Where the files are</summary>
        <p>In the game's folder, under <code>ShooterGame\Saved\DinoExports</code>. For Steam that's usually <code>C:\Program Files (x86)\Steam\steamapps\common\ARK Survival Ascended</code>. Pick as many as you like. An animal you export again replaces its older self.</p>
      </details>
    </div>
  );
}
