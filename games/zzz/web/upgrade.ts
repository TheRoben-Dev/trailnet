import { makeUpgrades } from "../../shared/web/upgrade";

const chips = (name: string): string[] => ["Basic", "Advanced", "Specialized"].map((tier) => `${tier} ${name}`);

/** ZZZ's levels, and where its materials come from. */
export const kit = makeUpgrades({
  top: 60, first: 10, last: 5, needs: "level", middle: 9, credits: "10",
  farmed: {
    exp: { title: "Agent EXP", run: "simulation", where: "Combat Simulation" }, skill: { title: "Skill chips", run: "simulation", where: "Combat Simulation", tiers: chips("chips") },
    promotion: { title: "Certification seals", run: "simulation", where: "Combat Simulation", tiers: ["Basic seals", "Advanced seals", "Top seals"] },
    expert: { title: "Core Skill data", run: "expert" }, hunt: { title: "Notorious Hunt materials", run: "hunt" },
    coneExp: { title: "W-Engine EXP", run: "simulation", where: "Combat Simulation" },
    engine: { title: "W-Engine components", run: "simulation", where: "Combat Simulation", tiers: chips("components") },
    credits: { title: "Denny", run: "simulation", where: "Combat Simulation" },
  },
  elsewhere: { reward: { title: "Rewards and shops", text: "These can't be farmed. Open the item in the game to see where it's handed out." } },
});
