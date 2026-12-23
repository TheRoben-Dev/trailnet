import { A, navigate } from "@core/router";
import type { PageProps } from "@core/types";
import { Notice, Redacted, useTitle } from "@core/ui";
import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";
import { Credit, Empty, Picture, type Game } from "./parts";
import { isHidden, type Cost, type SafeCharacter, type Upgrades, type View } from "./types";
import {
  atCap, dropKey, FARMED, group, haveKey, highest, least, loadPlan, lowest, need, planKey, preset, reachable, savePlan, stops, TOP, unlock,
  type Kind, type Plan, type Preset, type Row, type Stage, type Stop,
} from "./upgrade";
import "../../shared/web/upgrades.css";

const PRESETS: Record<Preset, string> = { eight: "Level 80, traces at 8", all: "Everything maxed", next: "Only the next ascension" };
const listed = (words: string[]): string => new Intl.ListFormat("en", { type: "conjunction" }).format(words);
const number = (n: number): string => n.toLocaleString("en-US");
const whole = (text: string, max: number): number | null => (text.trim() === "" ? null : Math.min(max, Math.max(0, Math.round(Number(text) || 0))));

export function UpgradePage({ game, params }: PageProps<View>): JSX.Element {
  const { view, facts } = game;
  const up = view.upgrades;
  const all = [...view.characters.values()].filter((c) => up?.character(c.id)).sort((a, b) => a.name.localeCompare(b.name));
  const mine = all.filter((c) => c.owned || c.shown), others = all.filter((c) => !mine.includes(c));
  const planned = all.filter((c) => facts[planKey(c.id)]);
  const c = params[0] ? all.find((x) => x.id === params[0]) : planned[0] ?? mine.find((x) => x.shown) ?? mine[0];
  useTitle(c ? `Upgrades: ${c.name}` : "Upgrades");
  const intro = <><h1>Upgrades</h1><p class="lead">Pick a character and how far you want to take them. You'll see what it still costs and where to get it.</p></>;
  if (!up) return <section>{intro}<Empty>The costs haven't arrived yet. They come with the next data sync.</Empty></section>;
  const cost = c && up.character(c.id);
  const option = (x: SafeCharacter): JSX.Element => <option key={x.id} value={x.id}>{x.name}</option>;
  return (
    <section>
      {intro}
      <label class="up-who">Character<select value={c?.id ?? ""} onChange={(e) => navigate(`/hsr/upgrades/${e.currentTarget.value}`)}>
        {!c && <option value="">Choose one</option>}
        {mine.length > 0 && <optgroup label="Yours">{mine.map(option)}</optgroup>}
        <optgroup label={mine.length > 0 ? "Everyone else" : "Everyone"}>{others.map(option)}</optgroup></select></label>
      {planned.length > 1 && (
        <nav class="chips up-plans" aria-label="Your plans">{planned.map((x) => (
          <A key={x.id} class="button" to={`/hsr/upgrades/${x.id}`} aria-current={x === c ? "page" : undefined}><Picture kind="character" id={x.id} name={x.name} size={30} class="round" />{x.name}</A>
        ))}</nav>
      )}
      {c && cost ? <Planner key={c.id} game={game} up={up} c={c} cost={cost} />
        : params[0] && <Empty>There's no plan to make for this address. The character may be beyond your trail, or newer than the data.</Empty>}
      <Credit game={game} name="resources" />
      <Credit game={game} name="upgrades" />
    </section>
  );
}

function Planner({ game, up, c, cost }: { game: Game; up: Upgrades; c: SafeCharacter; cost: Cost }): JSX.Element {
  const saved = game.facts[planKey(c.id)];
  const plan = loadPlan(saved, c, cost);
  const { now } = plan;
  const { goal, raised } = reachable(plan, cost);
  const save = (next: Partial<Plan>): void => game.set({ [planKey(c.id)]: savePlan({ now, goal, ...next }, c) });
  const list = stops(up, need(up, cost, now, goal), game.facts);
  const same = (a: Stage, b: Stage): boolean => {
    const x = reachable({ now, goal: b }, cost).goal;
    return a.level === x.level && a.ascension === x.ascension && a.cone?.level === x.cone?.level && Object.keys(cost.nodes).every((k) => a.nodes[k] === x.nodes[k]);
  };
  const cones = [...game.view.cones].filter(([id, x]) => x.path === c.path && up.cone(id)).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const setCone = (id: string): void => {
    const cone = id === "" ? null : c.shown?.cone?.id === id ? c.shown.cone : { id, level: 1, ascension: 0 };
    save({ now: { ...now, cone: cone && { id, level: cone.level, ascension: cone.ascension } }, goal: { ...goal, cone: cone && { id, level: TOP, ascension: 6 } } });
  };
  const oldImport = c.shown !== null && Object.keys(c.shown.levels).length === 0 && !saved;
  return (
    <>
      <div class="up-top">
        <div class={`panel up-plan e-${c.element.toLowerCase()}`}>
          <div class="up-head"><Picture kind="character" id={c.id} name={c.name} size={76} class="round" />
            <div><h2><A to={`/hsr/characters/${c.id}`}>{c.name}</A></h2>
              <p class="muted">{c.shown ? "Starts from your last import. Change anything that's different by now." : "Set where they are now. An import from your showcase fills this in for you."}</p></div></div>
          {oldImport && <Notice>Your last import is from before TrailNet kept trace levels. <A to="/hsr/check">Refresh it</A>, or set them here.</Notice>}
          <div class="chips" role="group" aria-label="Goal">{(Object.keys(PRESETS) as Preset[]).map((p) => {
            const stage = preset(p, now, cost);
            return <button type="button" key={p} aria-pressed={same(goal, stage)} onClick={() => save({ goal: stage })}>{PRESETS[p]}</button>;
          })}</div>
          <div class="up-grid" role="group" aria-label="Now and goal">
            <span aria-hidden="true" /><b aria-hidden="true">Now</b><b aria-hidden="true">Goal</b>
            <Levels name="Level" now={now} goal={goal} set={(n, g) => save({ now: { ...now, ...n }, goal: { ...goal, ...g } })} />
            {Object.entries(cost.nodes).filter(([, n]) => n.kind === "level").map(([id, n]) => (
              <Steps key={id} name={n.name ?? "Trace"} min={lowest(n)} max={highest(n)} now={now.nodes[id] ?? 1} goal={goal.nodes[id] ?? 1}
                set={(a, b) => save({ now: { ...now, nodes: { ...now.nodes, [id]: a } }, goal: { ...goal, nodes: { ...goal.nodes, [id]: b } } })} />
            ))}
            {([["ability", "Bonus abilities"], ["stat", "Stat boosts"]] as const).map(([kind, name]) => {
              const ids = group(cost, kind), on = (s: Stage): string[] => ids.filter((id) => s.nodes[id]);
              return <Steps key={kind} name={name} min={0} max={ids.length} now={on(now).length} goal={on(goal).length} set={(a, b) => {
                const start = a === on(now).length ? on(now) : ids.slice(0, a);
                save({ now: { ...now, nodes: { ...now.nodes, ...unlock(ids, a, new Set(start)) } }, goal: { ...goal, nodes: { ...goal.nodes, ...unlock(ids, b, new Set(start)) } } });
              }} />;
            })}
            {now.cone && goal.cone && (
              <Levels name="Light cone level" now={now.cone} goal={goal.cone}
                set={(n, g) => save({ now: { ...now, cone: { ...now.cone!, ...n } }, goal: { ...goal, cone: { ...goal.cone!, ...g } } })} />
            )}
          </div>
          <label class="up-cone">Light cone<select value={now.cone?.id ?? ""} onChange={(e) => setCone(e.currentTarget.value)}>
            <option value="">Leave it out</option>{cones.map(([id, x]) => <option key={id} value={id}>{x.name}</option>)}</select></label>
          {raised && <Notice>These traces need Ascension {goal.ascension}, so the goal counts level {goal.level}.</Notice>}
          {saved && <p class="row end"><button type="button" class="quiet" onClick={() => game.set({ [planKey(c.id)]: null })}>Start over</button></p>}
        </div>
        {list.length === 0 ? <p class="empty">Nothing left to do. {c.name} is already there.</p> : <Power game={game} up={up} list={list} />}
      </div>
      {list.length > 0 && <Costs game={game} up={up} list={list} />}
    </>
  );
}

type Spot = Pick<Stage, "level" | "ascension">;
function Levels({ name, now, goal, set }: { name: string; now: Spot; goal: Spot; set(now: Partial<Spot>, goal: Partial<Spot>): void }): JSX.Element {
  const level = (label: string, value: number, change: (n: number) => void): JSX.Element => (
    <input type="number" inputMode="numeric" min={1} max={TOP} aria-label={`${name}, ${label}`} value={String(value)}
      onChange={(e) => { const n = Math.max(1, whole(e.currentTarget.value, TOP) ?? value); e.currentTarget.value = String(n); change(n); }} />
  );
  const from = (n: number): Partial<Spot> => ({ level: n, ascension: least(n) });
  return (
    <>
      <span>{name}</span>
      {level("now", now.level, (n) => set(from(n), goal.level < n ? from(n) : {}))}
      {level("goal", goal.level, (n) => set(n < now.level ? from(n) : {}, from(n)))}
      {atCap(now.level) && (
        <label class="check up-wide"><input type="checkbox" checked={now.ascension > least(now.level)} onChange={(e) => set({ ascension: least(now.level) + (e.currentTarget.checked ? 1 : 0) }, {})} />
          <span>Already ascended past level {now.level}</span></label>
      )}
    </>
  );
}

function Steps({ name, min, max, now, goal, set }: { name: string; min: number; max: number; now: number; goal: number; set(now: number, goal: number): void }): JSX.Element {
  const options = Array.from({ length: max - min + 1 }, (_, i) => <option key={i} value={String(min + i)}>{min + i}</option>);
  return (
    <>
      <span>{name}</span>
      <select aria-label={`${name}, now`} value={String(now)} onChange={(e) => { const n = Number(e.currentTarget.value); set(n, Math.max(n, goal)); }}>{options}</select>
      <select aria-label={`${name}, goal`} value={String(goal)} onChange={(e) => { const n = Number(e.currentTarget.value); set(Math.min(n, now), n); }}>{options}</select>
    </>
  );
}

function Power({ game, up, list }: { game: Game; up: Upgrades; list: Stop[] }): JSX.Element {
  const farmed = list.filter((s): s is Stop & { kind: Kind } => s.kind in FARMED);
  const open = farmed.filter((s) => !s.done);
  const kinds = [...new Set(farmed.map((s) => s.kind))];
  const known = open.filter((s) => s.power !== null), unknown = [...new Set(open.filter((s) => s.power === null).map((s) => FARMED[s.kind].title.replace(/^[A-Z](?![A-Z])/, (l) => l.toLowerCase())))];
  const total = known.reduce((sum, s) => sum + s.power!, 0);
  const days = (total * up.secondsPerPower) / 86_400;
  const bosses = open.find((s) => s.kind === "echo" && s.runs !== null);
  return (
    <div class="panel up-total" aria-live="polite">
      <h2>Trailblaze Power</h2>
      {known.length > 0 && <p class="chance"><b class="num">≈{number(total)}</b><span>{unknown.length > 0 ? "for the parts you've counted runs for" : "for everything that's still missing"}. That refills in about {days < 1 ? "a day" : `${Math.ceil(days)} days`}.</span></p>}
      {open.length === 0 && <p>You have everything that costs Trailblaze Power.</p>}
      {unknown.length > 0 && <p>{known.length > 0 ? "Not included yet: " : "No official number says how much a run drops, so this needs yours. Count a few runs for "}{listed(unknown)}{known.length > 0 ? "." : ", and enter them below."}</p>}
      {bosses && bosses.runs! > up.echoWeekly && <p>Bosses only give rewards {up.echoWeekly} times a week, so that part takes at least {Math.ceil(bosses.runs! / up.echoWeekly)} weeks.</p>}
      {kinds.length > 0 && <Drops game={game} up={up} kinds={kinds} list={farmed} />}
    </div>
  );
}

function Costs({ game, up, list }: { game: Game; up: Upgrades; list: Stop[] }): JSX.Element {
  return (
    <>
      <h2>What you need</h2>
      <p class="muted">Type what you have, and it comes off the list. Spare materials count toward the next rarity, {Object.values(up.compose)[0]?.[1] ?? 3} for 1. Your materials are shared by all plans.</p>
      <div class="up-stops">{list.map((s) => <StopCard key={s.key} stop={s} game={game} up={up} />)}</div>
    </>
  );
}

/** The player's own count of what runs give. It's kept per kind of place, on the assumption that all places of a kind drop alike. */
function Drops({ game, up, kinds, list }: { game: Game; up: Upgrades; kinds: Kind[]; list: Stop[] }): JSX.Element {
  const [open, setOpen] = useState(false);
  const field = (key: string, label: ComponentChildren): JSX.Element => {
    const v = game.facts[key];
    return <label>{label}<input type="number" inputMode="numeric" min={0} value={typeof v === "number" ? String(v) : ""} onChange={(e) => game.set({ [key]: whole(e.currentTarget.value, 1e9) })} /></label>;
  };
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}><summary>What your runs drop</summary>
      <p class="muted">Add up some runs at your current Equilibrium Level: the power you spent, and what you got for it. More runs make a better estimate. Start again when your Equilibrium Level goes up.</p>
      {kinds.map((kind) => {
        const items = kind === "exp" ? up.books : kind === "coneExp" ? up.coneBooks : null;
        const names = items ? Object.keys(items).sort((a, b) => items[a]! - items[b]!).map((id) => { const n = up.items.get(id)?.name; return typeof n === "string" ? n : "EXP item"; })
          : kind === "trace" ? ["2★ materials", "3★ materials", "4★ materials"] : [FARMED[kind].title];
        return (
          <fieldset key={kind} class="up-drops"><legend>{FARMED[kind].title}</legend>
            <div class="fields">{field(dropKey(kind, "power"), "Power spent")}{names.map((n, i) => field(dropKey(kind, i), n))}</div>
            {game.facts[dropKey(kind, "power")] ? list.some((s) => s.kind === kind && !s.done && s.power === null) && <p class="muted">These drops can't cover what's missing yet. Add the lower rarities, or more runs.</p> : null}</fieldset>
        );
      })}
    </details>
  );
}

