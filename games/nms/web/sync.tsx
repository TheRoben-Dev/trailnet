import { A } from "@core/router";
import { SteamPanel } from "@core/steam-panel";
import type { PageProps } from "@core/types";
import { ago, Notice, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { count, source } from "./parts";
import type { Game, View } from "./types";
import { forget, parsed, SAVE } from "./view";

export function SyncPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Sync");
  return (
    <section>
      <h1>Sync</h1>
      <p class="lead">Bring in what you have, your bases and your glyphs. Nothing in your game is changed.</p>
      <div class="nms-sync"><SaveFile game={game} /><SteamPanel game={game.id}><p>These fill in <A to="/nms/achievements">your achievements</A>.</p></SteamPanel></div>
      <p class="muted">On a console, phone or tablet the game keeps its saves to itself. If you use cross-save, a PC or Mac with the same game has them. Without one, type what you have on <A to="/nms/plan">your plan</A> and write down <A to="/nms/bases">your bases</A>.</p>
      {source(game, "saves")}
    </section>
  );
}

/** Units run into the billions, and then nobody counts the last thousand. */
const round = (n: number): string => (n < 1e6 ? count(n) : n.toLocaleString("en", { notation: "compact", maximumFractionDigits: 1 }));

function SaveFile({ game }: { game: Game }): JSX.Element {
  const [state, setState] = useState<"" | "busy" | "failed" | "done">("");
  const last = parsed(game.facts[SAVE]), number = (key: string): number => (typeof last[key] === "number" ? last[key] : 0);
  const pick = async (files: FileList | null): Promise<void> => {
    // The game writes a small file about each save next to it, with a name that begins with mf_.
    const newest = [...(files ?? [])].filter((f) => !f.name.startsWith("mf_")).sort((a, b) => b.lastModified - a.lastModified)[0];
    if (!files?.length) return;
    setState("busy");
    // Reading takes a moment, and the page should say so first.
    await new Promise((resolve) => setTimeout(resolve, 50));
    const read = newest ? await newest.arrayBuffer().then((b) => game.view.read(new Uint8Array(b)), () => null) : null;
    if (read) game.set(read.changes);
    setState(read ? "done" : "failed");
  };
  return (
    <div class="panel">
      <h2>From a save</h2>
      {game.facts[SAVE] === undefined ? <p>Choose a save from your PC or Mac. TrailNet reads your things, bases, blueprints and glyphs from it, here in your browser. The file is never uploaded.</p> : (
        <>
          <p>Loaded{typeof last.name === "string" && last.name ? <> <strong>{last.name}</strong></> : " a save"} {ago(new Date(number("at")).toISOString())}, after {count(number("hours"))} hours of play.</p>
          <dl class="facts">
            <div><dt>Units</dt><dd class="num">{round(number("units"))}</dd></div><div><dt>Nanites</dt><dd class="num">{count(number("nanites"))}</dd></div><div><dt>Quicksilver</dt><dd class="num">{count(number("quicksilver"))}</dd></div>
            <div><dt>Things</dt><dd class="num">{count(number("things"))}</dd></div><div><dt>Bases</dt><dd class="num">{count(number("bases"))}</dd></div>
          </dl>
        </>
      )}
      <div class="row">
        <label class="button primary nms-file">{state === "busy" ? "Reading…" : game.facts[SAVE] === undefined ? "Choose a save" : "Load it again"}<input type="file" multiple class="visually-hidden" disabled={state === "busy"} onChange={(e) => { const input = e.currentTarget; void pick(input.files).finally(() => { input.value = ""; }); }} /></label>
        {game.facts[SAVE] !== undefined && <button type="button" class="quiet" onClick={() => { game.set(forget(game.facts)); setState(""); }}>Forget it</button>}
      </div>
      <div role="status">{state === "done" && <p class="good-text">Done. <A to="/nms/plan">Your plan</A> and <A to="/nms/bases">your bases</A> know about it now.</p>}</div>
      {state === "failed" && <Notice kind="bad">TrailNet can't read that as a No Man's Sky save. Nothing was changed. Choose a file named <code>save.hg</code>, or <code>save</code> and a number.</Notice>}
      <details><summary>Where saves are</summary>
        <ul>
          <li>Windows, from Steam or GOG: <code>%APPDATA%\HelloGames\NMS</code>, in the folder that begins with <code>st_</code>, or <code>DefaultUser</code></li>
          <li>Mac: <code>~/Library/Application Support/HelloGames/NMS</code>. In Finder, press Shift, Command and G to get there</li>
          <li>Linux and Steam Deck: <code>steamapps/compatdata/275850/pfx</code>, and from there the same folders as on Windows</li>
        </ul>
        <p class="muted">Pick several and the newest counts. Saves from the Xbox app have another form that TrailNet can't read yet.</p>
      </details>
    </div>
  );
}
