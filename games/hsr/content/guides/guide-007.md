---
id: guide-007
topic: system
title: "SPD and action value: who acts when"
summary: How the action order is counted, and the few SPD numbers that give a whole extra turn.
gameVersion: "4.7"
sources:
  - label: "TrailNet's scoring rules, for the turn counts"
    url: https://github.com/TheRoben-Dev/trailnet/blob/main/docs/SCORING.md
  - label: "The game's own rules, tutorials and enemy texts, through turnbasedgamedata"
    url: https://gitlab.com/Dimbreath/turnbasedgamedata
author: Claude (AI)
reviewed: 2026-12-23
status: draft
related: [guide-008, guide-006]
---
Every character waits a certain distance before they act. The game calls it action value, and it is 10,000 divided by SPD. At 100 SPD you wait 100, and at 160 SPD only 62.5. The lowest number in the action order goes next.

Tap the action order in battle to see each number.

## Why some SPD numbers matter more

The endgame counts in cycles. The first one lasts 150 action value, and each one after that lasts 100. What counts is how many turns fit inside.

| SPD | Wait | Turns in cycle 1 | Turns in cycles 1 to 2 | Turns in cycles 1 to 4 |
|---|---|---|---|---|
| 100 | 100 | 1 | 2 | 4 |
| 120 | 83.3 | 1 | 3 | 5 |
| 134 | 74.6 | 2 | 3 | 6 |
| 143 | 69.9 | 2 | 3 | 6 |
| 160 | 62.5 | 2 | 4 | 7 |

So 134 gives a second turn in the first cycle, and 133 doesn't. From 134 to 143, nothing changes over the first four cycles. If you're between two steps, either go for the next one or move those substats to damage.

## Things that move you in the order

- **Action advance** makes the wait shorter. An advance of 100% means acting right away.
- **Action delay** makes it longer. Breaking an enemy does this to them.
- **More SPD in battle** shortens the rest of the wait too.

## What to do with it

1. Pick a step for the character. The Speed page in TrailNet does the counting for you.
2. Make supports act before the damage dealer, so the buffs are up when it matters.
3. Compare SPD on the feet with ATK or HP on the feet. If SPD doesn't reach a new step, the other one is often better.
