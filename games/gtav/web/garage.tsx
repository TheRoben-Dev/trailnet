import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { Notice, Provenance, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useMemo, useState } from "preact/hooks";
import type { Game, Vehicle, View } from "./types";
import { ownKey, pickVehicles } from "./view";

const FIRST = 60;

export function GaragePage({ game, params }: PageProps<View>): JSX.Element {
  useTitle("Garage");
  const { vehicles } = game.view, asked = vehicles.find((v) => v.id === params[0]);
  const kinds = useMemo(() => [...new Set(vehicles.map((v) => v.kind))].sort(), [vehicles]);
  const [kind, setKind] = useState(asked?.kind ?? "Super");
  const [query, setQuery] = useState(asked?.name ?? "");
  const [mine, setMine] = useState(false);
  const [all, showAll] = useState(false);
  const list = pickVehicles(vehicles, query, kind, mine), owned = vehicles.filter((v) => v.owned).length;
  if (vehicles.length === 0) return <><h1>Garage</h1><Notice kind="warn">No data yet. The vehicles arrive with the server's first sync.</Notice></>;
  const pick = (next: string): void => { setKind(next); setQuery(""); setMine(false); showAll(false); };
  return (
    <section>
      <h1>Garage</h1>
      <p class="lead">Every vehicle of the story and GTA Online. Tick the ones you own, and you'll see before buying whether you have one already.</p>
      <div class="row">
        <label class="grow">Search<input type="search" value={query} onInput={(e) => { setQuery(e.currentTarget.value); showAll(false); }} /></label>
        <label class="check switch"><input type="checkbox" checked={mine} onChange={(e) => { setMine(e.currentTarget.checked); showAll(false); }} /><span>Only mine <span class="num">({owned})</span></span></label>
      </div>
      <div class="chips" role="group" aria-label="Kind">
        {kinds.map((k) => <button type="button" key={k} aria-pressed={!query && !mine && k === kind} onClick={() => pick(k)}>{k}</button>)}
      </div>
      <p class="muted" role="status">{list.length} {list.length === 1 ? "vehicle" : "vehicles"}</p>
      {list.length === 0 && <p class="empty">{query ? "Nothing has that name. Try a shorter word." : "Nothing in your garage yet. Tick what you own."}</p>}
      <ul class="gtav-cars">{list.slice(0, all ? undefined : FIRST).map((v) => <Car key={v.id} game={game} car={v} />)}</ul>
      {!all && list.length > FIRST && <button type="button" onClick={() => showAll(true)}>Show all {list.length}</button>}
      <p class="muted">Some can only be stolen, or were sold for a short time. The list doesn't say which. <A to="/gtav/map">Back to the map</A></p>
      <Provenance source={game.index.sources.find((s) => s.name === "vehicles")} />
    </section>
  );
}

function Car({ game, car }: { game: Game; car: Vehicle }): JSX.Element {
  return (
    <li>
      <label class="check"><input type="checkbox" checked={car.owned} onChange={(e) => game.set({ [ownKey(car.id)]: e.currentTarget.checked ? true : null })} />
        <span><strong>{car.name}</strong><small>{[car.maker, car.kind, `${car.seats} ${car.seats === 1 ? "seat" : "seats"}`].filter(Boolean).join(" · ")}</small></span></label>
    </li>
  );
}
