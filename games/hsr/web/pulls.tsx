import type { GameContext, PageProps } from "@core/types";
import type { JSX } from "preact";
import { Marks as SharedMarks } from "../../shared/web/marks";
import { NewsPage as SharedNews } from "../../shared/web/newspage";
import { PlannerPage as SharedPlanner } from "../../shared/web/planner-page";
import type { Words } from "../../shared/web/types";
import { WarpPage as SharedWarps } from "../../shared/web/warps";
import { Picture } from "./parts";
import type { View } from "./types";

/** Star Rail's words for the pages it shares with other games. */
const WORDS: Words = {
  base: "/hsr", Picture,
  owned: (game, id) => { const who = (game.view as View).characters.get(id); return who?.owned ? who.eidolon ?? 0 : -1; },
  one: { character: "character", cone: "light cone" }, many: { character: "characters", cone: "light cones" },
  copies: (kind, n) => (kind === "cone" ? `Superimposition ${n + 1}` : `Eidolon ${n}`), short: (kind, n) => (kind === "cone" ? `S${n + 1}` : `E${n}`),
  most: { character: 6, cone: 4 }, top: "5★", warp: "warp", warps: "Warps",
  currency: "Stellar Jade", money: "jade", passes: "Special Passes", daily: { amount: 60, source: "Daily Training gives" },
  records: [
    "In the game, open Warp, choose the banner, then View Details and Records. The records list your pulls, newest first. Count the pulls above your latest 5★. This count is often called pity.",
    "If that 5★ was the featured one, leave the box unticked. If it was any other, tick it. Records only reach back a limited time and can lag behind by an hour or so.",
  ],
  refund: "Undying Starlight refunds aren't counted. They would add a few pulls to what you have.",
  collab: { label: "Collaboration warp", note: "These keep their own pull count and guarantee.", group: "Collaboration warps without an end date" },
  level: "Trailblaze Level", newsNote: "Store offers are left out. Story text opens when you've finished the newest story TrailNet knows.",
};

export const WarpPage = (p: PageProps<View>): JSX.Element => <SharedWarps {...p} words={WORDS} />;
export const PlannerPage = (p: PageProps<View>): JSX.Element => <SharedPlanner {...p} words={WORDS} />;
export const NewsPage = (p: PageProps<View>): JSX.Element => <SharedNews {...p} words={WORDS} />;
export const Marks = ({ game }: { game: GameContext<View> }): JSX.Element => <SharedMarks game={game} words={WORDS} />;
