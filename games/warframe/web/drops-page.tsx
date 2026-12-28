import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { Notice, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useMemo, useState } from "preact/hooks";
import { chanceText, REFINED, refined, type Refinement } from "./drops";
import { source } from "./parts";
import type { Game, Line, View } from "./types";

const FEW = 40;
const TIERS = ["Lith", "Meso", "Neo", "Axi"];
const STEPS = Object.keys(REFINED) as Refinement[];

export function DropsPage({ game, params }: PageProps<View>): JSX.Element {
  const [kind, key] = params, { drops } = game.view;
  if (!drops.known) return <><h1>Drops</h1><Notice kind="warn">No data yet. The drop tables arrive with the server's first sync.</Notice></>;
  if (kind === "thing" && key) return <Thing game={game} at={key} />;
  if (kind === "place" && key) return <Place game={game} at={key} />;
  return <Find game={game} />;
}

const Gone = (): JSX.Element => <section><h1>Drops</h1><p class="empty">There's nothing by that name, or it's beyond your trail. <A to="/warframe/drops">Search again</A></p></section>;
const Back = (): JSX.Element => <p class="eyebrow"><A to="/warframe/drops">Drops</A></p>;

function Find({ game }: { game: Game }): JSX.Element {
  useTitle("Drops");
  // The search stays in the address, so coming back from a result shows the list again.
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get("q") ?? "");
  const { drops } = game.view, found = useMemo(() => drops.search(query), [drops, query]);
  const type = (q: string): void => { setQuery(q); history.replaceState(null, "", q ? `?q=${encodeURIComponent(q)}` : location.pathname); };
  return (
    <section>
      <h1>Drops</h1>
      <p class="lead">Look up a part, a mod or a resource to see where it drops. Or a place, to see what it has.</p>
      <div class="row"><label class="grow">Search<input type="search" value={query} placeholder="Forma, Serration, Lith relic" onInput={(e) => type(e.currentTarget.value)} /></label></div>
      {query.trim() ? (
        <>
          {found.things.length + found.places.length === 0 && <p class="empty">Nothing here has that name. Try a shorter word. Some things don't drop at all, and what's beyond your trail isn't shown.</p>}
          <Results title="Things" list={found.things} />
          <Results title="Places and relics" list={found.places} />
        </>
      ) : <Worth game={game} />}
      {source(game, "drops")}
      <p class="provenance">These are the tables Digital Extremes publishes{drops.modified !== null && `, last changed on ${new Date(drops.modified).toLocaleDateString(undefined, { dateStyle: "medium" })}`}.</p>
    </section>
  );
}

function Results({ title, list }: { title: string; list: { name: string; to: string; about: string }[] }): JSX.Element | null {
  const [all, showAll] = useState(false);
  if (list.length === 0) return null;
  return (
    <>
      <h2>{title}</h2>
      <ul class="wf-drops">{(all ? list : list.slice(0, FEW)).map((r) => <li key={r.to}><A to={r.to}>{r.name}</A><small>{r.about}</small></li>)}</ul>
      {!all && list.length > FEW && <button type="button" onClick={() => showAll(true)}>Show all {list.length}</button>}
    </>
  );
}

/** What to open next, for whoever hasn't searched for anything. */
function Worth({ game }: { game: Game }): JSX.Element | null {
  const [tier, setTier] = useState("Lith");
  const relics = useMemo(() => game.view.drops.worth(), [game.view.drops]);
  if (relics.length === 0) return <p class="muted">Relics with something you're missing would be here. There are none right now.</p>;
  const list = relics.filter((r) => r.tier === tier);
  return (
    <>
      <h2>Relics worth opening</h2>
      <p class="muted">They drop right now and hold parts of something you haven't mastered.</p>
      <div class="chips" role="group" aria-label="Relic">{TIERS.map((t) => <button type="button" key={t} aria-pressed={t === tier} onClick={() => setTier(t)}>{t} <small>{relics.filter((r) => r.tier === t).length}</small></button>)}</div>
      {list.length === 0 && <p class="empty">None of these has anything you need.</p>}
      <ul class="list">{list.map((r) => <li key={r.to}><A to={r.to}><strong>{r.name}</strong><small>{r.wanted.join(", ")}</small></A></li>)}</ul>
    </>
  );
}

