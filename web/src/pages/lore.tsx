import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { LoadedGame } from "../core/app";
import { Blocks, headings } from "../core/guide";
import { Icon } from "../core/icons";
import { plain } from "../core/redact";
import { A } from "../core/router";
import type { RawTexts, SafeBlock, Shelf, Story, Video } from "../core/types";
import { Notice, Provenance, useTitle } from "../core/ui";
import { Missing, Waiting } from "./shell";

const read = (game: LoadedGame, story: Story): boolean => game.context.facts[`lore/${story.id}`] === true;
const visible = (shelf: Shelf): Story[] => (shelf.title === null ? [] : shelf.stories.filter((s) => !s.hidden));

/** How long a video is, like 5:43. */
const length = ({ seconds }: Video): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** The first story the player may read and hasn't finished. */
export function nextStory(game: LoadedGame): Story | undefined {
  return game.shelves.flatMap(visible).find((s) => !read(game, s));
}

export function StoryCard({ game, story }: { game: LoadedGame; story: Story }): JSX.Element {
  const done = read(game, story);
  return (
    <li>
      <A to={`/${game.manifest.id}/lore/${story.id}`}>
        <span class="badge"><Icon name={done ? "check" : story.video ? "video" : "lore"} /></span><strong>{story.title}</strong>
        {story.summary && <span class="muted">{story.summary}</span>}
        <span class="tags">
          <span>{story.video ? `Video ${length(story.video)}` : `${story.minutes} min`}</span>
          {done && <span>Finished</span>}
          {story.guide?.status === "draft" && <span class="warn-text">Written by AI, draft</span>}
        </span>
      </A>
    </li>
  );
}

/** One shelf, folded up until it's opened, because some hold more than a hundred texts. */
function ShelfList({ game, shelf, stories, start }: { game: LoadedGame; shelf: Shelf; stories: Story[]; start: boolean }): JSX.Element {
  const [open, setOpen] = useState(start);
  const done = stories.filter((s) => read(game, s)).length;
  return (
    <details class="chapter shelf" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary><h2>{shelf.title}</h2><span class="muted">{done > 0 ? `${done} of ${stories.length}` : stories.length}</span></summary>
      <p class="muted">{shelf.about}</p>
      {open && <ul class="list">{stories.map((s) => <StoryCard key={s.id} game={game} story={s} />)}</ul>}
    </details>
  );
}

export function LorePage({ game }: { game: LoadedGame }): JSX.Element {
  useTitle(`${game.manifest.name} lore`);
  const [query, setQuery] = useState("");
  if (!game.ready) return <Waiting game={game} />;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (s: Story): boolean => words.every((w) => `${s.title}\n${s.summary}`.toLowerCase().includes(w));
  const open = game.shelves.filter((s) => visible(s).length > 0);
  const all = open.flatMap(visible), done = all.filter((s) => read(game, s)).length;
  // Only a number, so the page doesn't say where the rest belongs.
  const later = game.shelves.flatMap((s) => s.stories).length - all.length;
  const next = nextStory(game);
  const found = open.map((shelf) => ({ shelf, stories: visible(shelf).filter(fits) })).filter((x) => x.stories.length > 0);
  return (
    <section>
      <h1>Lore</h1>
      <p class="lead">Books, letters and archives from the game itself{all.some((s) => s.video) && ", and its official short films"}, as far as you've come. Nothing here runs ahead of your trail.</p>
      {all.length > 0 && (
        <>
          <p class="lore-count">
            <span class="muted">{done} of {all.length} finished</span>
            {next && <A to={`/${game.manifest.id}/lore/${next.id}`} class="button primary">{done ? "Continue reading" : "Start reading"}</A>}
          </p>
          {all.length > 10 && (
            <div class="filters">
              <label class="find">Find<input type="search" value={query} placeholder="Title or subject" onInput={(e) => setQuery(e.currentTarget.value)} /></label>
            </div>
          )}
        </>
      )}
      {game.shelves.length === 0 && <p class="muted">There is nothing to read for this game yet.</p>}
      {found.map(({ shelf, stories }) => (
        <ShelfList key={`${shelf.id}/${words.length > 0}`} game={game} shelf={shelf} stories={stories} start={words.length > 0 || all.length <= 10} />
      ))}
      {words.length > 0 && found.length === 0 && <p class="muted">Nothing you can read yet matches that.</p>}
      {later > 0 && (
        <p class="notice lore-later">
          {later} more {later === 1 ? "waits" : "wait"} beyond your trail. {later === 1 ? "It opens" : "They open"} by themselves as you mark missions on the <A to={`/${game.manifest.id}/progress`}>Progress page</A>.
        </p>
      )}
    </section>
  );
}

/** Whether a text starts with a paragraph that can carry a large first letter, and not with a date or a heading. */
const opens = ([first]: SafeBlock[]): boolean => first?.t === "p" && !first.align && /^\p{L}.{100}/su.test(plain(first.c));

/** The blocks of a story. The game's own texts are loaded when one is opened, and hidden again as soon as progress says so. */
function useBlocks(game: LoadedGame, story: Story | undefined): SafeBlock[] | "loading" | null {
  const [texts, setTexts] = useState<RawTexts | "loading" | null>("loading");
  const own = story !== undefined && !story.guide && !story.hidden;
  useEffect(() => {
    if (!own) return;
    let here = true;
    void game.texts().then((t) => { if (here) setTexts(t); });
    return () => { here = false; };
  }, [own, story?.id, game.index]);
  if (!story) return null;
  if (story.guide) return story.guide.blocks;
  if (story.hidden) return [{ t: "hidden", key: story.id }];
  return texts === "loading" || !texts ? texts : game.show(story, texts);
}

