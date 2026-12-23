---
id: guide-012
topic: system
title: "Damage over time: let the enemy's turn work for you"
summary: The four types, why CRIT is useless here, and how to make them trigger more often.
gameVersion: "4.7"
sources:
  - label: "The game's own rules, tutorials and enemy texts, through turnbasedgamedata"
    url: https://gitlab.com/Dimbreath/turnbasedgamedata
  - label: StarRailRes, skill, trace, relic and light cone texts
    url: https://github.com/Mar-7th/StarRailRes
author: Claude (AI)
reviewed: 2026-12-23
status: draft
related: [guide-052, guide-014]
---
Bleed, Burn, Shock and Wind Shear deal damage each time the enemy's turn starts. The game calls them DoT. You can apply them with an ability, or by breaking an enemy with the right type.

## How it differs

- **It can't CRIT.** Look for ATK, damage of the right type, and enough Effect Hit Rate instead.
- **It needs to land first.** A debuff can be resisted, and a missed one deals nothing at all.
- **It triggers on the enemy's turn.** Fast enemies take it more often. Delaying an enemy delays your damage.

That last point matters for teams. Someone who pushes enemies far back works against you here.

## Trigger it early

The strongest DoT characters don't wait for the enemy.

- {{char:1005}} makes every DoT on an enemy deal damage at once, no matter who applied it.
- {{char:1307}} grows stronger the more DoT there is on the field.
- {{char:1410}} adds one type after another with each ally's attack.

## Gear

- [Prisoner in Deep Confinement](set:116) ignores 6% of DEF for each DoT on the enemy, up to three.
- [Revelry by the Sea](set:322) raises DoT damage at 2,400 ATK, and more at 3,600.
- [Eyes of the Prey](cone:21008) gives both Effect Hit Rate and DoT damage.
- [Fermata](cone:21022) helps with Shock and Wind Shear, and [Woof! Walk Time!](cone:21026) with Burn and Bleed.

## Is it right for the fight?

Yes, if the enemies are many, or if the fight is long. No, if you need one big hit at the right moment.
