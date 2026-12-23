import { makeUpgrades } from "../../shared/web/upgrade";

/** Star Rail's levels, and where its materials come from. */
export const kit = makeUpgrades({
  top: 80, first: 20, last: 6, needs: "ascension", middle: 8, credits: "2",
  farmed: {
    exp: { title: "Character EXP", run: "calyx" }, trace: { title: "Trace materials", run: "calyx", tiers: ["2★ materials", "3★ materials", "4★ materials"] },
    shadow: { title: "Ascension materials", run: "shadow" }, echo: { title: "Boss materials", run: "echo" },
    coneExp: { title: "Light cone EXP", run: "calyx" }, credits: { title: "Credits", run: "calyx" },
  },
  elsewhere: {
    enemy: { title: "Dropped by enemies", text: "No Trailblaze Power needed. Enemies in the open world drop these, and assignments bring the lowest rarity." },
    reward: { title: "Rewards and shops", text: "These can't be farmed. Open the item in the game to see where it's handed out." },
  },
});
