import { defineGame } from "@core/types";
import { BundlesPage } from "./bundles-page";
import { CollectionPage } from "./collection-page";
import { CropsPage } from "./crops-page";
import { glance, Summary } from "./home";
import { PerfectionPage } from "./perfection-page";
import { SyncPage } from "./sync-page";
import { TodayPage } from "./today-page";
import type { View } from "./types";
import { entities, makeView } from "./view";
import { VillagersPage } from "./villagers-page";
import "./stardew.css";

export default defineGame<View>({
  pages: [
    { path: "today", title: "Today", capability: "calendar", nav: true, component: TodayPage, about: "Birthdays, festivals and what to do before the season ends" },
    { path: "collection", title: "Collection", capability: "collection", nav: true, component: CollectionPage, about: "Everything to ship, catch, cook, craft and donate" },
    { path: "bundles", title: "Bundles", capability: "bundles", nav: true, component: BundlesPage, about: "What the community center still needs" },
    { path: "villagers", title: "Villagers", capability: "villagers", nav: true, component: VillagersPage, about: "Hearts, birthdays and the gifts they love" },
    { path: "crops", title: "Crops", capability: "crops", nav: true, component: CropsPage, about: "What still ripens in time, and what it earns" },
    { path: "perfection", title: "Perfection", capability: "checklist", nav: true, component: PerfectionPage, about: "The long run: hunts, stardrops and everything else" },
    { path: "sync", title: "Sync", capability: "account-import", nav: true, component: SyncPage, about: "Fill everything in from your save" },
  ],
  view: makeView,
  entities,
  gameVersion: (files) => (files as { valley?: { version?: string } }).valley?.version ?? null,
  trackers: [],
  Summary,
  glance,
});
