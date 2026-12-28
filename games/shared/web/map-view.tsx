import type { ComponentChildren, JSX } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { around, cluster, closest, fit, settle, zoomAt, type Box, type Ground, type Layer, type Marker, type Place, type Sight } from "./map";
import "./map.css";

/** Squares where something is common, with how common from 1 to 3. */
export interface Heat { x: number; y: number; level: number }
/** Moves the map to a spot. A new object moves it again, even to the same spot. */
export interface Goto { x: number; y: number; k?: number }

const PIN = 13;
const EMPTY: never[] = [];

export function MapView({ ground, places, layers = EMPTY, markers = EMPTY, heat, selected, onSelect, to, label, children }: {
  ground: Ground; places: readonly Place[]; layers?: readonly Layer[]; markers?: readonly Marker[]; heat?: readonly Heat[]; selected?: Marker | null;
  onSelect?(m: Marker | null): void; to?: Goto | null; label: string; children?: ComponentChildren;
}): JSX.Element {
  const frame = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box>({ w: 800, h: 500 });
  // Until the player moves it, the map shows the part they can go to.
  const [sight, setSight] = useState<Sight | null>(null);
  const least = fit(ground, box);
  const at = sight ? settle(sight, ground, box) : around(places, ground, box);
  // Handlers outlive a render, so they read what's current from here.
  const now = useRef({ at, box, least });
  now.current = { at, box, least };
  const move = (next: Sight): void => { const s = settle(next, ground, now.current.box); now.current.at = s; setSight(s); };

  useEffect(() => {
    const el = frame.current!;
    const measure = (): void => setBox({ w: Math.max(1, el.clientWidth), h: Math.max(1, el.clientHeight) });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    // Preact would add this one as passive, and then the page would scroll along.
    const wheel = (e: WheelEvent): void => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const { at, least } = now.current;
      move(zoomAt(at, Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * (e.ctrlKey ? 0.01 : 0.0025)), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2, least));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => { watch.disconnect(); el.removeEventListener("wheel", wheel); };
  }, []);
  useEffect(() => { if (to) move({ x: to.x, y: to.y, k: Math.max(now.current.at.k, to.k ?? now.current.least * 3) }); }, [to]);

  // Groups change in steps, so they don't flicker while zooming.
  const step = Math.pow(2, Math.floor(Math.log2(at.k) * 2) / 2);
  const groups = useMemo(() => cluster(markers, (PIN * 1.7) / step), [markers, step]);
  const byLayer = useMemo(() => new Map(layers.map((l) => [l.id, l])), [layers]);

  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const down = (e: PointerEvent): void => {
    if (e.button !== 0 || (e.target as Element).closest("button, a")) return;
    frame.current!.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    start.current = { x: e.clientX, y: e.clientY, moved: fingers.current.size > 1 };
  };
  const drag = (e: PointerEvent): void => {
    const was = fingers.current.get(e.pointerId);
    if (!was || !start.current) return;
    if (!start.current.moved && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) < 6) return;
    start.current.moved = true;
    const { at, least } = now.current, r = frame.current!.getBoundingClientRect();
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    const next = { x: e.clientX, y: e.clientY };
    fingers.current.set(e.pointerId, next);
    if (!other) { move({ ...at, x: at.x - (next.x - was.x) / at.k, y: at.y - (next.y - was.y) / at.k }); return; }
    const by = Math.hypot(next.x - other.x, next.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y));
    const z = zoomAt(at, by, (next.x + other.x) / 2 - r.left - r.width / 2, (next.y + other.y) / 2 - r.top - r.height / 2, least);
    move({ ...z, x: z.x - (next.x - was.x) / 2 / z.k, y: z.y - (next.y - was.y) / 2 / z.k });
  };
  const up = (e: PointerEvent): void => {
    if (!fingers.current.delete(e.pointerId)) return;
    const tap = e.type === "pointerup" && start.current && !start.current.moved;
    if (fingers.current.size === 0) start.current = null;
    if (!tap || !onSelect) return;
    const { at } = now.current, r = frame.current!.getBoundingClientRect();
    const px = e.clientX - r.left - r.width / 2, py = e.clientY - r.top - r.height / 2;
    const x = at.x + px / at.k, y = at.y + py / at.k;
    // The whole area a finger covers counts, which is more than the marker itself.
    const hit = closest(groups, x, y);
    if (!hit || Math.hypot(hit.x - x, hit.y - y) * at.k > 24) { onSelect(null); return; }
    if (hit.all.length > 1 && at.k < 40) { move({ x: hit.x, y: hit.y, k: at.k * 2.4 }); return; }
    // Zoomed in all the way, the ones on the same spot take turns.
    onSelect(hit.all[(hit.all.findIndex((m) => m === selected) + 1) % hit.all.length]!);
  };
  const keys = (e: KeyboardEvent): void => {
    if (e.target !== frame.current || e.ctrlKey || e.metaKey || e.altKey) return;
    const { at, least, box } = now.current, by = Math.min(box.w, box.h) / 5 / at.k;
    const next: Record<string, () => Sight> = {
      ArrowLeft: () => ({ ...at, x: at.x - by }), ArrowRight: () => ({ ...at, x: at.x + by }), ArrowUp: () => ({ ...at, y: at.y - by }), ArrowDown: () => ({ ...at, y: at.y + by }),
      "+": () => zoomAt(at, 1.5, 0, 0, least), "=": () => zoomAt(at, 1.5, 0, 0, least), "-": () => zoomAt(at, 1 / 1.5, 0, 0, least), "0": () => ({ ...at, k: least }),
    };
    if (e.key === "Escape") onSelect?.(null);
    if (!next[e.key]) return;
    e.preventDefault();
    move(next[e.key]!());
  };

  const w = box.w / at.k, h = box.h / at.k, near = at.k / least, zoomed = near > 5 ? 2 : near > 2.2 ? 1 : 0;
  // The same drawing is reused while the map moves, so only the window onto it changes.
  const drawn = useMemo(() => (
    <g>
      {ground.picture && <image href={ground.picture} x={ground.left} y={ground.top} width={ground.width} height={ground.height} />}
      {ground.land && <path class="map-land" d={ground.land} fill-rule="evenodd" />}
      {ground.streets && <path class="map-streets" d={ground.streets} />}
      {ground.roads && <path class="map-roads" d={ground.roads} />}
      {ground.rails && <path class="map-rails" d={ground.rails} />}
    </g>
  ), [ground]);
  const warm = useMemo(() => heat && <g class="map-heat">{heat.map((c) => <circle key={`${c.x},${c.y}`} class={`l${c.level}`} cx={c.x + .5} cy={c.y + .5} r=".85" />)}</g>, [heat]);
  const names = useMemo(() => (
    <g class="map-names">
      {places.filter((p) => (p.size === "state" ? zoomed < 2 : p.size === "town" || p.size === "pin" || zoomed > 0)).map((p) => (
        <g key={p.name} transform={`translate(${p.x} ${p.y})`}><g class={`map-fixed ${p.size ?? "spot"}`}>
          {p.size !== "state" && p.size !== "pin" && <circle r={p.size === "town" ? 3 : 2} />}
          <text y={p.size === "state" ? 0 : p.size === "pin" ? 27 : -7}>{p.name}</text>
        </g></g>
      ))}
    </g>
  ), [places, zoomed]);
  const pins = useMemo(() => (
    <g>{groups.map((c) => {
      const one = c.all.length === 1 ? c.all[0]! : null, l = byLayer.get(c.all[0]!.layer), same = c.all.every((m) => m.layer === c.all[0]!.layer);
      const done = c.all.every((m) => m.done);
      return (
        <g key={`${c.all[0]!.layer}/${c.all[0]!.id}`} transform={`translate(${c.x} ${c.y})`} style={same && l ? { "--hue": String(l.hue) } : undefined}>
          <g class={`map-fixed map-pin ${one ? "" : "many"} ${same ? "" : "mixed"} ${done ? "done" : ""} ${one && one === selected ? "chosen" : ""}`}>
            <circle r={one ? PIN : PIN + Math.min(6, Math.log2(c.all.length))} />
            {one ? <path d={l?.icon ?? ""} transform="translate(-8.4 -8.4) scale(.7)" /> : <text y="4.5">{c.all.length}</text>}
          </g>
        </g>
      );
    })}</g>
  ), [groups, byLayer, selected]);

  const zoom = (by: number): void => move(zoomAt(now.current.at, by, 0, 0, now.current.least));
  return (
    <div class="map">
      <div class="map-frame" ref={frame} tabIndex={0} role="application" aria-label={`${label}. Arrow keys move it, plus and minus zoom. The same things are in the list on this page.`}
        onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} onKeyDown={keys}>
        <svg data-near={zoomed} viewBox={`${at.x - w / 2} ${at.y - h / 2} ${w} ${h}`} style={{ "--unit": String(1 / at.k) }} aria-hidden="true">
          {drawn}{warm}{names}{pins}
        </svg>
      </div>
      <div class="map-zoom">
        <button type="button" aria-label="Zoom in" disabled={at.k >= 59} onClick={() => zoom(1.7)}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></button>
        <button type="button" aria-label="Zoom out" disabled={near <= 1.001} onClick={() => zoom(1 / 1.7)}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg></button>
      </div>
      {children}
    </div>
  );
}
