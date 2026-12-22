# How teams are picked

The Teams page fills teams with characters you own. Imported characters count as owned. The points are TrailNet's own
choices, not a prediction of damage or of a clear. The code is `games/hsr/web/teams.ts`.

## Where it comes from

- **Who belongs together:** the teams the optimizer simulates each character with. Each is a lead and three teammates.
- **What enemies are weak to:** the synced activity tables, or the elements you choose.
- **Levels and builds:** what you entered, and the build check of imported characters.

## Filling a team

For every lead you own, each of their teams is filled with the closest character you own:

| Who | Closeness |
|---|---|
| The teammate the source names | 1 |
| Someone from another of the lead's teams | 0.8 |
| Same path and same job | 0.6 |
| Same job | 0.4 |
| Same path, different job | 0.3 |
| Anyone else | 0.15 |

Someone who heals or shields only counts as close to another who does. Among equally close characters, higher level, better
build, a matching element and being in more of the source's teams decide.

**Jobs.** Sustain is anyone on Abundance or Preservation, or with a healing or shielding build in the source. Support is
Harmony, anyone with a support build, anyone without a damage build, and anyone the source puts in at least five times as
many teams of others as teams of their own. The rest deal damage.

## The score

| Part | Points |
|---|---|
| Closeness, averaged over the three teammates | 45 |
| The lead hits a weakness | 20 |
| At least one teammate hits a weakness | 10 |
| Average level, out of 80 | 15 |
| Average build check, out of 100 | 10 |

An unknown level or build counts as half. Without weaknesses, the other parts are stretched to 100. On a tie, a 5★ lead goes
first, then the lead with more teams in the source.

**Example.** Acheron against enemies weak to Lightning, with two of the named teammates and one who does a similar job:
45 × (1 + 1 + 0.4) / 3 = 36, plus 20 for the element, plus 7.5 and 5 for unknown levels and builds. That's 68.5.

## Two sides

Modes with two sides need eight different people. Each side gets to choose first from its best eight teams, and the other
takes the best of what's left. The split with the highest sum wins, with the weaker side counted twice. It's a close search
and not an exhaustive one. All Trailblazer paths are one person, and so are March 7th's.
