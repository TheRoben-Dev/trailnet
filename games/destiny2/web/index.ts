import { defineGame } from "@core/types";
import { Exotics } from "./exotics";
import { SyncPage } from "./sync";
import { glance, Summary, Titles } from "./titles";
import type { View } from "./types";
import { entities, makeView } from "./view";
import { Weapons } from "./weapons";
import { Week } from "./week";
import "./destiny2.css";

export default defineGame<View>({
  pages: [
    { path: "titles", title: "Titles", capability: "checklist", nav: true, component: Titles, about: "Every seal, and what's left before you can wear its title" },
    { path: "exotics", title: "Exotics", capability: "mastery", nav: true, component: Exotics, about: "Every Exotic and catalyst, and how to get the ones you're missing" },
    { path: "weapons", title: "Weapons", capability: "finder", nav: true, component: Weapons, about: "Find a weapon by the perks it can roll" },
    { path: "week", title: "This week", capability: "live", nav: true, component: Week, about: "Raids and dungeons to tick off, the reset, and Xûr" },
    { path: "sync", title: "Sync", capability: "account-import", nav: true, component: SyncPage, about: "Bring in your progress by your Bungie Name" },
  ],
  view: makeView,
  entities,
  gameVersion: () => null,
  trackers: [],
  Summary,
  glance,
});
