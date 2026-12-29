# Changelog

All notable changes to TrailNet. Versions follow [semantic versioning](https://semver.org).

## Unreleased

- A smaller download: fonts for rarer letters are fetched only when a page needs one, and the server compresses the app and the games' data.

## 0.14.0 (2026-12-29)

- Pin the games you play most to the top of the start page, with the pin on each card. They stay in the order you pinned them, on all your devices, and the other games become
  a short list below.
- Today, at the top of the start page: the dailies and weeklies of the games you've pinned, to tick off until they start over, and what's yours, such as an egg
  about to hatch in ARK, something from your wishlist in the Fortnite shop or a birthday in Stardew Valley.
- Choose games on the start page hides the ones you don't play. They wait under More games, and their progress stays. The same place picks the games in What's
  new, instead of a row of buttons.
- Star Rail's pages have a moving background: planets and moons travel slowly along the gold orbits. It rests when you scroll past it, and stands still if your
  device is set to reduce motion.
- Server: Starlette 1.11, which closes the security advisories against the version before it.
- Game data: when a source is briefly overloaded or broken, the sync tries again before it reports a problem.
- A video shows that it's loading, on a dark screen, instead of a white box while YouTube takes its time.

## 0.13.0 (2026-12-24)

- Stardew Valley, with a calendar of birthdays, festivals and what to do before the season ends, and the fish that bite today.
- Load your save and everything fills in: shipped, caught, donated, cooked and crafted, hearts, bundles (also mixed ones), monster hunts, stardrops and the
  date. It's read in your browser and never uploaded. On a console you tick things off by hand.
- Collection says where each of 551 things comes from and who wants it. Crops says what still ripens in time and what it earns. Perfection adds up all of it.
- Lore: the library's lost books, secret notes and what washes ashore. People, places and things from later stay hidden until you're there.
- 49 Stardew Valley achievements that fill in from Steam, ten draft guides, and its updates in What's new.
- Stardew Valley's pages look like the notice board in town: planks, paper notes and a pin through what matters now.
- Grand Theft Auto V and GTA Online, with a map of San Andreas: stunt jumps, bridges, spaceship parts, action figures, playing cards and more. Tick off what
  you find, and the 100% checklist counts along. What the story opens stays hidden until you're there.
- Garage: every vehicle of GTA V and Online by kind or name, and which of them are yours.
- Steam fills in GTA V's 77 achievements, from Legacy or Enhanced, and suggests how far you are in the story. A PC save does too: TrailNet reads only its name.
- Lore from Los Santos: the news on the radio and the web, what people post, a letter in fifty pieces and a holy book, opened as you play.
- GTA V's pages look like the money from a bank job: engraved green banknotes, held together by a gold paper strap.
- Accounts with a PIN. Make your profile the admin under Settings, Accounts, and add the others there. Everyone then signs in, and the server
  only gives them their own profile. Until you do that, everything works as before.
- Profiles you already have keep their progress, and stay locked until the admin gives them a PIN.
- Wrong PINs make the next try wait longer and longer. If the admin's PIN is lost, `trailnetctl reset-pin` on the server gives a new one.
- The developers' own short films and story scenes are in the Lore tab, 60 for Star Rail and 55 for Zenless Zone Zero, in the order of the story. Each one has a text on
  where it belongs and what it means, written by AI and marked as a draft. A film's title stays hidden until you've reached that point.
- Films play on their page. Nothing is loaded from YouTube until you press play, and they need an internet connection.
- Zenless: the link back to Lore above a story can be seen again.
- ARK: Survival Ascended, with 273 creatures. Say a creature's level and see what to feed it, how much, how long it takes and how many narcotics to bring,
  at the rates of your own server. The official servers' rates are read from Studio Wildcard at every sync, so events count.
- A nursery with a clock for every egg and young one, that can remind you on the day somebody grows up.
- Your tames side by side, with the highest of each stat marked. On a PC the game can write a creature to a file, and TrailNet reads its stats and paints
  its picture in its own colours. The files are read in your browser and never uploaded. On a console you write them down by hand.
- Lore: 845 explorer notes by nineteen writers, about six hours of reading, from Helena's first sunrise on The Island to Lost Colony. A set opens once you've
  beaten the guardian it belongs to.
- Guardians and artifacts for every map, and 32 achievements that fill in from Steam. Guardians that give the story away stay hidden until you're there.
- What's new also covers ARK's new maps and creatures.
- ARK's pages look like a hide pack from the first week: red leather lashed with rope, bone, flint and one glowing implant.
- Destiny 2, with all 42 titles. See which one you're closest to, and every Triumph that's left. Triumphs that give the story away stay hidden until you've
  been there.
- 282 Exotics and their catalysts, with where each one comes from, and a weapon finder: name up to three perks, and see which of 765 weapons can roll them
  together.
- A page for the week, with the time until the reset and until Xûr comes back, and every raid and dungeon to tick off.
- Bring in your Destiny 2 progress with your Bungie Name, from any platform. The server needs a free key from Bungie for that, once. With the key, This week
  also shows what Xûr sells and which raids have a weekly challenge.
- Destiny 2's lore: 108 books and the stories of its Exotics, word for word from the game. Each opens once you've finished the campaign it belongs to.
- Destiny 2's 23 achievements, which fill in from Steam.
- What's new also covers Destiny 2's updates.
- Destiny 2's pages look like the seal a Guardian earns: a brass shield struck with rays, on dark slate.
- The Elder Scrolls V: Skyrim, with a map of 325 places in the province. Tick off where you've been, or let it point you to the nearest one left.
- Collections for Skyrim: Stones of Barenziah, dragon priest masks, standing stones, word walls, Daedric artifacts, skill books, homes and thanes, each with where to look.
- A brewing table: tick the ingredients in your bag, and see every potion and poison they make.
- Lore: 139 of Skyrim's books, about 18 hours of reading, with series like 2920 and The Wolf Queen put together. Papers that give a quest away open after it.
- Skyrim's 75 achievements fill in from Steam and can set your quest progress. On a PC, a save shows how far each one is, and is never uploaded.
- Skyrim's pages look like the game's own menus: black glass, thin silver lines and knots, and a word wall that glows behind them.
- A new server shows its games within about two minutes. It used to wait until every picture had been downloaded, which took over five.

## 0.12.0 (2026-12-23)

- Grand Theft Auto VI, with a map of Leonida: flamingos, trading cards, WAiNK scans, 397 stunts, races, robberies and more, on roads you can follow. Tick off
  what you find, and the 100% checklist counts along. What the story opens stays hidden until you're there.
- GTA VI's 55 trophies and 168 missions, and three guides. The game shares nothing about a player without a login, so progress is entered by hand.
- What's new also covers GTA VI's title updates.
- GTA VI's pages look like the key of a motel room beside a pool at night: pink plastic, a brass ring and light on the water.

## 0.11.0 (2026-12-23)

- No Man's Sky, with a planner for anything you can craft, refine or cook. Say what you want to make, and it works back to what you have to gather, minus
  what you already have. Each part can be made another way if you'd rather, from 2,957 recipes.
- Portals: coordinates to glyphs and back, the glyphs you've found, and the places you want to return to. Bases is a logbook with addresses and your notes.
- Bring in a save from a PC or Mac, and your things, blueprints, bases and glyphs fill in. The file is read in your browser and never uploaded. Saves from
  the Xbox app can't be read yet.
- Lore from the game's monoliths, plaques, abandoned buildings and archives, and 27 achievements that fill in from Steam. Names that give the story away
  stay hidden until you've got there.
- No Man's Sky's pages look like a science fiction paperback from the seventies: a sky in flat bands, wide thin letters and hexagon badges.
- Star Rail's pages are redrawn after the game's own line art: gold orbits with small planets and moons on them, and a ring seal around every build score.
- Looking for updates and downloading them no longer runs into GitHub's limit of 60 requests an hour for your whole network.
- When a check for updates fails, the Updates page says why and when it tries again, instead of saying that an update didn't work. It tries again within
  minutes, or when GitHub says it may, and not hours later.

## 0.10.0 (2026-12-23)

- A new start page. Every game's card has the same shape, with a picture from the game and two lines on what matters now, such as where to farm,
  who you can pull or what's in the shop.
- What's new: a feed of what was added to each game, beside the games on a computer and below them on a phone. Pick which games are in it. New characters and
  events you haven't reached are only counted.
- Coming up: events, banners and seasons that end soon, across your games. And one guide to read from each game, another every day.
- Warframe, with everything that gives mastery: 814 Warframes, weapons and companions, the star chart on both paths, and intrinsics. Tick them off, or bring your ranks in
  from the game with your account id. No login. Each one says how to get it.
- Live Void Fissures by difficulty and relic, today's Sortie, the weekly Archon Hunt, and when Baro Ki'Teer comes and what he has that you haven't mastered.
- A drop finder for everything in the game's own drop tables, by thing or by place, with the odds of refined relics. It also lists the relics that
  drop right now and hold parts you're missing.
- Lore from the game's own texts and 193 achievements that fill in from Steam. Quests, places, enemies and weapons that give the story away stay hidden
  until you've finished what they belong to.
- Warframe's pages look like an Orokin relic: ivory and gold, long curves and void light.
- A number you're typing is no longer wiped when the page updates at that moment, such as right after you filled in the one before it.

## 0.9.0 (2026-12-23)

- Fortnite, with the island as it is now. Tick off the places you've been, and let the drop picker choose where to land. Write down how each
  match went, and it shows which places work for you.
- Today's item shop with prices and when each offer ends. Put things on your wishlist to hear when they're about to leave. Your server
  fetches the new shop shortly after it changes at midnight UTC.
- Your public Fortnite stats by display name, for this season and all time. No login. Your server needs a free key from Fortnite-API.com, which you enter
  once on the Stats page.
- A checklist for Infinite: Season 1, 46 Save the World trophies to tick by hand, and 12 guides to the season. The guides are drafts: written by AI and not
  reviewed by a person yet. Epic publishes no achievements or quest progress, so nothing there fills in by itself.
- Every game's pages now look like that game. Star Rail is an astronomer's instrument with orbit rings and brass dials, Zenless Zone Zero a
  machine with keys, tape and block meters, Red Dead Redemption 2 a survey map with red paint and notices on old paper, and Fortnite a loading
  screen with slanted blue bands and yellow buttons.
- In the build check, a score no longer covers the "Finished" label.
- A new icon: a potion. If TrailNet is on your home screen, remove it and add it again to see it there.
- On phones, the search button no longer covers the TrailNet name while you're offline.

## 0.8.0 (2026-12-23)

- 281 new guides: Star Rail now has 160, and Zenless Zone Zero 129. There's one for nearly every character and agent, and others on
  combat, gear, teams, bosses, endgame and what to spend your daily energy on. All are drafts: written by AI from the games' own
  texts and tables, with their sources listed, and not reviewed by a person yet.
- Guides has search, topics and portraits, and remembers where you were when you go back. Guides beyond your progress are counted at the
  end and not listed one by one.

## 0.7.0 (2026-12-23)

- Lore: the games' own texts, for reading slowly. About 1,000 books, letters, archive entries and character stories from Honkai: Star
  Rail, and about 250 agent files, Hollow manual pages, films and letters from Zenless Zone Zero. Your server downloads them with the
  next sync. Five short introductions for Zenless are written by AI, and marked as drafts.
- A text opens once you've finished the part of the main story it belongs to. What can't be placed in the story isn't shown at all.
- Mark texts as finished to keep your place on every device. They work offline, and search finds them by title and subject.
- Achievements, a new page for every game, with an overview on the start page.
- Red Dead Redemption 2: connect your public Steam profile once, and your achievements fill in by themselves and stay up to date. No login. A
  profile you entered under Sync before is used right away.
- Honkai: Star Rail and Zenless Zone Zero don't publish which achievements you have, so you tick those yourself, one by one or a whole group at once.
- You can tick any achievement by hand. Steam never removes your ticks.
- Achievements that would give the story away stay hidden, and so do the ones Star Rail itself keeps secret.
- Games with many pages show More instead of the full row on windows narrower than about 1200 pixels.

## 0.6.0 (2026-12-23)

- Red Dead Redemption 2, the first game with a map instead of builds. It needs no pictures, and its first sync takes seconds.
- Map: dinosaur bones, dreamcatchers, rock carvings, legendary animals and fish, orchids, chests and more. Filter them, tick them off
  and let the map find the nearest one left. It works by touch, mouse or keyboard, offline, and there's a list with the same things.
- Checklist: all goals the game counts for 100%. What you tick on the map and under Wildlife counts along.
- Wildlife: where 143 animals, birds, fish and plants live, and the best places to look.
- Sync: read your public Steam achievements, or the name of a PC save, to set your story progress. No login, and the save stays on
  your computer.
- Graves, the south-west of the map and later places and missions stay hidden until you've reached them.

## 0.5.0 (2026-12-23)

- The bar at the bottom on phones no longer scrolls sideways. It has Home, Build check, Farm next, Characters (Agents in Zenless
  Zone Zero) and More, which opens the other pages. Tablets get the same places at the top.
- The bar is lower, with less empty space under it on iPhones, and pages fade out before they reach it.

## 0.4.0 (2026-12-23)

- Zenless Zone Zero, with the same pages as Star Rail: build check from your public showcase, Farm next, Upgrades, Teams, Agents,
  pull calculator and planner, news, reminders, progress and three draft guides.
- The build check uses the recommendations the game itself shows for each agent. Those exist up to version 3.2 for now, so newer agents
  have stats and channels but no score yet.
- Teams picks squads of three whose Additional Abilities work together, up to three squads at once. For Shiyu Defense and Deadly
  Assault you enter the weaknesses, because no permitted source has them.
- Channel dates and events come from the game's own notices.
- The first sync takes longer and needs about 100 MB more for the new pictures.

## 0.3.0 (2026-12-23)

After the update, open Build check and press Refresh once. That fills in your trace levels for Upgrades.

- Upgrades: pick a character and a goal, and see the materials, EXP and Credits it still takes, less what you already have.
  Trailblaze Power is estimated from runs you count yourself, because no official source says how much they drop.
- Imports now keep the level of every trace.
- Speed targets: the build check shows how many turns a character gets, the next speed worth having, and what's missing to a
  target you pick. A few characters come with one from the source. A missed target costs points and shows up in Fix first.
- Build history: each refresh that changes something keeps the version before it. The build check shows how the score moved
  and which relics did it.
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
