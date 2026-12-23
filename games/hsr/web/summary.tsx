import { A } from "@core/router";
import type { JSX } from "preact";
import { Import, imported, Lineup } from "./check";
import { plan } from "./farm";
import { Icon } from "@core/icons";
import { Picture, type Game } from "./parts";
import { bannerState } from "./warps";
import { isHidden } from "./types";

export function Summary({ game }: { game: Game }): JSX.Element {
  const { view } = game;
  const list = imported(view);
  const stop = plan(view).stops[0];
  const needed = [...new Set((stop?.needs ?? []).map((n) => n.character))].map((id) => view.characters.get(id)!);
  const running = view.banners.filter((b) => bannerState(b) === "running" && !isHidden(b.name));
  return (
    <>
      {list.length === 0 ? <Import game={game} /> : <><h2>Your crew</h2><Lineup game={game} list={list} label="Build checks" /></>}
      {(stop || running.length > 0) && (
        <div class="today">
          {stop && (
            <A to="/hsr/farm" class="card"><span class="badge"><Icon name="farming" /></span>
              <span><small>Farm next</small><strong>{stop.places[0]}</strong>
                <span class="faces">{needed.map((c) => <Picture key={c.id} kind="character" id={c.id} name={c.name} size={36} class="round" />)}<span>for {needed.map((c) => c.name).join(", ")}</span></span></span></A>
          )}
          {running.length > 0 && (
            <A to="/hsr/warps" class="card"><span class="badge"><Icon name="pull-calculator" /></span>
              <span><small>Warping now</small><strong>{running.map((b) => b.name as string).join(", ")}</strong><span>Check your chances</span></span></A>
          )}
        </div>
      )}
    </>
  );
}
