import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { ago, Notice, Ring, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { Changed, Growth } from "./growth";
import { remember } from "../../shared/web/history";
import { ConeLink, Credit, Empty, Face, Pair, Picture, statList, statName, statValue, tone, type Game } from "./parts";
import { Profile } from "../../shared/web/profile";
import { BEST, check, MAX_DISC, MAX_LEVEL, POINTS, rate, TARGET, type Check, type Fix, type SlotScore } from "./score";
import { ERRORS, pack, type Account } from "./showcase";
import { show, statSheet } from "./stats";
import { slotName, type Build, type SafeCharacter, type Shown, type Slot, type View } from "./types";
import { ownKey, rank } from "./view";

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
        <Lineup game={game} list={list} label="Imported agents" current={id} />
      )}
      {c?.shown ? <Report key={c.id} game={game} c={c} shown={c.shown} /> : list.length > 0 && <Empty>That agent isn't among your imported ones.</Empty>}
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
      return <A key={c.id} to={`/zzz/check/${c.id}`} aria-current={c.id === current ? "page" : undefined}><Face c={c} score={score} /><b class="num">{score ?? "–"}</b><span>{c.name}</span></A>;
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
    if (!/^[1-9]\d{7,9}$/.test(id)) { setError(ERRORS.invalid_id!); return; }
    setBusy(true);
    try {
      const response = await fetch(`/api/games/zzz/account/${id}`);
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
      setError(navigator.onLine ? "TrailNet's server can't be reached." : "You're offline. Agents you imported earlier still work.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class={`panel import ${saved ? "saved" : ""}`}>
      {!saved && <><h2>Bring in your agents</h2><p>Type your UID and TrailNet reads the agents in your public showcase. You'll find the number on your Inter-Knot profile.</p></>}
      <form class="row" onSubmit={(e) => { e.preventDefault(); void load(); }}>
        <label class="grow">Your UID<input inputMode="numeric" autocomplete="off" value={uid} onInput={(e) => setUid(e.currentTarget.value)} /></label>
        <button class="primary" disabled={busy || !uid.trim()}>{busy ? "Loading…" : saved ? "Refresh" : "Import"}</button>
      </form>
      <p class="muted">{saved ? "Want more agents here? Swap who's in your in-game showcase, then refresh. Earlier ones stay saved." : "No login needed. Only what your showcase already makes public is read."}</p>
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
    return <Notice kind="warn">This showcase is empty or hidden. In the game, open your Inter-Knot profile, put agents in the showcase and allow others to see their details. {source}</Notice>;
  }
  const news = account.characters.flatMap((c) => {
    const own = game.view.characters.get(c.id);
    const cone = c.cone?.id ?? null;
    if (own?.owned && own.level === c.level && own.eidolon === c.eidolon && (own.cone ?? null) === cone && (own.rank ?? null) === (c.cone?.rank ?? null)) return [];
    return [{ c, id: c.id, name: own?.name ?? `Unknown agent ${c.id}`, known: own !== undefined }];
  });
  const level = account.level !== null && account.level !== game.facts.level ? account.level : null;
  if (done || (news.length === 0 && level === null)) return <Notice>Loaded {account.characters.length} agents. Your profile matches them. {source}</Notice>;
  return (
    <div class="suggest">
      <p>Loaded {account.characters.length} agents. {source}</p>
      <h2>Update your profile too?</h2>
      {level !== null && <label class="check"><input type="checkbox" checked={!off.has("level")} onChange={() => flip("level")} /><span>Inter-Knot Level {level}</span></label>}
      {news.map(({ c, id, name, known }) => known && (
        <label class="check" key={id}><input type="checkbox" checked={!off.has(id)} onChange={() => flip(id)} />
          <span>Own {name}<small>Level {c.level}, Mindscape {c.eidolon}{c.cone && `, ${game.view.cones.get(c.cone.id)?.name ?? "W-Engine"} P${c.cone.rank}`}</small></span></label>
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
  const { build } = c;
  const cone = shown.cone ? view.cones.get(shown.cone.id) : undefined;
  const lines = statSheet(c, shown, cone, view.sets, view.gear);
  const sheet = (
    <>
      <h2>Stats outside battle</h2>
      <dl class="stats">{lines.map((l) => <div key={l.label}><dt>{l.label}</dt><dd class="num">{show(l)}</dd></div>)}</dl>
      <p class="muted">Bonuses that only count in a fight aren't included.</p>
    </>
  );
  if (!build) {
    return (
      <div class="report">
        <h2 class="report-name">{c.name}</h2>
        <Notice kind="warn">No recommendation from the game is in the data for this agent yet, so there's no score. Their discs are saved, and a score appears after a sync that has one.</Notice>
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
          <p class="muted">Level {shown.level} · Mindscape {shown.eidolon} · imported {ago(shown.at)}</p>
          {shown.cone && <ConeLink id={shown.cone.id} game={game} note={`Level ${shown.cone.level}, Phase ${shown.cone.rank}`} />}</div>
        <p class="total"><Ring score={result.total} tone={tone(result.total)} size="var(--total, 8.5rem)"><b class="num">{Math.round(result.total)}</b></Ring><span>of 100 <strong>{word(result.total)}</strong></span></p>
      </header>
      {shown.unknown > 0 && <Notice kind="warn">{shown.unknown} equipped {shown.unknown === 1 ? "disc is" : "discs are"} newer than the data, so {shown.unknown === 1 ? "it counts" : "they count"} as empty here.</Notice>}
      {build.overridden && <Notice>Part of this recommendation is set by hand in TrailNet instead of synced.</Notice>}
      <Profile slots={result.slots.map((s) => ({ key: s.slot, name: slotName(s.slot), score: s.disc ? s.score : null }))} target={TARGET} label="Disc slots" selected={slot} select={(s) => setSlot(s === slot ? null : s)} />
      {open ? <Explain score={open} game={game} /> : <p class="muted">Pick a hill to see how its score adds up.</p>}
      <div class="columns">
        <div class="part panel"><h2>Fix first</h2><Fixes result={result} game={game} c={c} build={build} select={setSlot} /></div>
        <div class="part panel">{sheet}</div>
      </div>
      <div class="part panel"><Growth game={game} c={c} /></div>
      <details class="sums"><summary>How the total adds up</summary><Sum result={result} /></details>
      <p><A to={`/zzz/agents/${c.id}`}>See the full recommendation for {c.name}</A></p>
      <Credit game={game} name="builds" />
    </div>
  );
}

/** The report in one sentence. */
function verdict({ slots, fixes }: Check): string {
  const done = slots.filter((s) => s.score >= TARGET).length;
  const start = done === slots.length ? "Every disc is where it should be." : done === 0 ? "Plenty of room to grow." : `${done} of ${slots.length} discs are finished.`;
  const best = fixes[0]?.gain ?? 0;
  return best >= 0.3 ? `${start} The best next step is worth up to ${best.toFixed(1)} points.` : `${start} Nothing big left to fix.`;
}

function Explain({ score, game }: { score: SlotScore; game: Game }): JSX.Element {
  const { gear, sets } = game.view;
  const { disc } = score;
  if (!disc) return <div class="explain"><h3>{slotName(score.slot)}</h3><p>Nothing equipped here, so this slot scores 0.</p></div>;
  return (
    <div class="explain" aria-live="polite">
      <h3>{slotName(score.slot)}: {Math.round(score.score)} of 100</h3>
      <p class="muted">{sets.get(disc.set)?.name} · {rank(disc.rarity)}-Rank +{disc.level}</p>
      <p><strong>Main stat, {score.main.points.toFixed(1)} of 40.</strong> {statName(gear, disc.main.property)} {statValue(gear, disc.main.property, disc.main.value)}.{" "}
        {score.main.wanted.length === 0 ? "It's fixed for this slot, so only the level counts."
          : score.main.right ? "It's one the game recommends, so only the level counts."
            : `The game recommends ${statList(gear, score.main.wanted)}. Other stats score 0.`}</p>
      <p><strong>Substats, {(score.score - score.main.points).toFixed(1)} of 60.</strong> {score.useful} of their rolls went into stats the game recommends. A perfect disc for this agent would have {score.ideal}.</p>
      <div class="scroll-x" tabIndex={0} role="region" aria-label="Substats"><table>
        <thead><tr><th scope="col">Substat</th><th scope="col">Rolls</th><th scope="col">Recommended</th></tr></thead>
        <tbody>{score.subs.map((s) => (
          <tr key={s.property} class={s.wanted ? "" : "useless"}><td>{statName(gear, s.property)} {statValue(gear, s.property, s.value)}</td><td class="num">{s.rolls}</td><td>{s.wanted ? "Yes" : "No"}</td></tr>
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
    const place = f.slot ? slotName(f.slot) : "";
    switch (f.kind) {
      case "missing": return <>Equip something as <strong>{place}</strong>.</>;
      case "main": return <>Swap <strong>{place}</strong> for one with {statList(gear, build.mains[f.slot!] ?? [])}. Yours has {statName(gear, s!.disc!.main.property)}.</>;
      case "upgrade": return s!.disc!.rarity < BEST ? <>Replace <strong>{place}</strong> with an S-Rank disc.</> : <>Level <strong>{place}</strong> from +{s!.disc!.level} to +{MAX_DISC}.</>;
      case "subs": return <>Look for better substats on the <strong>{place}</strong>. Yours has {s!.useful} useful rolls of {s!.ideal}.</>;
      case "sets": return <>Complete a recommended pair of sets:<Pair pair={result.pair!} game={game} /></>;
      case "level": return <>Raise {c.name} from level {c.shown!.level} to {MAX_LEVEL}.</>;
      case "cone": return !c.shown!.cone ? <>Equip a W-Engine.</> : result.fits ? <>Raise the W-Engine from level {c.shown!.cone.level} to {MAX_LEVEL}.</> : <>Use {/^A/.test(c.path) ? "an" : "a"} {c.path} W-Engine. This one's effect doesn't work for {c.name}.</>;
    }
  };
  return (
    <ol class="fixes">{fixes.map((f, i) => (
      <li key={i}><div>{say(f)}</div><span class="num gain">up to +{f.gain.toFixed(1)}</span>{f.slot && f.kind !== "missing" && <button type="button" class="link" onClick={() => select(f.slot!)}>Why</button>}</li>
    ))}</ol>
  );
}

function Sum({ result }: { result: Check }): JSX.Element {
  const discs = result.per * 100 * result.slots.length;
  const average = result.slots.reduce((a, s) => a + s.score, 0) / result.slots.length;
  const rows: [string, number, number, string][] = [
    ["Six discs", (average / 100) * discs, discs, `average of the slot scores, ${average.toFixed(1)}`],
    ...(result.pair ? [
      ["4-piece set", result.four ? POINTS.four : 0, POINTS.four, result.four ? "wears a recommended set" : "no recommended set is complete"],
      ["2-piece set", result.two ? POINTS.two : 0, POINTS.two, result.two ? "wears the one that goes with it" : "the one that goes with it isn't complete"],
    ] as [string, number, number, string][] : []),
    ["Agent level", result.level, POINTS.level, `out of level ${MAX_LEVEL}`],
    ["W-Engine level", result.cone, POINTS.cone, result.fits ? `out of level ${MAX_LEVEL}` : "needs a W-Engine of the right specialty"],
  ];
  return (
    <>
      <div class="scroll-x" tabIndex={0} role="region" aria-label="Total score"><table><tbody>
        {rows.map(([name, got, of, why]) => <tr key={name}><th scope="row">{name}</th><td class="num">{got.toFixed(1)} of {of}</td><td>{why}</td></tr>)}
      </tbody></table></div>
      {!result.pair && <p class="muted">There's no set recommendation for this agent, so the set points went to the discs.</p>}
      <p class="muted">Which sets and stats count comes from the game's own recommendations. How points are divided is TrailNet's own choice, not an official rating.</p>
    </>
  );
}
