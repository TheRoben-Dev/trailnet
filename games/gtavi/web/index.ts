import { defineGame } from "@core/types";
import { glance, Goals, Map, Summary } from "./pages";
import type { View } from "./types";
import { entities, makeView } from "./view";

export default defineGame<View>({
  pages: [
    { path: "map", title: "Map", capability: "map", nav: true, component: Map, about: "Collectibles, stunts, races and places to rob" },
    { path: "checklist", title: "Checklist", capability: "checklist", nav: true, component: Goals, about: "Everything the game counts for 100%" },
  ],
  view: makeView,
  entities,
  gameVersion: () => null,
  trackers: [],
  Summary,
  glance,
});
