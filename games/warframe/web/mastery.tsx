import { Icon } from "@core/icons";
import { A } from "@core/router";
import type { Glance, PageProps } from "@core/types";
import { Notice, NumberField, Ring, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { Picture, source } from "./parts";
import type { Game, Item, System, View } from "./types";
import { OFFICIAL, ownKey, rankName, skillKey, spotKey } from "./view";
import { slug } from "./drops";
import { routines } from "./routines";

const CHART = "chart", SKILLS = "intrinsics";
const count = (n: number): string => n.toLocaleString("en");

export function Mastery({ game, params }: PageProps<View>): JSX.Element {
  const one = params[0] ? game.view.item(params[0]) : null;
  if (one) return <OneItem game={game} item={one} />;
  if (params[0]) return <section><h1>Mastery</h1><p class="empty">There's nothing here, or it's beyond your trail. <A to="/warframe/mastery">See everything</A></p></section>;
  return <Everything game={game} />;
}

/** How far the next rank is. It counts only what TrailNet knows, and says so. */
function Standing({ game }: { game: Game }): JSX.Element {
  const { points, rank, floor, next, official, groups } = game.view;
  const things = groups.flatMap((g) => g.items).filter((i) => !i.gone || i.done), done = things.filter((i) => i.done).length;
  return (
    <div class="panel aims-top wf-standing">
      <Ring score={((points - floor) / (next - floor)) * 100} size="7rem"><b class="num">{rank > 30 ? `L${rank - 30}` : rank}</b></Ring>
      <div>
        <h2>{rankName(rank)}</h2>
        <p><strong class="num">{count(next - points)}</strong> more mastery to {rankName(rank + 1)}. You've mastered {count(done)} of {count(things.length)} things.</p>
        <p class="muted">{official === null ? <>Counted from what's ticked here. <A to="/warframe/sync">Bring in your ranks from the game</A></>
          : official === rank ? "The same as in the game." : `In the game you're ${rankName(official)}. ${official < rank ? "Take the next test there." : "Something you've mastered isn't on this list yet."}`}</p>
      </div>
    </div>
  );
}

function Everything({ game }: { game: Game }): JSX.Element {
  useTitle("Mastery");
  const { view } = game;
  const [open, setOpen] = useState("frame");
  const [query, setQuery] = useState("");
  const [missing, setMissing] = useState(false);
  if (view.groups.every((g) => g.items.length === 0)) return <><h1>Mastery</h1><Notice kind="warn">No data yet. The list arrives with the server's first sync.</Notice></>;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean), group = view.groups.find((g) => g.id === open);
  // Typing looks through every group, because a player may not know that a Moa is a companion here.
  const from = words.length > 0 ? view.groups.flatMap((g) => g.items) : group?.items ?? [];
  const list = from.filter((i) => words.every((w) => `${i.name} ${i.kind}`.toLowerCase().includes(w)) && (!missing || (!i.done && !i.gone)));
  const spots = view.systems.flatMap((s) => s.spots), runs = spots.filter((s) => s.normal).length + spots.filter((s) => s.steel).length;
  const chips = [...view.groups.filter((g) => g.items.length > 0).map((g) => ({ id: g.id, name: g.name, done: g.done, of: g.items.length })), { id: CHART, name: "Star chart", done: runs, of: spots.length * 2 },
    { id: SKILLS, name: "Intrinsics", done: view.skills.reduce((n, s) => n + s.rank, 0), of: view.skills.length * 10 }];
  return (
    <section>
      <h1>Mastery</h1>
      <p class="lead">Every Warframe, weapon and companion counts once. Tick what you've brought to its highest rank.</p>
      <Standing game={game} />
      <div class="row">
        <label class="grow">Search<input type="search" value={query} onInput={(e) => setQuery(e.currentTarget.value)} /></label>
        <label class="check switch"><input type="checkbox" checked={missing} onChange={(e) => setMissing(e.currentTarget.checked)} /><span>Only what's missing</span></label>
      </div>
      <div class="chips" role="group" aria-label="Kind">{chips.map((c) => <button type="button" key={c.id} aria-pressed={!query && c.id === open} onClick={() => { setOpen(c.id); setQuery(""); }}>{c.name} <small>{c.done}/{c.of}</small></button>)}</div>
      {!query && open === CHART ? <Chart game={game} missing={missing} /> : !query && open === SKILLS ? <Skills game={game} /> : (
        <>
          {list.length === 0 && <p class="empty">{query ? "Nothing has that name. Try a shorter word." : "You've mastered all of these."}</p>}
          <ul class="wf-items">{list.map((i) => <Card key={i.id} game={game} item={i} />)}</ul>
          {!query && group !== undefined && group.hidden > 0 && <p class="muted">{group.hidden} more beyond your trail.</p>}
        </>
      )}
      {source(game, "items")}
    </section>
  );
}

const state = (i: Item): string => (i.done ? "Mastered" : i.have > 0 ? `Rank ${i.have} of ${i.cap}` : i.gone ? "Can't be had any more" : i.vaulted ? "In the vault" : "Missing");

function Card({ game, item: i }: { game: Game; item: Item }): JSX.Element {
  return (
    <li class={i.done ? "done" : ""}>
      <A to={`/warframe/mastery/${i.id}`}><Picture game={game} item={i} /><strong>{i.name}</strong><small class="num">{state(i)}</small></A>
      <Tick game={game} item={i} />
      {!i.done && i.have > 0 && <span class="wf-bar" style={{ "--share": String(i.have / i.cap) }} />}
    </li>
  );
}
function Tick({ game, item: i }: { game: Game; item: Item }): JSX.Element {
  return <input type="checkbox" aria-label={`${i.name} is mastered`} checked={i.done} disabled={i.synced} onChange={(e) => game.set({ [ownKey(i.id)]: e.currentTarget.checked ? true : null })} />;
}

function OneItem({ game, item: i }: { game: Game; item: Item }): JSX.Element {
  useTitle(i.name);
  const own = i.parts.filter((p) => p.item ?? p.drop ?? p.name === "Blueprint"), gathered = i.parts.filter((p) => !own.includes(p));
  const facts: [string, string][] = [["Mastery", `${count(i.each * i.cap)}`], ["Highest rank", String(i.cap)], ["Asks for", i.rank > 0 ? rankName(i.rank) : "Nothing"], ...(i.since ? [["Since", new Date(`${i.since}T12:00:00Z`).toLocaleDateString(undefined, { year: "numeric", month: "short" })] as [string, string]] : [])];
  return (
    <section>
      <p class="eyebrow"><A to="/warframe/mastery">Mastery</A></p>
      <div class="wf-hero"><Picture game={game} item={i} large /><div>
        <h1>{i.name}</h1>
        <p class="lead">{state(i)}{i.gone && !i.done && ", so it doesn't count as missing"}</p>
        <label class="check"><input type="checkbox" checked={i.done} disabled={i.synced} onChange={(e) => game.set({ [ownKey(i.id)]: e.currentTarget.checked ? true : null })} /><span>I've mastered it{i.synced && ", says the game"}</span></label>
      </div></div>
      <dl class="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd class="num">{v}</dd></div>)}</dl>
      <h2>How to get it</h2>
      {i.vaulted && !i.done && <Notice>It's in the Prime Vault: its relics don't drop right now. Other players still trade the parts, and it comes back from time to time.</Notice>}
      {i.ways.map((w) => <p key={w}>{w}</p>)}
      {i.dropped && <p><A to={`/warframe/drops/thing/${slug(i.dropped)}`}>See where it drops</A></p>}
      {own.length > 0 && <ul class="wf-parts">{own.map((p) => {
        const other = p.item ? game.view.item(p.item) : null;
        return <li key={p.name}><span><strong>{p.count > 1 && `${p.count} × `}{p.name}</strong>{other && <small>{state(other)}</small>}</span>
          {other ? <A to={`/warframe/mastery/${other.id}`} aria-label={`Open ${other.name}`}>Open</A> : p.drop && <A to={`/warframe/drops/thing/${slug(p.drop)}`} aria-label={`Where it drops: ${p.name}`}>Where it drops</A>}</li>;
      })}</ul>}
      {gathered.length > 0 && <><h3>Materials</h3><ul class="tags">{gathered.map((p) => <li key={p.name}><span class="num">{count(p.count)}</span> {p.name}</li>)}</ul></>}
      {i.ways.length === 0 && !i.dropped && !own.some((p) => p.drop) && <p class="empty">TrailNet's sources don't say where it comes from.{i.wiki && " The wiki does."}</p>}
      {i.wiki && <p><a href={i.wiki} rel="noreferrer" target="_blank">{i.name} on the Warframe Wiki</a></p>}
      {source(game, "items")}
    </section>
  );
}

function Chart({ game, missing }: { game: Game; missing: boolean }): JSX.Element {
  const { systems, hiddenSpots } = game.view;
  const shown = missing ? systems.map((s) => ({ ...s, spots: s.spots.filter((n) => !n.normal || !n.steel) })).filter((s) => s.spots.length > 0) : systems;
  return (
    <>
      <p class="muted">Each place counts once, and once more on the Steel Path.</p>
      {shown.length === 0 && <p class="empty">You've been everywhere, twice.</p>}
      {shown.map((s) => <Planet key={s.name} game={game} system={s} />)}
      {hiddenSpots > 0 && <p class="muted">{hiddenSpots} more places beyond your trail.</p>}
    </>
  );
}

function Planet({ game, system }: { game: Game; system: System }): JSX.Element {
  const all = game.view.systems.find((s) => s.name === system.name)?.spots ?? [];
  const mark = (tag: string, bit: number, on: boolean): void => {
    const now = typeof game.facts[spotKey(tag)] === "number" ? (game.facts[spotKey(tag)] as number) : 0, next = on ? now | bit : now & ~bit;
    game.set({ [spotKey(tag)]: next || null });
  };
  return (
    <details class="aims">
      <summary><span>{system.name}</span><span class="muted num">{all.filter((n) => n.normal).length + all.filter((n) => n.steel).length} of {all.length * 2}</span></summary>
      <table class="wf-chart"><thead><tr><th>Place</th><th>Done</th><th>Steel Path</th></tr></thead>
        <tbody>{system.spots.map((n) => (
          <tr key={n.tag}><td>{n.name} <small class="num">{count(n.exp)} mastery</small></td>
            {([[1, n.normal, "done"], [2, n.steel, "done on the Steel Path"]] as const).map(([bit, on, label]) => (
              <td key={bit}><input type="checkbox" aria-label={`${n.name} is ${label}`} checked={on} disabled={(n.synced & bit) > 0} onChange={(e) => mark(n.tag, bit, e.currentTarget.checked)} /></td>
            ))}</tr>
        ))}</tbody></table>
    </details>
  );
}

function Skills({ game }: { game: Game }): JSX.Element {
  const { skills } = game.view;
  return (
    <>
      <p class="muted">Every rank gives 1,500 mastery.</p>
      {[...new Set(skills.map((s) => s.group))].map((g) => (
        <fieldset key={g} class="trackers"><legend>{g}</legend>
          {skills.filter((s) => s.group === g).map((s) => (
            <label key={s.id}>{s.name}<NumberField min={0} max={10} value={String(s.rank)} onChange={(e) => {
              const rank = Math.min(10, Math.max(0, Math.round(Number(e.currentTarget.value)) || 0));
              e.currentTarget.value = String(rank);
              game.set({ [skillKey(s.id)]: rank || null });
            }} /></label>
          ))}</fieldset>
      ))}
    </>
  );
}

export function Summary({ game }: { game: Game }): JSX.Element {
  const { rank, next, points, groups } = game.view, near = groups.flatMap((g) => g.items).filter((i) => !i.done && i.have > 0).sort((a, b) => b.have / b.cap - a.have / a.cap)[0];
  return (
    <div class="today">
      <A to="/warframe/fissures" class="card"><span class="badge"><Icon name="live" /></span><span><small>Right now</small><strong>See what's open</strong><span>Fissures, the Sortie and Baro Ki'Teer</span></span></A>
      <A to="/warframe/mastery" class="card"><span class="badge"><Icon name="mastery" /></span><span><small>{rankName(rank)}</small><strong class="num">{count(next - points)} to go</strong><span>{near ? `Furthest along: ${near.name}, rank ${near.have} of ${near.cap}` : "Tick what you've already mastered"}</span></span></A>
      {game.facts[OFFICIAL] === undefined && <A to="/warframe/sync" class="card"><span class="badge"><Icon name="account-import" /></span><span><small>Already playing?</small><strong>Bring in your ranks</strong><span>From the game's own profile, without a login</span></span></A>}
    </div>
  );
}

export function glance({ view, facts, see }: Game): Glance {
  const { rank, next, points, groups } = view, near = groups.flatMap((g) => g.items).filter((i) => !i.done && i.have > 0).sort((a, b) => b.have / b.cap - a.have / a.cap)[0];
  return {
    pictures: ["/data/assets/warframe/cover.jpg"], focus: "46% 0%",
    lines: [
      points === 0 && facts[OFFICIAL] === undefined ? { label: "Mastery", text: "Bring in your ranks", to: "/warframe/sync" } : { label: rankName(rank), text: `${count(next - points)} to the next`, to: "/warframe/mastery" },
      near ? { label: "Furthest along", text: `${near.name}, rank ${near.have} of ${near.cap}`, to: `/warframe/mastery/${near.id}` } : { label: "Right now", text: "Fissures, Sortie and Baro", to: "/warframe/fissures" },
    ],
    ...routines(Date.now(), see("q18")),
    updates: view.news.slice(0, 2).map((n) => ({
      id: n.id, title: n.title, at: n.at, to: n.url,
      added: [...(n.added.length > 0 ? [{ text: n.added.join(", ") }] : []), ...(n.hidden > 0 ? [{ text: `${n.added.length > 0 ? "And " : ""}${n.hidden} ${n.hidden === 1 ? "thing" : "things"} beyond your trail` }] : [])],
    })),
  };
}
