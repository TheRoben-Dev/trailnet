import type { JSX } from "preact";
import type { LoadedGame } from "../core/app";
import { Blocks, headings } from "../core/guide";
import { Icon } from "../core/icons";
import { minutes } from "../core/redact";
import { A } from "../core/router";
import type { SafeGuide, Shelf } from "../core/types";
import { Notice, Redacted, useTitle } from "../core/ui";
import { Missing, Waiting } from "./shell";

const read = (game: LoadedGame, story: SafeGuide): boolean => game.context.facts[`lore/${story.id}`] === true;
const visible = (shelf: Shelf): SafeGuide[] => shelf.stories.filter((s) => !s.hidden);

/** The first story the player may read and hasn't finished. */
export function nextStory(game: LoadedGame): SafeGuide | undefined {
  return game.shelves.flatMap(visible).find((s) => !read(game, s));
}

export function StoryCard({ game, story }: { game: LoadedGame; story: SafeGuide }): JSX.Element {
  const done = read(game, story);
  return (
    <li class={story.hidden ? "is-hidden" : ""}>
      <A to={`/${game.manifest.id}/lore/${story.id}`}>
        <span class="badge"><Icon name={done ? "check" : "lore"} /></span><strong>{story.title}</strong><span class="muted">{story.summary}</span>
        {!story.hidden && (
          <span class="tags">
            <span>{minutes(story)} min</span>
            {done && <span>Finished</span>}
            {story.status === "draft" && <span class="warn-text">Draft</span>}
          </span>
        )}
      </A>
    </li>
  );
}

export function LorePage({ game }: { game: LoadedGame }): JSX.Element {
  useTitle(`${game.manifest.name} lore`);
  if (!game.ready) return <Waiting game={game} />;
  const open = game.shelves.filter((s) => s.title !== null && visible(s).length > 0);
  // Everything that isn't open yet waits in one place, so the page doesn't say which shelf it belongs to.
  const later = game.shelves.flatMap((s) => s.stories.filter((x) => x.hidden || !open.includes(s)));
  const all = open.flatMap(visible), done = all.filter((s) => read(game, s)).length;
  const next = nextStory(game);
  return (
    <section>
      <h1>Lore</h1>
      <p class="lead">The history, the people and the places behind the game, retold to be read slowly. Every story keeps to what you've already lived through.</p>
      {all.length > 0 && (
        <p class="lore-count">
          <span class="muted">{done} of {all.length} {all.length === 1 ? "story" : "stories"} finished</span>
          {next && <A to={`/${game.manifest.id}/lore/${next.id}`} class="button primary">{done ? "Continue reading" : "Start reading"}</A>}
        </p>
      )}
      {game.shelves.length === 0 && <p class="muted">There are no stories for this game yet.</p>}
      {open.map((shelf) => (
        <section key={shelf.id} class="shelf">
          <h2>{shelf.title}</h2>
          <p class="muted">{shelf.about}</p>
          <ul class="list">{visible(shelf).map((s) => <StoryCard key={s.id} game={game} story={s} />)}</ul>
        </section>
      ))}
      {later.length > 0 && (
        <details class="chapter lore-later">
          <summary>Beyond your trail<span class="muted">{later.length} {later.length === 1 ? "story" : "stories"}</span></summary>
          <p class="pad muted">These open by themselves as you mark missions on the <A to={`/${game.manifest.id}/progress`}>Progress page</A>.</p>
          <ul class="list">{later.map((s) => <StoryCard key={s.id} game={game} story={s} />)}</ul>
        </details>
      )}
    </section>
  );
}

export function StoryPage({ game, id }: { game: LoadedGame; id: string }): JSX.Element {
  const shelf = game.shelves.find((s) => s.stories.some((x) => x.id === id));
  const story = shelf?.stories.find((s) => s.id === id);
  useTitle(story?.title ?? "Lore");
  if (!game.ready) return <Waiting game={game} />;
  if (!shelf || !story) return <Missing />;
  const base = `/${game.manifest.id}/lore`, done = read(game, story);
  const order = game.shelves.flatMap(visible), after = shelf.stories.slice(shelf.stories.indexOf(story) + 1).find((s) => !s.hidden);
  const next = after ?? order.find((s) => s !== story && !read(game, s));
  const related = story.related.flatMap((r) => order.filter((s) => s.id === r && s !== next));
  const toc = headings(story.blocks);
  return (
    <article class="story">
      <div class="story-progress" aria-hidden="true" />
      <header>
        <p class="eyebrow"><A to={base}>Lore</A>{shelf.title && <> · {shelf.title}</>}</p>
        <h1>{story.title}</h1>
        <p class="lead">{story.summary}</p>
        {!story.hidden && <p class="muted">{minutes(story)} min read</p>}
      </header>
      {story.local && <Notice>This story comes from a local file on your server.</Notice>}
      {story.status === "draft" && !story.hidden && <Notice kind="warn">Draft. Written by AI and not reviewed by a person yet.</Notice>}
      {toc.length > 3 && (
        <details class="story-toc">
          <summary>In this story</summary>
          <ol>{toc.map((h) => <li key={h.id}><a href={`#${h.id}`}>{h.text}</a></li>)}</ol>
        </details>
      )}
      <div class="story-text">
        {story.hidden
          ? story.blocks.map((b) => b.t === "hidden" && <Redacted key={b.key} node={b} game={game.context} />)
          : <Blocks blocks={story.blocks} game={game.context} />}
      </div>
      {!story.hidden && (
        <>
          <p class="story-end">
            <button type="button" aria-pressed={done} class={done ? "" : "primary"} onClick={() => game.context.set({ [`lore/${story.id}`]: done ? null : true })}>
              <Icon name="check" />{done ? "Finished" : "Mark as finished"}
            </button>
          </p>
          <footer class="guide-foot">
            <h2>Where this comes from</h2>
            <ul>{story.sources.map((s) => <li key={s.label}>{s.url ? <a href={s.url} rel="noreferrer" target="_blank">{s.label}</a> : s.label}</li>)}</ul>
            <p class="muted">By {story.author} · last reviewed {story.reviewed} · game version {story.gameVersion}</p>
          </footer>
        </>
      )}
      {(next || related.length > 0) && (
        <nav aria-label="More stories">
          <h2>Read next</h2>
          <ul class="list">{[...(next ? [next] : []), ...related].map((s) => <StoryCard key={s.id} game={game} story={s} />)}</ul>
        </nav>
      )}
    </article>
  );
}
