import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { Notice, Ring, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useMemo, useState } from "preact/hooks";
import { Credit, Empty, Picture, tone, type Game } from "./parts";
import { ELEMENTS } from "./roster";
import { Planner, SIZE, type Part, type Pick, type Squad } from "./teams";
import { isHidden, JOBS, type Activity, type View } from "./types";
import "../../shared/web/teams.css";

const GROUPS: Record<Activity["kind"], string> = { endgame: "Endgame", echo: "Echo of War bosses", cavern: "Caverns of Corrosion" };
const ANY = "any";
const day = (stamp: string): string => new Date(stamp).toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "UTC" });
/** The menu groups them already, so the name of the group isn't repeated. */
const short = (a: Activity): string => a.name.replace(/^(Echo of War|Cavern of Corrosion): /, "");

export function TeamsPage({ game }: PageProps<View>): JSX.Element {
  const { view } = game;
  useTitle("Teams");
  const [chosen, setChosen] = useState(view.activities.find((a) => a.kind === "endgame")?.id ?? ANY);
  const [stage, setStage] = useState<number | null>(null);
  const [custom, setCustom] = useState<string[]>([]);
  const [include, setInclude] = useState("");
  const [sustain, setSustain] = useState(false);
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const planner = useMemo(() => new Planner(view), [view]);
  const activity = view.activities.find((a) => a.id === chosen);
  const at = activity && (activity.stages.find((s) => s.stage === stage) ?? activity.stages[activity.stages.length - 1]);
  const sides = useMemo(() => at?.sides ?? [custom], [at, custom]);
  const plan = useMemo(() => planner.plan(sides, { skip, include: include || null, sustain }), [planner, sides, skip, include, sustain]);
  const name = (id: string): string => view.characters.get(id)?.name ?? id;

  if (planner.size < SIZE) {
    return (
      <section><h1>Teams</h1><p class="lead">Mark at least four characters you own, and this page picks teams from them for whatever you're about to fight.</p>
        <p class="row"><A class="button" to="/hsr/progress">Mark your characters</A><A class="button" to="/hsr/check">Import your showcase</A></p></section>
    );
  }
  const mine = [...view.characters.values()].filter((c) => (c.owned || c.shown) && !skip.has(c.id)).sort((a, b) => a.name.localeCompare(b.name));
  const leave = (id: string): void => { setSkip(new Set([...skip, id])); if (id === include) setInclude(""); };
  return (
    <section>
      <h1>Teams</h1>
      <p class="lead">Picked from the {mine.length} characters you own, for the enemies you're about to fight.</p>
      <div class="panel fields team-form">
        <label class="team-activity">Activity<select value={activity ? chosen : ANY} onChange={(e) => { setChosen(e.currentTarget.value); setStage(null); }}>
          <option value={ANY}>Any fight, choose the weaknesses</option>
          {(Object.keys(GROUPS) as Activity["kind"][]).map((kind) => {
            const list = view.activities.filter((a) => a.kind === kind);
            return list.length > 0 && <optgroup key={kind} label={GROUPS[kind]}>{list.map((a) => <option key={a.id} value={a.id}>{short(a)}</option>)}</optgroup>;
          })}
        </select></label>
        {activity && at && activity.stages.length > 1 && (
          <label>Stage<select value={String(at.stage)} onChange={(e) => setStage(Number(e.currentTarget.value))}>
            {[...activity.stages].reverse().map((s) => <option key={s.stage} value={String(s.stage)}>{s.stage}</option>)}</select></label>
        )}
        <label>Build around<select value={include} onChange={(e) => setInclude(e.currentTarget.value)}>
          <option value="">Anyone</option>{mine.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label class="check switch team-wide"><input type="checkbox" checked={sustain} onChange={(e) => setSustain(e.currentTarget.checked)} /><span>Always bring a healer or shielder</span></label>
        {!activity && (
          <div class="team-wide"><span id="weak-label">Enemies are weak to</span>
            <div class="chips" role="group" aria-labelledby="weak-label">{ELEMENTS.map((e) => (
              <button type="button" key={e} aria-pressed={custom.includes(e)} onClick={() => setCustom(custom.includes(e) ? custom.filter((x) => x !== e) : [...custom, e])}>{e}</button>
            ))}</div></div>
        )}
        {skip.size > 0 && (
          <div class="team-wide"><span id="skip-label">Left out. Choose one to bring them back</span>
            <div class="chips" role="group" aria-labelledby="skip-label">{[...skip].map((id) => (
              <button type="button" key={id} aria-label={`Bring back ${name(id)}`} onClick={() => setSkip(new Set([...skip].filter((x) => x !== id)))}>{name(id)} <span aria-hidden="true">×</span></button>
            ))}</div></div>
        )}
      </div>
      {activity && <About activity={activity} />}
      {sides.map((weak, i) => (
        <Side key={i} game={game} title={sides.length > 1 ? `Team ${i + 1}` : "Your team"} weak={weak} squad={plan.sides[i] ?? null} others={plan.others[i] ?? []} leave={leave}
          none={planner.leads.length === 0 ? "None of your characters has a team in the source as its damage dealer yet." : "No full team is left for this with these choices. Bring someone back, or loosen a choice above."} />
      ))}
      {view.hiddenActivities > 0 && <p class="muted">{view.hiddenActivities} more {view.hiddenActivities === 1 ? "activity is" : "activities are"} beyond your trail.</p>}
      <p class="muted">Points show how well a team fits by TrailNet's own rules. They don't predict damage or a clear. Who belongs together comes from teams the source simulates with.</p>
      <Credit game={game} name="builds" />
      {activity && <Credit game={game} name="activities" />}
    </section>
  );
}

function About({ activity }: { activity: Activity }): JSX.Element | null {
  if (activity.from && activity.to) {
    return Date.parse(activity.to) < Date.now()
      ? <Notice kind="warn">This cycle ended on {day(activity.to)}. There's no data for the current one until the next sync that has it.</Notice>
      : <p class="muted">This cycle runs from {day(activity.from)} to {day(activity.to)}. The weaknesses are the ones the game lists for each side.</p>;
  }
  if (activity.kind === "cavern" && !activity.listed) return <p class="muted">The game lists no weaknesses here. These are the ones at least half of the enemies share.</p>;
  return null;
}

function Side({ game, title, weak, squad, others, leave, none }: {
  game: Game; title: string; weak: string[]; squad: Squad | null; others: Squad[]; leave(id: string): void; none: string;
}): JSX.Element {
  return (
    <section class="team-side" aria-label={title}>
      <div class="team-title"><h2>{title}</h2>{weak.length > 0 && <p class="team-weak">Weak to {weak.map((e) => <span key={e} class={`e-${e.toLowerCase()}`}>{e}</span>)}</p>}</div>
      {squad ? <Card game={game} squad={squad} leave={leave} /> : <Empty>{none}</Empty>}
      {others.length > 0 && (
        <details><summary>{others.length} other {others.length === 1 ? "team" : "teams"} you could bring</summary>
          {others.map((s) => <Card key={s.picks[0]!.id} game={game} squad={s} leave={leave} />)}</details>
      )}
    </section>
  );
}

function Card({ game, squad, leave }: { game: Game; squad: Squad; leave(id: string): void }): JSX.Element {
  const { characters } = game.view;
  const lead = characters.get(squad.picks[0]!.id)!.name;
  return (
    <div class="panel squad">
      <ul class="squad-members">
        {squad.picks.map((p) => {
          const c = characters.get(p.id)!;
          return (
            <li key={p.id} class={`e-${c.element.toLowerCase()}`}>
              <A to={`/hsr/characters/${p.id}`} class="member"><Picture kind="character" id={p.id} name={c.name} size={64} class="round" />
                <span><strong>{c.name}</strong><small>{c.element}{p.matches && <b class="good-text"> · hits a weakness</b>}</small><small>{p.reason === "lead" ? "Lead" : JOBS[p.job]}{p.level !== null && ` · level ${p.level}`}</small></span></A>
              <p class="squad-why">{why(p, lead, (id) => characters.get(id)?.name ?? "someone")}</p>
              <button type="button" class="quiet" aria-label={`Leave out ${c.name}`} onClick={() => leave(p.id)}>Leave out</button>
            </li>
          );
        })}
      </ul>
      {!squad.sustain && <p class="warn-text">Nobody here heals or shields.</p>}
      <div class="squad-fit"><Ring score={squad.score} tone={tone(squad.score)} size="3.6rem"><b class="num" aria-hidden="true">{Math.round(squad.score)}</b></Ring>
        <details><summary><span class="visually-hidden">Fit {Math.round(squad.score)} of 100. </span>{squad.exact ? "Straight from the source" : "The closest you own to a team from the source"}</summary>
        <dl class="stats">
          <Points label="Close to a team from the source" part={squad.parts.team} />
          {squad.parts.weakness && <Points label="Elements the enemies are weak to" part={squad.parts.weakness} />}
          <Points label={`Levels${squad.picks.some((p) => p.level === null) ? ", unknown ones count as half" : ""}`} part={squad.parts.level} />
          <Points label={`Build checks${squad.picks.some((p) => p.build === null) ? ", unknown ones count as half" : ""}`} part={squad.parts.build} />
        </dl></details></div>
    </div>
  );
}

function Points({ label, part }: { label: string; part: Part }): JSX.Element {
  return <div><dt>{label}</dt><dd class="num">{part.points.toFixed(1)} of {part.max}</dd></div>;
}

function why(p: Pick, lead: string, name: (id: string) => string): string {
  const missing = p.for === null ? "" : isHidden(p.for) ? "someone beyond your trail" : name(p.for);
  switch (p.reason) {
    case "lead": return "The team is built around them.";
    case "source": return `The source plays them with ${lead}.`;
    case "same-lead": return `In place of ${missing}. Another ${lead} team in the source has them.`;
    case "same-path": return `In place of ${missing}, who walks the same path and has a similar job.`;
    case "same-job": return `In place of ${missing}, with a similar job.`;
    case "path-only": return `In place of ${missing}. Same path, but a different job.`;
    case "filler": return `Fills the place of ${missing}. Nobody left fits it well.`;
  }
}
