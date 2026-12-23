# Design guide

How TrailNet looks, and how to build something new that belongs. The code is in `web/src/styles.css` (shared) and
`games/<id>/web/*.css` (one game), with `games/shared/web/*.css` for what games share. If this guide and the code disagree, fix whichever is wrong in the same change.

## The idea

A dark indigo room with soft coloured light at the top, and an amber lamp on whatever matters most. It should feel calm,
rounded and welcoming, and still hold a lot of information.

- **Pictures first.** Use a game's own portraits and icons before inventing decoration.
- **One lamp per screen.** Amber (`--sun`) marks the single most important thing: the first fix, the first stop, "you" on a curve.
- **Nothing drawn in the background.** Only wide, blurred colour. No scenery, patterns, stars or other recognisable shapes.
- **Nothing that looks like trading software.** No jagged lines, tickers or square grey grids.
- **Dark only.** There is no light theme.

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

- `--head` (Gabarito) for headings, buttons, tabs, labels on data and big numbers. `--body` (Figtree) for everything else.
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

- Motion explains a change: what opened, where it went, how much. Nothing loops except the light behind the header.
- About .2s for colour, .35s with `--spring` for movement, 1.1s for a score filling up.
- Animate `translate`, `scale`, `opacity` and registered properties such as `--p`.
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

- [ ] It looks right at 380px and 1360px, with real pictures and with missing ones.
- [ ] Loading, empty, error, offline and hidden states are designed too.
- [ ] It works with only a keyboard, and focus is visible.
- [ ] It works with reduced motion.
- [ ] The new page is in `PAGES` in `web/e2e/app.spec.ts`, which checks accessibility and overflow at both widths.
- [ ] `npm run e2e` passes, including the spoiler tests.