/** What stands behind YouTube's frame, which is see-through until YouTube has something to show. That can take a while. */
function FilmLoading(): JSX.Element {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setSlow(true), 8000); return () => clearTimeout(timer); }, []);
  return (
    <p class="film-loading" role="status">
      <span class="film-spin" aria-hidden="true" />
      <span>{slow ? "Still waiting for YouTube…" : "Loading the video…"}</span>
    </p>
  );
}

/**
 * An official video, in place of its first picture: that comes from YouTube and can give the story away.
 * Nothing is asked of YouTube before the player presses play. YouTube only plays for a page that says where it is, and the
 * rest of TrailNet never does, so the frame has a referrer policy of its own. It sends the address of the server and no page.
 */
function Film({ video, title }: { video: Video; title: string }): JSX.Element {
  const [offline, setOffline] = useState(!navigator.onLine);
  const [playing, play] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const look = (): void => setOffline(!navigator.onLine);
    look(); // It may have changed since the first drawing.
    addEventListener("online", look);
    addEventListener("offline", look);
    return () => { removeEventListener("online", look); removeEventListener("offline", look); };
  }, []);
  return (
    <figure class="film">
      <div class="film-screen">
        {playing
          ? <>
            {!loaded && <FilmLoading />}
            <iframe onLoad={() => setLoaded(true)} title={title} src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&playsinline=1&rel=0`} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          </>
          : (
            <button type="button" disabled={offline} aria-label={`Play the video, ${length(video)}`} onClick={() => play(true)}>
              <span class="film-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.2v13.6L19 12 8 5.2Z" /></svg></span>
              <span>{offline ? "Needs an internet connection" : length(video)}</span>
            </button>
          )}
      </div>
      <figcaption class="muted">The official video, loaded from YouTube when you press play. <a href={`https://www.youtube.com/watch?v=${video.id}`} rel="noreferrer" target="_blank">Watch on YouTube</a></figcaption>
    </figure>
  );
}

export function StoryPage({ game, id }: { game: LoadedGame; id: string }): JSX.Element {
  const shelf = game.shelves.find((s) => s.stories.some((x) => x.id === id));
  const story = shelf?.stories.find((s) => s.id === id);
  useTitle(story?.title ?? "Lore");
  const blocks = useBlocks(game, story);
  if (!game.ready) return <Waiting game={game} />;
  if (!shelf || !story) return <Missing />;
  const base = `/${game.manifest.id}/lore`, done = read(game, story), { guide } = story;
  const order = game.shelves.flatMap(visible), after = shelf.stories.slice(shelf.stories.indexOf(story) + 1).find((s) => order.includes(s));
  const next = after ?? order.find((s) => s !== story && !read(game, s));
  const related = (guide?.related ?? []).flatMap((r) => order.filter((s) => s.id === r && s !== next));
  const toc = Array.isArray(blocks) ? headings(blocks) : [];
  return (
    <article class="story">
      <div class="story-progress" aria-hidden="true" />
      <header>
        <p class="eyebrow"><A to={base}>Lore</A>{shelf.title && !story.hidden && <> · {shelf.title}</>}</p>
        <h1>{story.title}</h1>
        {story.summary && <p class="lead">{story.summary}</p>}
        {!story.hidden && <p class="muted">{story.video && `${length(story.video)} video · `}{story.minutes} min read</p>}
      </header>
      {story.video && <Film key={story.id} video={story.video} title={story.title} />}
      {guide?.local && <Notice>This story comes from a local file on your server.</Notice>}
      {guide?.status === "draft" && !story.hidden && <Notice kind="warn">{story.video ? "The text below is a draft. It was written by AI and isn't reviewed by a person yet." : "Draft. Written by AI and not reviewed by a person yet."}</Notice>}
      {toc.length > 3 && (
        <details class="story-toc">
          <summary>In this story</summary>
          <ol>{toc.map((h) => <li key={h.id}><a href={`#${h.id}`}>{h.text}</a></li>)}</ol>
        </details>
      )}
      <div class={`story-text ${Array.isArray(blocks) && opens(blocks) ? "opens" : ""}`} aria-busy={blocks === "loading"}>
        {blocks === "loading" ? <p class="muted">Opening…</p>
          : blocks ? <Blocks blocks={blocks} game={game.context} />
          : <Notice kind="warn">This text isn't on your device yet. Open it once while you're connected to your server.</Notice>}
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
            {guide ? (
              <>
                <ul>{guide.sources.map((s) => <li key={s.label}>{s.url ? <a href={s.url} rel="noreferrer" target="_blank">{s.label}</a> : s.label}</li>)}</ul>
                <p class="muted">By {guide.author} · last reviewed {guide.reviewed} · game version {guide.gameVersion}</p>
              </>
            ) : (
              <>
                <p>The game's own text, © COGNOSPHERE.</p>
                <Provenance source={game.index.sources.find((s) => s.name === "lore")} version={game.version} />
              </>
            )}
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
