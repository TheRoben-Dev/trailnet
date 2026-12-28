import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { NumberField, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { daysUntil, LAST, nextSeason, weekday } from "./calc";
import { Empty, Pixels, source, title } from "./parts";
import { hours, soon, thingTo, todos } from "./todos";
import { SEASONS, type Game, type View } from "./types";
import { biting, NOW } from "./view";

export function headline(view: View): string {
  const { now } = view, on = view.festivals.find((f) => f.season === now.season && f.from <= now.day && now.day <= f.to);
  const next = [...view.festivals].sort((a, b) => daysUntil(now, a.season, a.from) - daysUntil(now, b.season, b.from))[0];
  const the = (name: string): string => (/^(Spirit's|Squid)/.test(name) ? name : `The ${name}`);
  return on ? `${the(on.name)} is today.` : next ? `${the(next.name)} is ${soon(daysUntil(now, next.season, next.from))}.` : "";
}

const SHOWN = 6;
export function TodayPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Today");
  const { view } = game, { now } = view, list = todos(view), fish = biting(view), [all, showAll] = useState(false);
  const wake = (): void => { const last = now.day === LAST; game.set({ [NOW.day]: last ? 1 : now.day + 1, [NOW.season]: last ? nextSeason(now.season) : now.season, [NOW.year]: last && now.season === "winter" ? now.year + 1 : now.year, [NOW.rain]: false }); };
  if (!view.ready) return <Empty name="Today" />;
  return (
    <section>
      <h1>Today</h1>
      <p class="lead">{weekday(now.day)}, {now.season} {now.day}, year {now.year}. {headline(view)}</p>
      <div class="sdv-date">
        <label>Season<select value={now.season} onChange={(e) => game.set({ [NOW.season]: e.currentTarget.value })}>{SEASONS.map((s) => <option key={s} value={s}>{title(s)}</option>)}</select></label>
        <label>Day<NumberField min={1} max={LAST} value={String(now.day)} onChange={(e) => game.set({ [NOW.day]: Math.min(LAST, Math.max(1, Math.round(Number(e.currentTarget.value)) || 1)) })} /></label>
        <label>Year<NumberField min={1} max={999} value={String(now.year)} onChange={(e) => game.set({ [NOW.year]: Math.min(999, Math.max(1, Math.round(Number(e.currentTarget.value)) || 1)) })} /></label>
        <label class="check switch"><input type="checkbox" checked={now.rain} onChange={(e) => game.set({ [NOW.rain]: e.currentTarget.checked })} /><span>It's raining</span></label>
        <button type="button" onClick={wake}>Next day</button>
      </div>
      <div class="sdv-cols">
        <Calendar key={now.season} game={game} />
        <div class="panel">
          <h2>Before {now.season} ends</h2>
          {list.length > 0 ? <ul class="sdv-rows">{(all ? list : list.slice(0, SHOWN)).map((t) => <li key={t.key}><A to={t.to}><Pixels game={game} image={t.image} name={t.title} /><span><strong>{t.title}</strong><span class="muted">{t.text}</span></span></A></li>)}</ul>
            : <p class="empty">Nothing here leaves with this season. Enjoy the quiet.</p>}
          {!all && list.length > SHOWN && <button type="button" class="quiet" onClick={() => showAll(true)}>{list.length - SHOWN} more</button>}
        </div>
      </div>
      <h2>Biting today</h2>
      <p class="muted">Fish you haven't caught that take the bait in {now.season}, {now.rain ? "in the rain" : "on a dry day"}. The ones with the fewest seasons come first.</p>
      {fish.length > 0 ? <ul class="sdv-rows sdv-wide">{fish.map((t) => <li key={t.id}><A to={thingTo(t)}><Pixels game={game} image={t.image} name={t.name} /><span><strong>{t.name}</strong><span class="muted">{[t.where.join(", "), t.time && hours(t.time)].filter(Boolean).join(" · ")}</span></span></A></li>)}</ul>
        : <p class="empty">You've caught everything that bites today. {now.rain ? "Try a dry day." : "Rain brings others."}</p>}
      {source(game)}
    </section>
  );
}

function Calendar({ game }: { game: Game }): JSX.Element {
  const { view } = game, { now } = view, [season, show] = useState(now.season), [picked, pick] = useState(now.day);
  const on = (day: number): { people: View["people"]; events: View["festivals"] } => ({ people: view.people.filter((p) => p.season === season && p.day === day), events: view.festivals.filter((f) => f.season === season && f.from <= day && day <= f.to) });
  const chosen = on(picked), here = season === now.season;
  return (
    <div class="panel">
      <div class="sdv-turn">
        <button type="button" aria-label="The season before" onClick={() => show(SEASONS[(SEASONS.indexOf(season) + 3) % 4]!)}>‹</button>
        <h2 aria-live="polite">{title(season)}</h2>
        <button type="button" aria-label="The season after" onClick={() => show(nextSeason(season))}>›</button>
      </div>
      <div class="sdv-cal">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, n) => <span key={n} class="head" aria-hidden="true">{d}</span>)}
        {Array.from({ length: LAST }, (_, n) => n + 1).map((day) => {
          const { people, events } = on(day), said = [...events.map((e) => e.name), ...people.map((p) => `${p.name}'s birthday`)].join(", ");
          return (
            <button key={day} type="button" class={[here && day < now.day && "past", here && day === now.day && "now"].filter(Boolean).join(" ")} aria-pressed={picked === day} aria-label={`${title(season)} ${day}${said ? `: ${said}` : ""}`} onClick={() => pick(day)}>
              <span class="num">{day}</span>{events.length > 0 && <i class="sdv-flag" />}{people[0] && <Pixels game={game} image={people[0].image} name={people[0].name} />}
            </button>
          );
        })}
      </div>
      <div class="sdv-picked" role="status">
        <strong>{title(season)} {picked}</strong>
        {chosen.events.map((e) => <p key={e.name}>{e.name}{e.to > e.from && `, until ${season} ${e.to}`}</p>)}
        {chosen.people.map((p) => <p key={p.id}><A to={`/stardew/villagers/${p.id}`}>{p.name}</A>'s birthday.{p.loves.length > 0 && ` Loves ${p.loves.slice(0, 4).join(", ")}.`}</p>)}
        {chosen.events.length + chosen.people.length === 0 && <p class="muted">An ordinary {weekday(picked)}.</p>}
      </div>
    </div>
  );
}
