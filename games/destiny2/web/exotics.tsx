import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { Goals, Picture, source } from "./parts";
import type { Exotic, Game, View } from "./types";
import { doneKey, ownKey } from "./view";

type Which = "all" | "missing" | "catalyst";
const WHICH: [Which, string][] = [["all", "All"], ["missing", "Missing"], ["catalyst", "Catalyst to finish"]];
const wanted = (e: Exotic, which: Which): boolean => which === "all" || (which === "missing" ? !e.done : e.done && e.catalyst !== null && !e.catalyst.done);

export function Exotics({ game, params }: PageProps<View>): JSX.Element {
  const one = params[0] ? game.view.exotics.find((e) => e.id === params[0]) : undefined;
  if (one) return <One game={game} item={one} />;
  return params[0] ? <section><h1>No such Exotic</h1><p class="lead">The game has nothing by that number. <A to="/destiny2/exotics">See all Exotics</A></p></section> : <All game={game} />;
}

function All({ game }: { game: Game }): JSX.Element {
  useTitle("Exotics");
  const { exotics, exoticGroups } = game.view, [group, setGroup] = useState(exoticGroups[0]?.id ?? ""), [which, setWhich] = useState<Which>("all"), [text, type] = useState("");
  const query = text.trim().toLowerCase(), found = exotics.filter((e) => wanted(e, which) && (query ? e.name.toLowerCase().includes(query) : e.group === group));
  const cats = exotics.filter((e) => e.catalyst);
  return (
    <section>
      <h1>Exotics</h1>
      <p class="lead">You have <span class="num">{exotics.filter((e) => e.done).length} of {exotics.length}</span>, and <span class="num">{cats.filter((e) => e.catalyst!.done).length} of {cats.length}</span> catalysts are finished.</p>
      {exotics.length === 0 ? <p class="empty">The Exotics aren't here yet. They come with the server's next sync.</p> : (
        <>
          <div class="chips" role="group" aria-label="Where it goes">{exoticGroups.map((g) => <button type="button" key={g.id} aria-pressed={!query && g.id === group} onClick={() => { setGroup(g.id); type(""); }}>{g.name} <small>{exotics.filter((e) => e.group === g.id && e.done).length}/{exotics.filter((e) => e.group === g.id).length}</small></button>)}</div>
          <div class="row d2-filter"><label class="grow">Find by name<input type="search" value={text} onInput={(e) => type(e.currentTarget.value)} /></label>
            <div class="chips" role="group" aria-label="Which ones">{WHICH.map(([id, name]) => <button type="button" key={id} aria-pressed={id === which} onClick={() => setWhich(id)}>{name}</button>)}</div></div>
          {found.length === 0 ? <p class="empty">{query ? "No Exotic has that name here." : which === "missing" ? "You have all of these." : "Nothing to finish here."}</p> : (
            <ul class="d2-exotics">{found.map((e) => (
              <li key={e.id} class={e.done ? "done" : ""} data-element={e.element?.toLowerCase()}>
                <A to={`/destiny2/exotics/${e.id}`}><Picture game={game} icon={e.icon} name={e.name} morph="from" /><span><strong>{e.name}</strong><small>{e.kind}</small>{e.catalyst && (e.done || e.catalyst.done) && <small>{e.catalyst.done ? "Catalyst finished" : e.catalyst.share > 0 ? `Catalyst ${e.catalyst.share}%` : "Catalyst left"}</small>}</span></A>
                <input type="checkbox" aria-label={`You have ${e.name}`} checked={e.done} disabled={e.synced} onChange={(c) => game.set({ [ownKey(e.id)]: c.currentTarget.checked || null })} />
              </li>
            ))}</ul>
          )}
          {source(game, "arsenal")}
        </>
      )}
    </section>
  );
}

function One({ game, item: e }: { game: Game; item: Exotic }): JSX.Element {
  useTitle(e.name);
  const c = e.catalyst, stories = game.guidesFor("exotic", e.id);
  return (
    <section>
      <p class="eyebrow"><A to="/destiny2/exotics">Exotics</A></p>
      <div class="d2-hero" data-element={e.element?.toLowerCase()}>
        <Picture game={game} icon={e.icon} name={e.name} kind="d2-pic large" morph="to" />
        <div><h1>{e.name}</h1><p class="lead">{e.element && e.element !== "Kinetic" ? `${e.element} ` : ""}{e.kind}</p>
          <label class="check"><input type="checkbox" checked={e.done} disabled={e.synced} onChange={(t) => game.set({ [ownKey(e.id)]: t.currentTarget.checked || null })} /><span>{e.synced ? "You have it, says Bungie" : "You have it"}</span></label></div>
      </div>
      <h2>Where it comes from</h2>
      <p>{e.from ?? "The game doesn't say where it comes from."}</p>
      {c && (
        <>
          <h2>Catalyst</h2>
          <p class="d2-how">{c.how || "The game doesn't say where the catalyst comes from."}</p>
          {c.about && <p class="d2-how">{c.about}</p>}
          <p><Goals goals={c.goals} /></p>
          <label class="check"><input type="checkbox" checked={c.done} disabled={c.synced} onChange={(t) => game.set({ [doneKey(c.id)]: t.currentTarget.checked || null })} /><span>Finished{!c.done && c.share > 0 && <small>{c.share}% done</small>}</span></label>
        </>
      )}
      {stories.length > 0 && <><h2>Its story</h2><ul class="list">{stories.map((s) => <li key={s.to}><A to={s.to}><strong>{s.title}</strong><span>{s.summary}</span></A></li>)}</ul></>}
      {source(game, "arsenal")}
    </section>
  );
}
