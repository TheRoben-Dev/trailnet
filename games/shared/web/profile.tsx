import type { JSX } from "preact";

/** `name` has to fit under a peak. A score of null means nothing is equipped. */
export interface Peak<K> { key: K; name: string; score: number | null }

const W = 960, H = 250, TOP = 26, BOTTOM = 214, LEFT = 40, RIGHT = 20;
const y = (score: number): number => BOTTOM - (score / 100) * (BOTTOM - TOP);

/** The build as an elevation profile: six peaks, and a survey line at the height a finished relic reaches. */
export function Profile<K extends string>({ slots: given, target, label, selected, select }: { slots: Peak<K>[]; target: number; label: string; selected: K | null; select(slot: K): void }): JSX.Element {
  const slots = given.map((s) => ({ ...s, worn: s.score !== null, score: s.score ?? 0 }));
  const step = (W - LEFT - RIGHT) / slots.length;
  const x = (i: number): number => LEFT + step * (i + 0.5);
  const points = slots.map((s, i) => [x(i), y(s.score)] as const);
  // Valleys between peaks give the terrain its shape. Their depth has no meaning, so they stay close to the lower peak.
  const ridge = points.flatMap(([px, py], i) => {
    const next = points[i + 1];
    return next ? [[px, py], [(px + next[0]) / 2, Math.min(BOTTOM, Math.max(py, next[1]) + 14)]] : [[px, py]];
  });
  // Every point is level, so the slots become rolling hills and the tops stay exactly at their scores.
  const line = [[LEFT, BOTTOM - 4], ...ridge, [W - RIGHT, BOTTOM - 4]].map(([a, b], i, all) => {
    if (i === 0) return `${a!.toFixed(1)},${b!.toFixed(1)}`;
    const [c, d] = all[i - 1]!, half = ((a! + c!) / 2).toFixed(1);
    return `C${half},${d!.toFixed(1)} ${half},${b!.toFixed(1)} ${a!.toFixed(1)},${b!.toFixed(1)}`;
  }).join(" ");
  return (
    <div class="profile-chart">
      <svg viewBox={`0 0 ${W} ${H - 30}`} preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="hill" x1="0" y1="0" x2="0" y2="1"><stop class="hill-top" /><stop class="hill-foot" offset="1" /></linearGradient></defs>
        {[25, 50, 75, 100].map((v) => <line key={v} class="contour" x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} />)}
        <path class="ground" fill="url(#hill)" d={`M${line} L${W - RIGHT},${BOTTOM} L${LEFT},${BOTTOM} Z`} />
        <path class="ridge" d={`M${line}`} />
        <line class="target" x1={LEFT} x2={W - RIGHT} y1={y(target)} y2={y(target)} />
      </svg>
      <span class="target-label" style={{ top: `${(y(target) / (H - 30)) * 100}%` }}>Finished: {target}</span>
      <div class="peaks" role="group" aria-label={label}>
        {slots.map((s, i) => (
          <button type="button" key={s.key} aria-pressed={selected === s.key} onClick={() => select(s.key)}
            class={s.score >= target ? "over" : ""} style={{ left: `${((x(i) - step / 2) / W) * 100}%`, width: `${(step / W) * 100}%`, "--y": `${(points[i]![1] / (H - 30)) * 100}%` }}>
            <span class="slot-name">{s.name}</span><span class="visually-hidden">: </span>
            <span class="flag num">{s.worn ? Math.round(s.score) : "–"}</span><span class="visually-hidden">{s.worn ? " of 100" : " empty"}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
