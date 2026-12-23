import type {
  Block, Entity, Hidden, RawBlock, RawGuide, RawInline, RawLore, Req, SafeBlock, SafeGuide, SafeInline, See, Shelf, Story,
} from "./types";

export interface SpoilerSettings { story: boolean; roster: boolean }

/** Unknown points, empty rules and malformed rules are never met. */
export function met(req: Req, done: ReadonlySet<string>, known: ReadonlySet<string>): boolean {
  if (typeof req === "string") return known.has(req) && done.has(req);
  if (typeof req !== "object" || req === null) return false;
  if ("all" in req) return Array.isArray(req.all) && req.all.length > 0 && req.all.every((r) => met(r, done, known));
  if ("any" in req) return Array.isArray(req.any) && req.any.some((r) => met(r, done, known));
  return false;
}

export function makeSee(settings: SpoilerSettings, done: ReadonlySet<string>, known: ReadonlySet<string>): See {
  return (req, scope = "story") => req === undefined || settings[scope] || met(req, done, known);
}

export interface RedactContext {
  see: See;
  revealed: ReadonlySet<string>;
  resolve(kind: string, id: string): Entity | null;
  currentVersion: string | null;
}

class Redactor {
  private count = 0;
  missing = false;
  constructor(private readonly guide: string, private readonly ctx: RedactContext) {}

  /** Keys count gates in document order, so they say nothing about the content. */
  private hide(gate: { req: Req; hint?: string; important?: boolean }): Hidden | null {
    const key = `${this.guide}#${++this.count}`;
    if (this.ctx.see(gate.req) || this.ctx.revealed.has(key)) return null;
    if (gate.important) this.missing = true;
    return {
      t: "hidden", key, ...(gate.hint ? { hint: gate.hint } : {}), ...(gate.important ? { important: true } : {}),
    };
  }

  inline(nodes: RawInline[]): SafeInline[] {
    return nodes.flatMap((n): SafeInline[] => {
      switch (n.t) {
        case "text": case "code": return [{ t: n.t, v: n.v }];
        case "br": return [{ t: "br" }];
        case "b": case "i": return [{ t: n.t, c: this.inline(n.c) }];
        case "a": return [{ t: "a", href: n.href, c: this.inline(n.c) }];
        case "ref": {
          const entity = this.ctx.resolve(n.kind, n.id);
          if (entity) return [{ t: "link", to: entity.to, c: n.c ? this.inline(n.c) : [{ t: "text", v: entity.name }] }];
          return [{ t: "hidden", key: `${n.kind}:${n.id}` }];
        }
        case "gate": {
          const hidden = this.hide(n);
          return hidden ? [hidden] : this.inline(n.c);
        }
        default: return [];
      }
    });
  }

  blocks(nodes: RawBlock[]): SafeBlock[] {
    return nodes.flatMap((n): SafeBlock[] => {
      switch (n.t) {
        case "h": return [{ t: "h", level: n.level, id: n.id, c: this.inline(n.c) }];
        case "p": return [{ t: "p", c: this.inline(n.c), ...(n.align ? { align: n.align } : {}) }];
        case "ul": case "ol": return [{ t: n.t, items: n.items.map((i) => this.inline(i)) }];
        case "table":
          return [{ t: "table", head: n.head.map((c) => this.inline(c)), rows: n.rows.map((r) => r.map((c) => this.inline(c))) }];
        case "img": return [{ t: "img", alt: n.alt, src: n.src } satisfies Block];
        case "gate": {
          const hidden = this.hide(n);
          return hidden ? [hidden] : this.blocks(n.blocks);
        }
        default: return [];
      }
    });
  }
}

function older(a: string, b: string): boolean {
  const [x = [], y = []] = [a, b].map((v) => v.split(".").map(Number));
  return (x[0] ?? 0) < (y[0] ?? 0) || (x[0] === y[0] && (x[1] ?? 0) < (y[1] ?? 0));
}

export function redactGuide(guide: RawGuide, ctx: RedactContext): SafeGuide {
  const outdated = ctx.currentVersion !== null && older(guide.gameVersion, ctx.currentVersion);
  const { req, safeTitle, blocks, ...meta } = guide;
  if (req !== undefined && !ctx.see(req) && !ctx.revealed.has(guide.id)) {
    return {
      ...meta, title: safeTitle ?? "Guide beyond your trail", summary: "Covers story you haven't reached yet.",
      sources: [], related: [], refs: [], external: [], outdated, hidden: true, missing: false,
      blocks: [{ t: "hidden", key: guide.id }],
    };
  }
  const redactor = new Redactor(guide.id, ctx);
  const safe = redactor.blocks(blocks);
  return { ...meta, blocks: safe, hidden: false, missing: redactor.missing, outdated };
}

const BEYOND = "A story beyond your trail", AHEAD = "Covers story you haven't reached yet.";

/** Everything on the shelves. A shelf's name is hidden on its own, because it can name a place still ahead. */
export function redactLore(lore: RawLore, ctx: RedactContext): Shelf[] {
  return lore.shelves.map(({ req, ...shelf }) => ({
    id: shelf.id,
    ...(ctx.see(req) ? { title: shelf.title, about: shelf.about } : { title: null, about: "" }),
    stories: [
      ...lore.stories.filter((s) => s.topic === shelf.id).map(({ video, ...s }): Story => {
        const guide = redactGuide({ ...s, safeTitle: s.safeTitle ?? BEYOND }, ctx);
        return { id: guide.id, title: guide.title, summary: guide.summary, minutes: guide.hidden ? 0 : minutes(guide), refs: guide.refs, hidden: guide.hidden, guide, ...(video && !guide.hidden ? { video } : {}) };
      }),
      ...(lore.entries ?? []).filter((e) => e.topic === shelf.id).map((e): Story => (
        ctx.see(e.req) || ctx.revealed.has(e.id)
          ? { id: e.id, title: e.title, summary: e.summary, minutes: e.minutes, refs: e.refs, hidden: false }
          : { id: e.id, title: BEYOND, summary: AHEAD, minutes: 0, refs: [], hidden: true }
      )),
    ],
  }));
}

/** The text of one of the game's own entries, or only a marker while the whole entry is hidden. */
export function redactText(story: Story, raw: RawBlock[], ctx: RedactContext): SafeBlock[] {
  return story.hidden ? [{ t: "hidden", key: story.id }] : new Redactor(story.id, ctx).blocks(raw);
}

/** Minutes it takes to read what the player may see. */
export function minutes(story: SafeGuide): number {
  return Math.max(1, Math.round(guideText(story).split(/\s+/).length / 210));
}

export function plain(nodes: SafeInline[]): string {
  return nodes.map((n) => ("v" in n ? n.v : "c" in n ? plain(n.c) : n.t === "br" ? " " : n.hint ?? "…")).join("");
}

/** Searchable text of a redacted guide. Hidden parts are gone before this runs. */
export function guideText(guide: SafeGuide): string {
  if (guide.hidden) return "";
  const text = guide.blocks.map((b) => {
    switch (b.t) {
      case "h": case "p": return plain(b.c);
      case "ul": case "ol": return b.items.map(plain).join(" ");
      case "table": return [...b.head, ...b.rows.flat()].map(plain).join(" ");
      case "img": return b.alt;
      case "hidden": return b.hint ?? "";
    }
  });
  return [guide.title, guide.summary, ...text].join("\n");
}
