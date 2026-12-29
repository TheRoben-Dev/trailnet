import { Icon } from "@core/icons";
import { A } from "@core/router";
import type { Glance } from "@core/types";
import type { JSX } from "preact";
import { Pixels, title } from "./parts";
import { headline } from "./today-page";
import { todos } from "./todos";
import type { Game } from "./types";
import { nextBundle, NOW } from "./view";

export function Summary({ game }: { game: Game }): JSX.Element {
  const { view } = game, { now } = view, first = todos(view)[0], bundle = nextBundle(view.rooms), missing = bundle?.slots.find((s) => !s.got);
  return (
    <div class="today">
      <A to={first?.to ?? "/stardew/today"} class="card"><span class="badge">{first ? <Pixels game={game} image={first.image} name={first.title} /> : <Icon name="calendar" />}</span><span><small>{title(now.season)} {now.day}, year {now.year}</small><strong>{first?.title ?? "What's on today?"}</strong><span>{first?.text ?? "Birthdays, festivals and fish"}</span></span></A>
      <A to="/stardew/bundles" class="card"><span class="badge">{missing?.thing ? <Pixels game={game} image={missing.thing.image} name={missing.name} /> : <Icon name="bundles" />}</span><span><small>{bundle ? "Closest bundle" : "Bundles"}</small><strong>{bundle?.name ?? "The community center"}</strong><span>{bundle && missing ? `${bundle.need - bundle.have} to go, such as ${missing.name.toLowerCase()}` : view.ready ? "Every bundle is finished" : "Room by room"}</span></span></A>
      {view.farm ? <A to="/stardew/perfection" class="card"><span class="badge"><Icon name="checklist" /></span><span><small>Perfection</small><strong class="num">{Math.floor(view.percent)}%</strong><span>{view.farm.name} Farm, in the long run</span></span></A>
        : <A to="/stardew/sync" class="card"><span class="badge"><Icon name="account-import" /></span><span><small>Sync</small><strong>Load your save</strong><span>And every page here fills in</span></span></A>}
    </div>
  );
}

export function glance({ view, asset, facts }: Game): Glance {
  const list = todos(view), first = list[0], bundle = nextBundle(view.rooms), missing = bundle?.slots.find((s) => !s.got);
  return {
    pictures: [asset("cover.jpg")!], focus: "0% 80%",
    lines: [
      { label: `${title(view.now.season)} ${view.now.day}, year ${view.now.year}`, text: first?.title ?? (headline(view) || "Set the day and see what's on"), to: "/stardew/today" },
      bundle && missing ? { label: `${bundle.name} bundle`, text: `${bundle.need - bundle.have} to go, such as ${missing.name.toLowerCase()}`, to: "/stardew/bundles" } : { label: "Your farm", text: view.farm ? `${Math.floor(view.percent)}% of perfection` : "Load your save to fill everything in", to: view.farm ? "/stardew/perfection" : "/stardew/sync" },
    ],
    // The valley has a calendar of its own, and none of its dates are ours.
    dates: [],
    // Only for whoever has said which day it is. Everybody else is on the first of spring.
    today: facts[NOW.day] === undefined ? [] : list.slice(0, 2).map((t) => ({ id: t.key, name: t.title, note: `${title(view.now.season)} ${view.now.day}`, to: t.to })),
    updates: view.news.slice(0, 3).map((n) => ({ id: n.id, title: n.title, at: n.at, to: n.url, added: n.added.map((text) => ({ text })) })),
  };
}
