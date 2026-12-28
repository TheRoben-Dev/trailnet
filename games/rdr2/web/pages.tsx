import { STEAM } from "@core/achievements";
import { Icon } from "@core/icons";
import { A } from "@core/router";
import type { Glance, PageProps } from "@core/types";
import { Notice, Provenance, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useMemo, useState } from "preact/hooks";
import { goalKey, reached } from "../../shared/web/checklist";
import { Checklist } from "../../shared/web/checklist-view";
import { whereabouts } from "../../shared/web/map";
import { MapPage } from "../../shared/web/map-page";
import { MapView, type Goto } from "../../shared/web/map-view";
import type { Game, Kind, Species, View } from "./types";
import { seenKey } from "./view";
import { hotspots } from "./wildlife";

const source = (game: Game, name: string): JSX.Element => <Provenance source={game.index.sources.find((s) => s.name === name)} />;
const percent = (game: Game): number | null => (typeof game.facts.percent === "number" ? game.facts.percent : null);

export function Map({ game, params }: PageProps<View>): JSX.Element {
  if (game.view.map.layers.length === 0) return <><h1>Map</h1><Notice kind="warn">No data yet. The markers arrive with the server's first sync.</Notice></>;
  return (
    <MapPage game={game} map={game.view.map} params={params} lead="Everything worth riding out for. Tick off what you find, and the checklist counts along.">
      {source(game, "markers")}
      <p class="provenance">The ground is drawn by TrailNet from recorded roads and railways, so its outline is an estimate.</p>
    </MapPage>
  );
}

export function Goals({ game }: PageProps<View>): JSX.Element {
  useTitle("Checklist");
  const { view } = game, now = percent(game);
  return (
    <section>
      <h1>Checklist</h1>
      <p class="lead">What the game wants for 100%.{now !== null && <> Your last imported save was at <strong class="num">{now}%</strong>.</>}</p>
      <Checklist groups={view.goals} set={(id, value) => game.set({ [goalKey(id)]: value })} />
      <p class="provenance">Goals: <a href={view.source.url} rel="noreferrer" target="_blank">{view.source.label}</a> · compared with two other lists on {view.checked}. In the game, look under Progress, then Total Completion.</p>
    </section>
  );
}

const KINDS: [Kind, string][] = [["animal", "Animals"], ["bird", "Birds"], ["fish", "Fish"], ["plant", "Plants"]];
export function Wildlife({ game, params }: PageProps<View>): JSX.Element {
  const one = params[0] ? game.view.species.find((s) => s.id === params[0]) : undefined;
  if (params[0]) return one ? <OneSpecies game={game} species={one} /> : <><h1>Wildlife</h1><p class="empty">There's no such animal or plant. <A to="/rdr2/wildlife">See all of them</A></p></>;
  return <AllSpecies game={game} />;
}

function AllSpecies({ game }: { game: Game }): JSX.Element {
  useTitle("Wildlife");
  const [kind, setKind] = useState<Kind>("animal");
  const [query, setQuery] = useState("");
  const [left, setLeft] = useState(false);
  const { species } = game.view, words = query.toLowerCase().split(/\s+/).filter(Boolean);
  // Typing looks through all kinds, because a player may not know that a condor counts as a bird here.
  const list = species.filter((s) => (words.length > 0 ? words.every((w) => s.name.toLowerCase().includes(w)) : s.kind === kind) && (!left || !s.seen));
  if (species.length === 0) return <><h1>Wildlife</h1><Notice kind="warn">No data yet. The animals and plants arrive with the server's first sync.</Notice></>;
  return (
    <section>
      <h1>Wildlife</h1>
      <p class="lead">Where to find every animal, fish and plant. Tick the ones in your compendium.</p>
      <div class="row">
        <label class="grow">Search<input type="search" value={query} onInput={(e) => setQuery(e.currentTarget.value)} /></label>
        <label class="check switch"><input type="checkbox" checked={left} onChange={(e) => setLeft(e.currentTarget.checked)} /><span>Only what's missing</span></label>
      </div>
      <div class="chips" role="group" aria-label="Kind">
        {KINDS.map(([k, name]) => <button type="button" key={k} aria-pressed={!query && k === kind} onClick={() => { setKind(k); setQuery(""); }}>{name}</button>)}
      </div>
      {list.length === 0 && <p class="empty">{query ? "Nothing has that name. Try a shorter word." : "You have all of these."}</p>}
      <ul class="rdr-species">{list.map((s) => (
        <li key={s.id}>
          <input type="checkbox" aria-label={`${s.name} is in my compendium`} checked={s.seen} onChange={(e) => game.set({ [seenKey(s.id)]: e.currentTarget.checked ? true : null })} />
          <A to={`/rdr2/wildlife/${s.id}`}>{s.name}</A>
        </li>
      ))}</ul>
      {source(game, "wildlife")}
    </section>
  );
}

