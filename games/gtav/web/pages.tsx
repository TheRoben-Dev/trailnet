import { STEAM } from "@core/achievements";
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
    <MapPage game={game} map={game.view.map} params={params} lead="All of San Andreas. Tick off what you find, and the checklist counts along.">
      {["story", "online", "ground"].map((name) => <Provenance key={name} source={game.index.sources.find((s) => s.name === name)} />)}
      <p class="provenance">The ground is drawn by TrailNet from the game's road network, so its outline is an estimate.</p>
    </MapPage>
  );
}

export function Goals({ game }: PageProps<View>): JSX.Element {
  useTitle("Checklist");
  const { view, facts } = game;
  return (
    <section>
      <h1>Checklist</h1>
      <p class="lead">What the game wants for 100%, and what there is beyond it.{typeof facts.percent === "number" && <> Your last imported save was at <strong class="num">{facts.percent}%</strong>.</>}</p>
      <Checklist groups={view.goals} set={(id, value) => game.set({ [goalKey(id)]: value })} />
      <p class="provenance">Goals: <a href={view.source.url} rel="noreferrer" target="_blank">{view.source.label}</a> · compared with another list on {view.checked}. In the game, look under Pause, then Stats.</p>
    </section>
  );
}

const all = (view: View): Goal[] => view.goals.flatMap((g) => g.goals);
const found = (view: View): number => view.map.layers.reduce((n, l) => n + l.points.filter((p) => p.done).length, 0);
/** The goal that's furthest along without being there. */
const nearest = (view: View): Goal | undefined => all(view).filter((g) => g.goal > 1 && reached(g) > 0 && reached(g) < g.goal).sort((a, b) => reached(b) / b.goal - reached(a) / a.goal)[0];

const synced = ({ facts }: Game): boolean => typeof facts.percent === "number" || Object.keys(facts).some((k) => k.startsWith(STEAM));

export function Summary({ game }: { game: Game }): JSX.Element {
  const { view } = game, goals = all(view), next = nearest(view), n = found(view), owned = view.vehicles.filter((v) => v.owned).length;
  return (
    <div class="today">
      <A to="/gtav/map" class="card"><span class="badge"><Icon name="map" /></span><span><small>Map</small><strong>{n === 0 ? "Start exploring" : `${n} found`}</strong><span>Collectibles of the story and GTA Online</span></span></A>
      <A to="/gtav/checklist" class="card"><span class="badge"><Icon name="checklist" /></span><span><small>100% checklist</small><strong>{goals.filter((g) => reached(g) === g.goal).length} of {goals.length} goals</strong><span>{next ? `Furthest along: ${next.name.toLowerCase()}, ${reached(next)} of ${next.goal}` : "See what counts"}</span></span></A>
      {synced(game) ? (
        <A to="/gtav/garage" class="card"><span class="badge"><Icon name="garage" /></span><span><small>Garage</small><strong>{owned === 0 ? "What do you own?" : `${owned} owned`}</strong><span>Every vehicle of the game</span></span></A>
      ) : (
        <A to="/gtav/sync" class="card"><span class="badge"><Icon name="account-import" /></span><span><small>Already playing?</small><strong>Bring in your progress</strong><span>From Steam or a PC save, without a login</span></span></A>
      )}
    </div>
  );
}

export function glance({ view }: Game): Glance {
  const goals = all(view), next = nearest(view), n = found(view);
  return {
    pictures: ["/data/assets/gtav/cover.jpg"], focus: "50% 25%",
    lines: [
      { label: "100% checklist", text: next ? `${next.name}: ${reached(next)} of ${next.goal}` : `${goals.filter((g) => reached(g) === g.goal).length} of ${goals.length} goals`, to: "/gtav/checklist" },
      { label: "Map", text: n === 0 ? "Start exploring" : `${n} found`, to: "/gtav/map" },
    ],
    dates: [], updates: view.news.slice(0, 3).map((u) => ({ id: u.id, title: u.title, at: u.at, to: u.url, added: u.added.map((text) => ({ text })) })),
  };
}
