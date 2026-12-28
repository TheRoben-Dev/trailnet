import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { ago, Notice, useTitle, when } from "@core/ui";
import type { JSX } from "preact";
import { useCallback, useEffect, useState } from "preact/hooks";
import { Picture, useNow } from "./parts";
import type { Activity, Game, RawLive, Seal, View } from "./types";
import { left, weekEnd, weekKey, weekMark, xurComes } from "./view";

const ERRORS: Record<string, string> = {
  bad_key: "Bungie didn't accept the server's key.", rate_limited: "Bungie wants TrailNet to slow down.", unavailable: "Bungie's servers aren't answering. That's normal during maintenance.",
  changed: "Bungie answered in a form TrailNet can't read yet.",
};

export function Week({ game }: PageProps<View>): JSX.Element {
  useTitle("This week");
  const now = useNow(30_000), [raw, setRaw] = useState<RawLive | null>(null), [error, setError] = useState<string | null>(null);
  const ask = useCallback(async () => {
    try {
      const response = await fetch("/api/games/destiny2/live"), body = (await response.json()) as RawLive & { error?: string };
      if (response.ok) { setRaw(body); setError(null); } else setError(body.error ?? "unavailable");
    } catch {
      setError("offline");
    }
  }, []);
  const mark = weekMark(now);
  useEffect(() => { void ask(); }, [ask, mark]);
  const live = raw && game.view.live(raw), here = now >= xurComes(now), reset = weekEnd(now), { raids, dungeons } = game.view.week;
  const featured = raids.filter((r) => live?.raids.includes(r.id));
  return (
    <section>
      <h1>This week</h1>
      <p class="lead">Everything weekly starts over in <span class="num">{left(reset, now)}</span>, on {when(new Date(reset).toISOString())}.</p>
      {error && error !== "no_key" && <Notice kind="warn">{ERRORS[error] ?? "Bungie can't be reached right now."} Your lists and the times still work.</Notice>}
      <div class="panel aims-top d2-xur">
        <div><p class="eyebrow">Xûr</p><h2>{here ? "He's here" : `Back in ${left(xurComes(now), now)}`}</h2>
          <p>{here ? `He leaves with the weekly reset, in ${left(reset, now)}.` : `He comes every Friday, this time on ${when(new Date(xurComes(now)).toISOString())}.`}</p></div>
        {here && live?.xur && <Stock game={game} stock={live.xur} />}
      </div>
      {featured.length > 0 && <><h2>With a weekly challenge</h2><p class="muted">Bungie lists these raids this week.</p><Ticks game={game} list={featured} mark={mark} /></>}
      <h2>Raids</h2>
      <p class="muted">Tick what you've finished. The ticks clear themselves with the weekly reset.</p>
      <Ticks game={game} list={raids.filter((r) => !featured.includes(r))} mark={mark} />
      <h2>Dungeons</h2>
      <Ticks game={game} list={dungeons} mark={mark} />
      {error === "no_key" && <p class="muted">With a free key from Bungie, this page also shows what Xûr sells and which raids have a weekly challenge. <A to="/destiny2/sync">Add the key</A></p>}
      {raw && <p class="provenance">Source: <a href="https://www.bungie.net" rel="noreferrer" target="_blank">Bungie</a> · asked {ago(raw.fetchedAt)}</p>}
    </section>
  );
}

function Stock({ game, stock }: { game: Game; stock: NonNullable<ReturnType<View["live"]>["xur"]> }): JSX.Element {
  const missing = stock.filter((e) => !e.done);
  return (
    <div class="d2-stock">
      <p><strong>{stock.length === 0 ? "No Exotic you can look up here this time." : missing.length === 0 ? "You have every Exotic he sells." : `${missing.length} of his Exotics ${missing.length === 1 ? "is" : "are"} missing from your collection.`}</strong></p>
      <ul>{[...missing, ...stock.filter((e) => e.done)].map((e) => <li key={e.id}><A to={`/destiny2/exotics/${e.id}`}><Picture game={game} icon={e.icon} name={e.name} />{e.name}{e.done && <small>You have it</small>}</A></li>)}</ul>
    </div>
  );
}

const standing = (seal: Seal): string => seal.earned ? seal.title : `${seal.done} of ${seal.total}`;

function Ticks({ game, list, mark }: { game: Game; list: Activity[]; mark: string }): JSX.Element {
  return (
    <ul class="d2-week">{list.map((a) => {
      const done = game.facts[weekKey(a.id)] === mark, seal = game.view.seals.find((s) => s.id === a.seal);
      return (
        <li key={a.id} class={done ? "done" : ""}>
          <label class="check"><input type="checkbox" checked={done} onChange={(e) => game.set({ [weekKey(a.id)]: e.currentTarget.checked ? mark : null })} /><span><strong>{a.name}</strong><small>{a.place}</small></span></label>
          {seal && <A to={`/destiny2/titles/${seal.id}`} aria-label={`${standing(seal)}, title for ${a.name}`}>{standing(seal)}</A>}
        </li>
      );
    })}</ul>
  );
}
