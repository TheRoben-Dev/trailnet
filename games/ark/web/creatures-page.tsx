import { Icon } from "@core/icons";
import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { Notice, NumberField, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { growing, meals, sleep, span, type Fed } from "./calc";
import { amount, count, ServerRates, source, Specimen, STATS } from "./parts";
import type { Creature, Game, View } from "./types";
import { babyKey, fresh, matches, newBaby } from "./view";

const LEVEL = "level", FIRST = 60;
const SKIN = /^(Aberrant|Tek|X-|R-)/;
const HOW = { knock: "Knock it out, then feed it", hand: "Feed it by hand", "": "Has a way of its own" } as const;
const FILTERS: [string, string, (c: Creature) => boolean][] = [
  ["all", "All", () => true], ["knock", "Knock out", (c) => c.how === "knock"], ["hand", "Feed by hand", (c) => c.how === "hand"],
  ["flies", "Flies", (c) => c.flies], ["raise", "Breeds", (c) => c.raise !== undefined], ["own", "Yours", () => true],
];

export function CreaturesPage({ game, params }: PageProps<View>): JSX.Element {
  const one = params[0] ? game.view.creature(params[0]) : null;
  if (game.view.creatures.length === 0) return <><h1>Creatures</h1><Notice kind="warn">No creatures yet. They arrive with the server's first sync.</Notice></>;
  if (one) return <OnePage key={one.id} game={game} of={one} />;
  return params[0] ? <><h1>Creatures</h1><p class="empty">No creature has that address. <A to="/ark/creatures">See them all</A>.</p></> : <All game={game} />;
}

function All({ game }: { game: Game }): JSX.Element {
  useTitle("Creatures");
  const [query, setQuery] = useState(""), [filter, setFilter] = useState("all"), [all, showAll] = useState(false);
  const { view } = game, yours = new Set(view.own.map((o) => o.of.id));
  // Skins of the same animal come after everybody else.
  const fits = FILTERS.find(([id]) => id === filter)![2], found = matches(view.creatures, query).filter((c) => fits(c) && (filter !== "own" || yours.has(c.id)));
  if (!query.trim()) found.sort((a, b) => Number(SKIN.test(a.name)) - Number(SKIN.test(b.name)));
  const shown = all ? found : found.slice(0, FIRST);
  return (
    <section>
      <h1>Creatures</h1>
      <p class="lead">What each one eats, how long it takes to tame, and how long its young take to grow up.</p>
      <label class="find-guide">Find a creature<input type="search" placeholder="A name or a map" value={query} onInput={(e) => setQuery(e.currentTarget.value)} /></label>
      <div class="chips" role="group" aria-label="Which creatures">{FILTERS.filter(([id]) => id !== "own" || yours.size > 0).map(([id, name]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{name}</button>)}</div>
      <p class="muted" role="status">{found.length} {found.length === 1 ? "creature" : "creatures"}</p>
      <ul class="ark-all">{shown.map((c) => <li key={c.id}><A to={`/ark/creatures/${c.id}`}><Specimen game={game} of={c} /><span><strong style={{ "--letters": String(Math.max(...c.name.split(/[\s-]/).map((word) => word.length))) }}>{c.name}</strong><small>{[c.from, yours.has(c.id) && "Yours"].filter(Boolean).join(" · ")}</small></span></A></li>)}</ul>
      {found.length === 0 && <p class="empty">Nothing fits. Try part of a name.</p>}
      {shown.length < found.length && <button type="button" onClick={() => showAll(true)}>Show all {found.length}</button>}
      {source(game, "creatures")}{source(game, "pictures")}
    </section>
  );
}

function OnePage({ game, of }: { game: Game; of: Creature }): JSX.Element {
  useTitle(of.name);
  const guides = game.guidesFor("creature", of.id);
  return (
    <section>
      <p class="eyebrow"><A to="/ark/creatures">Creatures</A></p>
      <div class="ark-hero"><Specimen game={game} of={of} large />
        <div><h1>{of.name}</h1><p class="lead">{HOW[of.how]}.</p>
          <ul class="tags">{of.from && <li>{of.from}</li>}{of.flies && <li>Flies</li>}{of.raise && <li>{of.raise.egg ? "Lays eggs" : "Bears live young"}</li>}</ul></div></div>
      <ServerRates game={game} />
      <Taming game={game} of={of} />
      {of.raise && <Raising game={game} of={of} />}
      <h2>Wild stats</h2>
      <dl class="facts ark-stats">{of.stats.map((s, n) => s && <div key={STATS[n]}><dt>{STATS[n]}</dt><dd class="num">{amount(n === 5 ? s[0] * 100 : s[0], n)}<small>+{amount(s[0] * s[1] * (n === 5 ? 100 : 1), n)} a level</small></dd></div>)}</dl>
      <p class="muted">At level 1, and what each wild level in a stat adds.</p>
      {guides.length > 0 && <><h2>Read more</h2><ul class="list">{guides.map((g) => <li key={g.to}><A to={g.to}><strong>{g.title}</strong><small>{g.summary}</small></A></li>)}</ul></>}
      {source(game, "creatures")}
    </section>
  );
}

function Taming({ game, of }: { game: Game; of: Creature }): JSX.Element {
  const saved = game.facts[LEVEL], level = typeof saved === "number" ? saved : 150, rate = game.view.rates.tame;
  const list = meals(of, level, rate), [best, ...rest] = list, out = of.tame ? sleep(of.tame, level) : null;
  if (!of.tame) return <><h2>Taming</h2><p class="empty">{of.raise ? "Food alone won't win this one over. It's raised from an egg or a young one, or has a task of its own." : "Food alone won't win this one over. It has a task of its own."}</p></>;
  return (
    <>
      <h2>Taming</h2>
      <label class="ark-level">Its level<NumberField min={1} max={500} value={String(level)} onChange={(e) => game.set({ [LEVEL]: Math.min(500, Math.max(1, Math.round(Number(e.currentTarget.value)) || 150)) })} /></label>
      {best ? <>
        <div class="panel ark-best"><span class="badge"><Icon name="recipes" /></span>
          <div><small>Best food</small><strong>{count(best.pieces)} {best.meal}</strong><p>Tame in {span(best.time * 1000)}, and it wakes up as level {level + best.bonus}.</p>
            {best.narcotics > 0 && <p>Keep it asleep with {count(best.narcotics)} narcotics or {count(best.berries)} narcoberries.</p>}</div></div>
        {rest.length > 0 && <div class="scroll-x" tabIndex={0} role="region" aria-label="Other food"><table class="ark-food"><thead><tr><th scope="col">Food</th><th scope="col">How many</th><th scope="col">Time</th><th scope="col">Level after</th>{out && <th scope="col">Narcotics</th>}</tr></thead>
          <tbody>{rest.slice(0, 8).map((f) => <Food key={f.meal} fed={f} level={level} asleep={out !== null} />)}</tbody></table></div>}
        <p class="muted">An estimate, for one kind of food from start to end{out ? " and nothing hitting it while it sleeps" : ""}.</p>
      </> : <p class="empty">Nobody has written down yet what this one eats while it's tamed. Its other numbers are below.</p>}
      {out && <p>It falls asleep at <strong class="num">{count(Math.ceil(out.torpor))}</strong> torpor{out.time > 0 && <> and would wake up by itself after {span(out.time * 1000)}</>}.</p>}
    </>
  );
}

function Food({ fed: f, level, asleep }: { fed: Fed; level: number; asleep: boolean }): JSX.Element {
  return <tr><th scope="row">{f.meal}</th><td class="num">{count(f.pieces)}</td><td class="num">{span(f.time * 1000)}</td><td class="num">{level + f.bonus}</td>{asleep && <td class="num">{f.narcotics || "None"}</td>}</tr>;
}

function Raising({ game, of }: { game: Game; of: Creature }): JSX.Element {
  const raise = of.raise!, g = growing(raise, game.view.rates), [added, add] = useState(false), egg = raise.egg > 0;
  const start = (): void => { game.set({ [babyKey(fresh())]: JSON.stringify(newBaby(of, "", egg || raise.belly > 0, game.view.rates, Date.now())) }); add(true); };
  const steps: [string, number, string][] = [
    [egg ? "Egg" : "Pregnancy", g.before, raise.warm ? `Keep it at ${raise.warm[0]} to ${raise.warm[1]} °C` : egg ? "" : "Keep the mother fed"],
    ["Baby", g.baby, "Eats from your hand and its own bag"], ["Juvenile", g.young, "Finds a trough by itself"], ["Adolescent", g.teen, "Nearly there"],
  ];
  return (
    <>
      <h2>Raising</h2>
      <ol class="ark-stages">{steps.filter(([, ms]) => ms > 0).map(([name, ms, note]) => <li key={name} style={{ "--long": String(Math.max(0.12, ms / (g.before + g.grow))) }}><strong>{name}</strong><span class="num">{span(ms)}</span><small>{note}</small></li>)}</ol>
      <p>{span(g.before + g.grow)} in all. {g.cuddles > 0 ? `There's time for ${count(g.cuddles)} ${g.cuddles === 1 ? "cuddle" : "cuddles"}, worth about ${Math.round(g.each * 100)}% imprint each.` : "It grows up before it wants a cuddle at this pace."} Its mother can mate again after {span(raise.rest[0] * 1000)} to {span(raise.rest[1] * 1000)} at the game's own pace.</p>
      <div class="row"><button type="button" onClick={start}>{egg ? "Start an egg now" : "Start a pregnancy now"}</button>{added && <p role="status" class="good-text">It's in <A to="/ark/nursery">your nursery</A>.</p>}</div>
    </>
  );
}
