import { Blocks } from "@core/guide";
import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { Notice, Provenance, Redacted, useTitle, when } from "@core/ui";
import type { JSX } from "preact";
import { calendar, timeLeft, type NewsEvent, type NewsItem } from "./news";
import { isHidden, type PullGame, type PullView, type Words } from "./types";
import "./news.css";

const DAY = 86_400_000;

export function NewsPage({ game, params, words }: PageProps<PullView> & { words: Words }): JSX.Element {
  const item = game.view.news?.items.find((n) => n.id === params[0]);
  if (params[0]) return <Article game={game} item={item} words={words} />;
  return <Board game={game} words={words} />;
}

function Board({ game, words }: { game: PullGame; words: Words }): JSX.Element {
  useTitle("News and events");
  const { news } = game.view;
  const { running, soon } = calendar(news);
  return (
    <section>
      <h1>News and events</h1>
      {!news ? <p class="empty">No news yet. It appears after the next sync.</p> : (
        <>
          <p class="lead">Straight from the game's own notice board. Times are in your time zone, for the Europe server.</p>
          <h2>Running now</h2>
          {running.length === 0 && <p class="empty">Nothing with dates is running right now.</p>}
          <ul class="events running">{running.map((e, i) => <Event key={i} e={e} game={game} words={words} />)}</ul>
          {soon.length > 0 && <><h2>Coming up</h2><ul class="events">{soon.map((e, i) => <Event key={i} e={e} game={game} words={words} later />)}</ul></>}
          <h2>Notices</h2>
          <ul class="list">
            {news.items.filter((n) => !n.to || Date.parse(n.to) > Date.now()).map((n) => (
              <li key={n.id} class={n.partly ? "is-hidden" : ""}>
                <A to={`${words.base}/news/${n.id}`}><strong>{n.title}</strong>
                  <span class="tags"><span>{n.kind}</span><span>{day(n.from)}</span>{n.partly && <span>Partly beyond your trail</span>}</span></A>
              </li>
            ))}
          </ul>
          <p class="muted">{words.newsNote}</p>
        </>
      )}
      <Provenance source={game.index.sources.find((s) => s.name === "news")} version={news?.version ?? null} />
    </section>
  );
}

const day = (stamp: string): string => new Date(stamp).toLocaleDateString(undefined, { dateStyle: "medium" });

function Event({ e, game, words, later = false }: { e: NewsEvent; game: PullGame; words: Words; later?: boolean }): JSX.Element {
  const target = later ? e.from : e.to;
  const [count, unit] = target ? timeLeft(target).split(/ (?=\w+$)/) : [];
  const urgent = !later && e.to !== null && Date.parse(e.to) - Date.now() < 3 * DAY;
  const level = game.facts.level;
  const short = e.level !== undefined && typeof level === "number" && level < e.level;
  const done = e.to ? (Date.now() - Date.parse(e.from)) / (Date.parse(e.to) - Date.parse(e.from)) : 0;
  return (
    <li class={`panel event${urgent ? " urgent" : ""}`}>
      <p class="event-count num">{target ? <>{later && <small>in</small>}<b>{count}</b><small>{unit}{later ? "" : " left"}</small></> : <small>No end date</small>}</p>
      <div class="event-text">
        <h3>{isHidden(e.name) ? <Redacted node={e.name} game={game} inline /> : <A to={`${words.base}/news/${e.news}`}>{e.name}</A>}</h3>
        <p class="muted">
          {later && `From ${when(e.from)}`}{later && e.to && " · "}{e.to && `${later ? "until" : "Until"} ${when(e.to)}`}{e.until && (later ? ` · ${e.until[0]!.toLowerCase()}${e.until.slice(1)}` : e.until)}
          {e.level !== undefined && <span class={short ? "warn-text" : ""}> · {words.level} {e.level}{short && `, you're at ${level}`}</span>}
        </p>
        {!later && e.to && <div class="bar" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, done * 100))}%` }} /></div>}
      </div>
    </li>
  );
}

function Article({ game, item, words }: { game: PullGame; item: NewsItem | undefined; words: Words }): JSX.Element {
  useTitle(item?.title ?? "News");
  const back = <p><A to={`${words.base}/news`}>All news and events</A></p>;
  if (!item) return <section><h1>This notice is gone</h1><p>It's no longer on the game's notice board.</p>{back}</section>;
  return (
    <article class="guide">
      <p class="eyebrow">{item.kind} · {when(item.from)}</p>
      <h1>{item.title}</h1>
      {item.to && <p class="lead">Until {when(item.to)}</p>}
      {item.titleHidden && <Redacted node={item.titleHidden} game={game} />}
      {item.blocks.length === 0 && <Notice>There's nothing to read here apart from paid offers, which TrailNet leaves out.</Notice>}
      <Blocks blocks={item.blocks} game={game} />
      <Provenance source={game.index.sources.find((s) => s.name === "news")} version={game.view.news?.version ?? null} />
      {back}
    </article>
  );
}
