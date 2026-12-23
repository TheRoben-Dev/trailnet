import { defineGame } from "@core/types";
import { Drop } from "./drop";
import { glance, Goals, Map, Summary } from "./pages";
import { Shop } from "./shop";
import { StatsPage } from "./stats";
import type { View } from "./types";
import { entities, makeView } from "./view";
import "./fortnite.css";

export default defineGame<View>({
  pages: [
    { path: "map", title: "Map", capability: "map", nav: true, component: Map, about: "The island as it is now, with every named place" },
    { path: "drop", title: "Drop", capability: "drop-picker", nav: true, component: Drop, about: "Let TrailNet pick where you land, and see what works" },
    { path: "shop", title: "Shop", capability: "item-shop", nav: true, component: Shop, about: "What's in the item shop today" },
    { path: "checklist", title: "Checklist", capability: "checklist", nav: true, component: Goals, about: "This season's longer quests" },
    { path: "stats", title: "Stats", capability: "account-import", nav: true, component: StatsPage, about: "Your matches and wins, by display name" },
  ],
  view: (files, { facts }) => makeView(files, facts),
  entities,
  gameVersion: (files) => (files.season as View["season"] | undefined)?.version ?? null,
  trackers: [],
  reminders: [{ key: "shop", label: "Items on your wishlist", about: "When something you marked is in the shop and about to leave" }],
  Summary,
  glance,
});
