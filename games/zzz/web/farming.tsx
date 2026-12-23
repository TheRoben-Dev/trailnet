import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { Import } from "./check";
import { plan, type Need, type Stop } from "./farm";
import { Credit, Picture, SetLink, type Game } from "./parts";
import { type Slot, type View } from "./types";
import "../../shared/web/teams.css";

const slotList = (slots: Slot[]): string => `${slots.length === 1 ? "disc" : "discs"} ${new Intl.ListFormat("en").format(slots)}`;

export function FarmPage({ game }: PageProps<View>): JSX.Element {
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  useTitle("Farm next");
  const { view } = game;
  const people = [...view.characters.values()].filter((c) => c.shown);
  const { stops, upgrades, unscored, elsewhere } = plan(view, skip);
  const name = (id: string): string => view.characters.get(id)?.name ?? id;
  if (people.length === 0) return <section><h1>Farm next</h1><p class="lead">Bring in your agents, and this page shows which Routine Cleanup does the most for them.</p><Import game={game} /></section>;
  const most = stops[0]?.gain ?? 1;
  return (
    <section>
      <h1>Farm next</h1>
      <p class="lead">Start at the top. Each Routine Cleanup shows how many build check points its drive discs can still add for your agents.</p>
      <div class="chips" role="group" aria-label="Agents to count">{people.map((c) => (
        <button type="button" key={c.id} aria-pressed={!skip.has(c.id)} onClick={() => setSkip(new Set(skip.has(c.id) ? [...skip].filter((x) => x !== c.id) : [...skip, c.id]))}><Picture kind="character" id={c.id} name={c.name} size={30} class="round" />{c.name}</button>
      ))}</div>
      {upgrades.length > 0 && (
        <div class="panel"><h2>Before you farm</h2><p>These discs already have a good main stat. They only need levels.</p>
          <ul class="plain">{upgrades.map((u) => <li key={u.character}><A to={`/zzz/check/${u.character}`}>{name(u.character)}</A>: {slotList(u.slots)} <span class="gain num">+{u.gain.toFixed(1)}</span></li>)}</ul></div>
      )}
      <ol class="stops">{stops.slice(0, 8).map((s) => <StopRow key={s.stage.id} stop={s} game={game} share={s.gain / most} />)}</ol>
      {stops.length === 0 && <p class="empty">Nothing stands out for these agents. Enjoy the break.</p>}
      {elsewhere.length > 0 && <p class="muted">No stage in the data drops {elsewhere.map((s) => view.sets.get(s)?.name).join(" or ")} yet, so {elsewhere.length === 1 ? "it isn't" : "they aren't"} listed.</p>}
      {unscored.length > 0 && <p class="muted">Not counted, because there's no set recommendation: {unscored.map(name).join(", ")}.</p>}
      <p class="muted">Points are the most a stage could add, not a promise. Drop chances aren't included, because there's no official number for them.</p>
      <Credit game={game} name="builds" />
      <Credit game={game} name="upgrades" />
    </section>
  );
}

function StopRow({ stop, game, share }: { stop: Stop; game: Game; share: number }): JSX.Element {
  const cost = game.view.upgrades?.power.cleanup;
  return (
    <li class="stop card">
      <div class="stop-head"><h2>{stop.stage.name}</h2><span class="gain num">up to +{stop.gain.toFixed(1)}</span></div>
      <div class="bar" aria-hidden="true"><i style={{ width: `${share * 100}%` }} /></div>
      <p class="team-weak">{cost !== undefined && <>{cost} Battery Charge a run. </>}{stop.stage.weak.length > 0 && <>Weak to {stop.stage.weak.map((e) => <span key={e} class={`e-${e.toLowerCase()}`}>{e}</span>)}</>}</p>
      <div class="stop-sets">{stop.stage.sets.map((s) => <SetLink key={s} id={s} game={game} />)}</div>
      <ul class="plain">{stop.needs.map((n) => <Reason key={`${n.character}${n.set}`} need={n} game={game} />)}</ul>
    </li>
  );
}

function Reason({ need, game }: { need: Need; game: Game }): JSX.Element {
  const c = game.view.characters.get(need.character)!;
  const set = game.view.sets.get(need.set);
  return (
    <li class="reason"><Picture kind="character" id={c.id} name={c.name} size={40} class="round" />
      <span><A to={`/zzz/check/${c.id}`}>{c.name}</A> {need.wearing ? "already wears" : "is recommended"} {set?.name}
        {need.slots.length > 0 && <>. Weak slots: {slotList(need.slots)}</>}. <span class="gain num">+{need.gain.toFixed(1)}</span></span></li>
  );
}
