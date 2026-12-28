import { Provenance } from "@core/ui";
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Game, Goal } from "./types";

export const source = (game: Game, name: string): JSX.Element => <Provenance source={game.index.sources.find((s) => s.name === name)} />;

/** The game's own picture of a thing. The first letter stands in until the server has it. */
export function Picture({ game, icon, name, kind = "d2-pic", morph }: { game: Game; icon: string | null; name: string; kind?: string; morph?: "from" | "to" }): JSX.Element {
  const [missing, miss] = useState(false);
  return (
    <span class={`${kind} ${morph === "to" ? "hero-art" : ""}`} {...(morph === "from" ? { "data-morph": "" } : {})}>
      {icon && !missing ? <img src={game.asset(icon)} alt="" loading="lazy" width="96" height="96" onError={() => miss(true)} /> : <span aria-hidden="true">{name.replace(/^The /, "")[0]}</span>}
    </span>
  );
}

/** One bar for every Triumph. Next to it there's always a number, so it's only for the eyes. */
export function Pips({ of, done }: { of: number; done: number }): JSX.Element {
  return <span class="d2-pips" aria-hidden="true">{Array.from({ length: of }, (_, i) => <i key={i} class={i < done ? "on" : ""} />)}</span>;
}

/** What it takes, when the text above doesn't say how many. */
export function Goals({ goals }: { goals: Goal[] }): JSX.Element | null {
  const named = goals.filter(([text, n]) => text && (n > 1 || goals.length > 1));
  return named.length > 0 ? <small class="d2-goals">{named.map(([text, n]) => (n > 1 ? `${text}: ${n.toLocaleString("en")}` : text)).join(" · ")}</small> : null;
}

/** The time, again every few seconds, so that what runs out changes by itself. */
export function useNow(every: number): number {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}
