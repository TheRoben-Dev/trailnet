import { defineGame } from "@core/types";
import { CreaturesPage } from "./creatures-page";
import { NurseryPage } from "./nursery-page";
import { glance, GoalsPage, Summary } from "./pages";
import { SyncPage } from "./sync-page";
import { TamesPage } from "./tames-page";
import type { View } from "./types";
import { entities, makeView } from "./view";
import "./ark.css";

export default defineGame<View>({
  pages: [
    { path: "creatures", title: "Creatures", capability: "creatures", nav: true, component: CreaturesPage, about: "What each one eats, and how long taming and raising take" },
    { path: "nursery", title: "Nursery", capability: "nursery", nav: true, component: NurseryPage, about: "Clocks for your eggs and young ones" },
    { path: "tames", title: "Tames", capability: "roster", nav: true, component: TamesPage, about: "Your creatures and their stats, side by side" },
    { path: "guardians", title: "Guardians", capability: "checklist", nav: true, component: GoalsPage, about: "Bosses and artifacts, map by map" },
    { path: "sync", title: "Sync", capability: "account-import", nav: true, component: SyncPage, about: "Bring in your creatures from the game" },
  ],
  view: makeView,
  entities,
  gameVersion: (files) => (files as { creatures?: { version?: string | null } }).creatures?.version ?? null,
  trackers: [],
  reminders: [{ key: "nursery", label: "Young ones growing up", about: "When somebody in your nursery is grown up that day" }],
  Summary,
  glance,
});
