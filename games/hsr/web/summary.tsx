import { A } from "@core/router";
import type { Glance } from "@core/types";
import type { JSX } from "preact";
import { Import, imported, Lineup } from "./check";
import { plan } from "./farm";
import { Icon } from "@core/icons";
import { calendar, timeLeft } from "../../shared/web/news";
import { image } from "./images";
import { Picture, type Game } from "./parts";
import { pullGlance } from "../../shared/web/glance";
import { bannerState } from "../../shared/web/warps";
import { isHidden } from "./types";

export function Summary({ game }: { game: Game }): JSX.Element {
  const { view } = game;
  const list = imported(view);
  const stop = plan(view).stops[0];
  const needed = [...new Set((stop?.needs ?? []).map((n) => n.character))].map((id) => view.characters.get(id)!);
  const running = view.banners.filter((b) => bannerState(b) === "running" && b.kind === "character" && b.to !== null && !isHidden(b.name));
  const next = calendar(view.news).running[0];
  const ending = next?.to && !isHidden(next.name) && Date.parse(next.to) - Date.now() < 7 * 86_400_000 ? { name: next.name, to: next.to } : null;
  return (
    <>
      {list.length === 0 ? <Import game={game} /> : <><h2>Your crew</h2><Lineup game={game} list={list} label="Build checks" /></>}
      {(stop || running.length > 0 || ending) && (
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
          {ending && (
            <A to="/hsr/news" class="card"><span class="badge"><Icon name="news" /></span>
              <span><small>Ending soon</small><strong>{ending.name}</strong><span>{timeLeft(ending.to)} left</span></span></A>
          )}
        </div>
      )}
    </>
  );
}

export function glance({ view }: Game): Glance {
  const all = [...view.characters.values()], own = [...imported(view), ...all.filter((c) => c.owned)];
  const card = pullGlance(view, {
    base: "/hsr", now: "Warping now", crew: [...own, ...all].map((c) => c.id), portrait: (id) => image("preview", id),
    farm: plan(view).stops[0]?.places[0],
    every: {
      day: [{ id: "daily", name: "Daily Training", note: "500 activity points", to: "/hsr/farm" }],
      week: view.activities.some((a) => a.kind === "echo") ? [{ id: "echo", name: "Echo of War", note: "Three with rewards a week", to: "/hsr/upgrades" }] : [],
    },
  });
  // Endgame, in the last week of a cycle. The dates are kept in the server's own time.
  const offset = (view.news?.serverOffset ?? 1) * 3_600_000, now = Date.now();
  const modes = view.activities.flatMap((a) => (a.kind === "endgame" && a.to ? [{ ...a, end: Date.parse(a.to) - offset }] : [])).filter((a) => a.end > now && a.end - now < 7 * 86_400_000);
  return { ...card, today: [...card.today ?? [], ...modes.map((m) => ({ id: m.id, name: m.name, note: "Last week of this cycle", to: "/hsr/teams", until: new Date(m.end).toISOString(), routine: true }))] };
}
