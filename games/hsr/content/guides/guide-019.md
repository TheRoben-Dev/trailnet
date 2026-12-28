---
id: guide-019
topic: beginner
title: Which stats does a damage dealer need?
summary: ATK or HP, CRIT, SPD and damage boosts, and a simple order to build them in.
gameVersion: "4.7"
sources:
  - label: "The game's own rules, tutorials and enemy texts, through turnbasedgamedata"
    url: https://gitlab.com/Dimbreath/turnbasedgamedata
  - label: StarRailRes, skill, trace, relic and light cone texts
    url: https://github.com/Mar-7th/StarRailRes
  - label: "TrailNet's scoring rules, for the turn counts"
    url: https://github.com/TheRoben-Dev/trailnet/blob/main/docs/SCORING.md
author: Claude (AI)
reviewed: 2026-12-23
status: draft
related: [guide-041, guide-042]
---
Characters don't all grow from the same stat. Open the Skill and read what the damage is a percentage of. Usually it's ATK. For some it's HP or DEF. Every ATK% roll on an HP character is lost.

## The parts that multiply

Think of damage as a few numbers multiplied with each other:

- the base stat, ATK, HP or DEF
- CRIT Rate and CRIT DMG
- damage boosts
- what the enemy takes: DEF, resistance, and "takes more damage" effects

Raising the smallest one helps most. If your supports already give a lot of ATK, more of it does less than CRIT DMG would.

## CRIT Rate and CRIT DMG

- Keep CRIT DMG at about twice your CRIT Rate. One roll of CRIT Rate is worth two of CRIT DMG, up to 3.2% against 6.5%.
- CRIT Rate above 100% does nothing. Count the bonuses you only get in battle before you add more.

## An order that works

1. The right main stats: CRIT on the body, damage of your type on the sphere.
2. SPD up to the step you want.
3. CRIT Rate until most hits crit.
4. CRIT DMG with everything else.

## Who doesn't follow this

Characters who live from Break Effect skip CRIT completely, and those with damage over time do as well. Each character page shows the stats that count for them.
