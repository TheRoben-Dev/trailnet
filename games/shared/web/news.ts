import type { Hidden, Req, SafeBlock, SafeInline, See } from "@core/types";

/** `refs` are characters and gear a text names. They follow their own rules, so what the player owns is never hidden. */
interface Gated { refs?: string[]; req?: Req }
type RawInline = { t: "text"; v: string } | { t: "b"; c: RawInline[] } | { t: "time"; at: string };
type RawBlock = Gated & (
  | { t: "h"; level: number; c: RawInline[] }
  | { t: "p"; c: RawInline[] }
  | { t: "ul"; items: RawInline[][] }
  | { t: "table"; head: RawInline[][]; rows: RawInline[][][] }
);
type RawTitle = Gated & { text: string };
interface Dates { from: string; to: string | null; until?: string; level?: number }
export interface RawNews {
  serverOffset: number; version: string | null; calendar: (Dates & { news: string; name: RawTitle })[];
  items: (Dates & { id: string; kind: string; title: RawTitle; safeTitle: string; blocks: RawBlock[]; /** What a version brings. */ added?: { section: string; names: RawTitle[] }[] })[];
}

export interface NewsEvent extends Dates { news: string; name: string | Hidden }
export interface NewsItem extends Dates { id: string; kind: string; title: string; titleHidden: Hidden | null; partly: boolean; blocks: SafeBlock[]; /** What a version brings, and how much of it is hidden. */ added: { section: string; names: string[]; hidden: number }[] }
export interface News { serverOffset: number; version: string | null; items: NewsItem[]; calendar: NewsEvent[] }

interface Context { see: See; revealed: ReadonlySet<string>; maySee(ref: string): boolean }

const local = (stamp: string): string => new Date(stamp).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function inline(nodes: RawInline[]): SafeInline[] {
  return nodes.map((n): SafeInline => (n.t === "time" ? { t: "text", v: local(n.at) } : n.t === "b" ? { t: "b", c: inline(n.c) } : n));
}

function safe(b: RawBlock, index: number): SafeBlock {
  switch (b.t) {
    case "h": return { t: "h", level: b.level, id: `part-${index}`, c: inline(b.c) };
    case "p": return { t: "p", c: inline(b.c) };
    case "ul": return { t: "ul", items: b.items.map(inline) };
    case "table": return { t: "table", head: b.head.map(inline), rows: b.rows.map((r) => r.map(inline)) };
  }
}

/** Leaves one marker for everything hidden in a row. A heading with nothing visible below it goes with it. */
function redact(id: string, blocks: RawBlock[], open: (g: Gated) => boolean, revealed: ReadonlySet<string>): SafeBlock[] {
  const shown = blocks.map(open);
  const empty = new Set<number>();
  for (let i = blocks.length - 1; i >= 0; i--) {
    const b = blocks[i]!;
    if (b.t !== "h") continue;
    let end = i + 1;
    while (end < blocks.length) {
      const next = blocks[end]!;
      if (next.t === "h" && next.level <= b.level) break;
      end++;
    }
    if (end === i + 1) empty.add(i);
    else if (!shown.slice(i + 1, end).some(Boolean)) shown[i] = false;
  }
  const out: SafeBlock[] = [];
  let run: string | null = null;
  blocks.forEach((b, i) => {
    if (empty.has(i)) return;
    if (shown[i]) run = null;
    else if (run === null) {
      run = `news:${id}#${i}`;
      if (!revealed.has(run)) out.push({ t: "hidden", key: run });
    }
    if (run !== null && !revealed.has(run)) return;
    const block = safe(b, i), last = out.at(-1);
    if (block.t === "ul" && last?.t === "ul") last.items.push(...block.items);
    else out.push(block);
  });
  return out;
}

export function newsView(raw: RawNews, { see, revealed, maySee }: Context): News {
  const open = (g: Gated): boolean => see(g.req) && (g.refs ?? []).every(maySee);
  const dates = ({ from, to, until, level }: Dates): Dates => ({ from, to, ...(until ? { until } : {}), ...(level ? { level } : {}) });
  return {
    serverOffset: raw.serverOffset, version: raw.version,
    calendar: raw.calendar.map((e, i) => {
      const key = `event:${e.news}#${i}`;
      return { ...dates(e), news: e.news, name: open(e.name) || revealed.has(key) ? e.name.text : { t: "hidden", key } };
    }),
    items: raw.items.map((n) => {
      // A marker at the very top stands for the title too, so there's only one to press.
      const key = `news:${n.id}#0`, titled = open(n.title) || revealed.has(key);
      const blocks = redact(n.id, n.blocks, open, revealed), first = blocks[0];
      const covered = first?.t === "hidden" && first.key === key;
      return {
        ...dates(n), id: n.id, kind: n.kind, title: titled ? n.title.text : n.safeTitle,
        titleHidden: titled || covered ? null : { t: "hidden", key, hint: "The title names something you haven't reached." },
        added: (n.added ?? []).map(({ section, names }) => {
          const seen = names.filter(open);
          return { section, names: seen.map((x) => x.text), hidden: names.length - seen.length };
        }),
        partly: blocks.some((b) => b.t === "hidden"), blocks,
      };
    }),
  };
}

/** What runs now, the first to end on top, and what comes later. */
export function calendar(news: News | null, now = Date.now()): { running: NewsEvent[]; soon: NewsEvent[] } {
  const end = (e: NewsEvent): number => (e.to ? Date.parse(e.to) : Infinity);
  const left = (news?.calendar ?? []).filter((e) => end(e) > now);
  return {
    running: left.filter((e) => Date.parse(e.from) <= now).sort((a, b) => (end(a) === end(b) ? 0 : end(a) - end(b))),
    soon: left.filter((e) => Date.parse(e.from) > now).sort((a, b) => Date.parse(a.from) - Date.parse(b.from)),
  };
}

export function timeLeft(stamp: string, now = Date.now()): string {
  const hours = Math.max(0, (Date.parse(stamp) - now) / 3_600_000);
  if (hours < 1) return "under an hour";
  const [n, unit] = hours < 48 ? [Math.floor(hours), "hour"] : [Math.floor(hours / 24), "day"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}
