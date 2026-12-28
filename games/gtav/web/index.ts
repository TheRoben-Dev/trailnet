import { defineGame } from "@core/types";
import { GaragePage } from "./garage";
import { glance, Goals, Map, Summary } from "./pages";
import { SyncPage } from "./sync";
import type { View } from "./types";
import { entities, makeView } from "./view";
import "./gtav.css";

export default defineGame<View>({
  pages: [
    { path: "map", title: "Map", capability: "map", nav: true, component: Map, about: "Collectibles of the story and of GTA Online" },
    { path: "checklist", title: "Checklist", capability: "checklist", nav: true, component: Goals, about: "Everything that counts for 100%, and the online collections" },
    { path: "garage", title: "Garage", capability: "garage", nav: true, component: GaragePage, about: "Every vehicle, and which of them are yours" },
    { path: "sync", title: "Sync", capability: "account-import", nav: true, component: SyncPage, about: "Bring in progress from Steam or a PC save" },
  ],
  view: makeView,
  entities,
  gameVersion: () => null,
  trackers: [],
  Summary,
  glance,
});
