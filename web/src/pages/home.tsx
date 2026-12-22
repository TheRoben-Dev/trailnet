import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { useApp, type LoadedGame } from "../core/app";
import { A } from "../core/router";
import { ago, useTitle } from "../core/ui";
import { Waiting } from "./shell";

export function Home(): JSX.Element {
  const { games, store } = useApp();
  useTitle("TrailNet");
  if (!store.profile) return <FirstRun />;
  return (
    <section>
      <h1>Where to, {store.profile.name}?</h1>
      <ul class="games">
        {games.map((g) => (
          <li key={g.manifest.id} style={{ "--accent": g.manifest.theme.accent }}>
            <A to={`/${g.manifest.id}`}><h2>{g.manifest.name}</h2><Status game={g} /></A>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Status({ game }: { game: LoadedGame }): JSX.Element {
  const done = game.progress.done.size;
  return (
    <p class="muted">
      {game.error ?? (game.index.version ? `Data updated ${ago(game.index.publishedAt)}` : "Waiting for the first sync")}
      {done > 0 && ` · ${done} missions done`}
    </p>
  );
}

export function FirstRun(): JSX.Element {
  const { store } = useApp();
  const [name, setName] = useState("");
  return (
    <section class="narrow">
      <h1>Start your trail</h1>
      <p>A profile keeps your characters and story progress. It follows you to every device on your tailnet. There is no password: anyone on the tailnet can open it.</p>
      <form class="row" data-unsaved={name ? "" : undefined} onSubmit={(e) => { e.preventDefault(); if (name.trim()) store.create(name); }}>
        <label class="grow">Profile name
          <input value={name} maxLength={40} required onInput={(e) => setName(e.currentTarget.value)} />
        </label>
        <button class="primary">Create profile</button>
      </form>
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
  return (
    <section>
      <h1>{game.manifest.name}</h1>
      {!game.ready && <Waiting game={game} />}
      {game.ready && has.includes("progress") && (
        game.progress.done.size === 0
          ? <p class="lead">Tell TrailNet how far you are, and it hides everything beyond that. <A to={`/${game.manifest.id}/progress`}>Set your progress</A></p>
          : next[0] && <p class="lead">Next on your trail: <A to={`/${game.manifest.id}/progress`}>{next[0].title}</A></p>
      )}
      {game.ready && Summary && <Summary game={game.context} />}
      {game.ready && has.includes("guides") && game.guides.some((g) => !g.hidden) && (
        <><h2>Guides</h2>
          <ul class="list">
            {game.guides.filter((g) => !g.hidden).slice(0, 5).map((g) => (
              <li key={g.id}><A to={`/${game.manifest.id}/guides/${g.id}`}><strong>{g.title}</strong><span class="muted">{g.summary}</span></A></li>
            ))}
          </ul></>
      )}
    </section>
  );
}
