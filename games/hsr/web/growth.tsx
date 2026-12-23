import { A } from "@core/router";
import { when } from "@core/ui";
import type { JSX } from "preact";
import { steps, type Step } from "./history";
import { Face, type Game } from "./parts";
import { SLOT_NAMES, type SafeCharacter } from "./types";

const RECENT = 4;
const day = (at: string): string => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const signed = (n: number): string => (Math.abs(n) < 0.05 ? "±0" : `${n > 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`);

function Gain({ n }: { n: number }): JSX.Element { return <span class={`num ${n >= 0.05 ? "gain" : "muted"}`}>{signed(n)}</span>; }

/** How one character's score has moved over the imports that changed something. */
export function Growth({ game, c }: { game: Game; c: SafeCharacter }): JSX.Element {
  const all = steps(game.view, c, game.facts), first = all[0], last = all.at(-1);
  if (!first || !last || all.length < 2) {
    return <><h2>Build history</h2><p class="empty">Nothing to compare yet. Improve something in the game, then refresh your import. TrailNet keeps this version and shows what changed.</p></>;
  }
  const rows = [...all].reverse();
  return (
    <>
      <h2>Build history</h2>
      <p><Gain n={last.result.total - first.result.total} /> points since {day(first.shown.at)}.</p>
      <div class="growth">
        {all.length > 2 && <Climb all={all} />}
        <div><Rows list={rows.slice(0, RECENT)} />
          {rows.length > RECENT && <details><summary>{rows.length - RECENT} earlier</summary><Rows list={rows.slice(RECENT)} /></details>}</div>
      </div>
      <p class="muted">Older versions are scored by today's recommendation and speed target, so the numbers compare.</p>
    </>
  );
}

function Rows({ list }: { list: Step[] }): JSX.Element {
  return (
    <ol class="past">{list.map((s) => (
      <li key={s.shown.at}>
        <b class="num">{Math.round(s.result.total)}</b>
        <div><span>{when(s.shown.at)}</span> {s.gain !== null && <Gain n={s.gain} />}
          <small>{s.gain === null ? "The first version saved"
            : [...s.slots.map((x) => `${SLOT_NAMES[x.slot]} ${x.from} → ${x.to}`), ...s.other].join(" · ") || "Small changes that don't move the score"}</small></div>
      </li>
    ))}</ol>
  );
}

const W = 600, H = 150, PAD = 14;
/** The totals over time. The list below it has every number, so this is only for the eye. */
function Climb({ all }: { all: Step[] }): JSX.Element {
  const totals = all.map((s) => s.result.total), times = all.map((s) => Date.parse(s.shown.at));
  const low = Math.max(0, Math.floor(Math.min(...totals) / 10) * 10), high = Math.max(low + 10, Math.ceil(Math.max(...totals) / 10) * 10);
  const start = times[0]!, span = Math.max(1, times.at(-1)! - start);
  const points = all.map((s, i) => ({ s, x: PAD + ((times[i]! - start) / span) * (W - 2 * PAD), y: H - PAD - ((totals[i]! - low) / (high - low)) * (H - 2 * PAD) }));
  const line = points.map((p, i) => {
    const before = points[i - 1];
    if (!before) return `M${p.x},${p.y}`;
    const half = (before.x + p.x) / 2;
    return `C${half},${before.y} ${half},${p.y} ${p.x},${p.y}`;
  }).join(" ");
  return (
    <div class="climb" aria-hidden="true">
      <div class="climb-plot">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          {[low, high].map((v) => <line key={v} class="contour" x1={0} x2={W} y1={v === low ? H - PAD : PAD} y2={v === low ? H - PAD : PAD} />)}
          <path class="climb-area" d={`${line} L${W - PAD},${H - PAD} L${PAD},${H - PAD} Z`} />
          <path class="ridge" d={line} />
        </svg>
        <span class="climb-scale num" style={{ top: `${(PAD / H) * 100}%` }}>{high}</span>
        <span class="climb-scale num" style={{ top: `${((H - PAD) / H) * 100}%` }}>{low}</span>
        {points.map(({ s, x, y }) => (
          <i key={s.shown.at} class={x > W * 0.7 ? "end" : x < W * 0.3 ? "start" : ""} style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` }}><span>{day(s.shown.at)}: <b class="num">{s.result.total.toFixed(1)}</b></span></i>
        ))}
      </div>
      <p><span>{day(all[0]!.shown.at)}</span><span>{day(all.at(-1)!.shown.at)}</span></p>
    </div>
  );
}

/** After an import: who changed since the one before. */
export function Changed({ game, ids }: { game: Game; ids: string[] }): JSX.Element | null {
  const list = ids.flatMap((id) => {
    const c = game.view.characters.get(id), step = c && steps(game.view, c, game.facts).at(-1);
    return c && step && step.gain !== null ? [{ c, step, gain: step.gain }] : [];
  }).sort((a, b) => b.gain - a.gain);
  if (list.length === 0) return null;
  return (
    <div class="changed">
      <h2>Changed since last time</h2>
      <ul class="plain">{list.map(({ c, step, gain }) => (
        <li key={c.id}><A to={`/hsr/check/${c.id}`} class="gear-link"><Face c={c} score={Math.round(step.result.total)} size={48} /><span>{c.name} <Gain n={gain} />
          <small>{Math.round(step.result.total - gain)} → {Math.round(step.result.total)} of 100</small></span></A></li>
      ))}</ul>
    </div>
  );
}
