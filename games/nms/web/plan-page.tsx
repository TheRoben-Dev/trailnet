import { Icon } from "@core/icons";
import { A } from "@core/router";
import type { Glance, PageProps } from "@core/types";
import { Notice, NumberField, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { count, Have, machine, recipe, source, Tile, VERB } from "./parts";
import { duration, GATHER } from "./plan";
import type { Game, Item, Need, Step, View, Wanted } from "./types";
import { matches, SAVE, wantKey, wayKey } from "./view";

const MOST = 9999;

export function PlanPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Plan");
  const { view } = game, { gather, steps, time } = view.plan, missing = gather.filter((n) => n.missing > 0).length;
  if (view.items.length === 0) return <><h1>Plan</h1><Notice kind="warn">No recipes yet. They arrive with the server's first sync.</Notice></>;
  return (
    <section>
      <h1>Plan</h1>
      <p class="lead">Say what you want to make. TrailNet works back to what you have to gather.</p>
      <Add game={game} />
      {view.wanted.length > 0 && <ul class="nms-wanted">{view.wanted.map((w) => <Want key={w.item.id} game={game} wanted={w} />)}</ul>}
      {view.wanted.length === 0 ? <p class="empty">Nothing on your plan yet. Search above, or look through <A to="/nms/recipes">all recipes</A>.</p> : (
        <>
          <h2>Gather</h2>
          <p class="muted">{missing === 0 ? "You have everything. Time to make things." : `${missing} ${missing === 1 ? "thing is" : "things are"} still missing.`}{game.facts[SAVE] === undefined && <> <A to="/nms/sync">Bring in a save</A> and TrailNet knows what you have.</>}</p>
          <ul class="nms-needs">{gather.map((n) => <Missing key={n.item.id} game={game} need={n} />)}</ul>
          {steps.length > 0 && <>
            <h2>Then make, in this order</h2>
            {time > 0 && <p class="muted">About {duration(time)} in one machine. Several machines at once are faster.</p>}
            <ol class="nms-steps">{steps.map((s) => <Make key={s.item.id} game={game} step={s} />)}</ol>
          </>}
        </>
      )}
      {source(game, "recipes")}
    </section>
  );
}

function Add({ game }: { game: Game }): JSX.Element {
  const [query, setQuery] = useState("");
  const { view } = game, found = query.trim().length < 2 ? [] : matches(view.items, query).filter((i) => view.ways(i.id).ways.length > 0).slice(0, 8);
  const add = (i: Item): void => { game.set({ [wantKey(i.id)]: Math.min(MOST, (view.wanted.find((w) => w.item.id === i.id)?.count ?? 0) + 1) }); setQuery(""); };
  return (
    <div class="nms-add">
      <label>What do you want to make?<input type="search" autocomplete="off" placeholder="Stasis Device, Warp Cell, …" value={query} onInput={(e) => setQuery(e.currentTarget.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && found[0]) add(found[0]); }} /></label>
      {found.length > 0 && <ul>{found.map((i) => <li key={i.id}><button type="button" class="quiet" onClick={() => add(i)}><Tile game={game} item={i} /><span>{i.name}<small>{i.kind}</small></span></button></li>)}</ul>}
      {query.trim().length >= 2 && found.length === 0 && <p class="muted" role="status">Nothing you can make has that name.</p>}
    </div>
  );
}

function Want({ game, wanted: { item, count: n } }: { game: Game; wanted: Wanted }): JSX.Element {
  const to = (next: number): void => game.set({ [wantKey(item.id)]: next > 0 ? Math.min(MOST, next) : null });
  return (
    <li>
      <Tile game={game} item={item} />
      <span class="grow"><A to={`/nms/recipes/${item.id}`}>{item.name}</A><small class="num">{item.value > 0 ? `Worth ${count(item.value * n)} units` : item.kind}</small></span>
      <NumberField min={0} max={MOST} aria-label={`How many ${item.name} to make`} value={String(n)} onChange={(e) => to(Math.round(Number(e.currentTarget.value)) || 0)} />
      <button type="button" class="quiet" aria-label={`Take ${item.name} off the plan`} onClick={() => to(0)}>Remove</button>
    </li>
  );
}

function Missing({ game, need: { item, amount, have, missing } }: { game: Game; need: Need }): JSX.Element {
  return (
    <li class={missing === 0 ? "done" : ""}>
      <Tile game={game} item={item} />
      <span><A to={`/nms/recipes/${item.id}`}>{item.name}</A><small class="num">{missing === 0 ? <><Icon name="check" /> All {count(amount)}</> : have > 0 ? `${count(missing)} more of ${count(amount)}` : `${count(amount)} to find`}</small></span>
      <Have game={game} item={item} />
      <Ways game={game} item={item} />
    </li>
  );
}

