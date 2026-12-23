import type { PageProps } from "@core/types";
import { Notice, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useMemo, useState } from "preact/hooks";
import { MapView, type Goto } from "../../shared/web/map-view";
import { source } from "./pages";
import type { Game, Place, View } from "./types";
import { avoidKey, candidates, draw, forget, landing, records } from "./view";

const LANDMARKS = "drop/landmarks", REPEAT = "drop/repeat";

export function Drop({ game }: PageProps<View>): JSX.Element {
  useTitle("Drop picker");
  const { view, facts } = game, { places, landings, map } = view;
  const landmarks = facts[LANDMARKS] === true, fresh = facts[REPEAT] !== true;
  const from = useMemo(() => candidates(places, landings, { landmarks, fresh }), [places, landings, landmarks, fresh]);
  const [chosen, choose] = useState<string | null>(null);
  const [to, go] = useState<Goto | null>(null);
  const place = places.find((p) => p.id === chosen) ?? null;
  const pick = (p: Place | null): void => { choose(p?.id ?? null); if (p) go({ x: p.x, y: p.y, k: 0 }); };
  const markers = useMemo(() => map.layers.flatMap((l) => l.points).filter((m) => m.id === chosen || from.some((p) => p.id === m.id)).map((m) => ({ ...m, done: false })), [map, from, chosen]);
  const names = useMemo(() => map.places.filter((p) => markers.some((m) => m.name === p.name)), [map, markers]);
  if (places.length === 0) return <><h1>Drop picker</h1><Notice kind="warn">No data yet. The places arrive with the server's first sync.</Notice></>;
  return (
    <section>
      <h1>Drop picker</h1>
      <p class="lead">Can't agree on a place? Press the button and jump.</p>
      <div class="map-layout fn-drop">
        <MapView ground={map.ground} places={names} layers={map.layers} markers={markers} selected={markers.find((m) => m.id === chosen) ?? null}
          onSelect={(m) => choose(m?.id ?? null)} to={to} label="Places to land" />
        <div>
          <div class="panel fn-pick">
            <div aria-live="polite">{place ? <><small>You're landing at</small><strong>{place.name}</strong></> : <><small>{from.length} {from.length === 1 ? "place" : "places"} to choose from</small><strong>Where to?</strong></>}</div>
            <button type="button" class="primary" disabled={from.length === 0} onClick={() => pick(draw(from, place))}>{place ? "Pick another" : "Pick a place"}</button>
            {from.length === 0 && <p class="muted">You've ruled out everything. Allow a place again below.</p>}
          </div>
          {place && <Log key={place.id} game={game} place={place} done={() => choose(null)} />}
          <label class="check switch"><input type="checkbox" checked={fresh} onChange={(e) => game.set({ [REPEAT]: e.currentTarget.checked ? null : true })} /><span>Skip my last three</span></label>
          {places.some((p) => p.landmark) && <label class="check switch"><input type="checkbox" checked={landmarks} onChange={(e) => game.set({ [LANDMARKS]: e.currentTarget.checked ? true : null })} /><span>Landmarks too</span></label>}
        </div>
      </div>
      <Records game={game} />
      <details><summary>Places you never want</summary>
        <ul class="checks fn-avoid">{places.filter((p) => landmarks || !p.landmark).map((p) => (
          <li key={p.id}><label class="check"><input type="checkbox" checked={p.avoid} onChange={(e) => game.set({ [avoidKey(p.id)]: e.currentTarget.checked ? true : null })} /><span>{p.name}</span></label></li>
        ))}</ul>
      </details>
      {source(game, "map")}
    </section>
  );
}

function Log({ game, place, done }: { game: Game; place: Place; done(): void }): JSX.Element {
  const [rank, setRank] = useState("");
  const n = Number(rank), good = Number.isInteger(n) && n >= 1 && n <= 100;
  return (
    <form class="row" onSubmit={(e) => { e.preventDefault(); if (good) { game.set(landing(place, n)); done(); } }}>
      <label class="grow">How did it go? Your placement<input type="number" inputMode="numeric" min={1} max={100} placeholder="1 to 100" value={rank} onInput={(e) => setRank(e.currentTarget.value)} /></label>
      <button disabled={!good}>Save</button>
    </form>
  );
}

function Records({ game }: { game: Game }): JSX.Element {
  const { landings } = game.view, all = records(landings), last = landings[0];
  return (
    <><h2>What works for you</h2>
      {!last ? <p class="empty">Nothing yet. Save your placement after a match, and your best landing spots show up here.</p> : (
        <div class="panel fn-table">
          <table><thead><tr><th>Place</th><th>Landings</th><th>Average place</th><th>Wins</th></tr></thead>
            <tbody>{all.map((r) => <tr key={r.place}><td>{r.name}</td><td class="num">{r.times}</td><td class="num">{r.average.toFixed(1)}</td><td class="num">{r.wins}</td></tr>)}</tbody></table>
          {all.every((r) => r.times < 5) && <p class="muted">With fewer than five landings at a place, this is mostly luck.</p>}
          <button type="button" class="link" onClick={() => game.set(forget(last))}>Remove the last one: {last.name}, place {last.rank}</button>
        </div>
      )}</>
  );
}
