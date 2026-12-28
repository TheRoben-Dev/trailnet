import { NumberField, Provenance } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import type { Game, Item, View, Way } from "./types";
import { haveKey } from "./view";

export const source = (game: Game, name: string): JSX.Element => <Provenance source={game.index.sources.find((s) => s.name === name)} />;
export const count = (n: number): string => n.toLocaleString("en");

/** The thing's picture on a tile in its own colour, as in the game's inventory. */
export function Tile({ game, item, large = false }: { game: Game; item: Item; large?: boolean }): JSX.Element {
  const [missing, miss] = useState(false);
  return (
    <span class={`nms-tile ${large ? "hero-art" : ""}`} {...(large ? {} : { "data-morph": "" })} style={item.colour ? { "--own": `#${item.colour}` } : {}}>
      {item.image && !missing ? <img src={game.asset(item.image)} alt="" loading="lazy" width="128" height="128" onError={() => miss(true)} /> : <span aria-hidden="true">{item.symbol || item.name[0]}</span>}
    </span>
  );
}

const MACHINES = ["", "Any refiner", "A Medium or Large Refiner", "A Large Refiner"];
export const machine = (way: Way): string => (way.how === "craft" ? "In your inventory" : way.how === "cook" ? "Nutrient Processor" : MACHINES[way.from.length] ?? "A refiner");
export const VERB = { craft: "Craft", refine: "Refine", cook: "Cook" } as const;

/** "2 Carbon + 2 Oxygen". */
export function recipe(view: View, way: Way): string {
  return way.from.map(([id, n]) => `${count(n)} ${view.item(id)?.name ?? "something"}`).join(" + ");
}

/** How many the player has. What they type here counts, whatever a save says. Empty goes back to the save. */
export function Have({ game, item }: { game: Game; item: Item }): JSX.Element {
  return (
    <label class="nms-have"><span class="visually-hidden">How many {item.name} you have</span><span aria-hidden="true">Have</span>
      <NumberField min={0} max={9_999_999} value={item.have ? String(item.have) : ""} placeholder="0" onChange={(e) => {
        const typed = e.currentTarget.value.trim(), n = Math.min(9_999_999, Math.max(0, Math.round(Number(typed)) || 0));
        game.set({ [haveKey(item.id)]: typed === "" ? null : n });
      }} /></label>
  );
}
