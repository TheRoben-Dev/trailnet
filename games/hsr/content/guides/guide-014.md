---
id: guide-014
topic: system
title: "Why your debuff didn't land"
summary: Base chance, fixed chance, and how much Effect Hit Rate is worth.
gameVersion: "4.7"
sources:
  - label: "The game's own rules, tutorials and enemy texts, through turnbasedgamedata"
    url: https://gitlab.com/Dimbreath/turnbasedgamedata
  - label: StarRailRes, skill, trace, relic and light cone texts
    url: https://github.com/Mar-7th/StarRailRes
author: Claude (AI)
reviewed: 2026-12-23
status: draft
related: [guide-012, guide-015]
---
An ability that says "80% base chance" doesn't always work 80% of the time. Two stats change the result: your Effect Hit Rate raises it, and the enemy's Effect RES lowers it.

## Two kinds of chance

- **Base chance** depends on both stats.
- **Fixed chance** never changes, whatever you wear.

The ability text always says which one it is. If a character's debuffs are fixed, Effect Hit Rate is wasted on them.

## How to know if you need it

1. Find the most important debuff the character has, and read its base chance.
2. If it is well above 100%, it already covers some of the enemy's resistance.
3. If it is 100% or less, any resistance makes it miss now and then. You need Effect Hit Rate.

Bosses also resist some kinds of debuff completely. Many can't be frozen or otherwise stopped, and no amount of Effect Hit Rate changes that.

## Where to get it

- The body piece is the only slot with Effect Hit Rate as main stat. At +15 a 5★ gives 43.2%.
- Substats, 3.5% to 4.3% per roll on a 5★ piece.
- [Pan-Cosmic Commercial Enterprise](set:303) gives 10%, and turns a quarter of your Effect Hit Rate into ATK.
- [Eyes of the Prey](cone:21008) and [Before the Tutorial Mission Starts](cone:22000) give 20% each.
- Some characters have it among their traces.

## For your own team

Effect RES does the same for you. A healer who gets frozen can't heal, so some Effect RES on them is never wasted. [Broken Keel](set:310) even rewards the whole team for it.
