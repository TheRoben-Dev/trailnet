import { A } from "@core/router";
import { when } from "@core/ui";
import type { JSX } from "preact";

/** One import that changed something. `gain` compares with the one before, and is null for the first. */
export interface Version { at: string; total: number; gain: number | null; changes: string[] }

const RECENT = 4;
const day = (at: string): string => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const signed = (n: number): string => (Math.abs(n) < 0.05 ? "±0" : `${n > 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`);

function Gain({ n }: { n: number }): JSX.Element { return <span class={`num ${n >= 0.05 ? "gain" : "muted"}`}>{signed(n)}</span>; }

/** How one character's score has moved over the imports that changed something. */
export function Growth({ all, note }: { all: Version[]; note: string }): JSX.Element {
  const first = all[0], last = all.at(-1);
  if (!first || !last || all.length < 2) {
    return <><h2>Build history</h2><p class="empty">Nothing to compare yet. Improve something in the game, then refresh your import. TrailNet keeps this version and shows what changed.</p></>;
  }
  const rows = [...all].reverse();
  return (
    <>
      <h2>Build history</h2>
      <p><Gain n={last.total - first.total} /> points since {day(first.at)}.</p>
      <div class="growth">
        {all.length > 2 && <Climb all={all} />}
        <div><Rows list={rows.slice(0, RECENT)} />
          {rows.length > RECENT && <details><summary>{rows.length - RECENT} earlier</summary><Rows list={rows.slice(RECENT)} /></details>}</div>
      </div>
      <p class="muted">{note}</p>
    </>
  );
}

function Rows({ list }: { list: Version[] }): JSX.Element {
  return (
    <ol class="past">{list.map((s) => (
      <li key={s.at}>
        <b class="num">{Math.round(s.total)}</b>
        <div><span>{when(s.at)}</span> {s.gain !== null && <Gain n={s.gain} />}
          <small>{s.gain === null ? "The first version saved"
            : s.changes.join(" · ") || "Small changes that don't move the score"}</small></div>
      </li>
    ))}</ol>
  );
}

const W = 600, H = 150, PAD = 14;
/** The totals over time. The list below it has every number, so this is only for the eye. */
function Climb({ all }: { all: Version[] }): JSX.Element {
  const totals = all.map((s) => s.total), times = all.map((s) => Date.parse(s.at));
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
          <i key={s.at} class={x > W * 0.7 ? "end" : x < W * 0.3 ? "start" : ""} style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` }}><span>{day(s.at)}: <b class="num">{s.total.toFixed(1)}</b></span></i>
        ))}
      </div>
      <p><span>{day(all[0]!.at)}</span><span>{day(all.at(-1)!.at)}</span></p>
    </div>
  );
}

/** After an import: who changed since the one before. */
export function Changed({ list }: { list: { id: string; name: string; to: string; face: JSX.Element; total: number; gain: number }[] }): JSX.Element | null {
  if (list.length === 0) return null;
  return (
    <div class="changed">
      <h2>Changed since last time</h2>
      <ul class="plain">{[...list].sort((a, b) => b.gain - a.gain).map((c) => (
        <li key={c.id}><A to={c.to} class="gear-link">{c.face}<span>{c.name} <Gain n={c.gain} />
          <small>{Math.round(c.total - c.gain)} → {Math.round(c.total)} of 100</small></span></A></li>
      ))}</ul>
    </div>
  );
}
