import { Icon } from "@core/icons";
import { A } from "@core/router";
import type { Hidden } from "@core/types";
import { Notice, Redacted, useTitle } from "@core/ui";
import type { ComponentChildren, JSX } from "preact";
import { ConeLink, Credit, Empty, Pair, Picture, Rank, statList, statName, type Game } from "./parts";
import { FIXED, slotName, SLOTS, type Build, type SafeCharacter } from "./types";
import { link, type Link } from "./teams";
import { ownKey } from "./view";

/** In the order the game's own recommendations number them. */
const SKILLS = ["Basic Attack", "Special Attack", "Dodge", "Chain Attack", "", "Core Skill", "Assist"];
const words = (list: string[], type: "conjunction" | "disjunction" = "conjunction"): string => new Intl.ListFormat("en", { type }).format(list);

export function AgentPage({ game, id }: { game: Game; id: string }): JSX.Element {
  const c = game.view.characters.get(id);
  useTitle(c?.name ?? "Agent");
  if (!c) {
    const hidden: Hidden = { t: "hidden", key: `char:${id}`, hint: "This is an agent you haven't reached, or one that doesn't exist." };
    return <section class="narrow"><h1>Agent</h1><Redacted node={hidden} game={game} /></section>;
  }
  return <Sheet game={game} c={c} />;
}

function Sheet({ game, c }: { game: Game; c: SafeCharacter }): JSX.Element {
  const guides = game.guidesFor("char", c.id);
  return (
    <section class={`sheet e-${c.element.toLowerCase()}`}>
      <header class="sheet-head">
        <Picture kind="preview" id={c.id} name={c.name} size={320} class="portrait hero-art" />
        <div>
          <h1>{c.name}</h1>
          <p class="sheet-tags"><Rank n={c.rarity} /> <span class="element">{c.special ?? c.element}</span> <span>{c.path}</span>{c.camp && <span>{c.camp}</span>}</p>
          {c.special && <p class="muted">{c.special} counts as {c.element}.</p>}
          <Mine game={game} c={c} />
          <p class="row">{c.shown && <A to={`/zzz/check/${c.id}`} class="button primary">Open the build check</A>}
            {game.view.upgrades?.character(c.id) && <A to={`/zzz/upgrades/${c.id}`} class="button">Plan upgrades</A>}</p>
        </div>
      </header>
      {c.build ? <Recommendations game={game} c={c} build={c.build} /> : <Empty>No data. The game's own recommendations for this agent aren't in the source yet.</Empty>}
      <h2>Additional Ability</h2>
      <Ability game={game} c={c} />
      {guides.length > 0 && <><h2>Worth a read</h2><ul class="list">{guides.map((g) => <li key={g.to}><A to={g.to}><span class="badge"><Icon name="guides" /></span><strong>{g.title}</strong><span class="muted">{g.summary}</span></A></li>)}</ul></>}
      <Credit game={game} name={c.build || c.partners ? "builds" : "resources"} />
    </section>
  );
}

function Mine({ game, c }: { game: Game; c: SafeCharacter }): JSX.Element {
  const cones = [...game.view.cones].filter(([, x]) => x.path === c.path).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const number = (label: string, key: "level" | "eidolon" | "rank", max: number, min: number, value: number | undefined): JSX.Element => (
    <label>{label}<input type="number" inputMode="numeric" min={min} max={max} value={value === undefined ? "" : String(value)} onChange={(e) => {
      const text = e.currentTarget.value;
      game.set({ [ownKey(c.id, key)]: text === "" ? null : Math.min(max, Math.max(min, Math.round(Number(text)))) });
    }} /></label>
  );
  return (
    <div class="mine">
      <label class="check switch"><input type="checkbox" checked={c.owned} onChange={(e) => game.set({ [ownKey(c.id)]: e.currentTarget.checked ? true : null })} /><span>I own this agent</span></label>
      {c.owned && (
        <div class="mine-fields">
          {number("Level", "level", 60, 1, c.level)}
          {number("Mindscape", "eidolon", 6, 0, c.eidolon)}
          <label class="wide">W-Engine<select value={c.cone ?? ""} onChange={(e) => game.set({ [ownKey(c.id, "cone")]: e.currentTarget.value || null })}>
            <option value="">Not set</option>{cones.map(([id, x]) => <option key={id} value={id}>{x.name}</option>)}</select></label>
          {number("Phase", "rank", 5, 1, c.rank)}
        </div>
      )}
    </div>
  );
}

