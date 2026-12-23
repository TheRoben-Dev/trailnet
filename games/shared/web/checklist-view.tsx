import { A } from "@core/router";
import { Ring } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { reached, type Goal, type GoalGroup } from "./checklist";
import "./checklist.css";

const finished = (g: Goal): boolean => reached(g) === g.goal;

export function Checklist({ groups, set, note = "The game weighs its goals, so its own percentage will differ from this count." }: { groups: GoalGroup[]; note?: string; set(id: string, value: number | null): void }): JSX.Element {
  const all = groups.flatMap((g) => g.goals), done = all.filter(finished).length;
  const first = groups.find((g) => !g.goals.every(finished))?.id;
  return (
    <>
      <div class="panel aims-top">
        <Ring score={all.length ? (done / all.length) * 100 : 0} size="6.5rem"><b class="num">{done}</b></Ring>
        <div><h2>{done === all.length ? "Every goal reached" : `${done} of ${all.length} goals reached`}</h2>
          <p class="muted">{note}</p></div>
      </div>
      {groups.map((g) => <Group key={g.id} group={g} set={set} open={g.id === first} />)}
    </>
  );
}

function Group({ group, set, open }: { group: GoalGroup; set(id: string, value: number | null): void; open: boolean }): JSX.Element {
  // Only the starting state, so reaching the last goal doesn't fold the group away under the player's finger.
  const [start] = useState(open);
  const done = group.goals.filter(finished).length;
  return (
    <details class="aims" open={start}>
      <summary><span>{group.name}</span><span class="muted num">{done} of {group.goals.length}</span></summary>
      <ul>
        {group.goals.map((g) => <Row key={g.id} goal={g} set={(v) => set(g.id, v)} />)}
        {group.hidden > 0 && <li class="muted">{group.hidden} more beyond your trail.</li>}
      </ul>
    </details>
  );
}

function Row({ goal: g, set }: { goal: Goal; set(value: number | null): void }): JSX.Element {
  const now = reached(g), full = now === g.goal;
  const about = <>{g.note && <small>{g.note}</small>}{g.link && <A to={g.link.to}>{g.link.label}</A>}</>;
  if (g.goal === 1) {
    // Something counted elsewhere can't be unticked here.
    return <li class={full ? "reached" : ""}><label class="check"><input type="checkbox" checked={full} disabled={g.counted >= 1} onChange={(e) => set(e.currentTarget.checked ? 1 : null)} /><span>{g.name}</span></label><div class="aim-about">{about}</div></li>;
  }
  const change = (v: number): void => { const n = Math.min(g.goal, Math.max(g.counted, Math.round(v) || 0)); set(n > 0 ? n : null); };
  return (
    <li class={full ? "reached" : ""}>
      <div class="aim-name"><strong>{g.name}</strong>{about}</div>
      <div class="aim-stepper" role="group" aria-label={g.name}>
        <button type="button" aria-label={`One less: ${g.name}`} disabled={now <= g.counted} onClick={() => change(now - 1)}>−</button>
        <input type="number" inputMode="numeric" min={g.counted} max={g.goal} value={String(now)} aria-label={`${g.name}, out of ${g.goal}`} onChange={(e) => { change(Number(e.currentTarget.value)); e.currentTarget.value = String(Math.min(g.goal, Math.max(g.counted, Math.round(Number(e.currentTarget.value)) || 0))); }} />
        <span class="muted num" aria-hidden="true">/ {g.goal}</span>
        <button type="button" aria-label={`One more: ${g.name}`} disabled={full} onClick={() => change(now + 1)}>+</button>
      </div>
      <span class="aim-bar" style={{ "--share": String(now / g.goal) }} />
    </li>
  );
}
