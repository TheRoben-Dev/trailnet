import { Icon } from "@core/icons";
import { A } from "@core/router";
import type { Glance, PageProps } from "@core/types";
import { Notice, Provenance, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { goalKey, reached } from "../../shared/web/checklist";
import { Checklist } from "../../shared/web/checklist-view";
import { MapPage } from "../../shared/web/map-page";
import type { Game, View } from "./types";

export const source = (game: Game, name: string): JSX.Element => <Provenance source={game.index.sources.find((s) => s.name === name)} />;

export function Map({ game, params }: PageProps<View>): JSX.Element {
  if (game.view.map.layers.length === 0) return <><h1>Map</h1><Notice kind="warn">No data yet. The map arrives with the server's first sync.</Notice></>;
  return <MapPage game={game} map={game.view.map} params={params} lead="The island as it is right now. Tick off the places you've been to.">{source(game, "map")}</MapPage>;
}

/** The map and the shop follow the game. What people wrote doesn't, so it says when its season is over. */
export function SeasonOver({ game }: { game: Game }): JSX.Element | null {
  const { season, over } = game.view;
  return over ? <Notice kind="warn">This was written for {season.name}, which has ended. A TrailNet update brings the next season.</Notice> : null;
}

export function Goals({ game }: PageProps<View>): JSX.Element {
  useTitle("Checklist");
  const { view } = game;
  return (
    <section>
      <h1>Checklist</h1>
      <p class="lead">Quests from {view.season.name} that stay open for more than a week.</p>
      <SeasonOver game={game} />
      <Checklist groups={view.goals} set={(id, value) => game.set({ [goalKey(id)]: value })} note="Fortnite doesn't share your quests, so you tick these yourself." />
      <p class="muted">Weekly quests aren't here, because they change every Thursday. You'll find them in the game.</p>
      <p class="provenance">Quests: <a href={view.source.url} rel="noreferrer" target="_blank">{view.source.label}</a> · compared with a second list on {view.checked}. Later updates can add more.</p>
    </section>
  );
}

export function Summary({ game }: { game: Game }): JSX.Element {
  const { view } = game, goals = view.goals.flatMap((g) => g.goals), done = goals.filter((g) => reached(g) === g.goal).length;
  const here = view.shop.wishes.filter((w) => w.offer), days = Math.ceil((Date.parse(`${view.season.ends}T23:59:59Z`) - Date.now()) / 86_400_000);
  return (
    <div class="today">
      <A to="/fortnite/drop" class="card"><span class="badge"><Icon name="drop-picker" /></span><span><small>Next match</small><strong>Where are we dropping?</strong><span>{view.landings[0] ? `Last time: ${view.landings[0].name}` : "Let TrailNet pick a place"}</span></span></A>
      <A to="/fortnite/shop" class="card"><span class="badge"><Icon name="item-shop" /></span><span><small>Item shop</small><strong>{here.length > 0 ? `${here[0]!.name} is here` : `${view.shop.items.length} offers today`}</strong><span>{here.length > 1 ? `And ${here.length - 1} more from your wishlist` : here.length === 1 ? "From your wishlist" : "Mark what you'd like to see again"}</span></span></A>
      {!view.over && <A to="/fortnite/checklist" class="card"><span class="badge"><Icon name="checklist" /></span><span><small>{view.season.name}</small><strong>{days} {days === 1 ? "day" : "days"} left</strong><span>{done} of {goals.length} goals reached</span></span></A>}
    </div>
  );
}

export function glance({ view }: Game): Glance {
  const goals = view.goals.flatMap((g) => g.goals), here = view.shop.wishes.flatMap((w) => w.offer ?? []), island = view.map.ground.picture;
  return {
    pictures: island ? [island] : [],
    lines: [
      here[0] ? { label: "From your wishlist", text: `${here[0].name} is in the shop`, to: "/fortnite/shop" } : { label: "Item shop", text: `${view.shop.items.length} offers today`, to: "/fortnite/shop" },
      { label: view.season.name, text: view.over ? "This season has ended" : `${goals.filter((g) => reached(g) === g.goal).length} of ${goals.length} goals reached`, to: "/fortnite/checklist" },
    ],
    dates: [
      ...(view.over ? [] : [{ name: view.season.name, verb: "ends", at: `${view.season.ends}T23:59:59Z`, to: "/fortnite/checklist" }]),
    ],
    today: here.map((o) => ({ id: `wish/${o.name}`, name: `${o.name} is in the shop`, note: "From your wishlist", to: "/fortnite/shop", ...(o.until ? { until: o.until } : {}) })),
    updates: view.news.date && view.news.items.length > 0 ? [{
      id: view.news.date, title: "New on the island", at: view.news.date, to: "https://www.fortnite.com/news",
      added: view.news.items.slice(0, 4).map((n) => ({ label: n.title, text: n.text })),
    }] : [],
  };
}
