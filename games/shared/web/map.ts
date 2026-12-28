/** What the map page knows, for any game: ground to draw, places to name and layers of things to find. All of it has to be safe to show. */
/** `left` and `top` are where the drawing starts, so a map can leave out an empty edge. */
export interface Ground { left: number; top: number; width: number; height: number; land: string; /** An image the server downloaded, laid over the whole ground. */ picture?: string; roads?: string; /** Smaller roads, drawn fainter and only once the map is close enough to follow them. */ streets?: string; rails?: string }
export interface Place { name: string; x: number; y: number; size?: "state" | "town" | /** Its marker is on the same spot, so the name goes below it. */ "pin" }
export interface Marker { id: string; layer: string; name: string; x: number; y: number; done: boolean }
export interface Layer {
  id: string; group: string; name: string; note?: string;
  /** Path data of a line icon on a 24 by 24 grid, and the hue of its marker. */ icon: string; hue: number;
  /** Shown until the player picks layers. */ on: boolean;
  /** The marker is the middle of an area, not an exact spot. */ area: boolean;
  points: Marker[];
  /** What ticking one off is called. */ tick?: string;
  /** How many more there are that the player may not see yet. */ hidden: number;
}
export interface MapData { ground: Ground; places: Place[]; groups: { id: string; name: string }[]; layers: Layer[] }

export const foundKey = (layer: string, id: string): string => `map/${layer}/${id}`;
/** The layers a player picked, as one fact. */
export const LAYERS_KEY = "map/on";

/** What part of the map is in sight: its middle, and how many pixels one unit takes. */
export interface Sight { x: number; y: number; k: number }
export interface Box { w: number; h: number }
export const MAX_ZOOM = 60;

/** The zoom at which the whole ground fits. */
export function fit(ground: Ground, box: Box): number { return Math.min(box.w / ground.width, box.h / ground.height); }

/** Keeps the zoom within its limits and the middle on the ground. */
export function settle(s: Sight, ground: Ground, box: Box): Sight {
  const k = Math.min(MAX_ZOOM, Math.max(fit(ground, box), s.k));
  const within = (at: number, from: number, size: number, seen: number): number => (seen >= size ? from + size / 2 : Math.min(from + size - seen / 2, Math.max(from + seen / 2, at)));
  return { k, x: within(s.x, ground.left, ground.width, box.w / k), y: within(s.y, ground.top, ground.height, box.h / k) };
}

/** Shows all of these spots with some room around them, or the whole ground when there are none. */
export function around(spots: readonly { x: number; y: number }[], ground: Ground, box: Box): Sight {
  if (spots.length === 0) return settle({ x: 0, y: 0, k: 0 }, ground, box);
  const xs = spots.map((s) => s.x), ys = spots.map((s) => s.y), room = 14;
  const left = Math.min(...xs) - room, right = Math.max(...xs) + room, top = Math.min(...ys) - room, bottom = Math.max(...ys) + room;
  return settle({ x: (left + right) / 2, y: (top + bottom) / 2, k: Math.min(box.w / (right - left), box.h / (bottom - top)) }, ground, box);
}

/** Zooms so that the spot under the pointer stays there. `px` and `py` count from the middle of the map's window. */
export function zoomAt(s: Sight, by: number, px: number, py: number, least: number): Sight {
  const k = Math.min(MAX_ZOOM, Math.max(least, s.k * by));
  return { k, x: s.x + px / s.k - px / k, y: s.y + py / s.k - py / k };
}

export interface Cluster<M> { x: number; y: number; all: M[] }
/** Joins markers that would overlap. `reach` is in map units. */
export function cluster<M extends { x: number; y: number }>(markers: readonly M[], reach: number): Cluster<M>[] {
  const out: (Cluster<M> & { ax: number; ay: number })[] = [];
  const grid = new Map<string, typeof out>();
  for (const m of markers) {
    const gx = Math.floor(m.x / reach), gy = Math.floor(m.y / reach);
    let best: (typeof out)[number] | undefined, least = reach;
    for (let i = gx - 1; i <= gx + 1; i++) {
      for (let j = gy - 1; j <= gy + 1; j++) {
        for (const c of grid.get(`${i},${j}`) ?? []) {
          const d = Math.hypot(c.ax - m.x, c.ay - m.y);
          if (d < least) { best = c; least = d; }
        }
      }
    }
    if (best) {
      best.all.push(m);
      best.x += (m.x - best.x) / best.all.length;
      best.y += (m.y - best.y) / best.all.length;
    } else {
      const c = { x: m.x, y: m.y, ax: m.x, ay: m.y, all: [m] };
      out.push(c);
      grid.set(`${gx},${gy}`, [...(grid.get(`${gx},${gy}`) ?? []), c]);
    }
  }
  return out.map(({ x, y, all }) => ({ x, y, all }));
}

export function closest<T extends { x: number; y: number }>(all: readonly T[], x: number, y: number): T | undefined {
  let best: T | undefined, least = Infinity;
  for (const t of all) {
    const d = Math.hypot(t.x - x, t.y - y);
    if (d < least) { best = t; least = d; }
  }
  return best;
}

const WAYS = ["East", "South-east", "South", "South-west", "West", "North-west", "North", "North-east"];
/** Where something is, in words: "North-east of Valentine". */
export function whereabouts(places: readonly Place[], x: number, y: number): string {
  const p = closest(places.filter((q) => q.size !== "state"), x, y);
  if (!p) return "";
  if (Math.hypot(p.x - x, p.y - y) < 2) return `By ${p.name}`;
  const turn = Math.round(Math.atan2(y - p.y, x - p.x) / (Math.PI / 4));
  return `${WAYS[(turn + 8) % 8]} of ${p.name}`;
}
