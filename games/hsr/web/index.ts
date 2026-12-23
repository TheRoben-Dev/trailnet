import { defineGame, type Req, type Tracker } from "@core/types";
import { CheckPage } from "./check";
import { FarmPage } from "./farming";
import { GearPage } from "./gear";
import { Marks } from "./marks";
import { NewsPage } from "./newspage";
import { PlannerPage } from "./planner-page";
import { OwnedPicker, Roster } from "./roster";
import { Summary } from "./summary";
import { TeamsPage } from "./teams-page";
import { UpgradePage } from "./upgrade-page";
import type { Files, View } from "./types";
import { entities, makeView } from "./view";
import { WarpPage } from "./warps";
import "./hsr.css";

/** Shown once the first world is finished, so nobody learns about a system too early. */
const LATER = "m1011503";
const stars = (key: string, label: string, max: number): Tracker => ({ key: `end/${key}`, group: "Endgame stars this cycle", label, type: "number", max, req: LATER });
const open = (key: string, label: string, req?: Req): Tracker => ({ key: `open/${key}`, group: "Unlocked", label, type: "flag", ...(req ? { req } : {}) });

export default defineGame<View>({
  pages: [
    { path: "check", title: "Build check", capability: "build-check", nav: true, component: CheckPage, about: "See what holds each character back" },
    { path: "farm", title: "Farm next", capability: "farming", nav: true, component: FarmPage, about: "Where your Trailblaze Power does the most" },
    { path: "upgrades", title: "Upgrades", capability: "upgrade-planner", nav: true, component: UpgradePage, about: "What a character still needs, and where to get it" },
    { path: "teams", title: "Teams", capability: "team-builder", nav: true, component: TeamsPage, about: "Who to bring, from the characters you own" },
    { path: "characters", title: "Characters", capability: "roster", nav: true, component: Roster, about: "Builds, light cones and teams" },
    { path: "gear", title: "Gear", capability: "roster", component: GearPage },
    { path: "warps", title: "Pull calculator", capability: "pull-calculator", nav: true, component: WarpPage, about: "Your real odds before you warp" },
    { path: "pulls", title: "Pull planner", capability: "pull-planner", nav: true, component: PlannerPage, about: "What you can afford on the banners ahead" },
    { path: "news", title: "News", capability: "news", nav: true, component: NewsPage, about: "Events, warps and version notes" },
  ],
  view: makeView,
  entities,
  gameVersion: (files) => (files as unknown as Files).roster.gameVersion,
  trackers: [
    { key: "level", group: "Account", label: "Trailblaze Level", type: "number", max: 80 },
    { key: "equilibrium", group: "Account", label: "Equilibrium Level", type: "number", max: 6 },
    stars("moc", "Memory of Chaos", 36), stars("pf", "Pure Fiction", 12), stars("as", "Apocalyptic Shadow", 12),
    open("caverns", "Cavern of Corrosion", { any: ["m4010125", LATER] }), open("simulated", "Simulated Universe", { any: ["m4030001", LATER] }),
    open("divergent", "Divergent Universe", "m1021501"), open("forgotten", "Forgotten Hall", LATER),
  ],
  reminders: [
    { key: "events", label: "Events about to end", about: "Events with a date in the game's notices, from your Trailblaze Level." },
    { key: "endgame", label: "Endgame resets", about: "Memory of Chaos, Pure Fiction and Apocalyptic Shadow, once you've unlocked them." },
  ],
  Marks,
  Summary,
  Setup: OwnedPicker,
});
