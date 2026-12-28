import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { Ring, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useMemo, useState } from "preact/hooks";
import { Credit, Empty, Picture, tone, type Game } from "./parts";
import { ELEMENTS } from "./roster";
import { JOBS, owned, Planner, SIDES, SIZE, type Link, type Part, type Pick, type Squad } from "./teams";
import type { View } from "./types";
import "../../shared/web/teams.css";

const ANY = "any";

export function TeamsPage({ game }: PageProps<View>): JSX.Element {
  const { view } = game;
  useTitle("Teams");
  const [chosen, setChosen] = useState(ANY);
  const [count, setCount] = useState(1);
  const [custom, setCustom] = useState<string[][]>(() => Array.from({ length: SIDES }, () => []));
  const [include, setInclude] = useState("");
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const planner = useMemo(() => new Planner(view), [view]);
  const stage = view.stages.find((s) => s.id === chosen);
  const sides = useMemo(() => (stage ? [stage.weak] : custom.slice(0, count)), [stage, custom, count]);
  const plan = useMemo(() => planner.plan(sides, { skip, include: include || null }), [planner, sides, skip, include]);
  const name = (id: string): string => view.characters.get(id)?.name ?? id;

  if (planner.size < SIZE) {
    return (
      <section><h1>Teams</h1><p class="lead">Mark at least three agents you own, and this page picks squads from them for whatever you're about to fight.</p>
        <p class="row"><A class="button" to="/zzz/progress">Mark your agents</A><A class="button" to="/zzz/check">Import your showcase</A></p></section>
    );
  }
  const mine = owned(view).filter((c) => !skip.has(c.id)).sort((a, b) => a.name.localeCompare(b.name));
  const leave = (id: string): void => { setSkip(new Set([...skip, id])); if (id === include) setInclude(""); };
  const toggle = (side: number, e: string): void => setCustom(custom.map((list, i) => (i !== side ? list : list.includes(e) ? list.filter((x) => x !== e) : [...list, e])));
  return (
    <section>
      <h1>Teams</h1>
      <p class="lead">Picked from the {mine.length} agents you own, for the enemies you're about to fight.</p>
      <div class="panel fields team-form">
        <label class="team-activity">Activity<select value={stage ? chosen : ANY} onChange={(e) => setChosen(e.currentTarget.value)}>
          <option value={ANY}>Any fight, choose the weaknesses</option>
          {view.stages.length > 0 && <optgroup label="Routine Cleanup">{view.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>}
        </select></label>
        {!stage && <label>Squads<select value={String(count)} onChange={(e) => setCount(Number(e.currentTarget.value))}>
          {Array.from({ length: SIDES }, (_, i) => <option key={i} value={String(i + 1)}>{i + 1}</option>)}</select></label>}
        <label>Build around<select value={include} onChange={(e) => setInclude(e.currentTarget.value)}>
          <option value="">Anyone</option>{mine.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        {!stage && sides.map((weak, i) => (
          <div class="team-wide" key={i}><span id={`weak-${i}`}>{count > 1 ? `Enemies for squad ${i + 1} are weak to` : "Enemies are weak to"}</span>
            <div class="chips" role="group" aria-labelledby={`weak-${i}`}>{ELEMENTS.map((e) => (
              <button type="button" key={e} aria-pressed={weak.includes(e)} onClick={() => toggle(i, e)}>{e}</button>
            ))}</div></div>
        ))}
        {skip.size > 0 && (
          <div class="team-wide"><span id="skip-label">Left out. Choose one to bring them back</span>
            <div class="chips" role="group" aria-labelledby="skip-label">{[...skip].map((id) => (
              <button type="button" key={id} aria-label={`Bring back ${name(id)}`} onClick={() => setSkip(new Set([...skip].filter((x) => x !== id)))}>{name(id)} <span aria-hidden="true">×</span></button>
            ))}</div></div>
        )}
      </div>
      {!stage && <p class="muted">For Shiyu Defense or Deadly Assault, choose how many squads you need and copy the weaknesses from the game. No permitted source has them.</p>}
      {sides.map((weak, i) => (
        <Side key={i} game={game} title={sides.length > 1 ? `Squad ${i + 1}` : "Your squad"} weak={weak} squad={plan.sides[i] ?? null} others={plan.others[i] ?? []} leave={leave}
          none={planner.leads === 0 ? "None of your agents is a damage dealer, and every squad here is built around one." : "No full squad is left for this with these choices. Bring someone back, or loosen a choice above."} />
      ))}
      <p class="muted">Points show how well a squad fits by TrailNet's own rules. They don't predict damage or a clear. Who belongs together comes from each agent's Additional Ability in the game.</p>
      <Credit game={game} name="builds" />
      {stage && <Credit game={game} name="upgrades" />}
    </section>
  );
}

function Side({ game, title, weak, squad, others, leave, none }: {
  game: Game; title: string; weak: string[]; squad: Squad | null; others: Squad[]; leave(id: string): void; none: string;
}): JSX.Element {
  return (
    <section class="team-side" aria-label={title}>
      <div class="team-title"><h2>{title}</h2>{weak.length > 0 && <p class="team-weak">Weak to {weak.map((e) => <span key={e} class={`e-${e.toLowerCase()}`}>{e}</span>)}</p>}</div>
      {squad ? <Card game={game} squad={squad} leave={leave} /> : <Empty>{none}</Empty>}
      {others.length > 0 && (
        <details><summary>{others.length} other {others.length === 1 ? "squad" : "squads"} you could bring</summary>
          {others.map((s) => <Card key={s.picks[0]!.id} game={game} squad={s} leave={leave} />)}</details>
      )}
    </section>
  );
}

function Card({ game, squad, leave }: { game: Game; squad: Squad; leave(id: string): void }): JSX.Element {
  const { characters } = game.view;
  const active = squad.picks.filter((p) => typeof p.ability === "object").length;
  return (
    <div class="panel squad">
      <ul class="squad-members">
        {squad.picks.map((p) => {
          const c = characters.get(p.id)!;
          return (
            <li key={p.id} class={`e-${c.element.toLowerCase()}`}>
              <A to={`/zzz/agents/${p.id}`} class="member"><Picture kind="character" id={p.id} name={c.name} size={64} class="round" />
                <span><strong>{c.name}</strong><small>{c.element}{p.matches && <b class="good-text"> · hits a weakness</b>}</small><small>{p.lead ? "Lead" : JOBS[p.job]}{p.level !== null && ` · level ${p.level}`}</small></span></A>
              <p class="squad-why">{why(p, (id) => characters.get(id)?.name ?? "someone")}</p>
              <button type="button" class="quiet" aria-label={`Leave out ${c.name}`} onClick={() => leave(p.id)}>Leave out</button>
            </li>
          );
        })}
      </ul>
      <div class="squad-fit"><Ring score={squad.score} tone={tone(squad.score)} size="3.6rem"><b class="num" aria-hidden="true">{Math.round(squad.score)}</b></Ring>
        <details><summary><span class="visually-hidden">Fit {Math.round(squad.score)} of 100. </span>{active} of {SIZE} Additional Abilities {active === 1 ? "works" : "work"}</summary>
        <dl class="stats">
          <Points label={`Additional Abilities${squad.picks.some((p) => p.ability === "unknown") ? ", unknown ones count as half" : ""}`} part={squad.parts.ability} />
          {squad.parts.weakness && <Points label="Attributes the enemies are weak to" part={squad.parts.weakness} />}
          <Points label="A mix of damage, stun and support" part={squad.parts.roles} />
          <Points label={`Levels${squad.picks.some((p) => p.level === null) ? ", unknown ones count as half" : ""}`} part={squad.parts.level} />
          <Points label={`Build checks${squad.picks.some((p) => p.build === null) ? ", unknown ones count as half" : ""}`} part={squad.parts.build} />
        </dl></details></div>
    </div>
  );
}

function Points({ label, part }: { label: string; part: Part }): JSX.Element {
  return <div><dt>{label}</dt><dd class="num">{part.points.toFixed(1)} of {part.max}</dd></div>;
}

const HOW: Record<Link, string> = { specialty: "by specialty", attribute: "with the same attribute", faction: "from the same faction", defensive: "with a Defensive Assist" };
function why({ ability }: Pick, name: (id: string) => string): string {
  if (ability === "unknown") return "TrailNet can't read who their Additional Ability asks for.";
  if (ability === "none") return "Nobody here sets off their Additional Ability.";
  return `${name(ability.by)} sets off their Additional Ability, ${HOW[ability.link]}.`;
}
