import { A } from "@core/router";
import { NumberField, Provenance } from "@core/ui";
import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { paint } from "./paint";
import type { Creature, Game, Rates } from "./types";
import { matches, OWN, rateKey, SERVER } from "./view";

export const source = (game: Game, name: string): JSX.Element => <Provenance source={game.index.sources.find((s) => s.name === name)} version={name === "creatures" ? game.view.version : null} />;
export const count = (n: number): string => n.toLocaleString("en", { maximumFractionDigits: 1 });
export const SEX = { f: "Female", m: "Male", "": "" } as const;
export const STATS = ["Health", "Stamina", "Oxygen", "Food", "Weight", "Melee"] as const;
export const amount = (v: number, stat: number): string => (stat === 5 ? `${count(v)}%` : count(v));

/** The creature's picture on a plate. Its own animal is painted in its own colours, once they're known. */
export function Specimen({ game, of, colours, large = false }: { game: Game; of: Creature; colours?: string[]; large?: boolean }): JSX.Element {
  const [missing, miss] = useState(false), [base, mask] = of.images, painted = mask !== undefined && colours?.some(Boolean) === true;
  return (
    <span class={`ark-specimen ${large ? "hero-art" : ""}`} {...(large ? {} : { "data-morph": "" })}>
      {!base || missing ? <span aria-hidden="true">{of.name[0]}</span>
        : painted ? <Painted base={game.asset(base)!} mask={game.asset(mask)!} colours={colours!} /> : <img src={game.asset(base)} alt="" loading="lazy" width="256" height="256" onError={() => miss(true)} />}
    </span>
  );
}

function Painted({ base, mask, colours }: { base: string; mask: string; colours: string[] }): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null), key = colours.join();
  useEffect(() => {
    let gone = false;
    const load = async (src: string): Promise<HTMLImageElement> => { const i = new Image(); i.src = src; await i.decode(); return i; };
    void Promise.all([load(base), load(mask)]).then(([grey, parts]) => {
      const to = canvas.current?.getContext("2d", { willReadFrequently: true });
      if (gone || !to) return;
      const { width: w, height: h } = to.canvas, read = (i: HTMLImageElement): ImageData => { to.clearRect(0, 0, w, h); to.drawImage(i, 0, 0, w, h); return to.getImageData(0, 0, w, h); };
      const m = read(parts), g = read(grey);
      paint(g.data, m.data, key.split(","));
      to.putImageData(g, 0, 0);
    }).catch(() => undefined);
    return () => { gone = true; };
  }, [base, mask, key]);
  return <canvas ref={canvas} width="256" height="256" aria-hidden="true" />;
}

/** Looks up a creature by name. */
export function Pick({ game, label, only, onPick }: { game: Game; label: string; only?: (c: Creature) => boolean; onPick(c: Creature): void }): JSX.Element {
  const [query, setQuery] = useState(""), asked = query.trim().length >= 2;
  const found = asked ? matches(game.view.creatures.filter(only ?? (() => true)), query).slice(0, 7) : [];
  const pick = (c: Creature): void => { onPick(c); setQuery(""); };
  return (
    <div class="ark-pick">
      <label>{label}<input type="search" autocomplete="off" placeholder="Rex, Argentavis, Otter, …" value={query} onInput={(e) => setQuery(e.currentTarget.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && found[0]) { e.preventDefault(); pick(found[0]); } }} /></label>
      {found.length > 0 && <ul>{found.map((c) => <li key={c.id}><button type="button" class="quiet" onClick={() => pick(c)}><Specimen game={game} of={c} /><span>{c.name}<small>{c.from}</small></span></button></li>)}</ul>}
      {asked && found.length === 0 && <p class="muted" role="status">No creature here has that name.</p>}
    </div>
  );
}

const RATES: [keyof Rates, string][] = [["tame", "Taming"], ["hatch", "Hatching"], ["grow", "Growing up"], ["cuddle", "Wait between cuddles"]];
const times = (n: number): string => `×${count(Math.round(n * 1000) / 1000)}`;

/** The server's rates. They count for every time on the module's pages. */
export function ServerRates({ game }: { game: Game }): JSX.Element {
  const { view } = game, own = view.server === OWN;
  return (
    <details class="ark-rates">
      <summary><span>Your server: {own ? "your own rates" : view.servers.find((s) => s.id === view.server)?.name}</span><span class="muted num">{times(view.rates.tame)} taming, {times(view.rates.grow)} growing</span></summary>
      <div class="fields">
        <label>Rates<select value={view.server} onChange={(e) => {
          // Starting from what counted until now saves typing.
          const to = e.currentTarget.value;
          game.set({ [SERVER]: to, ...(to === OWN ? Object.fromEntries(RATES.map(([key]) => [rateKey(key), view.rates[key]])) : {}) });
        }}>{view.servers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value={OWN}>My own</option></select></label>
        {RATES.map(([key, name]) => (own ? <label key={key}>{name}<NumberField min={0.001} max={1000} step="any" inputMode="decimal" value={String(view.rates[key])} onChange={(e) => { const n = Number(e.currentTarget.value); game.set({ [rateKey(key)]: n > 0 ? Math.min(1000, n) : 1 }); }} /></label>
          : <p key={key} class="ark-rate"><small>{name}</small><strong class="num">{times(view.rates[key])}</strong></p>))}
      </div>
      <p class="muted">Official servers change their rates for events. TrailNet reads today's from Studio Wildcard. Is yours somebody else's? Pick “My own” and type them in.</p>
    </details>
  );
}

export const Link = ({ of }: { of: Creature }): JSX.Element => <A to={`/ark/creatures/${of.id}`}>{of.name}</A>;
