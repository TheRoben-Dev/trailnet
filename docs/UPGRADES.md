# How the upgrade planner counts

The Upgrades page takes a character from where they are to a goal, and lists what that uses up. The code is in
`games/hsr/web/upgrade.ts`.

## What is exact

Materials and Credits for each ascension and trace level, the EXP of every level, what EXP items are worth, synthesis
recipes, and the Trailblaze Power a run costs. All of it is synced from the game's own tables ([DATA_SOURCES.md](DATA_SOURCES.md)).

- **EXP** is counted from the start of the current level, because an import doesn't say how far into a level someone is.
- **Credits** include leveling, at the rate the client uses. The few that synthesis takes are left out.
- **Ascensions** come along when a goal needs them. If a trace needs a later ascension, the goal's level goes up too, and
  the page says so.
- **Enhanced kits** share their traces with the original, so they're paid for once.
- **What you have** counts from the lowest rarity up. Whatever is spare becomes the next rarity at the recipe's rate. High
  rarities are never broken down, and swapping one material for another in the Omni-Synthesizer isn't counted.

## What is an estimate

No permitted source says how much a run drops, so TrailNet ships no numbers for it. You enter the power you spent and what
you got, and the estimate uses that average. Without a count, a part says so and stays out of the total.

For materials with rarities, each one has to be covered together with everything below it, because a low rarity can become
a high one but not the other way round. The rarity that takes the longest decides.

The count is kept per kind of material, on the assumption that places of one kind drop the same amounts. Whatever else a
run gives on the side, such as Credits from bosses, isn't subtracted, so totals lean a little high.

## Starting point

An import fills in levels, traces and the light cone. Changes you make are saved with the plan. The next import replaces
the starting point and keeps the goal. What you have and what your runs drop is shared by all plans.

## Zenless Zone Zero

The counting is shared (`games/shared/web/upgrade.ts`). `games/zzz/web/upgrade.ts` has the levels and where things come from.

- Skills need an agent level, not a promotion, so a goal can raise the level.
- Certification seals, chips and W-Engine components turn into the next rarity three for one. The Denny that takes isn't counted.
- Hamster Cage Passes and other rewards have no place to farm, so they're listed apart from the Battery Charge.
