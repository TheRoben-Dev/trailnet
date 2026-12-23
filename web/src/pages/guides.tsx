import type { JSX } from "preact";
import { useState } from "preact/hooks";
import type { LoadedGame } from "../core/app";
import { Blocks, headings } from "../core/guide";
import { Icon } from "../core/icons";
import { A } from "../core/router";
import { Notice, Redacted, useTitle } from "../core/ui";
import { Missing, Waiting } from "./shell";

const TOPICS: Record<string, string> = {
  beginner: "Getting started", system: "Systems", character: "Characters", team: "Teams", boss: "Bosses",
  endgame: "Endgame", quest: "Story",
};

export function GuidesPage({ game }: { game: LoadedGame }): JSX.Element {
  const [topic, setTopic] = useState("");
  useTitle(`${game.manifest.name} guides`);
  if (!game.ready) return <Waiting game={game} />;
  const topics = [...new Set(game.guides.map((g) => g.topic))];
  const shown = game.guides.filter((g) => !topic || g.topic === topic);
  return (
    <section>
      <h1>Guides</h1>
      <p class="lead">Short, original reads. Anything beyond your progress stays hidden until you get there.</p>
      <div class="chips" role="group" aria-label="Topic">
        {["", ...topics].map((t) => (
          <button type="button" key={t} aria-pressed={topic === t} onClick={() => setTopic(t)}>{t ? TOPICS[t] ?? t : "All"}</button>
        ))}
      </div>
      {game.guides.length === 0 && <p class="muted">There are no guides for this game yet.</p>}
      <ul class="list">
        {shown.map((g) => (
          <li key={g.id} class={g.hidden ? "is-hidden" : ""}>
            <A to={`/${game.manifest.id}/guides/${g.id}`}>
              <span class="badge"><Icon name={g.topic} /></span><strong>{g.title}</strong><span class="muted">{g.summary}</span>
              <span class="tags">
                <span>{TOPICS[g.topic] ?? g.topic}</span>
                {g.status === "draft" && <span class="warn-text">Draft</span>}
                {g.outdated && <span class="warn-text">Written for {g.gameVersion}</span>}
              </span>
            </A>
          </li>
        ))}
      </ul>
    </section>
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
