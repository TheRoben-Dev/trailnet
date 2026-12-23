import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { useApp, type LoadedGame } from "../core/app";
import { Icon } from "../core/icons";
import { A } from "../core/router";
import { light } from "../core/scene";
import { ago, useTitle } from "../core/ui";
import { nextStory, StoryCard } from "./lore";
import { sections, Waiting } from "./shell";

const HELLO = { dawn: "Good morning", day: "Hello", dusk: "Good evening", night: "Good evening" };

export function Home(): JSX.Element {
  const { games, store } = useApp();
  useTitle("TrailNet");
  if (!store.profile) return <FirstRun />;
  return (
    <section>
      <header class="hero">
        <p class="eyebrow">{HELLO[light()]}</p>
        <h1>Where to, {store.profile.name}?</h1>
      </header>
      <ul class="games">
        {games.map((g) => (
          <li key={g.manifest.id} data-game={g.manifest.id} style={{ "--accent": g.manifest.theme.accent }}>
            <h2><A to={`/${g.manifest.id}`}>{g.manifest.name}</A></h2>
            <Status game={g} />
            <nav aria-label={g.manifest.name}>{sections(g).map((s) => <A key={s.to} to={s.to}><Icon name={s.icon} />{s.title}</A>)}</nav>
          </li>
        ))}
      </ul>
      <Overview games={games} />
    </section>
  );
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

function Status({ game }: { game: LoadedGame }): JSX.Element {
  const done = game.progress.done.size;
  return (
    <p class="muted">
      {game.error ?? (game.index.version ? `Data updated ${ago(game.index.publishedAt)}` : "Waiting for the first sync")}
      {done > 0 && ` · ${done} ${done === 1 ? "mission" : "missions"} done`}
    </p>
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
      <p class="muted">Your profile keeps your characters and progress, and follows you to every device on your tailnet. There's no password, so anyone on the tailnet can open it.</p>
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
