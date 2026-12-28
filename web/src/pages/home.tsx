import type { JSX, RefObject } from "preact";
import { useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { useApp, type LoadedGame } from "../core/app";
import { Icon } from "../core/icons";
import { A } from "../core/router";
import { light } from "../core/scene";
import type { Dated, Glance, Value } from "../core/types";
import { ago, useTitle } from "../core/ui";
import { nextStory, StoryCard } from "./lore";
import { sections, Waiting } from "./shell";

const HELLO = { dawn: "Good morning", day: "Hello", dusk: "Good evening", night: "Good evening" };

export function Home(): JSX.Element {
  const { games: every, store } = useApp();
  useTitle("TrailNet");
  const all = useMemo(() => every.map((game) => ({ game, glance: glanceOf(game) })), [every]);
  const facts = store.facts("core"), cards = pinnedFirst(all, facts), games = cards.map((c) => c.game);
  const shelf = useGlide(games.map((g) => g.manifest.id).join());
  if (!store.profile) return <FirstRun />;
  return (
    <section>
      <header class="hero">
        <p class="eyebrow">{HELLO[light()]}</p>
        <h1>Where to, {store.profile.name}?</h1>
      </header>
      <div class="start">
        <div>
          <ul class="games" ref={shelf}>
            {cards.map(({ game, glance }) => <Card key={game.manifest.id} game={game} glance={glance} pinned={pinnedAt(facts, game) > 0} />)}
            {games.length % 2 === 1 && <ComingUp cards={cards} />}
          </ul>
          {/* On a row of its own it's only as tall as its list. In the cards' grid it would be as tall as they are. */}
          {games.length % 2 === 0 && <ul class="games"><ComingUp cards={cards} /></ul>}
        </div>
        <Feed cards={cards} />
      </div>
      <Reading games={games} />
      <Overview games={games} />
    </section>
  );
}

/** When the player pinned the game, or 0. The time is kept so that several pinned games stay in the order they were pinned. */
function pinnedAt(facts: Record<string, Value>, game: LoadedGame): number {
  const at = facts[`pin/${game.manifest.id}`];
  return typeof at === "number" ? at : 0;
}
function pinnedFirst(cards: CardData[], facts: Record<string, Value>): CardData[] {
  const at = (c: CardData): number => pinnedAt(facts, c.game) || Infinity;
  return cards.toSorted((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)));
}

/** Lets the cards slide to their new places when the order changes, so it's clear where a pinned one went. */
function useGlide(order: string): RefObject<HTMLUListElement | null> {
  const shelf = useRef<HTMLUListElement>(null), before = useRef({ order, places: new Map<Element, DOMRect>(), focus: null as Element | null, y: 0 });
  const now = [...shelf.current?.children ?? []];
  // Read while drawing, which is the last moment the cards are still where they were.
  if (before.current.order !== order) before.current = { order, places: new Map(now.map((e) => [e, e.getBoundingClientRect()])), focus: document.activeElement, y: scrollY };
  useLayoutEffect(() => {
    const { places, focus, y: top } = before.current;
    if (places.size === 0) return;
    // Moving a card in the page takes the focus away from its button, and giving it back can scroll there. Stay here instead, so
    // that several games can be pinned in a row.
    if (focus instanceof HTMLElement && focus !== document.activeElement && shelf.current?.contains(focus)) focus.focus({ preventScroll: true });
    scrollTo({ top, behavior: "instant" });
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const [card, was] of places) {
      const is = card.getBoundingClientRect(), x = was.x - is.x, y = was.y - is.y;
      if (x || y) card.animate({ translate: [`${x}px ${y}px`, "0 0"] }, { duration: 380, easing: "cubic-bezier(.2, .8, .2, 1)" });
    }
  }, [order]);
  return shelf;
}

