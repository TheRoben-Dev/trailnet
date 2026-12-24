import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { count, Empty, Meter, Named, Pixels, source, title } from "./parts";
import { hours, thingTo } from "./todos";
import type { Game, GroupId, Thing, View } from "./types";
import { gotKey, GROUPS } from "./view";

const GROUP = "show/group", ONLY = "show/only";
const ONLYS: [string, string][] = [["all", "Everything"], ["missing", "Still missing"], ["season", "This season"]];
/** A tick by hand is only kept while it says something else than the save. */
const tick = (game: Game, t: Thing): void => game.set({ [gotKey(t.group, t.id)]: !t.got === t.saved ? null : !t.got });
const verb = (id: GroupId): string => GROUPS.find(([g]) => g === id)![2];

export function CollectionPage({ game, params }: PageProps<View>): JSX.Element {
  const one = params[0] ? game.view.thing(params[0]) : null;
  if (!game.view.ready) return <Empty name="Collection" />;
  if (one) return <OnePage key={one.id} game={game} thing={one} />;
  return params[0] ? <section><h1>Collection</h1><p class="empty">Nothing you can see yet has that address. <A to="/stardew/collection">See the collection</A>.</p></section> : <All game={game} />;
}

function All({ game }: { game: Game }): JSX.Element {
  useTitle("Collection");
  const { view, facts } = game, [query, setQuery] = useState(""), [ticking, setTicking] = useState(false);
  const id = GROUPS.find(([g]) => g === facts[GROUP])?.[0] ?? "ship", only = String(facts[ONLY] ?? "all"), group = view.group(id), words = query.toLowerCase().trim();
  // While ticking off, what was just ticked stays where it was.
  const [kept, keep] = useState<ReadonlySet<string>>(new Set());
  const found = group.things.filter((t) => t.name.toLowerCase().includes(words) && (only === "missing" ? !t.got || kept.has(t.id) : only === "season" ? t.seasons?.includes(view.now.season) : true));
  return (
    <section>
      <h1>Collection</h1>
      <p class="lead">Everything the game counts, with where to get it.</p>
      <div class="chips" role="group" aria-label="Which collection">{view.groups.map((g) => <button key={g.id} type="button" aria-pressed={g.id === id} onClick={() => { game.set({ [GROUP]: g.id }); keep(new Set()); }}>{GROUPS.find(([x]) => x === g.id)![1]} <small>{g.done}</small></button>)}</div>
      <div class="panel sdv-count"><strong class="num">{count(group.done)} of {count(group.total)} {verb(id)}</strong><Meter have={group.done} goal={group.total} /></div>
      <div class="sdv-tools">
        <label>Find<input type="search" value={query} placeholder="A name" onInput={(e) => setQuery(e.currentTarget.value)} /></label>
        <label>Show<select value={only} onChange={(e) => game.set({ [ONLY]: e.currentTarget.value })}>{ONLYS.filter(([o]) => o !== "season" || id === "fish" || id === "ship").map(([o, name]) => <option key={o} value={o}>{name}</option>)}</select></label>
        <label class="check switch"><input type="checkbox" checked={ticking} onChange={(e) => setTicking(e.currentTarget.checked)} /><span>Tap to tick off</span></label>
      </div>
      <ul class="sdv-things">{found.map((t) => {
        const inside = <><Pixels game={game} image={t.image} name={t.name} /><span>{t.name}</span></>;
        return <li key={t.id} class={t.got ? "got" : ""}>{ticking ? <button type="button" aria-pressed={t.got} onClick={() => { keep(new Set([...kept, t.id])); tick(game, t); }}>{inside}</button>
          : <A to={thingTo(t)}>{inside}{t.got && <span class="visually-hidden">, {verb(id)}</span>}</A>}</li>;
      })}</ul>
      {found.length === 0 && <p class="empty">{words ? "Nothing here has that name." : only === "missing" ? "Nothing is missing that you can see here. Well done." : "Nothing here belongs to this season alone."}</p>}
      {group.hidden > 0 && <p class="muted">{group.hidden} more beyond your trail.</p>}
      {source(game)}
    </section>
  );
}

function OnePage({ game, thing: t }: { game: Game; thing: Thing }): JSX.Element {
  useTitle(t.name);
  const { view } = game, guides = game.guidesFor("thing", t.id);
  const wanted = view.rooms.flatMap((r) => r.bundles).filter((b) => b.slots.some((s) => s.name === t.name)), friends = view.people.filter((p) => p.loves.includes(t.name));
  const others = view.groups.flatMap((g) => g.things).filter((o) => o.name === t.name), used = view.groups.flatMap((g) => g.things).filter((o) => o.needs?.some(([n]) => n === t.name));
  const about: [string, string][] = [
    ["Season", t.seasons?.length ? t.seasons.map(title).join(", ") : t.group === "fish" ? "All year" : ""], ["Time", t.time ? hours(t.time) : ""],
    ["Weather", t.weather === "rainy" ? "Only in rain" : t.weather === "sunny" ? "Only when it's dry" : ""], ["Difficulty", t.difficulty ? `${t.difficulty} of 110` : ""], ["Sells for", t.price ? `${count(t.price)} g` : ""],
  ];
  return (
    <section>
      <p class="eyebrow"><A to="/stardew/collection">Collection</A></p>
      <div class="sdv-hero"><Pixels game={game} image={t.image} name={t.name} large /><div><h1>{t.name}</h1>{t.text && <p class="lead">{t.text}</p>}
        <div class="sdv-ticks">{others.map((o) => <label key={o.group} class="check"><input type="checkbox" checked={o.got} onChange={() => tick(game, o)} /><span>{title(verb(o.group))}</span></label>)}</div></div></div>
      {about.some(([, v]) => v) && <dl class="facts">{about.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      <div class="sdv-cols">
        <div class="panel"><h2>{t.needs ? "The recipe" : "Where"}</h2>
          {t.where.length > 0 ? <ul>{t.where.map((w) => <li key={w}>{w}</li>)}</ul> : <p class="muted">TrailNet's source doesn't say.</p>}
          {t.needs && <><h3>What goes in</h3><ul class="sdv-names">{t.needs.map(([name, n]) => <li key={name}><Named game={game} name={name} /> <span class="muted num">×{n}</span></li>)}</ul></>}</div>
        {(wanted.length > 0 || friends.length > 0 || used.length > 0) && <div class="panel"><h2>Who wants it</h2>
          {wanted.map((b) => <p key={b.id}><A to="/stardew/bundles">The {b.name} bundle</A>{b.done ? ", which you've finished" : ""}</p>)}
          {friends.length > 0 && <ul class="sdv-names">{friends.map((p) => <li key={p.id}><A to={`/stardew/villagers/${p.id}`} class="sdv-named"><Pixels game={game} image={p.image} name={p.name} />{p.name} loves it</A></li>)}</ul>}
          {used.length > 0 && <><h3>Used in</h3><ul class="sdv-names">{used.slice(0, 12).map((o) => <li key={o.id}><Named game={game} name={o.name} /></li>)}</ul>{used.length > 12 && <p class="muted">And {used.length - 12} more.</p>}</>}</div>}
      </div>
      {guides.length > 0 && <><h2>Read more</h2><ul class="list">{guides.map((g) => <li key={g.to}><A to={g.to}><strong>{g.title}</strong><small>{g.summary}</small></A></li>)}</ul></>}
      {source(game)}
    </section>
  );
}
