import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { useApp, type LoadedGame } from "../core/app";
import { Icon } from "../core/icons";
import { pointKey } from "../core/progress";
import type { Chapter, Point } from "../core/types";
import { Dialog, Notice, useTitle } from "../core/ui";
import { FirstRun } from "./home";
import { Waiting } from "./shell";

type Ask = { point: Point; others: string[]; undo: boolean } | null;

export function ProgressPage({ game }: { game: LoadedGame }): JSX.Element {
  const { store } = useApp();
  const [ask, setAsk] = useState<Ask>(null);
  const [kind, setKind] = useState("main");
  const { progress, context } = game;
  useTitle("Progress");
  if (!store.profile) return <FirstRun />;
  if (!game.ready) return <Waiting game={game} />;

  const mark = (ids: string[], done: boolean): void =>
    context.set(Object.fromEntries(ids.map((id) => [pointKey(id), done ? true : null])));
  const toggle = (point: Point): void => {
    const undo = progress.done.has(point.id);
    const others = undo ? progress.doneAfter(point.id) : progress.missingBefore(point.id);
    if (others.length > 0) setAsk({ point, others, undo });
    else mark([point.id], !undo);
  };
  const kinds = [...new Set(progress.data.points.map((p) => p.kind))];
  const chapters = progress.data.chapters.filter((c) => c.kind === kind && progress.chapterVisible(c)).sort((a, b) => a.order - b.order);
  const loose = progress.chapterPoints(null).filter((p) => p.kind === kind && progress.visible(p));
  const Setup = game.module.Setup;

  return (
    <section>
      <h1>Progress</h1>
      <p class="lead">What you tick here decides what TrailNet shows you everywhere else.</p>
      <CatchUp game={game} mark={mark} />
      {Setup && <Setup game={context} />}
      <Trackers game={game} />
      <h2>Missions</h2>
      <div class="chips" role="group" aria-label="Kind of mission">
        {kinds.map((k) => <button type="button" key={k} aria-pressed={k === kind} onClick={() => setKind(k)}>{progress.data.kinds?.[k] ?? k}</button>)}
      </div>
      <p class="muted">Only missions you've finished or can start now are listed. Later ones stay hidden.</p>
      {chapters.map((c, i) => <ChapterList key={c.id} chapter={c} game={game} toggle={toggle} open={i === chapters.length - 1} />)}
      {loose.length > 0 && <ul class="checks">{loose.map((p) => <Row key={p.id} point={p} game={game} toggle={toggle} />)}</ul>}
      {chapters.length === 0 && loose.length === 0 && <p class="muted">Nothing here yet. Finish more of the story first.</p>}
      <Dialog title={ask?.undo ? "Unmark later missions too?" : "Mark earlier missions too?"} open={ask !== null} onClose={() => setAsk(null)}>
        {ask && (
          <>
            <p>{ask.undo
              ? `${ask.others.length} finished ${ask.others.length === 1 ? "mission needs" : "missions need"} “${ask.point.title}”.`
              : `“${ask.point.title}” comes after ${ask.others.length} ${ask.others.length === 1 ? "mission" : "missions"} you haven't marked.`}</p>
            <div class="row end">
              <button type="button" onClick={() => setAsk(null)}>Cancel</button>
              <button type="button" onClick={() => { mark([ask.point.id], !ask.undo); setAsk(null); }}>Only this one</button>
              <button type="button" class="primary" onClick={() => { mark([ask.point.id, ...ask.others], !ask.undo); setAsk(null); }}>
                {ask.undo ? "Unmark all" : "Mark all"} {ask.others.length + 1}
              </button>
            </div>
          </>
        )}
      </Dialog>
    </section>
  );
}

