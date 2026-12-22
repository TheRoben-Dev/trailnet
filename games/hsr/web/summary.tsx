import { A } from "@core/router";
import type { JSX } from "preact";
import { Import, imported } from "./check";
import { plan } from "./farm";
import { Picture, type Game } from "./parts";
import { check, pickBuild } from "./score";
import { bannerState } from "./warps";
import { isHidden } from "./types";

export function Summary({ game }: { game: Game }): JSX.Element {
  const { view } = game;
  const list = imported(view);
  const stop = plan(view).stops[0];
  const running = view.banners.filter((b) => bannerState(b) === "running" && !isHidden(b.name));
  return (
    <>
      {list.length === 0 ? <Import game={game} /> : (
        <nav class="lineup" aria-label="Build checks">{list.map((c) => {
          const build = pickBuild(c);
          return <A key={c.id} to={`/hsr/check/${c.id}`}><Picture kind="character" id={c.id} name={c.name} size={56} /><span>{c.name}</span>
            <b class="num">{build ? Math.round(check(view.gear, view.cones, c, build, c.shown!).total) : "–"}</b></A>;
        })}</nav>
      )}
      {stop && <p>Farm next: <A to="/hsr/farm">{stop.places[0]}</A>, for {[...new Set(stop.needs.map((n) => view.characters.get(n.character)!.name))].join(", ")}.</p>}
      {running.length > 0 && <p>Warping now: {running.map((b) => b.name as string).join(", ")}. <A to="/hsr/warps">Check your chances</A></p>}
    </>
  );
}
