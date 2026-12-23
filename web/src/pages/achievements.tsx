import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { beyondKey, isDone, plainName, secretKey, tick, type Achievement, type AchievementGroup, type Achievements } from "../core/achievements";
import { useApp, type LoadedGame } from "../core/app";
import { SteamPanel } from "../core/steam-panel";
import type { GameContext } from "../core/types";
import { Dialog, Notice, Provenance, Redacted, Ring, useTitle } from "../core/ui";
import { FirstRun } from "./home";
import { Waiting } from "./shell";

const count = (n: number): string => n.toLocaleString("en");
const day = (at: string): string => new Date(`${at}T12:00:00Z`).toLocaleDateString(undefined, { dateStyle: "medium" });

export function AchievementsPage({ game }: { game: LoadedGame }): JSX.Element {
  const { store } = useApp();
  useTitle("Achievements");
  if (!store.profile) return <FirstRun />;
  if (!game.ready) return <Waiting game={game} />;
  const { achievements: all, context, manifest } = game;
  if (!all) return <><h1>Achievements</h1><Notice kind="warn">No data yet. The names arrive with the server's next sync.</Notice></>;
  return (
    <section>
      <h1>Achievements</h1>
      <p class="lead">{manifest.steam ? "Steam fills in what you've earned. Tick the rest yourself." : "Tick off what you've earned."}</p>
      <div class="panel ach-top">
        <Ring score={all.total ? (all.done / all.total) * 100 : 0} size="6.5rem"><b class="num">{count(all.done)}</b></Ring>
        <div><h2>{all.done === all.total ? "All of them" : `${count(all.done)} of ${count(all.total)} earned`}</h2>
          {all.manual && <p class="muted">{all.manual}</p>}
          {all.unlisted > 0 && <p class="muted">Steam has {all.unlisted} more that TrailNet doesn't know by name yet.</p>}</div>
      </div>
      {manifest.steam && <SteamPanel game={manifest.id} />}
      <List all={all} game={context} />
      {all.list ? <p class="provenance">Names and goals: <a href={all.list.url} rel="noreferrer" target="_blank">{all.list.label}</a> · checked on {all.list.checked}</p>
        : <Provenance source={game.index.sources.find((s) => s.name === "achievements")} version={all.version ?? null} />}
    </section>
  );
}

function List({ all, game }: { all: Achievements; game: GameContext }): JSX.Element {
  const [query, setQuery] = useState("");
  const [left, setLeft] = useState(false);
  const words = plainName(query).split(" ").filter(Boolean);
  const fits = (a: Achievement): boolean => (!left || !isDone(a)) && (words.length === 0 || ((text) => words.every((w) => text.includes(w)))(plainName(`${a.name} ${a.about ?? ""}`)));
  const groups = all.groups.map((group) => ({ group, items: group.items.filter(fits) }));
  const named = words.length > 0 ? all.named(query) : null;
  const first = (all.groups.find((g) => g.items.some((a) => !isDone(a))) ?? all.groups[0])?.id;
  const none = words.length > 0 && !named && groups.every((g) => g.items.length === 0);
  return (
    <>
      <div class="row">
        <label class="grow">Search<input type="search" value={query} onInput={(e) => setQuery(e.currentTarget.value)} /></label>
        <label class="check switch"><input type="checkbox" checked={left} onChange={(e) => setLeft(e.currentTarget.checked)} /><span>Only what's missing</span></label>
      </div>
      {named && <ul class="ach-list"><Row item={named.item} game={game} /></ul>}
      {none && <p class="empty">Nothing you can see has these words. If it's one you've earned, type its full name.</p>}
      {/* A search opens every group with a result. The key makes each group start over when that begins or ends. */}
      {groups.map(({ group, items }) => (words.length === 0 || items.length > 0) && (
        <Group key={`${group.id}${words.length > 0 ? "/search" : ""}`} group={group} items={items} game={game} open={words.length > 0 || group.id === first} whole={words.length === 0 && !left} />
      ))}
    </>
  );
}

function Group({ group: g, items, game, open: start, whole }: { group: AchievementGroup; items: Achievement[]; game: GameContext; open: boolean; whole: boolean }): JSX.Element {
  const [open, setOpen] = useState(start);
  const [asking, ask] = useState(false);
  const [marked, setMarked] = useState<string[]>([]);
  const rest = g.items.filter((a) => !isDone(a)).map((a) => a.id);
  return (
    <details class="chapter ach" open={start} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary><span>{g.name}</span><span class={g.done === g.total ? "finished" : "muted num"}>{g.done === g.total ? "All earned" : `${count(g.done)} of ${count(g.total)}`}</span></summary>
      {/* Some groups have hundreds, so a closed one isn't drawn. */}
      {open && (
        <>
          {items.length > 0 && <ul class="ach-list">{items.map((a) => <Row key={a.id} item={a} game={game} />)}</ul>}
          {items.length === 0 && g.items.length > 0 && <p class="muted">You have everything here that TrailNet can show you.</p>}
          {whole && (rest.length > 1 || marked.length > 0) && (
            <div class="row">
              {rest.length > 1 && <button type="button" class="quiet" onClick={() => ask(true)}>Tick all {rest.length} shown here</button>}
              {marked.length > 0 && <button type="button" class="quiet" onClick={() => { game.set(tick(marked, false)); setMarked([]); }}>Undo the last {marked.length}</button>}
            </div>
          )}
          {g.beyond > 0 && <Redacted game={game} node={{ t: "hidden", key: beyondKey(g.id), hint: `${count(g.beyond)} more ${g.beyond === 1 ? "is" : "are"} about things you haven't reached.` }} />}
          {g.secret > 0 && <Redacted game={game} node={{ t: "hidden", key: secretKey(g.id), hint: `The game keeps ${count(g.secret)} secret until you earn ${g.secret === 1 ? "it" : "them"}.` }} />}
          <Dialog title={`Tick ${rest.length} achievements?`} open={asking} onClose={() => ask(false)}>
            <p>This ticks everything you can see in “{g.name}”. You can undo it while you stay on this page.</p>
            <div class="row end">
              <button type="button" onClick={() => ask(false)}>Cancel</button>
              <button type="button" class="primary" onClick={() => { game.set(tick(rest, true)); setMarked(rest); ask(false); }}>Tick them</button>
            </div>
          </Dialog>
        </>
      )}
    </details>
  );
}

function Row({ item: a, game }: { item: Achievement; game: GameContext }): JSX.Element {
  const steam = a.steam !== null;
  return (
    <li><label class="check">
      {/* What Steam has can't be unticked here. */}
      <input type="checkbox" checked={isDone(a)} disabled={steam} onChange={(e) => game.set(tick([a.id], e.currentTarget.checked))} />
      <span><strong>{a.name}</strong>{a.about && <small>{a.about}</small>}{steam && <small class="ach-steam">From Steam{typeof a.steam === "string" && `, ${day(a.steam)}`}</small>}</span>
    </label></li>
  );
}
