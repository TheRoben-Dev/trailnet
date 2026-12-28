---
id: guide-010
topic: system
title: What each type does when it breaks an enemy
summary: Seven types, seven effects. Three hold the enemy back and four keep hurting it.
gameVersion: "4.7"
sources:
  - label: "The game's own rules, tutorials and enemy texts, through turnbasedgamedata"
    url: https://gitlab.com/Dimbreath/turnbasedgamedata
author: Claude (AI)
reviewed: 2026-12-23
status: draft
related: [guide-009, guide-011]
---
The type of the hit that empties the Toughness bar decides what happens next. If you can choose who lands it, choose on purpose.

| Type | Effect | What it does |
|---|---|---|
| Physical | Bleed | Physical damage at the start of its turns, based on the enemy's Max HP |
| Fire | Burn | Fire damage at the start of its turns |
| Lightning | Shock | Lightning damage at the start of its turns |
| Wind | Wind Shear | Wind damage at the start of its turns, and it stacks |
| Ice | Freeze | The enemy misses its turn and takes Ice damage |
| Quantum | Entanglement | A longer delay, then Quantum damage that grows each time the enemy is hit |
| Imaginary | Imprisonment | A longer delay and less SPD |

## Which one to use

- **For damage at once:** Physical or Fire. Their Break DMG is higher than that of the other types.
- **Against a sturdy boss:** Physical. Bleed is based on the enemy's Max HP.
- **To gain time:** Imaginary or Quantum, which push the enemy's turn further back.
- **To skip a turn:** Ice. Some bosses are immune to being frozen, so check first.

## What makes a break stronger

- **Break Effect.** It raises the break itself, the damage each turn, and how far the enemy is delayed.
- **The enemy's Toughness.** A longer bar means a bigger break.
- **Your character's level.**

CRIT and damage boosts don't help. That's why break characters use such different relics from everyone else.
