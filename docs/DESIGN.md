# Design guide

How TrailNet looks, and how to build something new that belongs. The code is in `web/src/styles.css` (shared) and
`games/<id>/web/theme.css` (how one game looks), `games/<id>/web/*.css` (parts only that game has), with `games/shared/web/*.css` for what games share. If this guide and the code disagree, fix whichever is wrong in the same change.

## The idea

A dark indigo room with soft coloured light at the top, and an amber lamp on whatever matters most. It should feel calm,
rounded and welcoming, and still hold a lot of information.

- **Pictures first.** Use a game's own portraits and icons before inventing decoration.
- **One lamp per screen.** Amber (`--sun`) marks the single most important thing: the first fix, the first stop, "you" on a curve.
- **Each game looks like itself.** Its pages take on the feel of the game, from the ground to the menus. See [Themes](#themes).
- **Nothing recognisable in the background.** Outside the games, only wide, blurred colour. A game's theme may add abstract lines or
  a pattern from its own world, such as orbits or contour lines. Never scenery, stars, objects or people.
- **Nothing that looks like trading software.** No jagged lines, tickers or square grey grids.
- **Dark only.** There is no light theme. A single card may be a light material, such as old paper.

## Themes

Every game has a theme, and a new game isn't finished without one. The start page and the settings keep TrailNet's own look, described
in the rest of this guide. A theme changes the feel and never the layout, so a player who knows one game's pages knows them all.

| Game | The idea | What carries it |
|---|---|---|
| Star Rail | A chart of the heavens, as the game draws it | Gold orbits that cross off centre, planets and moons on the lines, a ring seal around scores, one round corner. Jost. |
| Zenless Zone Zero | A video shop's own machine | Black plastic, keys that go down, cassette strips, hazard tape, meters in blocks, a screen with lines. Archivo, wide. |
| Red Dead Redemption 2 | A survey map and a printed notice | Contour lines, wood type, titles on red paint, old paper for what matters now. Rokkitt. |
| Fortnite | A loading screen just before the drop | Slanted blue bands with comic dots, heavy capitals, a cut corner, thick lower edges, yellow for the one thing to press. Gabarito, as in TrailNet. |
| Warframe | An Orokin relic | Ivory plates with a line of gold for what matters now, two round corners and two sharp ones, strands that meet in a point, void light in leaves. El Messiri. |
| No Man's Sky | A science fiction paperback from the seventies | A sky printed in flat bands, wide thin letters, hexagon badges, a flat orange sun for what matters now, and the spine's four colours as a stripe. Unbounded. |
| Grand Theft Auto VI | The key of a motel room, beside the pool at night | A pink plastic fob with a brass ring for what matters now, light on the water, pointed badges, painted sign letters, roads in neon pink. Sansita Swashed. |
| Grand Theft Auto V | The money from a bank job | Banknotes engraved in green for what matters now, guilloche lines, a gold paper strap for the main button. Abril Fatface, in its one weight. |
| ARK: Survival Ascended | A hide pack with a specimen implant in it | Red leather lashed with rope for what matters now, sewn hide, bone for keys and menus, flint badges, rings of beads, rows of cuts behind. Cyan is only for the implant and for progress. Skranji. |
| Destiny 2 | The seal a Guardian earns | Heavy brass shields struck with rays for what matters now, a ruled double line after headings, square keys, progress in pips, slate behind with one large rayed ring. Big Shoulders in capitals. |
| Stardew Valley | The notice board outside Pierre's | Brown planks, notes of torn paper, a pin through what matters now, wooden slots that turn orange once they're filled, frames and pictures in square dots. Jersey 10. |
| The Elder Scrolls V: Skyrim | The game's own menu, in front of a word wall | Black glass with a thin silver line, linked rhombs where lines end, narrow capitals, cold mist, claw cuts that glow blue behind. Blue is for what matters now. The three bars of health, magicka and stamina show progress. Sofia Sans Extra Condensed. |

To make one:

1. **Look at the game's own art first**: its official site, menus and icons. Write down which lines, shapes and colours come back.
2. **Pick one idea, a thing from the game's world you could hold**, and write it in a sentence at the top of the file. Take every choice from it.
3. **Set the variables** in `[data-game=<id>]`: the ground, lines, corners, `--head`, and `--sun` if amber doesn't fit. The accent stays in
   `game.json`. This alone should already feel like the game. A game's card on the start page uses the colours
   and `--head`, and nothing else: its shape is the same for every game. See [The start page](#the-start-page).
4. **Dress the shared parts** in `:root[data-game=<id>]`: the light and lines in `.scene`, titles, panels, buttons and keys, `.badge`, `.ring`,
   `.bar`, and the tabs both as a row and as the bar on a phone. Restyle the shared classes, so pages that come later are themed by themselves.
5. **Draw it yourself**, in CSS or a small SVG used as a mask. No logos, fonts or pictures taken from the game's own interface.
6. **Keep it easy to read.** Lines stay behind text and faint, body text stays in Figtree, and nothing in a theme moves by itself, except a
   [moving background](#moving-backgrounds) that Roben asked for.
7. **Show Roben screenshots** of it on a phone and a desktop before it's merged.

`npm test` fails on a game without a theme, on rules that reach outside their game, and on colours that are hard to read.

### Moving backgrounds

A few games have line art that moves behind their pages. So far that's Star Rail, where planets and moons travel along the orbits
(`games/hsr/web/sky.tsx`). A module opts in with `Backdrop` in its `index.ts`, and the shell puts it in the light behind the header.

- **Add it only when Roben asks for that game**, and show a recording before it's merged.
- **It's finished when it stands still.** That's what people with reduced motion see.
- **Slow enough to forget.** A large orbit takes about three minutes, a small moon at least ten seconds. No flashes, nothing that starts or stops.
- **Move small finished pictures** with `translate`, `rotate`, `scale` or `opacity`, and leave the large lines still. Then the page isn't drawn again for
  each frame, and a phone keeps scrolling smoothly. Never move a mask, a filter, a gradient or a video.
- It rests by itself when the player scrolls past it (`data-away` on `.scene`), so put nothing that moves outside `.scene`.

## The start page

It answers "what's going on in my games", in TrailNet's own look. From the top: what to do today, the games, what's coming up, the feed, something to read, achievements.

- **Today** is what to do now across the games. Dailies and weeklies can be ticked off, and clear themselves when they start over. They come from the
  pinned games, or without pins from those with progress. What's the player's own, such as an egg or a wish, comes from every game that's shown. What was
  ticked goes last on the next visit, never while somebody is ticking.
- **Every game's card has one shape.** The same corners, shadow, picture height, two lines and four places, so the shelf reads as one. A game
  shows itself through its picture, colours and title font. Never style a card for a single game.
- **A picture on every card,** from the game: characters the player may see, the current map, or its own artwork, downloaded by the server.
  Never one that's drawn to fill the space.
- **Two lines that say something now:** what to do next, or what's current. A title or a shortcut isn't enough.
- **The pin** in the corner of a picture moves a game to the top, in the order they were pinned, on every device. The rest of the page follows the same
  order. Once something is pinned, the other games become rows: one picture, the name and one line. Without pins every game is a card. The list
  of rows stays where it is on the screen when something is pinned.
- **Choose games** says which games are on the page at all, and which of those are in What's new. The hidden ones wait under More games.
- **Coming up** takes the room beside the last card, or a low row of its own in two columns when the cards fill theirs, so the grid never ends in a hole.
  It's short enough to fit a card's height: the cards' rows are equally tall, so a longer list would stretch every card.
- **What's new** says what was added to each game in short lines. It says how many games it follows. It stands beside the games from `66rem`, and below them
  on smaller windows.
- What's hidden is only counted, in pictures, names and the feed alike.

A module fills all of it with `glance`. [ADDING_A_GAME.md](ADDING_A_GAME.md#the-start-page) says how.

## Colour

Always use the variables. Write new colours in `oklch()`, and mix with `color-mix(in oklab, …)` instead of adding shades.

| Variable | Use |
|---|---|
| `--bg`, `--raise`, `--lift` | page, panel, control on a panel |
| `--line`, `--line-strong` | dividers and panel edges, edges of controls |
| `--text`, `--muted` | text, secondary text |
| `--accent`, `--on-accent` | links, the selected thing, the main button, and text on them. Each game sets its own accent. |
| `--sun` | the lamp, described above. Outside a game it's also the accent. |
| `--good`, `--warn`, `--bad` | finished or gained, take care, failed. Never the only sign: add a word, number or icon. |
| `--el` | a character's or agent's element, set by `e-<element>`. Tints the space around that character. |

Tint a surface by mixing 5 to 25% of a colour into `--raise`. Text needs 4.5:1 contrast, large text and control edges 3:1.

The light behind the header is `Scene` in `web/src/core/scene.tsx`. The shell adds it, so pages never do. It has four sets of
hues for the time of day. Keep every one below about 0.5 lightness so text on top stays readable.

## The icon

A chubby potion with a star on it, on purple with soft dots. Rounded shapes, each outlined in a darker shade of its own colour, never in
black. `web/public/icon.svg` is the original. When it changes, draw the PNGs again: `icon-192.png` and `icon-512.png` as it is,
`icon-mask.png` (512) and `apple-touch-icon.png` (180) with the background out to every corner and the potion at 88% and 95%, because
phones cut the corners themselves.
Inside the app the potion stands alone, without a background: `logo.svg`, the same drawing.

## Type

- `--head` (Gabarito, or the theme's own) for headings, buttons, tabs, labels on data and big numbers. `--body` (Figtree) for everything else.
- One `h1` per page, then an optional `.lead` sentence saying what the page is for.
- Add `.num` to numbers that line up or change.
- Reading text stays under about 66 characters per line.

## Shape, depth and space

- Radii: `--round-s` for inputs, `--round` for small cards, `--round-l` for panels, fully round for buttons, chips and faces.
- Panels have a thin `--line` edge and `--shade`. Don't put a panel in a panel. Separate rows inside one with a line or space.
- Gaps are about `.5rem` within a group, `1.1rem` between cards, and a heading's own margin between sections.

## What already exists

Use these before making something new.

| Need | Use |
|---|---|
| A section | `.panel` |
| A card that links somewhere | `.card` for one, `ul.list` for things to read, `ul.shortcuts` for places to go |
| Buttons | `button`, plus `.primary` (at most one per panel), `.quiet`, `.danger` or `.link`. A link as a button: `.button` |
| Pick one or several | `.chips` with `aria-pressed` |
| On or off, applied at once | `label.check.switch` with a checkbox |
| Tick off | `label.check`, inside `ul.checks` for round ones |
| Fields | `.fields` for a grid, `.row` for a field with its button |
| Status or problem | `Notice`, with `warn` or `bad` |
| Nothing to show | `.empty`, saying why and what to do |
| Small labels | `.tags`, `.eyebrow` |
| An icon | `Icon`, inside `.badge` when it leads a card |
| A score from 0 to 100 | `Ring` |
| Hidden content | `Redacted`. Never write your own marker. |
| Something long to read slowly | `.story` and `.story-text`, as on a story page: one centred column, larger text, a first letter in the accent when the text opens with a real paragraph, a thin line showing how far you are |
| An official video | `Film` on a story page: a plain screen with a play button, and a turning ring until YouTube answers. Never show the video's own picture, which can give the story away, and load nothing from YouTube before play |
| Connecting Steam | `SteamPanel`, with what the game makes of it inside |
| Where data comes from | `Provenance` |
| A map with things to find, a list of goals | `MapPage`, `MapView` and `Checklist` in `games/shared/web`. Marker icons are drawn for TrailNet, in the module |
| Star Rail: picture, face with score, stars, set, cone | `Picture`, `Face`, `Stars`, `SetLink`, `ConeLink` in `games/hsr/web/parts.tsx`. ZZZ has its own in `games/zzz/web/parts.tsx`, with `Rank` instead of `Stars` |

## Navigation

A page of a game appears in the tabs when it has `nav: true`. Give it a one or two word `title`, and `about`, its line on
the start page. Its icon follows its `capability`: draw new ones in `web/src/core/icons.tsx` on a 24 by 24 grid, as 2px
round lines without fills.

On phones the tabs become the bar at the bottom, so nothing else may be fixed there. Navigation never scrolls sideways. Below
`64rem`, or `76rem` for a game with more than eleven pages, it has five places: Home, the first three pages in the module's list,
and More, which opens a sheet with the rest. So list the pages players open most first. Titles in the bar need to fit in about
4.5rem. A game with five places or fewer shows them all and has no More.

## Motion

- Motion explains a change: what opened, where it went, how much. Nothing loops except the light behind the header, a [moving background](#moving-backgrounds)
  in it, and the ring while a video loads.
- About .2s for colour, .35s with `--spring` for movement, 1.1s for a score filling up.
- Animate `translate`, `rotate`, `scale`, `opacity` and registered properties such as `--p`.
- Put all of it inside `@media (prefers-reduced-motion: no-preference)`. The page has to be complete without it.
- `navigate()` already animates page changes. Add `data-morph` to a picture in a link and `.hero-art` to the same picture on
  the page it opens, and one grows into the other. Use `.hero-art` once per page.
- The address changes a moment before the page is drawn. Anything that must reset when the player leaves belongs to
  `useVisit()`, not to an effect on the path.

## Modern CSS

Use it, as an addition. Anything not yet in every current browser needs `@supports` or a fallback that still works.

- Put game CSS in `@layer game { … }`, in a file next to the page. Prefix class names that only your game uses.
- Nest rules. Size with `clamp()`, `auto-fit` and `auto-fill`, and container queries before adding a breakpoint.
- The breakpoints are `48rem`, where the bottom bar starts, `64rem`, where every tab fits, and about `60rem` for side-by-side layouts.

## Words

- Talk to the player as "you", in short sentences. Say what to do next: "Start at the top", not "Ranked by gain".
- Be kind about low scores: "Just starting", not "Bad". Be exact about numbers, and say when something is an estimate.
- A button says what happens: "Set your progress", not "Submit".
- Errors say what went wrong and what still works.
- Never urge the player to spend money, and never hint at what a hidden spoiler is.

## Before you're done

- [ ] It looks right in every game's theme that shows it, at 380px and 1360px, with real pictures and with missing ones.
- [ ] Loading, empty, error, offline and hidden states are designed too.
- [ ] It works with only a keyboard, and focus is visible.
- [ ] It works with reduced motion.
- [ ] The new page is in `PAGES` in `web/e2e/app.spec.ts`, which checks accessibility and overflow at both widths.
- [ ] `npm run e2e` passes, including the spoiler tests.
