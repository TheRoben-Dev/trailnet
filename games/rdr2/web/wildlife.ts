import type { Heat } from "../../shared/web/map-view";

/** The best places to look: where the most was recorded close together, and not two for the same area. */
export function hotspots(spots: readonly Heat[], most = 4): { x: number; y: number }[] {
  const by = new Map(spots.map((s) => [s.y * 1000 + s.x, s.level]));
  const scored = spots.map((s) => {
    let score = 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) score += (by.get((s.y + dy) * 1000 + s.x + dx) ?? 0) / (1 + Math.hypot(dx, dy) / 3);
    return { x: s.x + .5, y: s.y + .5, score };
  }).sort((a, b) => b.score - a.score);
  const out: typeof scored = [];
  for (const s of scored) {
    if (out.length === most || s.score * 4 < scored[0]!.score) break;
    if (out.every((o) => Math.hypot(o.x - s.x, o.y - s.y) > 12)) out.push(s);
  }
  return out.map(({ x, y }) => ({ x, y }));
}
