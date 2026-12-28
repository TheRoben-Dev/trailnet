import type { PageProps } from "@core/types";
import type { JSX } from "preact";
import { UpgradePage as SharedUpgrades } from "../../shared/web/upgrade-page";
import type { UpgradeWords } from "../../shared/web/upgrade-types";
import { Credit, Picture } from "./parts";
import type { View } from "./types";
import { kit } from "./upgrade";

const WORDS: UpgradeWords = {
  base: "/hsr", Picture, one: "character", a: "a character", page: "/hsr/characters", cone: "Light cone",
  presets: { middle: "Level 80, traces at 8", all: "Everything maxed", next: "Only the next ascension" }, ascended: "Already ascended past level",
  groups: { ability: "Bonus abilities", stat: "Stat boosts" }, raised: (goal) => `These traces need Ascension ${goal.ascension}, so the goal counts level ${goal.level}.`,
  old: "Your last import is from before TrailNet kept trace levels.", power: "Trailblaze Power", spent: "power", weekly: "Bosses only give rewards",
  drops: "Add up some runs at your current Equilibrium Level: the power you spent, and what you got for it. More runs make a better estimate. Start again when your Equilibrium Level goes up.",
};

export const UpgradePage = ({ game, params }: PageProps<View>): JSX.Element => (
  <SharedUpgrades game={game} params={params} kit={kit} words={WORDS} credits={<><Credit game={game} name="resources" /><Credit game={game} name="upgrades" /></>} />
);
