import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { STEAM } from "@core/achievements";
import { SteamPanel } from "@core/steam-panel";
import { Notice, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { HEADER, readSave, type Save } from "./save";
import type { Game, Mission, View } from "./types";
import { markDone } from "./view";

export function SyncPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Sync");
  return (
    <section>
      <h1>Sync</h1>
      <p class="lead">Bring in what you've already done, so TrailNet knows what's safe to show you.</p>
      <div class="gtav-sync"><SteamPanel game={game.id}><Proof game={game} /></SteamPanel><SaveFile game={game} /></div>
      <p class="muted">On a console, neither works, because the game shares nothing there. <A to="/gtav/progress">Set your progress by hand</A> instead: it takes one tap per chapter.</p>
    </section>
  );
}

/** Offers what the achievements prove. Nothing in the story changes before the player says so. */
function Proof({ game }: { game: Game }): JSX.Element | null {
  const names = Object.keys(game.facts).filter((k) => k.startsWith(STEAM)).map((k) => k.slice(STEAM.length));
  const { story, layers } = game.view.proof(names);
  if (names.length === 0) return null;
  if (!story && layers.length === 0) return <p>Your progress already has everything your achievements show. <A to="/gtav/achievements">See them all</A></p>;
  return (
    <div class="suggest">
      {story && <UpTo game={game} mission={story} />}
      {layers.length > 0 && (
        <div class="row"><p class="grow">You have all of these: {layers.map((l) => l.name.toLowerCase()).join(", ")}</p>
          <button type="button" onClick={() => game.set(Object.fromEntries(layers.flatMap((l) => l.keys.map((k) => [k, true]))))}>Tick them off</button></div>
      )}
      <p class="muted">Steam keeps achievements from every playthrough. If you've started over, leave these alone and use a save instead.</p>
    </div>
  );
}

/** Offers to mark the story up to a mission the player has finished. */
function UpTo({ game, mission }: { game: Game; mission: Mission }): JSX.Element {
  const ids = game.view.upTo(mission.id);
  if (ids.length === 0) return <Notice>Your progress already includes “{mission.title}”.</Notice>;
  return (
    <div class="row">
      <p class="grow">You've finished <strong>{mission.title}</strong>. That marks {ids.length} {ids.length === 1 ? "mission" : "missions"}.</p>
      <button type="button" class="primary" onClick={() => game.set(markDone(ids))}>Set my progress</button>
    </div>
  );
}

function SaveFile({ game }: { game: Game }): JSX.Element {
  const [save, setSave] = useState<Save | null>(null);
  const [failed, fail] = useState(false);
  const pick = async (files: FileList | null): Promise<void> => {
    const newest = [...(files ?? [])].sort((a, b) => b.lastModified - a.lastModified)[0];
    if (!newest) return;
    const found = await newest.slice(0, HEADER).arrayBuffer().then((b) => readSave(new Uint8Array(b)), () => null);
    setSave(found);
    fail(!found);
    if (found) game.set({ percent: found.percent });
  };
  const mission = save && game.view.mission(save.title);
  return (
    <div class="panel">
      <h2>From a PC save</h2>
      <p>Choose a save and TrailNet reads its name: the last mission you finished, and your percentage. The file stays on your computer.</p>
      <label class="button gtav-file">Choose a save<input type="file" multiple class="visually-hidden" onChange={(e) => { void pick(e.currentTarget.files); e.currentTarget.value = ""; }} /></label>
      <p class="muted">Look in <code>Documents\Rockstar Games\GTA V\Profiles</code>, in the folder with letters and numbers. For the Enhanced version, the folder is called <code>GTAV Enhanced</code>. Saves are called <code>SGTA5</code> and a number. If you pick several, the newest counts.</p>
      {failed && <Notice kind="bad">That isn't a Grand Theft Auto V save from a PC. Nothing was changed.</Notice>}
      {save && (
        <div class="suggest" aria-live="polite">
          <p>This save is at <strong class="num">{save.percent}%</strong>.</p>
          {mission ? <UpTo game={game} mission={mission} />
            : <Notice kind="warn">It's named “{save.title}”, which isn't on TrailNet's list of story missions. It may be a side job, or your game may be in another language. <A to="/gtav/progress">Set your progress by hand</A>.</Notice>}
        </div>
      )}
    </div>
  );
}
