import { Icon } from "@core/icons";
import { A } from "@core/router";
import type { Glance, PageProps } from "@core/types";
import { Notice, Provenance, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { goalKey, reached, type Goal } from "../../shared/web/checklist";
import { Checklist } from "../../shared/web/checklist-view";
import { MapPage } from "../../shared/web/map-page";
import type { Game, View } from "./types";

export function Map({ game, params }: PageProps<View>): JSX.Element {
  if (game.view.map.layers.length === 0) return <><h1>Map</h1><Notice kind="warn">No data yet. The markers arrive with the server's first sync.</Notice></>;
  return (
    <MapPage game={game} map={game.view.map} params={params} lead="All of Leonida. Tick off what you find, and the checklist counts along.">
      <Provenance source={game.index.sources.find((s) => s.name === "markers")} />
      <p class="provenance">Markers and ground come from a map that players keep together, <a href="https://github.com/fbritoferreira/gta6" rel="noreferrer" target="_blank">Open GTA 6 Map</a> by fbritoferreira (<a href="https://creativecommons.org/licenses/by/4.0/" rel="noreferrer" target="_blank">CC BY 4.0</a>), changed by TrailNet. A spot can be missing or marked twice.</p>
    </MapPage>
  );
}

export function Goals({ game }: PageProps<View>): JSX.Element {
  useTitle("Checklist");
  const { view } = game;
  return (
    <section>
      <h1>Checklist</h1>
      <p class="lead">What the game wants for 100%.</p>
      <Checklist groups={view.goals} set={(id, value) => game.set({ [goalKey(id)]: value })} />
      <p class="provenance">Goals: <a href={view.source.url} rel="noreferrer" target="_blank">{view.source.label}</a> · compared with two other lists on {view.checked}. The game shows its own under Pause, Progress, Stats once the story is finished.</p>
    </section>
  );
}

const all = (view: View): Goal[] => view.goals.flatMap((g) => g.goals);
const found = (view: View): number => view.map.layers.reduce((n, l) => n + l.points.filter((p) => p.done).length, 0);
/** The goal that's furthest along without being there. */
const nearest = (view: View): Goal | undefined => all(view).filter((g) => g.goal > 1 && reached(g) > 0 && reached(g) < g.goal).sort((a, b) => reached(b) / b.goal - reached(a) / a.goal)[0];

export function Summary({ game }: { game: Game }): JSX.Element {
  const { view } = game, goals = all(view), next = nearest(view), n = found(view);
  return (
    <div class="today">
      <A to="/gtavi/map" class="card"><span class="badge"><Icon name="map" /></span><span><small>Map</small><strong>{n === 0 ? "Start exploring" : `${n} found`}</strong><span>Collectibles, stunts, races and robberies</span></span></A>
      <A to="/gtavi/checklist" class="card"><span class="badge"><Icon name="checklist" /></span><span><small>100% checklist</small><strong>{goals.filter((g) => reached(g) === g.goal).length} of {goals.length} goals</strong><span>{next ? `Furthest along: ${next.name.toLowerCase()}, ${reached(next)} of ${next.goal}` : "See what counts"}</span></span></A>
    </div>
  );
}

export function glance({ view }: Game): Glance {
  const goals = all(view), next = nearest(view), n = found(view);
  return {
    pictures: ["/data/assets/gtavi/cover.jpg"], focus: "50% 25%",
    lines: [
      { label: "100% checklist", text: next ? `${next.name}: ${reached(next)} of ${next.goal}` : `${goals.filter((g) => reached(g) === g.goal).length} of ${goals.length} goals`, to: "/gtavi/checklist" },
      { label: "Map", text: n === 0 ? "Start exploring" : `${n} found`, to: "/gtavi/map" },
    ],
    dates: [], updates: view.updates.slice(0, 3).map((u) => ({ id: u.id, title: u.title, at: u.at, to: u.url, added: u.added.map((text) => ({ text })) })),
  };
}
