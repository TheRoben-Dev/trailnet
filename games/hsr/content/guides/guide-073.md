---
id: guide-073
topic: character
title: "Kafka: make every damage over time count twice"
summary: She sets off all damage over time on an enemy at once, whoever applied it.
gameVersion: "4.7"
sources:
  - label: StarRailRes, skill, trace, relic and light cone texts
    url: https://github.com/Mar-7th/StarRailRes
  - label: Fribbels HSR Optimizer, recommended gear
    url: https://github.com/fribbels/hsr-optimizer
author: Claude (AI)
reviewed: 2026-12-23
status: draft
related: [guide-047, guide-052]
refs: ["char:1005"]
---
Damage over time normally waits for the enemy's turn. Kafka doesn't. Her attacks make every such effect on the target deal its damage right away, including the ones your teammates put there.

## How the kit works

- **Skill:** besides its own damage, it sets off all damage over time on the target for 75% of its normal damage, and on the enemies next to it for 50%.
- **Ultimate:** a 100% base chance to Shock all enemies, and then everything they have goes off for 120%. The Shock is worth 290% of her ATK per turn and lasts two turns.
- **Talent:** after a teammate attacks, she follows up on the same target and Shocks it. She has two of these, gets one back at the end of her turn, and another after her Ultimate. With the trace Thorns, each also sets off the effects on the target for 80%.

The more different effects an enemy carries, the more each of her attacks is worth. That's the reason to surround her with others who apply them.

## In battle

1. Let teammates apply their effects first. Her Skill does little against a clean enemy.
2. Aim the Skill at the middle of a group, so the neighbours go off too.
3. Use the Ultimate when most enemies have at least two effects. It also refreshes a follow-up.

## Effect Hit Rate has a second use

The trace Torture raises an ally's ATK by 100% if they have at least 75% Effect Hit Rate, and she counts as well. For each damage over time character on the team, 75% is the number to reach first.

## Who to bring

{{char:1307}} and {{char:1410}} are the source's partners for her. Early on, {{char:1108}} and {{char:1210}} apply effects that work the same way. Add a healer, and don't worry about CRIT for anyone.

## Which version this covers

The game gave {{char:1005}} an enhanced kit, and every number here belongs to it. Everyone has it by default. If yours looks different, check Character Enhancement in the character details.

## What to equip

- **Relics:** four pieces of [Prisoner in Deep Confinement](set:116).
- **Planar ornaments:** [Revelry by the Sea](set:322) or [Firmament Frontline: Glamoth](set:311).
- **Light cone:** [Patience Is All You Need](cone:23006), a 5★, is the source's default.
- **Main stats:** ATK or Effect Hit Rate on the body, SPD or ATK on the feet, ATK or Lightning damage on the sphere, ATK or Energy Regeneration Rate on the rope.
- **Substats, best first:** ATK%, Effect Hit Rate, CRIT Rate, CRIT DMG.

ATK and Effect Hit Rate do the work. The damage over time itself can't CRIT, so CRIT only helps the smaller part of her damage.

*Numbers are for level 10 abilities and a level 6 Basic ATK, without Eidolons.*