function OneSpecies({ game, species: s }: { game: Game; species: Species }): JSX.Element {
  useTitle(s.name);
  const { map } = game.view;
  const best = useMemo(() => hotspots(s.spots), [s.spots]);
  const [to, go] = useState<Goto | null>(null);
  return (
    <section>
      <p class="eyebrow"><A to="/rdr2/wildlife">Wildlife</A></p>
      <h1>{s.name}</h1>
      <label class="check"><input type="checkbox" checked={s.seen} onChange={(e) => game.set({ [seenKey(s.id)]: e.currentTarget.checked ? true : null })} /><span>In my compendium</span></label>
      {s.spots.length === 0 ? <p class="empty">{s.more ? "It has only been seen beyond your trail so far." : "Nobody has recorded where to find it. No data."}</p> : (
        <div class="map-layout">
          <MapView ground={map.ground} places={map.places} heat={s.spots} to={to} label={`Where to find it: ${s.name}`} />
          <div>
            <h2 class="rdr-best">Best places to look</h2>
            <ol class="rdr-places">{best.map((b) => {
              const where = whereabouts(map.places, b.x, b.y);
              return <li key={where}><span>{where}</span><button type="button" class="quiet" aria-label={`Show on the map: ${where}`} onClick={() => go({ ...b })}>Show</button></li>;
            })}</ol>
            <p class="muted">Amber marks where it was seen most.{s.more && " There are more places beyond your trail."}</p>
          </div>
        </div>
      )}
      <Notice kind="warn">These places were recorded in Red Dead Online, which shares the map. In the story, numbers and spots can differ.</Notice>
      {source(game, "wildlife")}
    </section>
  );
}

export function Summary({ game }: { game: Game }): JSX.Element {
  const { view } = game, goals = view.goals.flatMap((g) => g.goals), now = percent(game);
  const done = goals.filter((g) => reached(g) === g.goal).length;
  const found = view.map.layers.reduce((n, l) => n + l.points.filter((p) => p.done).length, 0);
  const next = goals.filter((g) => g.goal > 1 && reached(g) > 0 && reached(g) < g.goal).sort((a, b) => reached(b) / b.goal - reached(a) / a.goal)[0];
  return (
    <div class="today">
      <A to="/rdr2/map" class="card"><span class="badge"><Icon name="map" /></span><span><small>Map</small><strong>{found === 0 ? "Start exploring" : `${found} found`}</strong><span>Collectibles, legendary animals and more</span></span></A>
      <A to="/rdr2/checklist" class="card"><span class="badge"><Icon name="checklist" /></span><span><small>100% checklist</small><strong>{done} of {goals.length} goals</strong><span>{next ? `Furthest along: ${next.name.toLowerCase()}, ${reached(next)} of ${next.goal}` : now !== null ? `Your save is at ${now}%` : "See what counts"}</span></span></A>
      {!Object.keys(game.facts).some((k) => k.startsWith(STEAM)) && now === null && (
        <A to="/rdr2/sync" class="card"><span class="badge"><Icon name="account-import" /></span><span><small>Already playing?</small><strong>Bring in your progress</strong><span>From Steam or a PC save, without a login</span></span></A>
      )}
    </div>
  );
}

export function glance({ view }: Game): Glance {
  const goals = view.goals.flatMap((g) => g.goals), found = view.map.layers.reduce((n, l) => n + l.points.filter((p) => p.done).length, 0);
  return {
    pictures: ["/data/assets/rdr2/cover.jpg"], focus: "88% 10%",
    lines: [
      { label: "100% checklist", text: `${goals.filter((g) => reached(g) === g.goal).length} of ${goals.length} goals`, to: "/rdr2/checklist" },
      { label: "Map", text: found === 0 ? "Start exploring" : `${found} found`, to: "/rdr2/map" },
    ],
    dates: [], updates: view.news.slice(0, 2).map((n) => ({ id: n.id, title: n.title, at: n.at, to: n.url, added: [] })),
  };
}
