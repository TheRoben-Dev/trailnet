import { defineGame, type Tracker } from "@core/types";
import { CheckPage } from "./check";
import { FarmPage } from "./farming";
import { GearPage } from "./gear";
import { Marks, NewsPage, PlannerPage, UpgradePage, WarpPage } from "./pulls";
import { OwnedPicker, Roster } from "./roster";
import { Summary } from "./summary";
import { TeamsPage } from "./teams-page";
import type { Files, View } from "./types";
import { entities, makeView } from "./view";
import "../../shared/web/gacha.css";
import "./zzz.css";
import "./theme.css";

/** Shown once Chapter 3 is finished, so nobody learns about a system too early. */
const LATER = "q100303000";
const later = (t: Tracker): Tracker => ({ ...t, group: "Endgame this cycle", req: LATER });

export default defineGame<View>({
  pages: [
    { path: "check", title: "Build check", capability: "build-check", nav: true, component: CheckPage, about: "See what holds each agent back" },
    { path: "farm", title: "Farm next", capability: "farming", nav: true, component: FarmPage, about: "Where your Battery Charge does the most" },
    { path: "agents", title: "Agents", capability: "roster", nav: true, component: Roster, about: "Builds, W-Engines and partners" },
    { path: "upgrades", title: "Upgrades", capability: "upgrade-planner", nav: true, component: UpgradePage, about: "What an agent still needs, and where to get it" },
    { path: "teams", title: "Teams", capability: "team-builder", nav: true, component: TeamsPage, about: "Who to bring, from the agents you own" },
    { path: "gear", title: "Gear", capability: "roster", component: GearPage },
    { path: "warps", title: "Pull calculator", capability: "pull-calculator", nav: true, component: WarpPage, about: "Your real odds before you pull" },
    { path: "pulls", title: "Pull planner", capability: "pull-planner", nav: true, component: PlannerPage, about: "What you can afford on the channels ahead" },
    { path: "news", title: "News", capability: "news", nav: true, component: NewsPage, about: "Events, channels and version notes" },
  ],
  view: makeView,
  entities,
  gameVersion: (files) => (files as unknown as Files).roster.gameVersion,
  trackers: [
    { key: "level", group: "Account", label: "Inter-Knot Level", type: "number", max: 60 },
    later({ key: "end/assault", group: "", label: "Deadly Assault stars", type: "number", max: 9 }),
    later({ key: "end/shiyu", group: "", label: "Shiyu Defense cleared", type: "flag" }),
  ],
  reminders: [{ key: "events", label: "Events about to end", about: "Events with a date in the game's notices, from your Inter-Knot Level." }],
  Marks,
  Summary,
  Setup: OwnedPicker,
});
