import type { JSX } from "preact";
import { NumberField } from "@core/ui";
import { useState } from "preact/hooks";
import type { Game } from "./parts";
import type { Check } from "./score";
import { describe, have, need, nextStep, reaches, speedFor, STEPS, turns } from "./speed";
import { speedOf } from "./stats";
import type { SafeCharacter, Shown } from "./types";
import { speedKey } from "./view";

/** How fast someone is, what that gives in turns, and the speed they should reach. */
export function Speed({ game, c, shown, result }: { game: Game; c: SafeCharacter; shown: Shown; result: Check }): JSX.Element {
  const { view } = game;
  const pace = speedOf(c, shown, shown.cone ? view.cones.get(shown.cone.id) : undefined, view.sets);
  const source = result.variant?.speed ?? null;
  const goal = c.speedGoal, steps = STEPS.map(speedFor);
  const [typing, setTyping] = useState(goal !== undefined && goal > 0 && !steps.includes(goal));
  if (!pace) return <><h2>Speed</h2><p class="empty">No data. This character is newer than the data source.</p></>;
  const { now } = pace, want = result.speed?.want ?? null, next = nextStep(now);
  const value = typing ? "own" : goal === undefined ? "auto" : String(goal);
  const count = (n: number): string => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
  return (
    <>
      <h2>Speed</h2>
      <p class="pace"><b class="num">{have(now)}</b> <span>{want === null ? "No target set."
        : reaches(now, want) ? <strong class="good-text">✓ Reaches the target of {need(want)}.</strong> : <strong class="warn-text">{need(want - now)} short of {need(want)}.</strong>}</span></p>
      {want !== null && <div class="bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (now / want) * 100)}%` }} /></div>}
      <p>{c.name} acts {count(turns(now, 1))} in the first cycle and {count(turns(now, 2))} in the first two.
        {next && ` The next step is ${need(speedFor(next))}, for ${describe(next)}.`}</p>
      <div class="fields pace-goal">
        <label>Target<select value={value} onChange={(e) => {
          const v = e.currentTarget.value;
          setTyping(v === "own");
          if (v !== "own") game.set({ [speedKey(c.id)]: v === "auto" ? null : Number(v) });
        }}>
          <option value="auto">{source ? `${need(source)}, from the source` : "No target"}</option>
          {source !== null && <option value="0">No target</option>}
          {STEPS.map((s) => <option key={speedFor(s)} value={speedFor(s)}>{need(speedFor(s))}: {describe(s)}</option>)}
          <option value="own">My own number</option>
        </select></label>
        {typing && <label>Your number<NumberField inputMode="decimal" min={80} max={300} step="0.1" value={goal ? String(goal) : ""} onChange={(e) => {
          const n = Number(e.currentTarget.value);
          game.set({ [speedKey(c.id)]: n > 0 ? Math.min(300, Math.max(80, n)) : null });
        }} /></label>}
      </div>
      <p class="muted">This is speed outside battle. If a teammate or their own skills speed them up, a lower target is enough. The first cycle is 150 action value long, later ones 100.</p>
    </>
  );
}