/** How far the player is in each game's achievements. The totals count hidden ones too, which gives nothing away. */
function Overview({ games }: { games: LoadedGame[] }): JSX.Element | null {
  const shown = games.flatMap((g) => (g.ready && g.achievements ? [{ game: g, a: g.achievements }] : []));
  if (shown.length === 0) return null;
  const done = shown.reduce((n, s) => n + s.a.done, 0);
  return (
    <><h2>Achievements</h2>
      <div class="panel earned">
        <p>{done === 0 ? "None yet. Tick what you have, or let Steam fill them in for games you play there." : <><strong class="num">{done.toLocaleString("en")}</strong> earned across your games</>}</p>
        <ul>
          {shown.map(({ game, a }) => (
            <li key={game.manifest.id} style={{ "--accent": game.manifest.theme.accent, "--share": String(a.total ? a.done / a.total : 0) }}>
              <A to={`/${game.manifest.id}/achievements`}>{game.manifest.name}</A><span class="muted num">{a.done.toLocaleString("en")} of {a.total.toLocaleString("en")}</span>
            </li>
          ))}
        </ul>
      </div></>
  );
}

const NOTHING: Glance = { pictures: [], lines: [], dates: [], updates: [] };
interface CardData { game: LoadedGame; glance: Glance }

/** What the module says, filled up to two lines with what every game has. */
function glanceOf(game: LoadedGame): Glance {
  const { module, manifest: { id, capabilities: has }, progress, achievements: a, guides } = game;
  if (!game.ready) return NOTHING;
  let own = NOTHING;
  try {
    own = module.glance?.(game.context) ?? own;
  } catch (e) {
    console.error(`${id} has no card`, e);
  }
  const open = guides.filter((g) => !g.hidden).length;
  const lines = [
    ...(has.includes("progress") && progress.data.points.length > 0 && progress.done.size === 0 ? [{ label: "Start here", text: "Say how far you are", to: `/${id}/progress` }] : []),
    ...own.lines,
    ...(a ? [{ label: "Achievements", text: `${a.done} of ${a.total}`, to: `/${id}/achievements` }] : []),
    ...(has.includes("guides") ? [{ label: "Guides", text: `${open} to read`, to: `/${id}/guides` }] : []),
  ];
  return { ...own, lines: lines.slice(0, 2) };
}

/** The same shape for every game. Only colours, the title's font and the content are the game's own. */
function Card({ game, glance, pinned }: CardData & { pinned: boolean }): JSX.Element {
  const { store } = useApp();
  const { id, name, theme } = game.manifest, all = sections(game);
  return (
    <li data-game={id} style={{ "--accent": theme.accent }}>
      <Cover pictures={glance.pictures} focus={glance.focus} />
      <h2><A to={`/${id}`}>{name}</A></h2>
      <button type="button" class="pin" aria-pressed={pinned} aria-label={`Pin ${name} to the top`} title={pinned ? "Unpin" : "Pin to the top"} onClick={() => store.set("core", { [`pin/${id}`]: pinned ? null : Date.now() })}><Icon name="pin" /></button>
      <Status game={game} />
      <ul class="now">{glance.lines.map((l) => <li key={l.to}><A to={l.to}><small>{l.label}</small><strong>{l.text}</strong></A></li>)}</ul>
      <nav aria-label={name}>
        {all.slice(0, 3).map((s) => <A key={s.to} to={s.to}><Icon name={s.icon} /><span>{s.title}</span></A>)}
        <A to={`/${id}`}><Icon name="more" /><span>All {all.length}<span class="visually-hidden"> pages of {name}</span></span></A>
      </nav>
    </li>
  );
}

/** Not every picture has a source, so the next one takes the place of one that's missing. */
function Cover({ pictures, focus }: { pictures: string[]; focus?: string | undefined }): JSX.Element {
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set());
  return (
    <div class="cover" aria-hidden="true">
      {pictures.filter((p) => !missing.has(p)).slice(0, 3).map((src) => <img key={src} src={src} alt="" style={focus ? { objectPosition: focus } : undefined} onError={() => setMissing((m) => new Set([...m, src]))} />)}
    </div>
  );
}

