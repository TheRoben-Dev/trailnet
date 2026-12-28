import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { Notice, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { count, Have, machine, source, Tile, VERB } from "./parts";
import { duration } from "./plan";
import type { Game, Group, Item, View, Way } from "./types";
import { matches, wantKey } from "./view";

const GROUPS: [Group, string][] = [["material", "Materials"], ["product", "Products"], ["technology", "Technology"], ["building", "Building"], ["food", "Food"], ["curiosity", "Curiosities"]];
const PAGE = 60;

export function RecipesPage({ game, params }: PageProps<View>): JSX.Element {
  const one = params[0] ? game.view.item(params[0]) : null;
  if (one) return <OneItem key={one.id} game={game} item={one} />;
  if (params[0]) return <section><h1>Recipes</h1><p class="empty">There's nothing here, or it's beyond your trail. <A to="/nms/recipes">See all recipes</A></p></section>;
  return <All game={game} />;
}

function All({ game }: { game: Game }): JSX.Element {
  useTitle("Recipes");
  const { view } = game;
  const [group, setGroup] = useState<Group>("material");
  const [query, setQuery] = useState("");
  const [most, setMost] = useState(PAGE);
  if (view.items.length === 0) return <><h1>Recipes</h1><Notice kind="warn">No recipes yet. They arrive with the server's first sync.</Notice></>;
  const list = query.trim() ? matches(view.items, query) : view.items.filter((i) => i.group === group);
  return (
    <section>
      <h1>Recipes</h1>
      <p class="lead">Everything you can craft, refine or cook, and everything that goes into it.</p>
      <label>Search<input type="search" value={query} placeholder="A name, or a symbol such as Fe" onInput={(e) => { setQuery(e.currentTarget.value); setMost(PAGE); }} /></label>
      <div class="chips" role="group" aria-label="Kind">{GROUPS.map(([id, name]) => <button type="button" key={id} aria-pressed={!query.trim() && id === group} onClick={() => { setGroup(id); setQuery(""); setMost(PAGE); }}>{name} <small>{view.items.filter((i) => i.group === id).length}</small></button>)}</div>
      {list.length === 0 && <p class="empty">Nothing has that name. Try a shorter word.</p>}
      <ul class="nms-items">{list.slice(0, most).map((i) => <li key={i.id}><A to={`/nms/recipes/${i.id}`}><Tile game={game} item={i} /><span><strong>{i.name}</strong><small>{i.kind}</small></span></A></li>)}</ul>
      {list.length > most && <p><button type="button" onClick={() => setMost(most + PAGE * 2)}>Show more of {count(list.length)}</button></p>}
      {view.hidden > 0 && <p class="muted">{view.hidden} more beyond your trail.</p>}
      {source(game, "recipes")}{source(game, "assistant")}
    </section>
  );
}

function OneItem({ game, item }: { game: Game; item: Item }): JSX.Element {
  useTitle(item.name);
  const { view } = game, { ways, held } = view.ways(item.id), uses = view.uses(item.id), planned = view.wanted.find((w) => w.item.id === item.id)?.count ?? 0;
  return (
    <section>
      <p class="eyebrow"><A to="/nms/recipes">Recipes</A></p>
      <div class="nms-hero"><Tile game={game} item={item} large /><div>
        <h1>{item.name}</h1>
        <p class="lead">{item.kind}{item.value > 0 && <span class="num">, worth {count(item.value)} units</span>}</p>
        <div class="row">{ways.length > 0 && <button type="button" class="primary" onClick={() => game.set({ [wantKey(item.id)]: planned + 1 })}>{planned > 0 ? `On your plan: ${planned}. Add one more` : "Add to plan"}</button>}{planned > 0 && <A to="/nms/plan" class="button">Open the plan</A>}<Have game={game} item={item} /></div>
        {item.known && <p class="good-text">You know the blueprint.</p>}
      </div></div>
      {item.text && <p class="nms-text">{item.text}</p>}
      <h2>How to get it</h2>
      {ways.length === 0 && held === 0 && <p>It can't be made. {item.text ? "The game's own description above often says where to look." : "You have to find it, earn it or buy it."}</p>}
      <Table game={game} ways={ways} />
      {held > 0 && <p class="muted">{held} more {held === 1 ? "way" : "ways"} beyond your trail.</p>}
      {uses.length > 0 && <><h2>What it goes into</h2><Table game={game} ways={uses} results /></>}
      {source(game, "recipes")}
    </section>
  );
}

function Table({ game, ways, results = false }: { game: Game; ways: Way[]; results?: boolean }): JSX.Element {
  const [most, setMost] = useState(12);
  return (
    <>
      <ul class="nms-ways">{ways.slice(0, most).map((w) => {
        const out = game.view.item(w.out);
        return (
          <li key={w.id}>
            <span class="nms-verb">{VERB[w.how]}</span>
            <span class="nms-parts">{w.from.map(([id, n]) => { const i = game.view.item(id); return i && <A key={id} to={`/nms/recipes/${id}`}><Tile game={game} item={i} /><span><span class="num">{count(n)}</span> {i.name}</span></A>; })}</span>
            <span class="nms-out">{results && out ? <A to={`/nms/recipes/${w.out}`}>{w.n > 1 && <span class="num">{w.n} </span>}{out.name}</A> : <strong class="num">Makes {w.n}</strong>}<small>{machine(w)}{w.time > 0 && `, ${duration(w.time)}`}</small></span>
          </li>
        );
      })}</ul>
      {ways.length > most && <p><button type="button" onClick={() => setMost(ways.length)}>Show all {ways.length}</button></p>}
    </>
  );
}
