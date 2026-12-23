import { defineGame } from "@core/types";
import { AlchemyPage } from "./alchemy-page";
import { glance, Goals, Map, Summary } from "./pages";
import type { View } from "./types";
import { entities, makeView } from "./view";
import "./skyrim.css";

export default defineGame<View>({
  pages: [
    { path: "map", title: "Map", capability: "map", nav: true, component: Map, about: "Barrows, ruins, dragon lairs and every other place" },
    { path: "collections", title: "Collections", capability: "checklist", nav: true, component: Goals, about: "Stones of Barenziah, dragon priest masks and more" },
    { path: "alchemy", title: "Alchemy", capability: "recipes", nav: true, component: AlchemyPage, about: "What you can brew from what's in your bag" },
  ],
  view: makeView,
  entities,
  gameVersion: () => null,
  trackers: [],
  Summary,
  glance,
});
