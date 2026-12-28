import { defineGame } from "@core/types";
import { BasesPage, PortalsPage } from "./places";
import { glance, PlanPage, Summary } from "./plan-page";
import { RecipesPage } from "./recipes-page";
import { SyncPage } from "./sync";
import type { View } from "./types";
import { entities, makeView } from "./view";
import "./nms.css";

export default defineGame<View>({
  pages: [
    { path: "plan", title: "Plan", capability: "recipe-planner", nav: true, component: PlanPage, about: "Say what you want to make, and see what you have to gather" },
    { path: "portals", title: "Portals", capability: "portals", nav: true, component: PortalsPage, about: "Coordinates to glyphs and back, and the places you've saved" },
    { path: "bases", title: "Bases", capability: "bases", nav: true, component: BasesPage, about: "A logbook of your bases, with addresses and notes" },
    { path: "recipes", title: "Recipes", capability: "recipes", nav: true, component: RecipesPage, about: "Everything you can craft, refine or cook" },
    { path: "sync", title: "Sync", capability: "account-import", nav: true, component: SyncPage, about: "Bring in your things and bases from a save" },
  ],
  view: makeView,
  entities,
  gameVersion: (files) => (files as { things?: { version?: string | null } }).things?.version ?? null,
  trackers: [],
  Summary,
  glance,
});
