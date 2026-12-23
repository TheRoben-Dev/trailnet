import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { NumberField, Redacted, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { daysUntil } from "./calc";
import { Empty, Named, Pixels, source, title } from "./parts";
import type { Game, Person, View } from "./types";
import { heartsKey } from "./view";

const SORT = "show/people";
const SORTS: [string, string, (view: View) => (a: Person, b: Person) => number][] = [
  ["birthday", "Next birthday", ({ now }) => (a, b) => daysUntil(now, a.season, a.day) - daysUntil(now, b.season, b.day)],
  ["hearts", "Most to go", () => (a, b) => (b.full - b.have) - (a.full - a.have) || a.name.localeCompare(b.name)],
  ["name", "Name", () => (a, b) => a.name.localeCompare(b.name)],
];

export function VillagersPage({ game, params }: PageProps<View>): JSX.Element {
  const one = params[0] ? game.view.person(params[0]) : null;
  if (!game.view.ready) return <Empty name="Villagers" />;
  if (one) return <OnePage key={one.id} game={game} person={one} />;
  return params[0] ? <section><h1>Villagers</h1><p class="empty">Nobody you've met has that address. <A to="/stardew/villagers">See everybody</A>.</p></section> : <All game={game} />;
}

const Hearts = ({ person: p }: { person: Person }): JSX.Element => <span class="sdv-hearts" role="img" aria-label={`${p.have} of ${p.full} hearts`}>{Array.from({ length: Math.max(p.full, p.have) }, (_, n) => <i key={n} class={n < p.have ? "on" : ""} />)}</span>;

function All({ game }: { game: Game }): JSX.Element {
  useTitle("Villagers");
  const { view } = game, sort = SORTS.find(([id]) => id === game.facts[SORT]) ?? SORTS[0]!, full = view.people.filter((p) => p.have >= p.full).length;
  return (
    <section>
      <h1>Villagers</h1>
      <p class="lead">Birthdays, hearts and the gifts they love. {full > 0 && `${full === 1 ? "One is" : `${full} are`} already as fond of you as can be.`}</p>
      <div class="chips" role="group" aria-label="Sort by">{SORTS.map(([id, name]) => <button key={id} type="button" aria-pressed={id === sort[0]} onClick={() => game.set({ [SORT]: id })}>{name}</button>)}</div>
      <ul class="sdv-people">{[...view.people].sort(sort[2](view)).map((p) => <li key={p.id}><A to={`/stardew/villagers/${p.id}`}><Pixels game={game} image={p.image} name={p.name} /><span><strong>{p.name}</strong><Hearts person={p} /><span class="muted">{title(p.season)} {p.day}{daysUntil(view.now, p.season, p.day) === 0 ? ", today!" : ""}</span></span></A></li>)}</ul>
      {view.strangers > 0 && <p class="muted">{view.strangers} more beyond your trail.</p>}
      <p class="muted">Everybody loves {view.everyone.join(", ").replace(/, ([^,]*)$/, " and $1")}, with few exceptions.</p>
      {source(game)}
    </section>
  );
}

function OnePage({ game, person: p }: { game: Game; person: Person }): JSX.Element {
  useTitle(p.name);
  const days = daysUntil(game.view.now, p.season, p.day), guides = game.guidesFor("person", p.id);
  return (
    <section>
      <p class="eyebrow"><A to="/stardew/villagers">Villagers</A></p>
      <div class="sdv-hero"><Pixels game={game} image={p.image} name={p.name} large /><div>
        <h1>{p.name}</h1>
        <p class="lead">Birthday on {p.season} {p.day}, {days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`}. Lives here: {p.home}.</p>
        <div class="sdv-ticks"><label>Hearts<NumberField min={0} max={14} value={String(p.have)} onChange={(e) => game.set({ [heartsKey(p.id)]: Math.min(14, Math.max(0, Math.round(Number(e.currentTarget.value)) || 0)) })} /></label><Hearts person={p} /></div></div></div>
      <div class="sdv-cols">
        <div class="panel"><h2>Loves</h2>
          <ul class="sdv-names">{p.loves.map((n) => <li key={n}><Named game={game} name={n} /></li>)}</ul>
          <p class="muted">Two gifts a week, and one more on a birthday, when it counts eight times.</p></div>
        <div class="panel"><h2>Likes</h2><p>{p.likes.join(", ")}.</p><h3>Better not</h3><p>{p.hates.join(", ")}.</p></div>
      </div>
      {p.events.length > 0 && <><h2>Moments</h2>
        <ol class="sdv-moments">{p.events.map((e) => <li key={e.key} class="panel"><h3>{e.hearts > 0 ? `At ${e.hearts} ${e.hearts === 1 ? "heart" : "hearts"}` : "Early on"}</h3>
          {e.what ? <><p>{e.what}</p><details><summary>How to see it</summary><p>{e.how}</p></details></> : <Redacted game={game} node={{ t: "hidden", key: e.key, hint: e.hearts > p.have ? "You haven't got that far with each other yet." : "This one names a place beyond your trail." }} />}</li>)}</ol></>}
      {guides.length > 0 && <><h2>Read more</h2><ul class="list">{guides.map((g) => <li key={g.to}><A to={g.to}><strong>{g.title}</strong><small>{g.summary}</small></A></li>)}</ul></>}
      {source(game)}
    </section>
  );
}
