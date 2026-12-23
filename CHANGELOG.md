# Changelog

All notable changes to TrailNet. Versions follow [semantic versioning](https://semver.org).

## Unreleased

- Upgrades: pick a character and a goal, and see the materials, EXP and Credits it still takes, less what you already have.
  Trailblaze Power is estimated from runs you count yourself, because no official source says how much they drop.
- Imports now keep the level of every trace. Refresh yours once to fill them in.
- Pull planner: pick the banners you're saving for, enter what you have and earn, and see your chance on each. It carries your
  pull count and guarantee from one banner to the next, and also takes banners that aren't announced yet.
- Banners and their dates come from the game's own notices, light cones included, instead of a file kept by hand.
- Fixed: Ellen and Astra Yao share the normal pull count and guarantee. The calculator treated them as a separate collaboration.
- Teams keeps showing the current endgame cycle when the game data already lists several later ones.
- Reminders: one notification a day, at the time you choose, about events that are about to end, endgame resets and warps
  you planned or marked. Switch them on per device under Settings, Reminders. They never name anything beyond your trail.

## 0.2.1 (2026-12-23)

- Game data syncs right after an update, so new sources no longer stay empty for up to 12 hours.
- A source that hasn't had its first sync says so, instead of claiming that an attempt failed.
- `trailnetctl sync` shows what it does and what failed. A sync with problems is tried again after an hour.
- The Updates page shows newly synced data within seconds, without a reload.

## 0.2.0 (2026-12-23)

- Teams: picks teams from the characters you own for the current Memory of Chaos, Pure Fiction and Apocalyptic Shadow, for
  Echo of War bosses and caverns, or for any weaknesses you choose. Each pick says why, and nobody is in two teams at once.
- A friendlier look in blue and purple, with soft light that follows the time of day, portraits everywhere and a new logo.
- On phones, a game's pages sit in a bar at the bottom of the screen.
- The start pages show what to do next, and the build check sums up each character in a sentence.
- A News page with the game's own notices, and every event with the time it has left. Story you haven't reached stays hidden.
- The showcase import is tested with a real account, and the first 4.8 banner dates come from the game's own notice.

## 0.1.0 (2026-12-22)

First version, with Honkai: Star Rail.

- Build check from your public showcase, with every score explained and the best fixes first.
- Farm next, characters, and a pull calculator with exact odds.
- Profiles and progress that sync between devices and work offline.
- Five guides, all drafts until reviewed. Whatever you haven't reached is hidden.
- Automatic updates that go back by themselves if something fails.