function Recommendations({ game, c, build }: { game: Game; c: SafeCharacter; build: Build }): JSX.Element {
  const { gear } = game.view, [first, ...more] = build.sets;
  return (
    <>
      {build.overridden && <Notice>Some of this is set by hand in TrailNet instead of synced.{build.note ? ` ${build.note}` : ""}</Notice>}
      <div class="columns">
        <Part title="Drive disc sets">
          {first ? <Pair pair={first} game={game} /> : <Empty>No data.</Empty>}
          {more.length > 0 && <details><summary>{more.length} more {more.length === 1 ? "pair" : "pairs"} the game recommends</summary><ul class="plain">{more.map((p, i) => <li key={i}><Pair pair={p} game={game} /></li>)}</ul></details>}
        </Part>
        <Part title="Main stats">
          <dl class="mains">{SLOTS.filter((s) => !FIXED.has(s)).map((s) => (
            <div key={s}><dt>{slotName(s)}</dt><dd>{build.mains[s]?.length ? statList(gear, build.mains[s]) : "No data"}</dd></div>
          ))}</dl>
          <p class="muted">Discs 1 to 3 always have HP, ATK and DEF.</p>
        </Part>
        <Part title="Substats, in the game's order">
          {build.subs.length > 0 ? <ol class="tiers">{build.subs.map((p) => <li key={p}>{statName(gear, p)}</li>)}</ol> : <Empty>No data.</Empty>}
        </Part>
        <Part title="Their own W-Engine">
          {c.signature === null ? <Empty>No data. The source names none for this agent.</Empty> : <ConeLink id={c.signature} game={game} />}
        </Part>
        <Part title="Skills to raise first">
          {c.skills && c.skills.length > 0 ? <ol class="tiers">{c.skills.map((tier, i) => <li key={i}>{words(tier.map((n) => SKILLS[n] ?? "").filter(Boolean))}</li>)}</ol> : <Empty>No data.</Empty>}
        </Part>
      </div>
    </>
  );
}

const ASKS: Record<Link, (c: SafeCharacter) => string> = {
  specialty: () => "", attribute: (c) => `an agent with the same attribute (${c.element})`,
  faction: (c) => (c.camp ? `an agent from the same faction (${c.camp})` : "an agent from the same faction"), defensive: () => "an agent with a Defensive Assist",
};
/** Who has to be in the squad, and which of the player's agents would do. */
function Ability({ game, c }: { game: Game; c: SafeCharacter }): JSX.Element {
  const { partners } = c;
  if (!partners) return <Empty>No data. TrailNet can't read who this agent's Additional Ability asks for.</Empty>;
  const asks = [
    ...partners.specialties.map((s) => `${/^[AEIOU]/.test(s) ? "an" : "a"} ${s} agent`),
    ...(partners.attribute ? [ASKS.attribute(c)] : []), ...(partners.camp ? [ASKS.faction(c)] : []), ...(partners.defensive ? [ASKS.defensive(c)] : []),
  ];
  const fits = [...game.view.characters.values()].filter((o) => o.id !== c.id && link(partners, c, o) !== null);
  const mine = fits.filter((o) => o.owned || o.shown), rest = fits.length - mine.length;
  return (
    <>
      <p>It works when the squad has {words(asks, "disjunction")}.</p>
      {mine.length > 0 ? <><p class="muted">Agents you own who set it off:</p><div class="team">{mine.map((o) => (
        <A key={o.id} to={`/zzz/agents/${o.id}`} class="member"><Picture kind="character" id={o.id} name={o.name} size={52} class="round" /><span>{o.name}<small>{o.path}</small></span></A>
      ))}</div></> : <Empty>None of the agents you've marked as owned sets it off.</Empty>}
      {rest > 0 && <p class="muted">{rest} {rest === 1 ? "agent" : "agents"} you don't own would do too.</p>}
    </>
  );
}

function Part({ title, children }: { title: string; children: ComponentChildren }): JSX.Element { return <div class="part panel"><h2>{title}</h2>{children}</div>; }
