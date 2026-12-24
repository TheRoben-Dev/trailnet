import { Icon } from "@core/icons";
import { A } from "@core/router";
import type { Glance, PageProps } from "@core/types";
import { Notice, Provenance, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { goalKey, reached } from "../../shared/web/checklist";
import { Checklist } from "../../shared/web/checklist-view";
import { MapPage } from "../../shared/web/map-page";
import type { Game, View } from "./types";
import { bagOf } from "./view";

export const source = (game: Game, name: string): JSX.Element => <Provenance source={game.index.sources.find((s) => s.name === name)} />;
const found = (view: View): number => view.map.layers.reduce((n, l) => n + l.points.filter((p) => p.done).length, 0);
const total = (view: View): number => view.map.layers.reduce((n, l) => n + l.points.length, 0);

export function Map({ game, params }: PageProps<View>): JSX.Element {
  if (game.view.map.layers.length === 0) return <><h1>Map</h1><Notice kind="warn">No data yet. The places arrive with the server's first sync.</Notice></>;
  return (
    <MapPage game={game} map={game.view.map} params={params} lead="Every place worth walking to, from the first cave to the last barrow. Tick off where you've been.">
      {source(game, "places")}
      <p class="provenance">The ground is drawn by TrailNet, so its outline is an estimate. Solstheim and Blackreach have maps of their own in the game, and aren't here.</p>
    </MapPage>
  );
}

export function Goals({ game }: PageProps<View>): JSX.Element {
  useTitle("Collections");
  const { view } = game;
  return (
    <section>
      <h1>Collections</h1>
      <p class="lead">The things that are easy to miss, and where each one is.</p>
      <Checklist groups={view.goals} note="Tick off what you have. Some can only be reached during a quest, and their line says so." set={(id, value) => game.set({ [goalKey(id)]: value })} />
      <p class="provenance">Where they are: <a href={view.source.url} rel="noreferrer" target="_blank">{view.source.label}</a> · checked on {view.checked}.</p>
    </section>
  );
}

/** The three bars of the game, each for one of the pages. The numbers are in the text beside them. */
export const Bar = ({ kind, part }: { kind: string; part: number }): JSX.Element => <span class={`sky-bar ${kind}`} aria-hidden="true"><i style={{ width: `${Math.min(1, part) * 100}%` }} /></span>;

export function Summary({ game }: { game: Game }): JSX.Element {
  const { view } = game, goals = view.goals.flatMap((g) => g.goals), done = goals.filter((g) => reached(g) === g.goal).length, seen = found(view);
  const bag = bagOf(game.facts).length, all = view.ingredients.length;
  return (
    <div class="today">
      <A to="/skyrim/map" class="card"><span class="badge"><Icon name="map" /></span><span><small>Map</small><strong>{seen === 0 ? "Pick a direction" : `${seen} of ${total(view)} places`}</strong><span>Barrows, ruins, dragon lairs and standing stones</span><Bar kind="magicka" part={seen / Math.max(1, total(view))} /></span></A>
      <A to="/skyrim/collections" class="card"><span class="badge"><Icon name="checklist" /></span><span><small>Collections</small><strong>{done} of {goals.length} found</strong><span>Stones of Barenziah, masks and more</span><Bar kind="health" part={done / Math.max(1, goals.length)} /></span></A>
      <A to="/skyrim/alchemy" class="card"><span class="badge"><Icon name="recipes" /></span><span><small>Alchemy</small><strong>What can you brew?</strong><span>Pick what's in your bag and see every potion</span><Bar kind="stamina" part={bag / Math.max(1, all)} /></span></A>
    </div>
  );
}

export function glance({ view }: Game): Glance {
  const goals = view.goals.flatMap((g) => g.goals), seen = found(view);
  return {
    pictures: ["/data/assets/skyrim/cover.jpg"], focus: "70% 30%",
    lines: [
      { label: "Map", text: seen === 0 ? "Pick a direction" : `${seen} of ${total(view)} places`, to: "/skyrim/map" },
      { label: "Collections", text: `${goals.filter((g) => reached(g) === g.goal).length} of ${goals.length} found`, to: "/skyrim/collections" },
    ],
    dates: [], updates: view.news.slice(0, 2).map((n) => ({ id: n.id, title: n.title, at: n.at, to: n.url, added: (n.added ?? []).map((text) => ({ text })) })),
  };
}
