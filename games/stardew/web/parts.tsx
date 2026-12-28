import { A } from "@core/router";
import { Provenance } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { thingTo } from "./todos";
import type { Game } from "./types";

export const source = (game: Game): JSX.Element => <Provenance source={game.index.sources.find((s) => s.name === "valley")} version={game.view.version} />;
export const count = (n: number): string => n.toLocaleString("en");
export const title = (text: string): string => (text[0]?.toUpperCase() ?? "") + text.slice(1);

/** A picture in the game's own square dots. */
export function Pixels({ game, image, name = "", large = false }: { game: Game; image: string; name?: string; large?: boolean }): JSX.Element {
  const [missing, miss] = useState(false);
  return missing || !image ? <span class={`sdv-pic none ${large ? "hero-art" : ""}`} aria-hidden="true" data-letter={name[0] ?? "?"} />
    : <img class={`sdv-pic ${large ? "hero-art" : ""}`} {...(large ? {} : { "data-morph": "" })} src={game.asset(image)} alt="" loading="lazy" width="48" height="48" onError={() => miss(true)} />;
}

export function Named({ game, name }: { game: Game; name: string }): JSX.Element {
  const t = game.view.named(name);
  return t ? <A to={thingTo(t)} class="sdv-named"><Pixels game={game} image={t.image} name={name} />{name}</A> : <span class="sdv-named">{name}</span>;
}

export const Meter = ({ have, goal }: { have: number; goal: number }): JSX.Element => <span class="sdv-meter" aria-hidden="true"><i style={{ width: `${goal ? Math.min(100, 100 * have / goal) : 0}%` }} /></span>;

export const Empty = ({ name }: { name: string }): JSX.Element => <section><h1>{name}</h1><p class="empty">Nothing here yet. The game's data arrives with the server's first sync, and what you enter is kept until then.</p></section>;
