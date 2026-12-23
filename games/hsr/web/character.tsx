import { Icon } from "@core/icons";
import { A } from "@core/router";
import type { Hidden } from "@core/types";
import { Notice, Redacted, useTitle } from "@core/ui";
import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";
import { Choice, ConeLink, Credit, Empty, Picture, Stars, statName, type Game } from "./parts";
import { isHidden, ROLES, SLOT_NAMES, SLOTS, type Build, type SafeCharacter, type SetChoice, type Team } from "./types";
import { ownKey } from "./view";

export function CharacterPage({ game, id }: { game: Game; id: string }): JSX.Element {
  const c = game.view.characters.get(id);
  useTitle(c?.name ?? "Character");
  if (!c) {
    const hidden: Hidden = { t: "hidden", key: `char:${id}`, hint: "This is a character you haven't reached, or one that doesn't exist." };
    return <section class="narrow"><h1>Character</h1><Redacted node={hidden} game={game} /></section>;
  }
  return <Sheet game={game} c={c} />;
}

function Sheet({ game, c }: { game: Game; c: SafeCharacter }): JSX.Element {
  const [old, setOld] = useState(false);
  const build = c.enhanced && !old ? c.enhanced : c.build;
  const guides = game.guidesFor("char", c.id);
  return (
    <section class={`sheet e-${c.element.toLowerCase()}`}>
      <header class="sheet-head">
        <Picture kind="preview" id={c.id} name={c.name} size={320} class="portrait hero-art" />
        <div>
          <h1>{c.name}</h1>
          <p class="sheet-tags"><Stars n={c.rarity} /> <span class="element">{c.element}</span> <span>{c.path}</span></p>
          <Mine game={game} c={c} />
          <p class="row">{c.shown && <A to={`/hsr/check/${c.id}`} class="button primary">Open the build check</A>}
            {game.view.upgrades?.character(c.id) && <A to={`/hsr/upgrades/${c.id}`} class="button">Plan upgrades</A>}</p>
        </div>
      </header>
      {c.partial && <Notice kind="warn">This character is newer than the data source. Stats and images appear after a later sync.</Notice>}
      {c.enhanced && (
        <div class="chips" role="group" aria-label="Kit version">
          <button type="button" aria-pressed={!old} onClick={() => setOld(false)}>Enhanced kit</button>
          <button type="button" aria-pressed={old} onClick={() => setOld(true)}>Original kit</button>
        </div>
      )}
      {!build && <Empty>No data. The recommendation source has nothing readable for this character.</Empty>}
      {build && <Recommendations game={game} build={build} />}
      {guides.length > 0 && <><h2>Worth a read</h2><ul class="list">{guides.map((g) => <li key={g.to}><A to={g.to}><span class="badge"><Icon name="guides" /></span><strong>{g.title}</strong><span class="muted">{g.summary}</span></A></li>)}</ul></>}
      {build && <Credit game={game} name="builds" />}
      {!build && <Credit game={game} name="resources" />}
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
      <label class="check switch"><input type="checkbox" checked={c.owned} onChange={(e) => game.set({ [ownKey(c.id)]: e.currentTarget.checked ? true : null })} /><span>I own this character</span></label>
      {c.owned && (
        <div class="mine-fields">
          {number("Level", "level", 80, 1, c.level)}
          {number("Eidolon", "eidolon", 6, 0, c.eidolon)}
          <label class="wide">Light cone<select value={c.cone ?? ""} onChange={(e) => game.set({ [ownKey(c.id, "cone")]: e.currentTarget.value || null })}>
            <option value="">Not set</option>{cones.map(([id, x]) => <option key={id} value={id}>{x.name}</option>)}</select></label>
          {number("Superimposition", "rank", 5, 1, c.rank)}
        </div>
      )}
    </div>
  );
}

