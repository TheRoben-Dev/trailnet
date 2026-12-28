import type { JSX } from "preact";
import { useState } from "preact/hooks";
import type { LoadedGame } from "../core/app";
import { Blocks, headings } from "../core/guide";
import { Icon } from "../core/icons";
import { A } from "../core/router";
import type { Entity, SafeGuide } from "../core/types";
import { Notice, Redacted, useTitle } from "../core/ui";
import { Missing, Waiting } from "./shell";

const TOPICS: Record<string, string> = {
  beginner: "Getting started", system: "Systems", character: "Characters", team: "Teams", boss: "Bosses",
  endgame: "Endgame", quest: "Story",
};

const ORDER = Object.keys(TOPICS);
/** How many guides a topic shows before you ask for the rest. */
const FEW = 6;
/** What was chosen last in each game, so that going back from a guide leads to the same list. */
const kept = new Map<string, { text: string; topic: string }>();

export function GuidesPage({ game }: { game: LoadedGame }): JSX.Element {
  const [chosen, setChosen] = useState(kept.get(game.manifest.id) ?? { text: "", topic: "" });
  useTitle(`${game.manifest.name} guides`);
  if (!game.ready) return <Waiting game={game} />;
  const choose = (change: Partial<typeof chosen>): void => {
    const next = { ...chosen, ...change };
    kept.set(game.manifest.id, next);
    setChosen(next);
  };
  const open = game.guides.filter((g) => !g.hidden);
  const topics = [...new Set(open.map((g) => g.topic))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  const topic = topics.includes(chosen.topic) ? chosen.topic : "";
  const words = spaced(chosen.text).split(" ").filter(Boolean);
  const found = open.filter((g) => {
    const about = g.refs.map((ref) => entity(game, ref)).map((e) => `${e?.name ?? ""} ${e?.label ?? ""} ${e?.keywords ?? ""}`);
    const text = spaced(`${g.title} ${g.summary} ${TOPICS[g.topic] ?? ""} ${about.join(" ")}`);
    return words.every((w) => text.includes(` ${w}`));
  });
  const shown = found.filter((g) => !topic || g.topic === topic);
  const drafts = open.length > 0 && open.every((g) => g.status === "draft");
  // What's true for most of them is said once above the list, and not on every card.
  const dated = open.filter((g) => g.outdated).length > open.length / 2;
  const later = new Map<string, number>();
  for (const g of game.guides) if (g.hidden) later.set(g.title, (later.get(g.title) ?? 0) + 1);
  const grouped = !topic && words.length === 0;
  return (
    <section>
      <h1>Guides</h1>
      <p class="lead">Short, original reads. Anything beyond your progress stays hidden until you get there.</p>
      {drafts && (
        <p class="muted">
          All of them are drafts: written by AI from the sources each one lists, and not reviewed by a person yet.
          {dated && " Most were written for an earlier game version. Each says which."}
        </p>
      )}
      {open.length > 0 && (
        <>
          <label class="find-guide">Find a guide
            <input type="search" value={chosen.text} placeholder="A name, a team, a boss…" onInput={(e) => choose({ text: e.currentTarget.value })} />
          </label>
          <div class="chips" role="group" aria-label="Topic">
            {["", ...topics].map((t) => (
              <button type="button" key={t} aria-pressed={topic === t} onClick={() => choose({ topic: t })}>
                {t ? TOPICS[t] ?? t : "All"} <small>{found.filter((g) => !t || g.topic === t).length}</small>
              </button>
            ))}
          </div>
        </>
      )}
      {game.guides.length === 0 && <p class="empty">There are no guides for this game yet.</p>}
      <p class={grouped ? "visually-hidden" : "muted"} role="status">{shown.length === 1 ? "1 guide" : `${shown.length} guides`}</p>
      {open.length > 0 && shown.length === 0 && <p class="empty">No guide you can read yet fits that. Try fewer words, or another topic.</p>}
      {grouped
        ? topics.map((t) => {
          const all = open.filter((g) => g.topic === t);
          return (
            <section key={t}>
              <h2>{TOPICS[t] ?? t}</h2>
              <List game={game} guides={all.slice(0, FEW)} drafts={!drafts} dated={!dated} />
              {all.length > FEW && <button type="button" onClick={() => { choose({ topic: t }); scrollTo(0, 0); }}>{`Show all ${all.length}: ${TOPICS[t] ?? t}`}</button>}
            </section>
          );
        })
        : <List game={game} guides={shown} drafts={!drafts} dated={!dated} />}
      {later.size > 0 && grouped && (
        <>
          <h2>Later on</h2>
          <p class="muted">These open as you get further. <A to={`/${game.manifest.id}/progress`}>Set your progress</A></p>
          <ul class="tags later">{[...later].map(([title, n]) => <li key={title}>{title}{n > 1 && ` × ${n}`}</li>)}</ul>
        </>
      )}
    </section>
  );
}

/** Lower case, with a space before every word, so that "ice" finds Ice and not "price". */
const spaced = (text: string): string => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()}`;

function entity(game: LoadedGame, ref: string): Entity | null {
  const at = ref.indexOf(":");
  return game.context.resolve(ref.slice(0, at), ref.slice(at + 1));
}

function List({ game, guides, drafts, dated }: { game: LoadedGame; guides: SafeGuide[]; drafts: boolean; dated: boolean }): JSX.Element {
  return (
    <ul class="list">
      {guides.map((g) => {
        const face = g.refs.length === 1 ? entity(game, g.refs[0]!)?.icon : undefined;
        return (
          <li key={g.id}>
            <A to={`/${game.manifest.id}/guides/${g.id}`}>
              <span class="badge">{face ? <img src={face} alt="" width={48} height={48} loading="lazy" /> : <Icon name={g.topic} />}</span>
              <strong>{g.title}</strong><span class="muted">{g.summary}</span>
              {((drafts && g.status === "draft") || (dated && g.outdated)) && (
                <span class="tags">
                  {drafts && g.status === "draft" && <span class="warn-text">Draft</span>}
                  {dated && g.outdated && <span class="warn-text">Written for {g.gameVersion}</span>}
                </span>
              )}
            </A>
          </li>
        );
      })}
    </ul>
  );
}

export function GuidePage({ game, id }: { game: LoadedGame; id: string }): JSX.Element {
  const guide = game.guides.find((g) => g.id === id);
  useTitle(guide?.title ?? "Guide");
  if (!game.ready) return <Waiting game={game} />;
  if (!guide) return <Missing />;
  const toc = headings(guide.blocks);
  const related = guide.related.flatMap((r) => game.guides.filter((g) => g.id === r));
  return (
    <article class="guide-layout">
      <header class="guide guide-head">
        <p class="eyebrow">{TOPICS[guide.topic] ?? guide.topic} guide</p>
        <h1>{guide.title}</h1>
        <p class="lead">{guide.summary}</p>
      </header>
      <div class="guide">
        {guide.local && <Notice>This guide comes from a local file on your server.</Notice>}
        {guide.status === "draft" && <Notice kind="warn">Draft. Written by AI and not reviewed by a person yet.</Notice>}
        {guide.outdated && <Notice kind="warn">Written for game version {guide.gameVersion}. Some of it may have changed since.</Notice>}
        {guide.missing && <Notice kind="warn">Instructions you may need are hidden, because they cover story beyond your progress.</Notice>}
        {guide.hidden
          ? guide.blocks.map((b) => b.t === "hidden" && <Redacted key={b.key} node={b} game={game.context} />)
          : <Blocks blocks={guide.blocks} game={game.context} />}
        {!guide.hidden && (
          <footer class="guide-foot">
            <h2>Sources</h2>
            <ul>{guide.sources.map((s) => <li key={s.label}>{s.url ? <a href={s.url} rel="noreferrer" target="_blank">{s.label}</a> : s.label}</li>)}</ul>
            <p class="muted">By {guide.author} · last reviewed {guide.reviewed} · game version {guide.gameVersion}</p>
          </footer>
        )}
        {related.length > 0 && (
          <><h2>Related guides</h2>
            <ul class="list">{related.map((g) => <li key={g.id}><A to={`/${game.manifest.id}/guides/${g.id}`}><strong>{g.title}</strong></A></li>)}</ul></>
        )}
        {guide.external.length > 0 && (
          <><h2>On other sites</h2>
            <p class="muted">TrailNet can't hide spoilers on other sites.</p>
            <ul class="list external">{guide.external.map((l) => (
              <li key={l.url}><a href={l.url} rel="noreferrer" target="_blank"><strong>{l.label}</strong><span class="muted">{new URL(l.url).hostname}</span></a></li>
            ))}</ul></>
        )}
      </div>
      {toc.length > 1 && (
        <nav class="toc" aria-label="In this guide">
          <h2>In this guide</h2>
          <ol>{toc.map((h) => <li key={h.id} class={`l${h.level}`}><a href={`#${h.id}`}>{h.text}</a></li>)}</ol>
        </nav>
      )}
    </article>
  );
}
