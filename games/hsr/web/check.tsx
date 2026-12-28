import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { ago, Notice, Ring, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { Changed, Growth } from "./growth";
import { remember } from "../../shared/web/history";
import { Choice, ConeLink, Credit, Empty, Face, Picture, statName, statValue, tone, type Game } from "./parts";
import { Profile } from "../../shared/web/profile";
import { check, MAX_LEVEL, pickBuild, POINTS, rate, SPEED, TARGET, type Check, type Fix, type SlotScore } from "./score";
import { base, ERRORS, pack, type Account } from "./showcase";
import { need, reaches } from "./speed";
import { Speed } from "./speed-panel";
import { show, statSheet } from "./stats";
import { ROLES, SLOT_NAMES, type Build, type SafeCharacter, type Shown, type Slot, type View } from "./types";
import { ownKey } from "./view";

export const word = (score: number): string => (score >= 80 ? "Excellent" : score >= TARGET ? "Solid" : score >= 45 ? "On the way" : "Just starting");

export function CheckPage({ game, params }: PageProps<View>): JSX.Element {
  const list = imported(game.view);
  const id = params[0] ?? list[0]?.id;
  const c = id ? game.view.characters.get(id) : undefined;
  useTitle(c ? `Build check: ${c.name}` : "Build check");
  return (
    <section>
      <h1>Build check</h1>
      <Import game={game} />
      {list.length > 0 && (
        <Lineup game={game} list={list} label="Imported characters" current={id} />
      )}
      {c?.shown ? <Report key={c.id} game={game} c={c} shown={c.shown} /> : list.length > 0 && <Empty>That character isn't among your imported ones.</Empty>}
    </section>
  );
}

export function imported(view: View): SafeCharacter[] {
  return [...view.characters.values()].filter((c) => c.shown).sort((a, b) => b.shown!.level - a.shown!.level || a.name.localeCompare(b.name));
}

export function Lineup({ game, list, label, current }: { game: Game; list: SafeCharacter[]; label: string; current?: string | undefined }): JSX.Element {
  return (
    <nav class="lineup" aria-label={label}>{list.map((c) => {
      const total = rate(game.view, c)?.total;
      const score = total === undefined ? null : Math.round(total);
      return <A key={c.id} to={`/hsr/check/${c.id}`} aria-current={c.id === current ? "page" : undefined}><Face c={c} score={score} /><b class="num">{score ?? "–"}</b><span>{c.name}</span></A>;
    })}</nav>
  );
}

export function Import({ game }: { game: Game }): JSX.Element {
  const saved = typeof game.facts.uid === "string" ? game.facts.uid : "";
  // On a new device the saved UID arrives after the page is drawn, so it only gives way to what's typed.
  const [typed, setUid] = useState<string | null>(null);
  const uid = typed ?? saved;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Account | null>(null);
  const [changed, setChanged] = useState<string[]>([]);
  const load = async (): Promise<void> => {
    const id = uid.replace(/\s/g, "");
    setError("");
    setResult(null);
    setChanged([]);
    if (!/^[1-9]\d{8,9}$/.test(id)) { setError(ERRORS.invalid_id!); return; }
    setBusy(true);
    try {
      const response = await fetch(`/api/games/hsr/account/${id}`);
      const body = (await response.json()) as Account & { error?: string; retryAfter?: number };
      if (!response.ok) {
        const wait = body.retryAfter ? ` Try again in ${Math.max(1, Math.ceil(body.retryAfter / 60))} min.` : "";
        setError((ERRORS[body.error ?? ""] ?? "That didn't work this time.") + wait);
        return;
      }
      const shown = pack(body), before = remember(game.facts, shown);
      game.set({ uid: id, ...shown, ...before });
      if (id === saved) setChanged([...new Set(Object.entries(before).filter(([, v]) => v !== null).map(([k]) => k.split("/")[2]!))]);
      setResult(body);
    } catch {
      setError(navigator.onLine ? "TrailNet's server can't be reached." : "You're offline. Characters you imported earlier still work.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class={`panel import ${saved ? "saved" : ""}`}>
      {!saved && <><h2>Bring in your characters</h2><p>Type your UID and TrailNet reads the characters in your public showcase. You'll find the number on your in-game profile.</p></>}
      <form class="row" onSubmit={(e) => { e.preventDefault(); void load(); }}>
        <label class="grow">Your UID<input inputMode="numeric" autocomplete="off" value={uid} onInput={(e) => setUid(e.currentTarget.value)} /></label>
        <button class="primary" disabled={busy || !uid.trim()}>{busy ? "Loading…" : saved ? "Refresh" : "Import"}</button>
      </form>
      <p class="muted">{saved ? "Want more characters here? Swap who's in your in-game showcase, then refresh. Earlier ones stay saved." : "No login needed. Only what your showcase already makes public is read."}</p>
      {error && <Notice kind="bad">{error}</Notice>}
      {changed.length > 0 && <Changed game={game} ids={changed} />}
      {result && <Suggest key={result.fetchedAt} game={game} account={result} />}
    </div>
  );
}

/** Suggests what the showcase proves. It never marks anyone as not owned and never touches the story. */
function Suggest({ game, account }: { game: Game; account: Account }): JSX.Element {
  const [done, setDone] = useState(false);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const source = <>From <a href={account.source.url} rel="noreferrer" target="_blank">{account.source.label}</a>, {ago(account.fetchedAt)}.{account.stale && " The service didn't answer now, so this is an earlier copy."}</>;
  if (account.characters.length === 0) {
    return <Notice kind="warn">This showcase is empty or hidden. In the game, open your Trailblazer profile, put characters in the showcase and turn on “Show Character Details”. {source}</Notice>;
  }
  const news = account.characters.flatMap((c) => {
    const own = game.view.characters.get(base(c.id));
    const cone = c.cone?.id ?? null;
    if (own?.owned && own.level === c.level && own.eidolon === c.eidolon && (own.cone ?? null) === cone && (own.rank ?? null) === (c.cone?.rank ?? null)) return [];
    return [{ c, id: base(c.id), name: own?.name ?? `Unknown character ${c.id}`, known: own !== undefined }];
  });
  const level = account.level !== null && account.level !== game.facts.level ? account.level : null;
  if (done || (news.length === 0 && level === null)) return <Notice>Loaded {account.characters.length} characters. Your profile matches them. {source}</Notice>;
  return (
    <div class="suggest">
      <p>Loaded {account.characters.length} characters. {source}</p>
      <h2>Update your profile too?</h2>
      {level !== null && <label class="check"><input type="checkbox" checked={!off.has("level")} onChange={() => flip("level")} /><span>Trailblaze Level {level}</span></label>}
      {news.map(({ c, id, name, known }) => known && (
        <label class="check" key={id}><input type="checkbox" checked={!off.has(id)} onChange={() => flip(id)} />
          <span>Own {name}<small>Level {c.level}, Eidolon {c.eidolon}{c.cone && `, ${game.view.cones.get(c.cone.id)?.name ?? "light cone"} S${c.cone.rank}`}</small></span></label>
      ))}
      <button type="button" class="primary" onClick={() => {
        const changes: Record<string, string | number | boolean> = {};
        if (level !== null && !off.has("level")) changes.level = level;
        for (const { c, id, known } of news) {
          if (!known || off.has(id)) continue;
          Object.assign(changes, { [ownKey(id)]: true, [ownKey(id, "level")]: c.level, [ownKey(id, "eidolon")]: c.eidolon },
            c.cone ? { [ownKey(id, "cone")]: c.cone.id, [ownKey(id, "rank")]: c.cone.rank } : {});
        }
        game.set(changes);
        setDone(true);
      }}>Update profile</button>
    </div>
  );
  function flip(key: string): void { setOff((o) => new Set(o.has(key) ? [...o].filter((k) => k !== key) : [...o, key])); }
}

function Report({ game, c, shown }: { game: Game; c: SafeCharacter; shown: Shown }): JSX.Element {
  const { view } = game;
  const [slot, setSlot] = useState<Slot | null>(null);
  const build = pickBuild(c);
  const cone = shown.cone ? view.cones.get(shown.cone.id) : undefined;
  const lines = c.base ? statSheet(c, shown, cone, view.sets) : [];
  const sheet = (
    <>
      <h2>Stats outside battle</h2>
      {lines.length > 0 ? <dl class="stats">{lines.map((l) => <div key={l.label}><dt>{l.label}</dt><dd class="num">{show(l.value, l.percent)}</dd></div>)}</dl>
        : <Empty>No data. This character is newer than the data source.</Empty>}
    </>
  );
  if (!build) {
    return (
      <div class="report">
        <h2 class="report-name">{c.name}</h2>
        <Notice kind="warn">No recommendation exists for this character yet, so there's no score. Their relics are saved, and a score appears once the source has one.</Notice>
        {sheet}
      </div>
    );
  }
  const result = check(view, c, build, shown);
  const open = result.slots.find((s) => s.slot === slot) ?? null;
  return (
    <div class="report">
      <header class={`report-head e-${c.element.toLowerCase()}`}>
        <Picture kind="preview" id={c.id} name={c.name} size={240} class="portrait" />
        <div class="report-text"><h2 class="report-name">{c.name}</h2>
          <p class="verdict">{verdict(result)}</p>
          <p class="muted">Level {shown.level} · Eidolon {shown.eidolon} · imported {ago(shown.at)}{result.variant && ` · checked as a ${ROLES[result.variant.role].toLowerCase()} build`}</p>
          {shown.cone && <ConeLink id={shown.cone.id} game={game} note={`Level ${shown.cone.level}, S${shown.cone.rank}`} />}</div>
        <p class="total"><Ring score={result.total} tone={tone(result.total)} size="var(--total, 8.5rem)"><b class="num">{Math.round(result.total)}</b></Ring><span>of 100 <strong>{word(result.total)}</strong></span></p>
      </header>
      {shown.unknown > 0 && <Notice kind="warn">{shown.unknown} equipped {shown.unknown === 1 ? "relic is" : "relics are"} newer than the data, so {shown.unknown === 1 ? "it counts" : "they count"} as empty here.</Notice>}
      {build.overridden && <Notice>Part of this recommendation is set by hand in TrailNet instead of synced.</Notice>}
      <Profile slots={result.slots.map((s) => ({ key: s.slot, name: SLOT_NAMES[s.slot].replace("Planar ", "").replace("Link ", ""), score: s.relic ? s.score : null }))} target={TARGET} label="Relic slots" selected={slot} select={(s) => setSlot(s === slot ? null : s)} />
      {open ? <Explain score={open} game={game} /> : <p class="muted">Pick a hill to see how its score adds up.</p>}
      <div class="columns">
        <div class="part panel"><h2>Fix first</h2><Fixes result={result} game={game} c={c} build={build} select={setSlot} /></div>
        <div class="part panel">{sheet}</div>
        <div class="part panel"><Speed game={game} c={c} shown={shown} result={result} /></div>
      </div>
      <div class="part panel"><Growth game={game} c={c} /></div>
      <details class="sums"><summary>How the total adds up</summary><Sum result={result} /></details>
      <p><A to={`/hsr/characters/${c.id}`}>See the full recommendation for {c.name}</A></p>
      <Credit game={game} name="builds" />
    </div>
  );
}

/** The report in one sentence. */
function verdict({ slots, fixes }: Check): string {
  const done = slots.filter((s) => s.score >= TARGET).length;
  const start = done === slots.length ? "Every relic is where it should be." : done === 0 ? "Plenty of room to grow." : `${done} of ${slots.length} relics are finished.`;
  const best = fixes[0]?.gain ?? 0;
  return best >= 0.3 ? `${start} The best next step is worth up to ${best.toFixed(1)} points.` : `${start} Nothing big left to fix.`;
}

function Explain({ score, game }: { score: SlotScore; game: Game }): JSX.Element {
  const { gear, sets } = game.view;
  const { relic } = score;
  if (!relic) return <div class="explain"><h3>{SLOT_NAMES[score.slot]}</h3><p>Nothing equipped here, so this slot scores 0.</p></div>;
  return (
    <div class="explain" aria-live="polite">
      <h3>{SLOT_NAMES[score.slot]}: {Math.round(score.score)} of 100</h3>
      <p class="muted">{relic.name} +{relic.level} · {sets.get(relic.set)?.name}</p>
      <p><strong>Main stat, {score.main.points.toFixed(1)} of 40.</strong> {statName(gear, relic.main.property)} {statValue(gear, relic.main.property, relic.main.value)}.{" "}
        {score.main.wanted.length === 0 ? "It's fixed for this slot, so only the level counts."
          : score.main.right ? "It's one of the recommended stats, so only the level counts."
            : `Recommended here: ${score.main.wanted.map((p) => statName(gear, p)).join(" or ")}. Other stats score 0.`}</p>
      <p><strong>Substats, {(score.score - score.main.points).toFixed(1)} of 60.</strong> They're worth {score.useful.toFixed(2)} useful rolls. A perfect relic for this character would have {score.ideal.toFixed(2)}.</p>
      <div class="scroll-x" tabIndex={0} role="region" aria-label="Substats"><table>
        <thead><tr><th scope="col">Substat</th><th scope="col">Rolls</th><th scope="col">Weight</th><th scope="col">Useful rolls</th></tr></thead>
        <tbody>{score.subs.map((s) => (
          <tr key={s.property} class={s.weight === 0 ? "useless" : ""}><td>{statName(gear, s.property)} {statValue(gear, s.property, s.value)}{s.as && <small>as {statValue(gear, s.as.property, s.as.value)} {statName(gear, s.as.property)}</small>}</td>
            <td class="num">{s.rolls.toFixed(2)}</td><td class="num">{s.weight}</td><td class="num">{s.points.toFixed(2)}</td></tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}

function Fixes({ result, game, c, build, select }: { result: Check; game: Game; c: SafeCharacter; build: Build; select(s: Slot): void }): JSX.Element {
  const { gear } = game.view;
  const fixes = result.fixes.filter((f) => f.gain >= 0.3).slice(0, 5);
  if (fixes.length === 0) return <p>Lovely work. Better substats are all that's left.</p>;
  const say = (f: Fix): JSX.Element => {
    const s = result.slots.find((x) => x.slot === f.slot);
    const place = f.slot ? SLOT_NAMES[f.slot] : "";
    switch (f.kind) {
      case "missing": return <>Equip something in <strong>{place}</strong>.</>;
      case "main": return <>Swap <strong>{place}</strong> for one with {build.mains[f.slot!]?.map((p) => statName(gear, p)).join(" or ")}. Yours has {statName(gear, s!.relic!.main.property)}.</>;
      case "upgrade": return s!.relic!.level < s!.relic!.max ? <>Level <strong>{place}</strong> from +{s!.relic!.level} to +{s!.relic!.max}.</> : <>Replace <strong>{place}</strong> with a 5★ relic.</>;
      case "subs": return <>Look for better substats on the <strong>{place}</strong>. Yours has {s!.useful.toFixed(1)} useful rolls of {s!.ideal.toFixed(1)}.</>;
      case "relicSet": return <>Complete a recommended relic set:<Choice choice={first(result.variant!.sets)} game={game} pieces={4} /></>;
      case "planarSet": return <>Complete a recommended planar set:<Choice choice={first(result.variant!.planars)} game={game} pieces={2} /></>;
      case "speed": {
        const { now, want } = result.speed!, feet = result.slots.find((x) => x.slot === "feet")?.relic;
        const boots = feet?.main.property !== "SpeedDelta" && build.mains.feet?.includes("SpeedDelta");
        return <>Get <strong>{need(want - now)} more speed</strong> to reach {need(want)}. {boots ? "Feet with SPD add the most." : "Look for SPD in your substats."}</>;
      }
      case "level": return <>Raise {c.name} from level {c.shown!.level} to {MAX_LEVEL}.</>;
      case "cone": return !c.shown!.cone ? <>Equip a light cone.</> : result.conePath ? <>Raise the light cone from level {c.shown!.cone.level} to {MAX_LEVEL}.</> : <>Use a light cone of the {c.path} path. This one's effect doesn't work for {c.name}.</>;
    }
  };
  return (
    <ol class="fixes">{fixes.map((f, i) => (
      <li key={i}><div>{say(f)}</div><span class="num gain">up to +{f.gain.toFixed(1)}</span>{f.slot && f.kind !== "missing" && <button type="button" class="link" onClick={() => select(f.slot!)}>Why</button>}</li>
    ))}</ol>
  );
}

function first<T extends { alternative: boolean }>(list: T[]): T { return list.find((x) => !x.alternative) ?? list[0]!; }

function Sum({ result }: { result: Check }): JSX.Element {
  const relics = result.per * 100 * result.slots.length;
  const average = result.slots.reduce((a, s) => a + s.score, 0) / result.slots.length;
  const rows: [string, number, number, string][] = [
    ["Six relics", (average / 100) * relics, relics, `average of the slot scores, ${average.toFixed(1)}`],
    ...(result.variant ? [
      ["Relic set", result.relicSet ? POINTS.relicSet : 0, POINTS.relicSet, result.relicSet ? "wears a recommended set" : "no recommended set is complete"],
      ["Planar set", result.planarSet ? POINTS.planarSet : 0, POINTS.planarSet, result.planarSet ? "wears a recommended set" : "no recommended set is complete"],
    ] as [string, number, number, string][] : []),
    ...(result.speed ? [["Speed", result.speed.points, SPEED, reaches(result.speed.now, result.speed.want) ? `reaches ${need(result.speed.want)}` : `${need(result.speed.want - result.speed.now)} short of ${need(result.speed.want)}`] as [string, number, number, string]] : []),
    ["Character level", result.level, POINTS.level, `out of level ${MAX_LEVEL}`],
    ["Light cone level", result.cone, POINTS.cone, result.conePath ? `out of level ${MAX_LEVEL}` : "needs a cone of the right path"],
  ];
  return (
    <>
      <div class="scroll-x" tabIndex={0} role="region" aria-label="Total score"><table><tbody>
        {rows.map(([name, got, of, why]) => <tr key={name}><th scope="row">{name}</th><td class="num">{got.toFixed(1)} of {of}</td><td>{why}</td></tr>)}
      </tbody></table></div>
      {!result.variant && <p class="muted">The source has no set recommendation for this character, so the set points went to the relics.</p>}
      {result.speed && <p class="muted">With a speed target, {SPEED} of the relics' points are for reaching it.</p>}
      <p class="muted">Stat weights come from the source below. How points are divided is TrailNet's own choice, not an official rating.</p>
    </>
  );
}
