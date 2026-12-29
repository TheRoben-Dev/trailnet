import type { Dated, Glance, Todo, Update } from "@core/types";
import { calendar, type NewsItem } from "./news";
import { daily, weekly } from "./resets";
import { isHidden, type Banner, type PullView } from "./types";
import { bannerState } from "./warps";

/** The start page card of a game with warps: who can be pulled now, the player's own characters, and what ends. */
export function pullGlance(view: PullView, { base, now, crew, portrait, farm, every }: {
  base: string; /** "Warping now". */ now: string;
  /** Characters the player may see, their own first. */ crew: string[]; portrait(id: string): string | undefined; /** Where to farm next. */ farm: string | undefined;
  /** What starts over each day and each Monday, at four in the morning on the server. */ every: { day: Todo[]; week: Todo[] };
}): Glance {
  const running = view.banners.filter((b): b is Banner & { name: string } => bannerState(b) === "running" && b.kind === "character" && b.to !== null && !isHidden(b.name));
  const names = [...new Set(running.map((b) => b.name))];
  const events = calendar(view.news).running.flatMap((e): Dated[] => (e.to && !isHidden(e.name) ? [{ name: e.name, verb: "ends", at: e.to, to: `${base}/news` }] : []));
  const updates = (view.news?.items ?? []).filter((n) => n.kind === "Version").map((n): Update => ({
    id: n.id, title: n.title, at: n.from, to: `${base}/news/${n.id}`,
    added: brought(n.added),
  }));
  const four = 4 - (view.news?.serverOffset ?? 1), again = (list: Todo[], until: string): Todo[] => list.map((t) => ({ ...t, until, routine: true }));
  return {
    today: [...again(every.day, daily(Date.now(), four)), ...again(every.week, weekly(Date.now(), 1, four))],
    pictures: [...new Set([...running.flatMap((b) => b.featured ?? []), ...crew])].flatMap((id) => portrait(id) ?? []).slice(0, 8),
    lines: [
      farm ? { label: "Farm next", text: farm, to: `${base}/farm` } : { label: "Build check", text: "Bring in your characters", to: `${base}/check` },
      ...(names.length > 0 ? [{ label: now, text: names.join(", "), to: `${base}/warps` }] : []),
    ],
    dates: [...running.map((b) => ({ name: b.name, verb: "leaves", at: b.to!, to: `${base}/warps` })), ...events],
    updates,
  };
}

/** The first few names of each kind. What's hidden is only counted, once for all of it. */
function brought(added: NewsItem["added"]): Update["added"] {
  const hidden = added.reduce((n, a) => n + a.hidden, 0), shown = added.filter((a) => a.names.length > 0);
  return [
    ...shown.map(({ section, names }) => ({ label: section, text: [...names.slice(0, 3), ...(names.length > 3 ? [`${names.length - 3} more`] : [])].join(", ") })),
    ...(hidden > 0 ? [{ text: `${shown.length > 0 ? "And " : ""}${hidden} ${hidden === 1 ? "thing" : "things"} beyond your trail` }] : []),
  ];
}
