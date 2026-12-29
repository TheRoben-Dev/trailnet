import type { JSX } from "preact";

/** A mark on an orbit: a solid dot, an open circle, a circle with a solid or open middle, a crescent or a half moon. */
type Mark = { size: number; look: "dot" | "open" | "core" | "eye" | "crescent" | "half"; /** Degrees from the first mark. */ off?: number };
type Body = { at: number; marks: Mark[]; /** Degrees of brighter line behind it. */ trail?: number };
/** Everything on one orbit goes round together, in `lap` seconds. A negative lap goes the other way. */
type Orbit = { x: number; y: number; r: number; lap: number; bodies: Body[] };

const dot = (size: number, off = 0): Mark => ({ size, look: "dot", off });
const open = (size: number, off = 0): Mark => ({ size, look: "open", off });

/** The orbits are drawn in rings.svg, in the same units. Bodies that start above or below the page come into view later. */
const ORBITS: Orbit[] = [
  { x: 1120, y: 330, r: 400, lap: 170, bodies: [{ at: -128, marks: [{ size: 19, look: "crescent" }], trail: 24 }, { at: 172, marks: [{ size: 17, look: "crescent" }], trail: 24 }, { at: -155, marks: [dot(7)] }, { at: 38, marks: [open(12), open(6, 4.2)], trail: 18 }, { at: 108, marks: [open(9)], trail: 24 }] },
  { x: 955, y: 262, r: 176, lap: -80, bodies: [{ at: 14, marks: [{ size: 11, look: "core" }], trail: 46 }, { at: -154, marks: [open(6), dot(4, -4)], trail: 30 }] },
  { x: 430, y: -300, r: 470, lap: 210, bodies: [{ at: 62, marks: [{ size: 15, look: "core" }, dot(5, -3.4)], trail: 20 }, { at: 100, marks: [dot(4)] }, { at: 190, marks: [open(9)], trail: 14 }, { at: -60, marks: [dot(7)], trail: 14 }] },
  { x: 1290, y: 1010, r: 395, lap: -190, bodies: [{ at: -132, marks: [{ size: 18, look: "half" }], trail: 22 }, { at: -60, marks: [dot(6)] }, { at: 60, marks: [open(11)], trail: 18 }] },
  { x: 1760, y: 330, r: 372, lap: -180, bodies: [{ at: 168, marks: [dot(9)] }, { at: 120, marks: [{ size: 14, look: "eye" }], trail: 22 }, { at: -40, marks: [open(10)], trail: 18 }] },
  { x: 842, y: 640, r: 44, lap: 17, bodies: [{ at: 130, marks: [dot(5)] }] },
  { x: 1318, y: 440, r: 88, lap: -42, bodies: [{ at: -130, marks: [open(7)], trail: 50 }, { at: 60, marks: [dot(4)] }] },
  { x: 1318, y: 440, r: 38, lap: 16, bodies: [{ at: -8, marks: [dot(5)] }] },
  { x: 620, y: 698, r: 66, lap: 38, bodies: [{ at: 20, marks: [dot(4)] }] },
  { x: 620, y: 698, r: 54, lap: -30, bodies: [{ at: -110, marks: [dot(4)] }] },
  { x: 664, y: 150, r: 27, lap: 13, bodies: [{ at: -90, marks: [dot(4)] }] },
  { x: 1476, y: 742, r: 31, lap: -15, bodies: [{ at: -40, marks: [dot(4)] }] },
  { x: 104, y: 820, r: 20, lap: 20, bodies: [{ at: -160, marks: [dot(4)] }, { at: 40, marks: [dot(4)] }] },
];

const point = (r: number, deg: number): [number, number] => [r * Math.cos(deg * Math.PI / 180), r * Math.sin(deg * Math.PI / 180)];

function Drawn({ size, look }: Mark): JSX.Element {
  const c = size * 0.72;
  return (
    <>
      {look !== "dot" && <circle class="gap" r={size + 4} />}
      <circle r={size} {...(look === "dot" ? { fill: "currentColor" } : { stroke: "currentColor", "stroke-width": 2 })} />
      {look === "core" && <circle r={size * 0.62} fill="currentColor" />}
      {look === "eye" && <circle r={size / 2} stroke="currentColor" stroke-width="1.5" />}
      {look === "crescent" && <path d={`M0 ${-c}a${c} ${c} 0 1 1 0 ${2 * c}a${c * 1.35} ${c * 1.35} 0 0 0 0 ${-2 * c}z`} fill="currentColor" />}
      {look === "half" && <path d={`M0 ${-c}a${c} ${c} 0 0 0 0 ${2 * c}z`} fill="currentColor" />}
    </>
  );
}

/** One body, drawn at the right of its orbit and turned to its place, so the browser only ever turns a small finished picture. */
function Rider({ orbit: { x, y, r, lap }, body: { at, marks, trail = 0 }, id }: { orbit: Orbit; body: Body; id: string }): JSX.Element {
  const back = lap > 0 ? -1 : 1, pad = Math.max(...marks.map((m) => m.size)) + 6;
  const ends = [[r, 0], point(r, back * trail), ...marks.map((m) => point(r, m.off ?? 0))] as [number, number][];
  const left = Math.floor(Math.min(...ends.map((p) => p[0])) - pad), top = Math.floor(Math.min(...ends.map((p) => p[1])) - pad);
  const wide = r + pad - left, high = Math.ceil(Math.max(...ends.map((p) => p[1])) + pad) - top, [ex, ey] = point(r, back * trail);
  const place = { "--x": x, "--y": y, "--at": `${at}deg`, "--lap": `${Math.abs(lap)}s`, "--way": lap > 0 ? "normal" : "reverse", "--left": left, "--top": top, "--wide": wide, "--high": high };
  return (
    <b style={place as Record<string, string | number>}>
      <svg viewBox={`${left} ${top} ${wide} ${high}`} fill="none">
        {trail > 0 && (
          <>
            <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={r} y1="0" x2={ex} y2={ey}><stop stop-color="oklch(0.93 0.085 86)" /><stop offset="1" stop-color="oklch(0.93 0.085 86)" stop-opacity="0" /></linearGradient>
            <path d={`M${r} 0A${r} ${r} 0 0 ${back > 0 ? 1 : 0} ${ex} ${ey}`} stroke={`url(#${id})`} stroke-width="4" />
          </>
        )}
        {marks.map((m) => { const [mx, my] = point(r, m.off ?? 0); return <g key={m.off} transform={`translate(${mx} ${my}) rotate(${m.off ?? 0})`}><Drawn {...m} /></g>; })}
      </svg>
    </b>
  );
}

/** Planets and moons that travel along the gold orbits behind every Star Rail page. */
export function Sky(): JSX.Element {
  return <div class="sky">{ORBITS.flatMap((o, i) => o.bodies.map((b, j) => <Rider key={`${i}-${j}`} orbit={o} body={b} id={`trail-${i}-${j}`} />))}</div>;
}
