import { defineGame } from "@core/types";
import { DropsPage } from "./drops-page";
import { Fissures } from "./live";
import { glance, Mastery, Summary } from "./mastery";
import { SyncPage } from "./sync";
import type { View } from "./types";
import { entities, makeView } from "./view";
import "./warframe.css";

export default defineGame<View>({
  pages: [
    { path: "fissures", title: "Fissures", capability: "live", nav: true, component: Fissures, about: "Void Fissures, the Sortie and Baro, as they are right now" },
    { path: "mastery", title: "Mastery", capability: "mastery", nav: true, component: Mastery, about: "Everything that gives mastery, and what you're missing" },
    { path: "drops", title: "Drops", capability: "drops", nav: true, component: DropsPage, about: "Where anything drops, and which relics are worth opening" },
    { path: "sync", title: "Sync", capability: "account-import", nav: true, component: SyncPage, about: "Bring in your ranks from the game, without a login" },
  ],
  view: makeView,
  entities,
  gameVersion: () => null,
  trackers: [],
  Summary,
  glance,
});
