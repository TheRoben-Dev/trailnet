import type { GameContext } from "@core/types";
import { useTitle } from "@core/ui";
import type { ComponentChildren, JSX } from "preact";
import { useMemo, useState } from "preact/hooks";
import { closest, foundKey, LAYERS_KEY, whereabouts, type Layer, type MapData, type Marker } from "./map";
import { MapView, type Goto } from "./map-view";

export function LayerIcon({ layer }: { layer: Pick<Layer, "icon" | "hue"> }): JSX.Element {
  return <span class="map-icon" style={{ "--hue": String(layer.hue) }}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={layer.icon} /></svg></span>;
}

/** A game's map with everything to find on it. `params` may name one layer, and one marker in it. */
export function MapPage({ game, map, params, lead, children }: { game: GameContext<unknown>; map: MapData; params: string[]; lead: string; children?: ComponentChildren }): JSX.Element {
  const asked = map.layers.find((l) => l.id === params[0]);
  useTitle(asked ? asked.name : "Map");
  // A link to one layer shows just that one, until the player picks for themselves.
  const [only, setOnly] = useState<string | null>(asked?.id ?? null);
  const saved = game.facts[LAYERS_KEY];
  const on = useMemo(() => new Set(only !== null ? [only] : typeof saved === "string" ? saved.split(",") : map.layers.filter((l) => l.on).map((l) => l.id)), [only, saved, map]);
  const [left, setLeft] = useState(false);
  const [chosen, choose] = useState<string | null>(asked && params[1] ? `${asked.id}/${params[1]}` : null);
  const shown = useMemo(() => map.layers.filter((l) => on.has(l.id)), [map, on]);
  const markers = useMemo(() => shown.flatMap((l) => l.points).filter((m) => !left || !m.done || `${m.layer}/${m.id}` === chosen), [shown, left, chosen]);
  const selected = markers.find((m) => `${m.layer}/${m.id}` === chosen) ?? null;
  const [to, go] = useState<Goto | null>(() => (selected ? { x: selected.x, y: selected.y } : null));
  const [listed, list] = useState(false);

  const pick = (ids: Iterable<string>): void => { setOnly(null); game.set({ [LAYERS_KEY]: [...ids].join(",") }); };
  const show = (m: Marker): void => {
    choose(`${m.layer}/${m.id}`);
    go({ x: m.x, y: m.y });
    document.querySelector(".map")?.scrollIntoView({ block: "nearest" });
  };
  const mark = (m: Marker, done: boolean): void => game.set({ [foundKey(m.layer, m.id)]: done ? true : null });
  const next = (): void => {
    const from = selected ?? to ?? { x: map.ground.left + map.ground.width / 2, y: map.ground.top + map.ground.height / 2 };
    const m = closest(shown.flatMap((l) => l.points).filter((p) => !p.done && p !== selected), from.x, from.y);
    if (m) show(m);
  };
  const open = shown.reduce((n, l) => n + l.points.filter((p) => !p.done).length, 0);
  const where = selected ? near(map.places, selected) : "";
  const layer = selected && map.layers.find((l) => l.id === selected.layer);

  return (
    <section class="map-page">
      <h1>Map</h1>
      <p class="lead">{lead}</p>
      <div class="map-layout">
        <div class="map-main">
          <MapView ground={map.ground} places={map.places} layers={map.layers} markers={markers} selected={selected} onSelect={(m) => choose(m && `${m.layer}/${m.id}`)} to={to} label="Map">
            <div class="map-card" aria-live="polite">
              {selected && layer && (
                <>
                  <LayerIcon layer={layer} />
                  <div><strong>{selected.name}</strong><small>{layer.name === selected.name ? "" : layer.name}{where && !(layer.name === selected.name) && " · "}{layer.area ? `Roughly ${where[0]?.toLowerCase() ?? ""}${where.slice(1)}` : where}</small></div>
                  <label class="check"><input type="checkbox" checked={selected.done} onChange={(e) => mark(selected, e.currentTarget.checked)} /><span>{layer.tick ?? "Found"}</span></label>
                </>
              )}
            </div>
          </MapView>
          <p class="muted">{shown.length === 0 ? "Pick something to look for." : "Tap a marker to see what it is and tick it off."}</p>
          <div class="row map-tools">
            <button type="button" class="primary" disabled={open === 0 || (open === 1 && selected !== null && !selected.done)} onClick={next}>Nearest one left</button>
            <label class="check switch"><input type="checkbox" checked={left} onChange={(e) => setLeft(e.currentTarget.checked)} /><span>Hide what I've found</span></label>
          </div>
        </div>
        <div class="map-side">
          {map.groups.map((g) => {
            const layers = map.layers.filter((l) => l.group === g.id);
            if (layers.length === 0) return null;
            const every = layers.every((l) => on.has(l.id));
            return (
              <fieldset key={g.id}>
                <legend>{g.name}</legend>
                <button type="button" class="link" aria-label={`${every ? "Hide" : "Show"} all: ${g.name}`}
                  onClick={() => pick(every ? [...on].filter((id) => !layers.some((l) => l.id === id)) : new Set([...on, ...layers.map((l) => l.id)]))}>{every ? "Hide all" : "Show all"}</button>
                {layers.map((l) => <Toggle key={l.id} layer={l} on={on.has(l.id)} flip={() => pick(on.has(l.id) ? [...on].filter((id) => id !== l.id) : [...on, l.id])} />)}
              </fieldset>
            );
          })}
        </div>
      </div>
      <details class="map-list" onToggle={(e) => list(e.currentTarget.open)}>
        <summary>Everything on the map, as a list</summary>
        {listed && shown.map((l) => (
          <section key={l.id}>
            <h2>{l.name}</h2>
            {l.note && <p class="muted">{l.note}</p>}
            <ul class="checks">{l.points.filter((m) => !left || !m.done).map((m) => {
              const where = near(map.places, m);
              return (
                <li key={m.id}>
                  <label class="check"><input type="checkbox" checked={m.done} onChange={(e) => mark(m, e.currentTarget.checked)} /><span>{m.name}<small>{where}</small></span></label>
                  <button type="button" class="quiet" aria-label={`Show on the map: ${m.name}${where && `, ${where}`}`} onClick={() => show(m)}>Show</button>
                </li>
              );
            })}</ul>
            {l.hidden > 0 && <p class="muted">{l.hidden} more beyond your trail.</p>}
          </section>
        ))}
        {listed && shown.length === 0 && <p class="empty">Nothing is switched on.</p>}
      </details>
      {children}
    </section>
  );
}

/** Where a marker is, unless it's the place itself. */
function near(places: MapData["places"], m: Marker): string {
  return places.some((p) => p.name === m.name && p.x === m.x && p.y === m.y) ? "" : whereabouts(places, m.x, m.y);
}

function Toggle({ layer, on, flip }: { layer: Layer; on: boolean; flip(): void }): JSX.Element {
  const done = layer.points.filter((p) => p.done).length;
  return (
    <label class="check map-toggle">
      <input type="checkbox" checked={on} onChange={flip} />
      <LayerIcon layer={layer} />
      <span>{layer.name}{layer.hidden > 0 && <small>{layer.hidden} more beyond your trail</small>}</span>
      <span class="num muted" aria-label={`${done} of ${layer.points.length} found`}>{done}/{layer.points.length}</span>
    </label>
  );
}
