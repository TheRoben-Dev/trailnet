import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { Notice, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useMemo, useState } from "preact/hooks";
import { brew, harmful, type Potion } from "./brew";
import { source } from "./pages";
import type { Game, Ingredient, View } from "./types";
import { BAG, bagOf } from "./view";

const MOST = 40;

export function AlchemyPage({ game, params }: PageProps<View>): JSX.Element {
  const one = params[0] ? game.view.ingredients.find((i) => i.id === params[0]) : undefined;
  if (game.view.ingredients.length === 0) return <><h1>Alchemy</h1><Notice kind="warn">No data yet. The ingredients arrive with the server's first sync.</Notice></>;
  if (params[0]) return one ? <One game={game} it={one} /> : <><h1>Alchemy</h1><p class="empty">There's no such ingredient. <A to="/skyrim/alchemy">See all of them</A></p></>;
  return <Bench game={game} />;
}

const Effects = ({ of, mark = [] }: { of: string[]; mark?: string[] }): JSX.Element => (
  <span class="sky-effects">{of.map((e) => <span key={e} class={`${harmful(e) ? "bad" : "good"}${mark.includes(e) ? " on" : ""}`}>{e}</span>)}</span>
);

function put(game: Game, it: Ingredient, on: boolean): void {
  const bag = bagOf(game.facts).filter((id) => id !== it.id);
  const now = on ? [...bag, it.id] : bag;
  game.set({ [BAG]: now.length > 0 ? now.join(",") : null });
}

function Bench({ game }: { game: Game }): JSX.Element {
  useTitle("Alchemy");
  const { ingredients } = game.view, bag = bagOf(game.facts);
  const [query, setQuery] = useState("");
  const [wanted, want] = useState("");
  const have = useMemo(() => ingredients.filter((i) => bag.includes(i.id)), [ingredients, game.facts[BAG]]);
  const potions = useMemo(() => brew(have, wanted || undefined), [have, wanted]);
  const effects = useMemo(() => [...new Set(ingredients.flatMap((i) => i.effects))].sort(), [ingredients]);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const list = ingredients.filter((i) => words.every((w) => `${i.name} ${i.effects.join(" ")}`.toLowerCase().includes(w)));
  return (
    <section>
      <h1>Alchemy</h1>
      <p class="lead">Tick what's in your bag, and see every potion you can brew from it.</p>
      <div class="sky-bench">
        <div>
          <h2>Your ingredients <small class="muted num">{have.length}</small></h2>
          <label>Search by name or effect<input type="search" value={query} onInput={(e) => setQuery(e.currentTarget.value)} /></label>
          {list.length === 0 && <p class="empty">Nothing fits that. Try a shorter word.</p>}
          <ul class="sky-bag">{list.map((i) => (
            <li key={i.id}><input type="checkbox" aria-label={`I have ${i.name}`} checked={bag.includes(i.id)} onChange={(e) => put(game, i, e.currentTarget.checked)} /><A to={`/skyrim/alchemy/${i.id}`}>{i.name}</A></li>
          ))}</ul>
          {have.length > 0 && <button type="button" class="quiet" onClick={() => game.set({ [BAG]: null })}>Empty the bag</button>}
        </div>
        <div>
          <h2>What you can brew <small class="muted num">{potions.length}</small></h2>
          <label>Only with this effect<select value={wanted} onChange={(e) => want(e.currentTarget.value)}><option value="">Any effect</option>{effects.map((e) => <option key={e}>{e}</option>)}</select></label>
          {potions.length === 0 ? <p class="empty">{have.length < 2 ? "A potion takes at least two ingredients. Tick a few to begin." : wanted ? "Nothing in your bag makes that." : "None of these share an effect. Add another one."}</p>
            : <ul class="sky-potions">{potions.slice(0, MOST).map((p) => <Row key={p.of.map((i) => i.id).join()} potion={p} />)}</ul>}
          {potions.length > MOST && <p class="muted">Those with the most effects come first. There are {potions.length - MOST} more, so pick an effect to narrow them down.</p>}
        </div>
      </div>
      {source(game, "alchemy")}
    </section>
  );
}

const Row = ({ potion: p }: { potion: Potion }): JSX.Element => (
  <li><small class="muted">{p.poison ? "Poison" : "Potion"}</small><strong>{p.of.map((i) => i.name).join(" + ")}</strong><Effects of={p.effects} /></li>
);

function One({ game, it }: { game: Game; it: Ingredient }): JSX.Element {
  useTitle(it.name);
  return (
    <section>
      <p class="eyebrow"><A to="/skyrim/alchemy">Alchemy</A></p>
      <h1>{it.name}</h1>
      <p class="lead">Worth {it.value} septims{it.from && `, and part of ${it.from}`}.</p>
      <label class="check"><input type="checkbox" checked={bagOf(game.facts).includes(it.id)} onChange={(e) => put(game, it, e.currentTarget.checked)} /><span>In my bag</span></label>
      <div class="sky-shared">{it.effects.map((e, n) => (
        <div class="panel" key={e}>
          <small class="muted">{["First", "Second", "Third", "Fourth"][n]} effect</small><h2>{e}</h2>
          <p class="sky-with">{game.view.ingredients.filter((o) => o !== it && o.effects.includes(e)).map((o) => <A key={o.id} to={`/skyrim/alchemy/${o.id}`}>{o.name}</A>)}</p>
        </div>
      ))}</div>
      {source(game, "alchemy")}
    </section>
  );
}