function Make({ game, step: { item, way, runs, amount } }: { game: Game; step: Step }): JSX.Element {
  const total = { ...way, from: way.from.map(([id, n]): [string, number] => [id, n * runs]) };
  return (
    <li>
      <Tile game={game} item={item} />
      <span><span class="nms-verb">{VERB[way.how]}</span> <strong class="num">{count(amount)} {item.name}</strong><small>{recipe(game.view, total)}</small><small class="muted">{machine(way)}{way.time > 0 && `, ${duration(way.time * runs)}`}</small></span>
      <Ways game={game} item={item} />
    </li>
  );
}

/** Choosing another way changes the whole plan at once. There's nothing to choose when it can only be found, or only be made in one way. */
function Ways({ game, item }: { game: Game; item: Item }): JSX.Element | null {
  const { ways } = game.view.ways(item.id);
  if (ways.length === 0) return null;
  return (
    <label class="nms-way"><span class="visually-hidden">How to get {item.name}</span>
      <select value={game.view.chosen(item.id)?.id ?? GATHER} onChange={(e) => game.set({ [wayKey(item.id)]: e.currentTarget.value })}>
        <option value={GATHER}>Find or buy it</option>
        {ways.map((w) => <option key={w.id} value={w.id}>{VERB[w.how]}: {recipe(game.view, w)}{w.n > 1 ? ` for ${w.n}` : ""}</option>)}
      </select></label>
  );
}

export function glance({ view, facts }: Game): Glance {
  const { wanted, plan, spots, glyphs } = view, next = plan.gather.find((n) => n.missing > 0), known = glyphs.filter((g) => g.known).length, bases = spots.filter((s) => s.base).length;
  return {
    pictures: ["/data/assets/nms/cover.jpg"], focus: "50% 40%",
    lines: [
      wanted.length === 0 ? { label: "Your plan", text: "Pick something to make", to: "/nms/plan" }
        : { label: next ? "Gather next" : "Your plan", text: next ? `${count(next.missing)} ${next.item.name}` : "Everything's ready to make", to: "/nms/plan" },
      facts[SAVE] === undefined && bases === 0 ? { label: "Logbook", text: "Bring in your save", to: "/nms/sync" }
        : { label: "Logbook", text: `${bases} ${bases === 1 ? "base" : "bases"}, ${known} of 16 glyphs`, to: "/nms/bases" },
    ],
    dates: [],
    updates: view.news.slice(0, 2).map((n) => ({ id: n.id, title: n.title, at: n.at, to: n.url, added: n.added.map((text) => ({ text })) })),
  };
}

export function Summary({ game }: { game: Game }): JSX.Element {
  const { wanted, plan, spots, glyphs } = game.view, next = plan.gather.find((n) => n.missing > 0), bases = spots.filter((s) => s.base).length, known = glyphs.filter((g) => g.known).length;
  return (
    <div class="today">
      <A to="/nms/plan" class="card"><span class="badge"><Icon name="recipe-planner" /></span><span><small>Your plan</small>
        <strong>{wanted.length === 0 ? "Plan something" : next ? `${count(next.missing)} ${next.item.name}` : "Ready to make"}</strong>
        <span>{wanted.length === 0 ? "From a Warp Cell to a whole base" : next ? `Still missing for ${wanted.map((w) => w.item.name).slice(0, 2).join(" and ")}${wanted.length > 2 ? " and more" : ""}` : "You have everything it takes"}</span></span></A>
      <A to="/nms/portals" class="card"><span class="badge"><Icon name="portals" /></span><span><small>Portals</small><strong class="num">{known === 16 ? "Any address" : `${known} of 16 glyphs`}</strong><span>{known === 16 ? "You can dial them all" : "Travellers and their graves have the rest"}</span></span></A>
      {game.facts[SAVE] === undefined ? <A to="/nms/sync" class="card"><span class="badge"><Icon name="account-import" /></span><span><small>Playing on a PC or Mac?</small><strong>Bring in your save</strong><span>Your things, bases and glyphs in one go</span></span></A>
        : <A to="/nms/bases" class="card"><span class="badge"><Icon name="bases" /></span><span><small>Your logbook</small><strong class="num">{bases} {bases === 1 ? "base" : "bases"}</strong><span>With their addresses and your notes</span></span></A>}
    </div>
  );
}