function ChapterList({ chapter, game, toggle, open }: { chapter: Chapter; game: LoadedGame; toggle(p: Point): void; open: boolean }): JSX.Element {
  // Only the starting state. Finishing a chapter shouldn't fold it away under the player's finger.
  const [start] = useState(open);
  const all = game.progress.chapterPoints(chapter.id);
  const visible = all.filter((p) => game.progress.visible(p));
  const done = all.filter((p) => game.progress.done.has(p.id)).length;
  return (
    <details class="chapter" open={start}>
      <summary><span>{chapter.title}</span>{done === all.length ? <span class="muted finished"><Icon name="check" />Finished</span> : <span class="muted">{done} done</span>}</summary>
      <ul class="checks">{visible.map((p) => <Row key={p.id} point={p} game={game} toggle={toggle} />)}</ul>
    </details>
  );
}

function Row({ point, game, toggle }: { point: Point; game: LoadedGame; toggle(p: Point): void }): JSX.Element {
  const done = game.progress.done.has(point.id);
  return (
    <li><label class="check">
      <input type="checkbox" checked={done} onClick={(e) => { e.preventDefault(); setTimeout(() => toggle(point)); }} />
      <span>{point.title}</span>
    </label></li>
  );
}

/** Finds where the player is by asking about one chapter at a time, so no future title is ever shown. */
function CatchUp({ game, mark }: { game: LoadedGame; mark(ids: string[], done: boolean): void }): JSX.Element | null {
  const { progress } = game;
  const [title, setTitle] = useState("");
  const [missed, setMissed] = useState(false);
  const chapter = progress.data.chapters.filter((c) => c.kind === "main").sort((a, b) => a.order - b.order)
    .find((c) => progress.chapterPoints(c.id).some((p) => !progress.done.has(p.id)));
  if (!chapter) return progress.data.chapters.length > 0 ? <Notice>You're all caught up. That's every story mission TrailNet knows about.</Notice> : null;
  const left = progress.chapterPoints(chapter.id).filter((p) => !progress.done.has(p.id));
  const visible = progress.chapterVisible(chapter);
  return (
    <div class="panel catchup">
      <h2>Where are you in the story?</h2>
      {visible && (
        <div class="row">
          <p class="grow">Have you finished all of <strong>{chapter.title}</strong>?</p>
          <button type="button" class="primary" onClick={() => mark([...new Set(left.flatMap((p) => [...progress.missingBefore(p.id), p.id]))], true)}>Yes, all of it</button>
        </div>
      )}
      <form class="row" onSubmit={(e) => {
        e.preventDefault();
        const found = progress.byTitle(title);
        setMissed(found.length === 0);
        if (found.length === 0) return;
        // You're up to this mission, so everything before it is done and it isn't.
        const target = found[0]!;
        mark(progress.missingBefore(target.id), true);
        setTitle("");
      }}>
        <label class="grow">Or type the full name of the mission you're on
          <input value={title} onInput={(e) => { setTitle(e.currentTarget.value); setMissed(false); }} autocomplete="off" />
        </label>
        <button disabled={!title.trim()}>Set</button>
      </form>
      {missed && <p class="warn-text" role="alert">No mission has exactly that name. Copy it from the in-game mission log.</p>}
    </div>
  );
}

function Trackers({ game }: { game: LoadedGame }): JSX.Element | null {
  const shown = game.module.trackers.filter((t) => game.see(t.req));
  if (shown.length === 0) return null;
  const { facts, set } = game.context;
  return (
    <>
      {[...new Set(shown.map((t) => t.group))].map((group) => (
        <fieldset class="trackers" key={group}>
          <legend>{group}</legend>
          {shown.filter((t) => t.group === group).map((t) => t.type === "flag" ? (
            <label class="check" key={t.key}>
              <input type="checkbox" checked={facts[t.key] === true} onChange={(e) => set({ [t.key]: e.currentTarget.checked ? true : null })} />
              <span>{t.label}</span>
            </label>
          ) : (
            <label key={t.key}>{t.label}
              <input type="number" inputMode="numeric" min={0} max={t.max} value={typeof facts[t.key] === "number" ? String(facts[t.key]) : ""}
                onChange={(e) => {
                  const v = e.currentTarget.value === "" ? null : Math.min(Math.max(0, Math.round(Number(e.currentTarget.value))), t.max ?? 9999);
                  set({ [t.key]: v });
                }} />
            </label>
          ))}
        </fieldset>
      ))}
    </>
  );
}
