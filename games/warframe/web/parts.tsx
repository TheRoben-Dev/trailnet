import { Provenance } from "@core/ui";
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Game } from "./types";

export const source = (game: Game, name: string): JSX.Element => <Provenance source={game.index.sources.find((s) => s.name === name)} />;

/** The game's own picture of a thing. The first letter stands in until the server has it. */
export function Picture({ game, item, large = false }: { game: Game; item: { name: string; image: string | null }; large?: boolean }): JSX.Element {
  const [missing, miss] = useState(false);
  return (
    <span class={`wf-pic ${large ? "hero-art" : ""}`} {...(large ? {} : { "data-morph": "" })}>
      {item.image && !missing ? <img src={game.asset(item.image)} alt="" loading="lazy" width="256" height="256" onError={() => miss(true)} /> : <span aria-hidden="true">{item.name[0]}</span>}
    </span>
  );
}

/** The time, again every few seconds, so that what runs out disappears by itself. */
export function useNow(every: number): number {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}
