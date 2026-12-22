import type { Chapter, Facts, Point, ProgressData } from "./types";

export const pointKey = (id: string): string => `q/${id}`;

/** The mission graph and the questions the app asks about it. */
export class Progress {
  readonly known: ReadonlySet<string>;
  readonly done: ReadonlySet<string>;
  private readonly byId: Map<string, Point>;
  private readonly dependents = new Map<string, string[]>();

  constructor(readonly data: ProgressData, facts: Facts) {
    this.byId = new Map(data.points.map((p) => [p.id, p]));
    this.known = new Set(this.byId.keys());
    this.done = new Set(data.points.filter((p) => facts[pointKey(p.id)] === true).map((p) => p.id));
    for (const p of data.points) {
      for (const r of p.requires) this.dependents.set(r, [...(this.dependents.get(r) ?? []), p.id]);
    }
  }

  point(id: string): Point | undefined { return this.byId.get(id); }

  /** Available means everything required is done. Only done and available points may show their title. */
  available(p: Point): boolean {
    const known = p.requires.filter((r) => this.known.has(r));
    return p.any && known.length > 0 ? known.some((r) => this.done.has(r)) : known.every((r) => this.done.has(r));
  }

  visible(p: Point): boolean { return this.done.has(p.id) || this.available(p); }

  /** Everything not yet done that must come before this point, earliest first. */
  missingBefore(id: string): string[] {
    const found = new Set<string>();
    const visit = (at: string): void => {
      const p = this.byId.get(at);
      if (!p) return;
      if (p.any && p.requires.some((r) => this.done.has(r))) return;
      for (const r of p.any ? p.requires.slice(0, 1) : p.requires) {
        if (this.known.has(r) && !this.done.has(r) && !found.has(r)) {
          found.add(r);
          visit(r);
        }
      }
    };
    visit(id);
    return this.sort(found);
  }

  /** Done points that couldn't be done without this one. */
  doneAfter(id: string): string[] {
    const removed = new Set([id]);
    const queue = [id];
    for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
      for (const next of this.dependents.get(at) ?? []) {
        const p = this.byId.get(next);
        if (!p || removed.has(next) || !this.done.has(next)) continue;
        const left = p.requires.filter((r) => this.done.has(r) && !removed.has(r));
        if (p.any && left.length > 0) continue;
        removed.add(next);
        queue.push(next);
      }
    }
    removed.delete(id);
    return this.sort(removed);
  }

  chapterPoints(id: string | null): Point[] {
    return this.data.points.filter((p) => p.chapter === id).sort((a, b) => a.order - b.order);
  }

  chapterVisible(c: Chapter): boolean { return this.chapterPoints(c.id).some((p) => this.visible(p)); }

  /** Finds missions by their full title, so typing part of one never suggests a future one. */
  byTitle(title: string): Point[] {
    const clean = (s: string): string => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");
    const wanted = clean(title);
    return wanted ? this.data.points.filter((p) => clean(p.title) === wanted) : [];
  }

  private sort(ids: Iterable<string>): string[] {
    return [...ids].sort((a, b) => (this.byId.get(a)?.order ?? 0) - (this.byId.get(b)?.order ?? 0));
  }
}
