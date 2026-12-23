import type { JSX } from "preact";

/** Which light the landscape is in, from the clock on this device. */
export function light(hour = new Date().getHours()): "dawn" | "day" | "dusk" | "night" {
  return hour < 5 || hour >= 21 ? "night" : hour < 9 ? "dawn" : hour < 17 ? "day" : "dusk";
}

const STARS = [[70, 40], [170, 96], [260, 30], [365, 78], [455, 22], [560, 64], [660, 28], [745, 90], [850, 36], [930, 74], [1035, 20], [1110, 66], [1325, 34], [1400, 80]] as const;

/** Rolling hills with a marked trail behind the top of the page. Decoration only. */
export function Scene(): JSX.Element {
  return (
    <div class={`scene ${light()}`} aria-hidden="true">
      <svg viewBox="0 0 1440 300" preserveAspectRatio="xMaxYMax slice">
        {[0, 1].map((half) => <g key={half} class={`stars ${half ? "b" : ""}`}>{STARS.filter((_, i) => i % 2 === half).map(([x, y], i) => <circle key={x} cx={x} cy={y} r={i % 3 ? 1.3 : 2} />)}</g>)}
        <circle class="halo" cx="1185" cy="118" r="62" /><circle class="orb" cx="1185" cy="118" r="30" />
        <path class="far" d="M0 190C120 150 210 140 330 172S560 214 690 170 900 96 1030 134 1270 204 1440 140V300H0Z" />
        <path class="mid" d="M0 236C160 200 260 236 400 232S640 176 800 204 1040 262 1180 222 1360 190 1440 204V300H0Z" />
        <path class="near" d="M0 276C200 250 340 282 520 274S820 238 980 252 1260 286 1440 252V300H0Z" />
        <path class="path" d="M700 262C800 246 880 244 960 251S1090 262 1110 244 1060 226 1090 214 1190 220 1240 206" />
        <circle class="lamplight" cx="1240" cy="178" r="24" /><path class="post" d="M1240 206V182" /><circle class="lamp" cx="1240" cy="178" r="6.5" />
      </svg>
    </div>
  );
}
