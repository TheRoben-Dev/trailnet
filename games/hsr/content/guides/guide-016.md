---
id: guide-016
topic: system
title: "Damage words: Additional, True, Break and the rest"
summary: Six kinds of damage and which bonuses count for each.
gameVersion: "4.7"
sources:
  - label: "The game's own rules, tutorials and enemy texts, through turnbasedgamedata"
    url: https://gitlab.com/Dimbreath/turnbasedgamedata
author: Claude (AI)
reviewed: 2026-12-23
status: draft
related: [guide-019, guide-011]
---
Two abilities can both say "deals damage" and still grow from different stats. The words in front tell you which.

| Kind | CRIT | Damage boosts | Good to know |
|---|---|---|---|
| Normal damage | Yes | Yes | Basic ATK, Skill, Ultimate, follow-up |
| Damage over time | No | Yes | Triggers on the enemy's turn |
| Break DMG | No | No | Grows with Break Effect, level and the enemy's Toughness |
| Super Break DMG | No | No | Also counts as Break DMG |
| Additional DMG | See the ability | See the ability | An extra on a hit, not an attack |
| True DMG | No | No | Has no type, and nothing changes it |

## What follows from that

- **Additional DMG and True DMG aren't attacks.** They don't start effects that wait for an attack.
- **True DMG is a share of something else.** Raise the damage it's taken from, and it rises too.
- **DEF reduction counts for more than normal damage.** Relic sets that ignore DEF exist for damage over time and for breaks too. If you mix damage kinds in one team, it's a safe bonus to bring.
- **Break Effect does nothing for normal damage**, and CRIT does nothing for a break. Don't split one character's substats between the two unless their kit asks for it.

## RES and RES PEN

Enemies also have resistance per type. Being weak to a type and having low resistance against it usually go together. Resistance penetration ignores a part of it. It's rarer than damage boosts, and worth a lot for that reason.