function Recommendations({ game, build }: { game: Game; build: Build }): JSX.Element {
  const { gear } = game.view;
  const [pick, setPick] = useState(0);
  const variant = build.variants[Math.min(pick, build.variants.length - 1)];
  const weights = Object.entries(build.weights).filter(([p]) => !["HPDelta", "AttackDelta", "DefenceDelta"].includes(p)).sort((a, b) => b[1] - a[1]);
  const tiers = [...new Set(weights.map(([, w]) => w))];
  return (
    <>
      {build.overridden && <Notice>Some of this is set by hand in TrailNet instead of synced.{build.note ? ` ${build.note}` : ""}</Notice>}
      {build.variants.length > 1 && (
        <div class="chips" role="group" aria-label="Build">{build.variants.map((v, i) => <button type="button" key={v.role} aria-pressed={i === pick} onClick={() => setPick(i)}>{ROLES[v.role]} build</button>)}</div>
      )}
      <div class="columns">
        <Part title="Relic set">{variant && variant.sets.length > 0 ? <Choices list={variant.sets} pieces={4} game={game} /> : <Empty>No data. The source has no set recommendation for this character.</Empty>}</Part>
        <Part title="Planar set">{variant && variant.planars.length > 0 ? <Choices list={variant.planars} pieces={2} game={game} /> : <Empty>No data.</Empty>}</Part>
        <Part title="Main stats">
          <dl class="mains">{SLOTS.filter((s) => build.mains[s]).map((s) => (
            <div key={s}><dt>{SLOT_NAMES[s]}</dt><dd>{build.mains[s]!.map((p) => statName(gear, p)).join(" or ") || "No preference in the source"}</dd></div>
          ))}</dl>
        </Part>
        <Part title="Substats, most useful first">
          <ol class="tiers">{tiers.map((t) => (
            <li key={t}><span>{weights.filter(([, w]) => w === t).map(([p]) => statName(gear, p)).join(", ")}</span><span class="num muted">weight {t}</span></li>
          ))}</ol>
        </Part>
        <Part title="Light cones">
          {build.cones.length > 0 ? <ul class="plain">{build.cones.map((c, i) => <li key={i}><ConeLink id={c} game={game} {...(i === 0 ? { note: "the source's default" } : {})} /></li>)}</ul> : <Empty>No data.</Empty>}
        </Part>
        <Part title="Traces"><Empty>No data. None of the permitted sources has a trace priority.</Empty></Part>
      </div>
      <h2>Teams</h2>
      {variant && variant.teams.length > 0
        ? <><p class="muted">Teams the source simulates with. Ones you can already build come first.</p><Teams list={variant.teams} game={game} /></>
        : <Empty>No data. The source has no team for this character.</Empty>}
    </>
  );
}

function Part({ title, children }: { title: string; children: ComponentChildren }): JSX.Element { return <div class="part panel"><h2>{title}</h2>{children}</div>; }

function Choices({ list, pieces, game }: { list: SetChoice[]; pieces: number; game: Game }): JSX.Element {
  const first = list.filter((c) => !c.alternative), rest = list.filter((c) => c.alternative);
  const show = (items: SetChoice[]): JSX.Element => <ul class="plain">{items.map((c, i) => <li key={i}><Choice choice={c} game={game} pieces={pieces} /></li>)}</ul>;
  if (first.length === 0) return show(rest);
  return <>{show(first)}{rest.length > 0 && <details><summary>{rest.length} more that also work</summary>{show(rest)}</details>}</>;
}

/** A team where everyone is hidden says nothing, so those are only counted. */
function Teams({ list, game }: { list: Team[]; game: Game }): JSX.Element {
  const some = list.filter((t) => !t.members.every(isHidden));
  const rest = list.length - some.length;
  return (
    <>
      <ul class="teams">{some.map((t, i) => <li key={i}><TeamRow team={t} game={game} /></li>)}</ul>
      {rest > 0 && <Empty>{rest} {some.length > 0 ? "more " : ""}{rest === 1 ? "team is" : "teams are"} made up of characters beyond your trail.</Empty>}
    </>
  );
}

function TeamRow({ team, game }: { team: Team; game: Game }): JSX.Element {
  return (
    <div class="team">
      {team.members.map((m, i) => {
        if (isHidden(m)) return <span key={i} class="member"><Redacted node={m} game={game} inline /></span>;
        const c = game.view.characters.get(m.id)!;
        return <A key={i} to={`/hsr/characters/${m.id}`} class="member"><Picture kind="character" id={m.id} name={c.name} size={52} class="round" /><span>{c.name}<small>{c.owned ? "Owned" : "Not owned"}</small></span></A>;
      })}
    </div>
  );
}
