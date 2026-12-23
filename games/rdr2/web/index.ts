import { defineGame } from "@core/types";
import { Goals, Map, Summary, Wildlife } from "./pages";
import { SyncPage } from "./sync";
import type { View } from "./types";
import { entities, makeView } from "./view";
import "./rdr2.css";
import "./theme.css";

export default defineGame<View>({
  pages: [
    { path: "map", title: "Map", capability: "map", nav: true, component: Map, about: "Collectibles, legendary animals and hidden sights" },
    { path: "checklist", title: "Checklist", capability: "checklist", nav: true, component: Goals, about: "Everything the game counts for 100%" },
    { path: "wildlife", title: "Wildlife", capability: "finder", nav: true, component: Wildlife, about: "Where to find each animal, fish and plant" },
    { path: "sync", title: "Sync", capability: "account-import", nav: true, component: SyncPage, about: "Bring in progress from Steam or a PC save" },
  ],
  view: makeView,
  entities,
  gameVersion: () => null,
  trackers: [],
  Summary,
});