const ELSEWHERE = {
  enemy: { title: "Dropped by enemies", text: "No Trailblaze Power needed. Enemies in the open world drop these, and assignments bring the lowest rarity." },
  reward: { title: "Rewards and shops", text: "These can't be farmed. Open the item in the game to see where it's handed out." },
};

function StopCard({ stop, game, up }: { stop: Stop; game: Game; up: Upgrades }): JSX.Element {
  const { kind } = stop;
  const farmed = kind === "enemy" || kind === "reward" ? null : FARMED[kind];
  const places = up.items.get(stop.rows[0]!.id)?.places ?? [];
  const names = places.filter((p): p is string => !isHidden(p)).map((p, i) => (i === 0 ? p : p.replace(/^[^:]+: /, "")));
  return (
    <div class={`card up-stop ${stop.done ? "done" : ""}`}>
      <h3>{farmed?.title ?? ELSEWHERE[kind as "enemy" | "reward"].title}</h3>
      {farmed ? (
        <p class="muted">{names.length > 0 ? `${names.join(", ")}. ` : places.length > 0 ? "In a place beyond your trail. " : ""}{up.power[farmed.run]} Trailblaze Power a run.</p>
      ) : <p class="muted">{ELSEWHERE[kind as "enemy" | "reward"].text}</p>}
      <ul class="plain">{stop.rows.map((r) => <Line key={r.id} row={r} game={game} up={up} />)}</ul>
      {stop.done ? <p class="up-result good">✓ You have enough</p>
        : stop.runs !== null && <p class="up-result num">≈{number(stop.runs)} {stop.runs === 1 ? "run" : "runs"}, {number(stop.power!)} Trailblaze Power</p>}
    </div>
  );
}

function Line({ row, game, up }: { row: Row; game: Game; up: Upgrades }): JSX.Element {
  const item = up.items.get(row.id);
  const name = item?.name ?? "Unknown material";
  const shown = isHidden(name) ? `a hidden ${item?.rarity ?? ""}★ material` : name;
  return (
    <li class="up-line">
      {isHidden(name) ? <span class="picture none" aria-hidden="true">?</span> : <Picture kind="item" id={row.id} name={name} size={44} />}
      <span class="up-name">{isHidden(name) ? <Redacted node={name} game={game} inline /> : name}
        <small class="num">{row.need === null ? "Counts toward the EXP above" : row.missing === 0 ? `${number(row.need)} needed, all there` : row.missing === row.need ? `${number(row.need)} needed` : `${number(row.need)} needed, ${number(row.missing!)} missing`}</small></span>
      <label class="up-have"><span class="visually-hidden">You have, {shown}</span><input type="number" inputMode="numeric" min={0} placeholder="Have" value={row.have > 0 ? String(row.have) : ""}
        onChange={(e) => game.set({ [haveKey(row.id)]: whole(e.currentTarget.value, 1e9) || null })} /></label>
    </li>
  );
}