function Lines({ lines }: { lines: Line[] }): JSX.Element {
  const [all, showAll] = useState(false);
  return (
    <>
      <ul class="wf-drops">{(all ? lines : lines.slice(0, FEW)).map((l, i) => (
        <li key={i} class={l.relic === "vaulted" ? "vaulted" : ""} style={{ "--share": String(Math.min(1, l.chance / 100)) }}>
          <A to={l.to}>{l.name}</A><small>{[l.detail, l.relic === "vaulted" ? "vaulted" : ""].filter(Boolean).join(" · ")}</small><span class="num">{chanceText(l.chance)}</span>
        </li>
      ))}</ul>
      {!all && lines.length > FEW && <button type="button" onClick={() => showAll(true)}>Show all {lines.length}</button>}
    </>
  );
}

const refine = (lines: Line[], to: Refinement): Line[] => lines.map((l) => ({ ...l, chance: refined(l.chance, to) }));
function Steps({ value, set }: { value: Refinement; set(to: Refinement): void }): JSX.Element {
  return <div class="chips" role="group" aria-label="Refinement">{STEPS.map((s) => <button type="button" key={s} aria-pressed={s === value} onClick={() => set(s)}>{s}</button>)}</div>;
}

function Thing({ game, at }: { game: Game; at: string }): JSX.Element {
  const found = useMemo(() => game.view.drops.thing(at), [game.view.drops, at]);
  const [step, setStep] = useState<Refinement>("Intact");
  useTitle(found?.name ?? "Drops");
  if (!found) return <Gone />;
  const relics = found.lines.filter((l) => l.relic), others = found.lines.filter((l) => !l.relic);
  return (
    <section>
      <Back />
      <h1>{found.name}</h1>
      {found.item && <p>Part of <A to={`/warframe/mastery/${found.item.id}`}>{found.item.name}</A>{found.item.done && ", which you've mastered"}.</p>}
      {found.relic && <p><A to={found.relic.to}>See what's inside this relic</A></p>}
      {found.vaulted && <Notice>Every relic that holds it is in the vault right now. Relics you already have still work, and other players trade the part.</Notice>}
      {relics.length > 0 && <><h2>In relics</h2><Steps value={step} set={setStep} /><Lines lines={refine(relics, step)} /></>}
      {others.length > 0 && <><h2>{relics.length > 0 ? "Elsewhere" : "Where it drops"}</h2><Lines lines={others} /></>}
      {found.hidden > 0 && <p class="muted">{found.hidden} more {found.hidden === 1 ? "place" : "places"} beyond your trail.</p>}
      {source(game, "drops")}
    </section>
  );
}

function Place({ game, at }: { game: Game; at: string }): JSX.Element {
  const found = useMemo(() => game.view.drops.place(at), [game.view.drops, at]);
  const [step, setStep] = useState<Refinement>("Intact");
  useTitle(found?.name ?? "Drops");
  if (!found) return <Gone />;
  const drops = found.relic ? game.view.drops.thing(at) : null;
  return (
    <section>
      <Back />
      <h1>{found.name}</h1>
      {found.relic && <><p class="lead">{drops ? "It drops right now." : "It's in the vault, so it doesn't drop right now. One you already have still works."}</p><Steps value={step} set={setStep} /></>}
      {found.parts.map((p) => <div key={p.name}>{p.name && <h2>{p.name}</h2>}<Lines lines={found.relic ? refine(p.lines, step) : p.lines} /></div>)}
      {drops && drops.lines.length > 0 && <><h2>Where to get the relic</h2><Lines lines={drops.lines} /></>}
      {source(game, "drops")}
    </section>
  );
}
