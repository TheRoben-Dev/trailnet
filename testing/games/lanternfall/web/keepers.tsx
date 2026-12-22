import type { PageProps } from "@core/types";
import { useTitle } from "@core/ui";
import type { JSX } from "preact";
import type { View } from "./index";

export function Keepers({ game }: PageProps<View>): JSX.Element {
  useTitle("Keepers");
  return (
    <section>
      <h1>Keepers</h1>
      <ul>{game.view.keepers.map((k) => <li key={k.id}>{k.name}, {k.craft}</li>)}</ul>
      {game.view.hidden > 0 && <p>{game.view.hidden} beyond your trail</p>}
    </section>
  );
}
