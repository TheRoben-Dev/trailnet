import { pointKey } from "@core/progress";
import { A } from "@core/router";
import { SteamPanel } from "@core/steam-panel";
import type { PageProps } from "@core/types";
import { ago, Dialog, Notice, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { readFarm, unpack } from "./save";
import type { Farm, Farmer, Game, View } from "./types";
import { forget } from "./view";

export function SyncPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Sync");
  return (
    <section>
      <h1>Sync</h1>
      <p class="lead">Load your save, and every page here fills in. Nothing in your game is changed.</p>
      <div class="sdv-cols"><SaveFile game={game} /><SteamPanel game={game.id}><p>These fill in <A to="/stardew/achievements">your achievements</A>.</p></SteamPanel></div>
      <p class="muted">On a console the game keeps its saves to itself. Tick things off on <A to="/stardew/collection">Collection</A> and <A to="/stardew/bundles">Bundles</A> there, and set the day on <A to="/stardew/today">Today</A>.</p>
    </section>
  );
}

function SaveFile({ game }: { game: Game }): JSX.Element {
  const [state, setState] = useState<"" | "busy" | "failed" | "done">(""), [farm, choose] = useState<Farm | null>(null), [story, offer] = useState<string[]>([]), [sure, ask] = useState(false);
  const last = game.view.farm;
  const load = (from: Farm, who: Farmer): void => {
    const { changes, story: found } = game.view.bringIn(from, who);
    game.set(changes);
    offer(found);
    choose(null);
    setState("done");
  };
  const pick = async (files: FileList | null): Promise<void> => {
    if (!files?.length) return;
    setState("busy");
    choose(null);
    offer([]);
    // Reading takes a moment, and the page should say so first.
    await new Promise((resolve) => setTimeout(resolve, 50));
    // The folder also has a short summary of the farm and a copy of the day before.
    const found = await Promise.all([...files].filter((f) => !/^SaveGameInfo|_old$/.test(f.name)).sort((a, b) => b.lastModified - a.lastModified).slice(0, 1).map((f) => f.arrayBuffer().then((b) => unpack(new Uint8Array(b))).then(readFarm).catch(() => null)));
    const from = found[0];
    if (!from?.farmers.length) { setState("failed"); return; }
    if (from.farmers.length === 1) load(from, from.farmers[0]!); else { choose(from); setState(""); }
  };
  return (
    <div class="panel">
      <h2>From your save</h2>
      {last ? <p>Loaded <strong>{last.name} Farm</strong> as {last.farmer} {ago(last.at)}. Load it again after you've played.</p>
        : <p>Choose the save of your farm from your computer. TrailNet reads what you've shipped, caught, cooked, crafted and given away, your hearts, your bundles and the date, here in your browser. The file is never uploaded.</p>}
      <div class="row">
        <label class="button primary">{state === "busy" ? "Reading…" : last ? "Load it again" : "Choose your save"}<input type="file" multiple class="visually-hidden" disabled={state === "busy"} onChange={(e) => { const input = e.currentTarget; void pick(input.files).finally(() => { input.value = ""; }); }} /></label>
        <button type="button" class="quiet" onClick={() => ask(true)}>Clear this farm</button>
      </div>
      {farm && <div role="group" aria-label="Which farmer are you?"><p>{farm.farmers.length} people work on {farm.name} Farm. Who are you?</p><div class="row">{farm.farmers.map((f, n) => <button key={n} type="button" onClick={() => load(farm, f)}>{f.name}</button>)}</div></div>}
      <div role="status">{state === "done" && <p class="good-text">Done. See <A to="/stardew/today">what's worth doing today</A>.</p>}</div>
      {story.length > 0 && <Notice><p>Your save also shows {story.length === 1 ? "one step" : `${story.length} steps`} of the story that you've done. Mark {story.length === 1 ? "it" : "them"}, and the pages, guides and texts that waited for {story.length === 1 ? "it" : "them"} open.</p>
        <div class="row"><button type="button" class="primary" onClick={() => { game.set(Object.fromEntries(story.map((id) => [pointKey(id), true]))); offer([]); }}>Mark {story.length === 1 ? "it" : "them"} as done</button><button type="button" class="quiet" onClick={() => offer([])}>Not now</button></div></Notice>}
      {state === "failed" && <Notice kind="bad">TrailNet can't read that as a Stardew Valley save. Nothing was changed. Choose the file with your farmer's name and a number, without anything after it.</Notice>}
      <details><summary>Where saves are</summary>
        <ul>
          <li>Windows: <code>%AppData%\StardewValley\Saves</code></li>
          <li>Mac, Linux and Steam Deck: <code>~/.config/StardewValley/Saves</code>. In Finder, press Shift, Command and G to get there</li>
          <li>iPhone and iPad: in the Files app, under On My iPhone, Stardew Valley</li>
        </ul>
        <p class="muted">Every farm has a folder, such as <code>Robin_123456789</code>. The save is the file inside with the same name.</p>
      </details>
      <Dialog title="Clear this farm?" open={sure} onClose={() => ask(false)}>
        <p>This forgets the date, ticks, hearts and bundles, whether you entered them or your save did. Your story progress and achievements stay.</p>
        <div class="row end"><button type="button" onClick={() => ask(false)}>Keep it</button><button type="button" class="danger" onClick={() => { game.set(forget(game.facts)); ask(false); offer([]); setState(""); }}>Clear it</button></div>
      </Dialog>
    </div>
  );
}
