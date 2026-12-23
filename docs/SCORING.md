# Scoring

This page describes Star Rail. [Zenless Zone Zero](#zenless-zone-zero) counts the same way with a few differences.

The build check compares what a character wears with the recommendation in the synced source (Fribbels HSR Optimizer).
Substat weights, accepted main stats and sets come from there. The points below are TrailNet's own choice. The score is a
guide to what to fix first, not a damage number.

## The total, out of 100

| Part | Points |
|---|---|
| Six relics, averaged | 75 |
| An accepted 4-piece set, or two 2-piece sets | 10 |
| An accepted planar set | 5 |
| Character level, of 80 | 5 |
| Light cone level, of 80, if it matches the Path | 5 |
| Reaching a speed target, only if there is one | 10, taken from the relics, which then have 65 |

If the source has no set recommendation, those 15 points move to the relics.

## One relic, out of 100

**Main stat, 40.** Head and hands always get it, since they have only one option. Elsewhere it has to be one the source
accepts. The points grow with level: a relic at +12 of 15 has 32. A 4★ relic gets four fifths. A wrong main stat gets 0.

**Substats, 60.** Each substat is turned into rolls: its value divided by the biggest single 5★ roll of that stat. Rolls
times the stat's weight are the useful rolls. Flat HP, ATK and DEF count as the percentage of the wearer's base stat they add.

```
ideal  = the four best weights the relic can have besides its main stat, plus 5 × the best one
points = 60 × useful rolls ÷ ideal, at most 60
```

**Example.** Acheron's shoes with ATK% at +15 and one useful substat, 11.016% CRIT DMG. The main stat is accepted, so 40.
The biggest CRIT DMG roll is 6.48%, so that's 1.7 rolls with weight 1. The ideal is 7. 60 × 1.7 ÷ 7 = 14.6, so the
relic scores 54.6.

100 isn't a goal, as it needs every upgrade to land perfectly. The line at **70** is a finished main stat with half of
ideal substats. Past it, better relics are rare.

## Speed

Everyone acts each 10,000 ÷ SPD action value. A fight's first cycle is 150 action value long and later ones 100, so only
some speeds give an extra turn: 120, 133.4, 142.9, 160, 171.5 and 200. The build check shows the turns you get now and the
next step.

A few characters have a speed the source won't score them below (`hardBreakpoints`). That's their target until you pick
another, or none. Everyone else starts without one, and then speed changes nothing in the total.

With a target, 5 points are for the way from base speed to the target, and 5 for reaching it, because being just short
gives no extra turn.

**Example.** Base 100, target 120, now 110. Halfway gives 2.5 of 10, and the fix is worth 7.5.

It's the speed outside battle. The source also counts a character's own buffs in battle, so for someone who speeds
themselves up a lower target can be enough.

## What to fix first

Each fix is worth the points it could add to the total, and the list is sorted by that.

| Fix | Worth |
|---|---|
| Empty slot | A relic at the 70 line |
| Wrong main stat | All 40 main stat points |
| Level the relic | The main stat points still missing |
| Weak substats, on a finished relic only | The distance to half of ideal |
| Set, level, light cone, speed | The points still missing |

## Several valid builds

Some characters have more than one build in the source. TrailNet uses the one closest to what the character wears, and
says which. A character with no recommendation gets no score.

## Farm next

For every imported character, each place is credited with the points its relics could still add: up to the 70 line for each
slot, plus the set bonus if that isn't complete. Points are added up over all characters. A relic with the right
main stat that only needs leveling is listed separately, as that costs no farming. The missing part of two
2-piece sets is split between them.

Drop odds are left out, because there is no official number. Places you haven't unlocked aren't shown.

## Build history

When an import differs from the one before, the earlier version of that character is kept. Up to 20 per character stay: the
first, the latest, and the rest spread out over time. All of them are scored by today's recommendation and speed target, so
a change in the score is always a change in the gear.

## Limits

- Scores compare gear with one opinion. They ignore team buffs and Eidolons, and every weight is one number for
  all situations.
- Farm next doesn't look for speed. It only sees the points that relics and sets can still add.
- The light cone part looks only at Path and level. The source doesn't rank light cones.
- Four fifths for a 4★ relic, the 70 line, the 10 points for speed and the split 75/10/5/5/5 are judgment calls. They're
  constants at the top of `games/hsr/web/score.ts`.

## Zenless Zone Zero

What a good build has comes from the recommendations the game shows for each agent. The code is `games/zzz/web/score.ts`.

| Part | Points |
|---|---|
| Six drive discs, averaged | 75 |
| A recommended 4-piece set | 10 |
| The 2-piece set that goes with it | 5 |
| Agent level, of 60 | 5 |
| W-Engine level, of 60, if it matches the specialty | 5 |

- **Main stat, 40.** Discs 1 to 3 have only one option. An A-Rank disc gets four fifths.
- **Substats, 60.** Every roll of a stat is the same size, so rolls are counted and not measured. The game names the stats without weights,
  so each recommended one counts as 1. The ideal is a roll in each recommended substat the disc can have, plus its five upgrades.
- **Sets.** Often several pairs are recommended. The one the agent is closest to counts.

**Example.** Disc 6 with ATK% at +15 and three rolls in CRIT stats, for an agent who wants CRIT Rate, CRIT DMG and ATK%. The main stat gives 40. ATK% can't be
a substat too, so the ideal is 2 + 5 = 7, and 60 × 3 ÷ 7 = 25.7. The disc scores 65.7.

Farm next ranks Routine Cleanup stages by the points their sets could still add. There are no speed targets.
