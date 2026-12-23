import type { GameContext, PageProps } from "@core/types";
import type { JSX } from "preact";
import { Marks as SharedMarks } from "../../shared/web/marks";
import { NewsPage as SharedNews } from "../../shared/web/newspage";
import { PlannerPage as SharedPlanner } from "../../shared/web/planner-page";
import type { Words } from "../../shared/web/types";
import { UpgradePage as SharedUpgrades } from "../../shared/web/upgrade-page";
import type { UpgradeWords } from "../../shared/web/upgrade-types";
import { WarpPage as SharedWarps } from "../../shared/web/warps";
import { Credit, Picture } from "./parts";
import type { View } from "./types";
import { kit } from "./upgrade";

/** ZZZ's words for the pages it shares with other games. */
const WORDS: Words = {
  base: "/zzz", Picture,
  owned: (game, id) => { const who = (game.view as View).characters.get(id); return who?.owned ? who.eidolon ?? 0 : -1; },
  one: { character: "agent", cone: "W-Engine" }, many: { character: "agents", cone: "W-Engines" },
  copies: (kind, n) => (kind === "cone" ? `Phase ${n + 1}` : `Mindscape ${n}`), short: (kind, n) => (kind === "cone" ? `P${n + 1}` : `M${n}`),
  most: { character: 6, cone: 4 }, top: "S-Rank", warp: "channel", warps: "Channels",
  currency: "Polychrome", money: "Polychrome", passes: "Encrypted Master Tapes", daily: { amount: 60, source: "Daily Errands give" },
  records: [
    "In the game, open Signal Search, choose the channel, then its details and search history. It lists your searches, newest first. Count the ones above your latest S-Rank. This count is often called pity.",
    "If that S-Rank was the featured one, leave the box unticked. If it was any other, tick it. The history only reaches back a limited time and can lag behind by an hour or so.",
  ],
  refund: "Residual Signals you get back aren't counted. They would add a few pulls to what you have.",
  collab: { label: "Collaboration channel", note: "These keep their own pull count and guarantee.", group: "Channels without an end date" },
  level: "Inter-Knot Level", newsNote: "Shop offers are left out. Story text opens when you've finished the newest story TrailNet knows.",
};
export const WarpPage = (p: PageProps<View>): JSX.Element => <SharedWarps {...p} words={WORDS} />;
export const PlannerPage = (p: PageProps<View>): JSX.Element => <SharedPlanner {...p} words={WORDS} />;
export const NewsPage = (p: PageProps<View>): JSX.Element => <SharedNews {...p} words={WORDS} />;
export const Marks = ({ game }: { game: GameContext<View> }): JSX.Element => <SharedMarks game={game} words={WORDS} />;

const UPGRADES: UpgradeWords = {
  base: "/zzz", Picture, one: "agent", a: "an agent", page: "/zzz/agents", cone: "W-Engine",
  presets: { middle: "Level 60, skills at 9", all: "Everything maxed", next: "Only the next promotion" }, ascended: "Already promoted past level",
  groups: { ability: "", stat: "" }, raised: (goal) => `These skills need level ${goal.level}, so the goal counts that too.`,
  old: "", power: "Battery Charge", spent: "Battery Charge", weekly: "",
  drops: "Add up some runs at your current Inter-Knot Level: the Battery Charge you spent, and what you got for it. More runs make a better estimate. Start again when the stages you can choose get harder.",
};
export const UpgradePage = ({ game, params }: PageProps<View>): JSX.Element => (
  <SharedUpgrades game={game} params={params} kit={kit} words={UPGRADES} credits={<Credit game={game} name="upgrades" />} />
);