function Status({ game }: { game: LoadedGame }): JSX.Element {
  const done = game.progress.done.size;
  return (
    <p class="muted">
      {game.error ?? (game.index.version ? `Data updated ${ago(game.index.publishedAt)}` : "Waiting for the first sync")}
      {done > 0 && ` · ${done} ${done === 1 ? "mission" : "missions"} done`}
    </p>
  );
}

/** Everything with a date, the first to end on top. It takes the room that's left beside the cards. */
function ComingUp({ cards }: { cards: CardData[] }): JSX.Element {
  const now = Date.now();
  const soonest = <T extends Dated>(list: T[]): T[] => list.filter((d) => Date.parse(d.at) > now).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  // A few from each game, so that one with many events leaves room for the others.
  const dates = soonest(cards.flatMap(({ game, glance }) => soonest(glance.dates).slice(0, 3).map((d) => ({ ...d, game })))).slice(0, 6);
  return (
    <li class="soon">
      <h2>Coming up</h2>
      {dates.length === 0 ? <p class="muted">Nothing ends soon in what you've unlocked so far. Events and banners show up here.</p> : (
        <ol>
          {dates.map((d) => (
            <li key={`${d.game.manifest.id}/${d.name}/${d.at}`} style={{ "--accent": d.game.manifest.theme.accent }}>
              <A to={d.to}><span class="left num">{until(d.at, now)}</span><span><strong>{d.name}</strong><small>{d.verb} {moment(d.at)} · {d.game.manifest.name}</small></span></A>
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

/** What was added in each game, the newest first. The player picks the games, and every device follows. */
function Feed({ cards }: { cards: CardData[] }): JSX.Element | null {
  const { store } = useApp();
  const facts = store.facts("core"), able = cards.filter((c) => c.glance.updates.length > 0);
  if (able.length === 0) return null;
  const on = (id: string): boolean => facts[`feed/${id}`] !== false;
  const items = able.filter((c) => on(c.game.manifest.id)).flatMap(({ game, glance }) => glance.updates.map((u) => ({ ...u, game })))
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
  return (
    <section class="panel feed" aria-labelledby="feed">
      <h2 id="feed">What's new</h2>
      <div class="chips" role="group" aria-label="Games in the feed">
        {able.map(({ game: { manifest: { id, name, theme } } }) => (
          <button type="button" key={id} style={{ "--accent": theme.accent }} aria-pressed={on(id)} onClick={() => store.set("core", { [`feed/${id}`]: !on(id) })}>{on(id) && <Icon name="check" />}{name}</button>
        ))}
      </div>
      {items.length === 0 && <p class="muted">Pick a game above to see what was added to it.</p>}
      <ol>
        {items.map((u) => (
          <li key={`${u.game.manifest.id}/${u.id}`} style={{ "--accent": u.game.manifest.theme.accent }}>
            <p class="from"><strong>{u.game.manifest.name}</strong> · {day(u.at)}</p>
            <h3>{u.to.startsWith("/") ? <A to={u.to}>{u.title}</A> : <a href={u.to} rel="noreferrer" target="_blank">{u.title}</a>}</h3>
            {u.added.length > 0 && <ul>{u.added.map((x) => <li key={x.label ?? x.text}>{x.label && <strong>{x.label}: </strong>}{x.text}</li>)}</ul>}
          </li>
        ))}
      </ol>
    </section>
  );
}
/** Without the year: what's coming up is never far off, and the short form fits on one line. */
const moment = (stamp: string): string => new Date(stamp).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const day = (stamp: string): string => new Date(stamp).toLocaleDateString(undefined, { dateStyle: "medium" });

/** "5 h" or "12 d", where there's room for no more. */
function until(at: string, now: number): string {
  const hours = (Date.parse(at) - now) / 3_600_000;
  return hours < 1 ? "<1 h" : hours < 48 ? `${Math.floor(hours)} h` : `${Math.floor(hours / 24)} d`;
}

/** One thing to read from each game, another one every day. */
function Reading({ games }: { games: LoadedGame[] }): JSX.Element | null {
  const day = Math.floor(Date.now() / 86_400_000);
  const picks = games.flatMap((game) => {
    const open = game.guides.filter((g) => !g.hidden), guide = open[day % open.length];
    return guide ? [{ game, guide }] : [];
  });
  if (picks.length === 0) return null;
  return (
    <><h2>Something to read</h2>
      <ul class="list reading">
        {picks.map(({ game, guide }) => (
          <li key={game.manifest.id} style={{ "--accent": game.manifest.theme.accent }}>
            <A to={`/${game.manifest.id}/guides/${guide.id}`}><span class="badge"><Icon name={guide.topic} /></span><small>{game.manifest.name}</small><strong>{guide.title}</strong><span class="muted">{guide.summary}</span></A>
          </li>
        ))}
      </ul></>
  );
}

export function FirstRun(): JSX.Element {
  const { store } = useApp();
  const [name, setName] = useState("");
  return (
    <section class="first-run">
      <header class="hero">
        <h1>Welcome to TrailNet</h1>
        <p class="lead">Your companion for builds, maps, checklists and guides. It never shows you story you haven't reached.</p>
      </header>
      <div class="panel">
      <h2>What should we call you?</h2>
      <form class="row" data-unsaved={name ? "" : undefined} onSubmit={(e) => { e.preventDefault(); if (name.trim()) store.create(name); }}>
        <label class="grow">Profile name
          <input value={name} maxLength={40} required onInput={(e) => setName(e.currentTarget.value)} />
        </label>
        <button class="primary">Create profile</button>
      </form>
      <p class="muted">Your profile keeps your characters and progress, and follows you to every device on your tailnet. Anyone on the tailnet can open it, until you turn on accounts under Settings.</p>
      </div>
      {store.profiles.length > 0 && (
        <><h2>Or continue as</h2>
          <div class="row">{store.profiles.map((p) => <button type="button" key={p.id} onClick={() => store.select(p.id)}>{p.name}</button>)}</div></>
      )}
    </section>
  );
}

export function GameHome({ game }: { game: LoadedGame }): JSX.Element {
  const { store } = useApp();
  useTitle(game.manifest.name);
  if (!store.profile) return <FirstRun />;
  const Summary = game.module.Summary;
  const has = game.manifest.capabilities;
  const next = game.progress.data.points.filter((p) => p.kind === "main" && !game.progress.done.has(p.id) && game.progress.available(p));
  const story = has.includes("lore") ? nextStory(game) : undefined;
  return (
    <section>
      <header class="hero">
        <p class="eyebrow">{game.manifest.name}</p>
        <h1>{HELLO[light()]}, {store.profile.name}</h1>
        {game.ready && next[0] && game.progress.done.size > 0 && <p class="lead">Next on your trail: <A to={`/${game.manifest.id}/progress`}>{next[0].title}</A></p>}
      </header>
      {!game.ready && <Waiting game={game} />}
      {game.ready && has.includes("progress") && game.progress.done.size === 0 && (
        <div class="panel welcome">
          <h2>How far into the story are you?</h2>
          <p>Until you say, TrailNet plays it safe and hides characters, places and guides that could spoil something.</p>
          <A to={`/${game.manifest.id}/progress`} class="button primary">Set your progress</A>
        </div>
      )}
      {game.ready && Summary && <Summary game={game.context} />}
      {game.ready && (story || has.includes("guides") && game.guides.some((g) => !g.hidden)) && (
        <><h2>Worth a read</h2>
          <ul class="list">
            {game.guides.filter((g) => !g.hidden).slice(0, 3).map((g) => (
              <li key={g.id}><A to={`/${game.manifest.id}/guides/${g.id}`}><span class="badge"><Icon name={g.topic} /></span><strong>{g.title}</strong><span class="muted">{g.summary}</span></A></li>
            ))}
            {story && <StoryCard game={game} story={story} />}
          </ul></>
      )}
      <h2>Everything here</h2>
      <ul class="shortcuts">
        {sections(game).map((s) => <li key={s.to}><A to={s.to}><span class="badge"><Icon name={s.icon} /></span><span><strong>{s.title}</strong>{s.about && <small>{s.about}</small>}</span></A></li>)}
      </ul>
    </section>
  );
}
