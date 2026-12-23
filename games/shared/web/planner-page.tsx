import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { Notice, Redacted, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useMemo, useState } from "preact/hooks";
import { timeLeft } from "./news";
import { dayEnd, dayOf, MOST, planned, planOdds, pullsBy, type Income, type Planned, type PlanGoal } from "./planner";
import { isHidden, type PullGame, type PullView, type Words } from "./types";
import { copiesNeeded, rule, type State } from "./warp";
import { a, bannerName, bannerState, Num, percent, Pick, upper } from "./warps";
import "./planner.css";

const day = (stamp: string): string => new Date(stamp).toLocaleDateString(undefined, { dateStyle: "medium" });
interface Row { goal: Planned; name: string; owned: number; target: number; copies: number; budget: number; chance: number; alone: number }

export function PlannerPage({ game, words }: PageProps<PullView> & { words: Words }): JSX.Element {
  useTitle("Pull planner");
  const { facts, view } = game, { rates } = view;
  const number = (key: string, fallback = 0): number => (typeof facts[key] === "number" ? facts[key] : fallback);
  const goals = planned(view, facts);
  const income: Income = { jade: number("warp/jade"), passes: number("warp/passes"), daily: number("plan/daily", words.daily.amount), weekly: number("plan/weekly") };
  const counters: Record<string, State> = {};
  const types = new Map(goals.map((g) => { const t = rates.types[g.type]!; return [t.pityGroup, t]; }));
  for (const pool of types.keys()) counters[pool] = { pity: number(`warp/pity/${pool}`), guaranteed: facts[`warp/sure/${pool}`] === true };

  let extra = 0;
  const wanted = goals.map((goal) => {
    const banner = view.banners.find((b) => b.id === goal.id);
    // The same facts as in the calculator, so a choice made there counts here too.
    const owned = number(`warp/owned/${goal.kind}/${goal.id}`, goal.kind === "character" && banner?.featured ? words.owned(game, banner.featured) : -1), target = number(`warp/target/${goal.kind}/${goal.id}`);
    extra += number(`plan/extra/${goal.id}`);
    const mine = facts[`plan/name/${goal.id}`];
    const name = banner ? bannerName(banner, view.banners, words) : typeof mine === "string" && mine ? mine : upper(a(words.one[goal.kind]));
    const type = rates.types[goal.type]!;
    const odds: PlanGoal = { pool: type.pityGroup, rule: rule(type, facts["warp/alt"] === true), copies: copiesNeeded(owned, target), budget: pullsBy(income, extra, Date.parse(goal.to), rates) };
    return { goal, name, owned, target, odds };
  });
  const key = JSON.stringify([wanted.map((w) => w.odds), counters]);
  const result = useMemo(() => {
    const [list, start] = JSON.parse(key) as [PlanGoal[], Record<string, State>];
    return { ...planOdds(list, start), alone: list.map((g) => planOdds([g], start).all) };
  }, [key]);
  const rows: Row[] = wanted.map(({ odds, ...w }, i) => ({ ...w, copies: odds.copies, budget: odds.budget, chance: result.goals[i]!, alone: result.alone[i]! }));

  return (
    <section>
      <h1>Pull planner</h1>
      <p class="lead">Pick the banners you're saving for, and see what you can afford on each. For one banner in detail, use the <A to={`${words.base}/warps`}>pull calculator</A>.</p>
      <Choose game={game} words={words} goals={goals} />
      {rows.length === 0 ? <p class="empty">Your plan is empty. Pick a banner above to start.</p> : (
        <div class="warp">
          <form class="warp-form" onSubmit={(e) => e.preventDefault()}>
            <fieldset><legend>What you have and earn</legend>
              <div class="fields">
                <Num label={words.currency} value={income.jade} max={9_999_999} change={(v) => game.set({ "warp/jade": v })} />
                <Num label={words.passes} value={income.passes} max={99_999} change={(v) => game.set({ "warp/passes": v })} />
                <Num label={`${upper(words.money)} per day`} value={income.daily} max={9_999} change={(v) => game.set({ "plan/daily": v ?? 0 })} />
                <Num label={`${upper(words.money)} per week`} value={income.weekly} max={99_999} change={(v) => game.set({ "plan/weekly": v })} />
              </div>
              <p class="muted">{words.daily.source} {words.daily.amount} a day. Add events and endgame rewards to the banner you'll have them for.</p>
            </fieldset>
            {[...types].map(([pool, type]) => (
              <fieldset key={pool}><legend>{type.label}</legend>
                <div class="fields"><Num label={`Pulls since your last ${words.top}`} value={Math.min(counters[pool]!.pity, type.hardPity.value - 1)} max={type.hardPity.value - 1} change={(v) => game.set({ [`warp/pity/${pool}`]: v })} /></div>
                <label class="check switch"><input type="checkbox" checked={counters[pool]!.guaranteed} onChange={(e) => game.set({ [`warp/sure/${pool}`]: e.currentTarget.checked || null })} />
                  <span>My last {words.top} here wasn't the featured one<small>Then the next one is guaranteed to be featured.</small></span></label>
              </fieldset>
            ))}
          </form>
          <div class="plan">
            {rows.length > 1 && (
              <div class="outcome">
                <p class="chance" role="status"><b class="num">{percent(result.all)}</b><span>chance of everything in your plan</span></p>
                <p>{advice(rows)}</p>
              </div>
            )}
            <ol class="goals">{rows.map((r, i) => <Goal key={r.goal.id} r={r} game={game} words={words} rows={rows} index={i} />)}</ol>
            <details class="help"><summary>How this is counted</summary>
              <p>You pull on each banner in this order until you have what you want or everything you've earned by its end is spent. The next banner goes on with the pull count and guarantee that leaves you with. The odds are exact, with the same rates as the calculator.</p>
              <p>{words.refund}</p></details>
          </div>
        </div>
      )}
    </section>
  );
}

function advice(rows: Row[]): string {
  const weakest = rows.reduce((a, b) => (b.chance < a.chance ? b : a));
  if (weakest.chance >= 0.995) return "You're on track for all of it.";
  if (weakest.alone - weakest.chance >= 0.05) return `The tightest is ${weakest.name}. Skipping what comes before it would raise that from ${percent(weakest.chance)} to ${percent(weakest.alone)}.`;
  return `The tightest is ${weakest.name}, at ${percent(weakest.chance)}.`;
}

function Goal({ r, game, words, rows, index }: { r: Row; game: PullGame; words: Words; rows: Row[]; index: number }): JSX.Element {
  const { goal, name } = r, { view, facts } = game;
  const banner = view.banners.find((b) => b.id === goal.id);
  const before = rows[index - 1], movable = before && before.goal.to === goal.to;
  const extra = facts[`plan/extra/${goal.id}`];
  const { Picture } = words, last = words.most[goal.kind];
  const drop = (): void => game.set({ [`plan/goal/${goal.id}`]: null, ...(goal.mine ? { [`plan/mine/${goal.id}`]: null, [`plan/by/${goal.id}`]: null, [`plan/name/${goal.id}`]: null } : {}) });
  // Every place in a group gets a new number, because two devices may have given the same one.
  const earlier = (): void => {
    const group = rows.filter((x) => x.goal.to === goal.to), at = group.indexOf(r);
    [group[at - 1], group[at]] = [group[at]!, group[at - 1]!];
    game.set(Object.fromEntries(group.map((x, i) => [`plan/goal/${x.goal.id}`, i + 1])));
  };
  return (
    <li class="panel goal">
      <div class="goal-head">
        {banner?.featured ? <Picture kind={goal.kind} id={banner.featured} name={name} size={64} class={goal.kind === "cone" ? "" : "round"} /> : <span class="picture none round" aria-hidden="true">{banner && isHidden(banner.name) ? "?" : name.slice(0, 1)}</span>}
        <div>
          <h2>{name}</h2>
          <p class="muted">{banner && isHidden(banner.name) && <><Redacted node={banner.name} game={game} inline />{" "}</>}
            {goal.from && Date.parse(goal.from) > Date.now() && `Starts ${day(goal.from)}. `}{goal.open ? `Planned by ${day(goal.to)}` : `Ends ${day(goal.to)}`}, {timeLeft(goal.to)} left</p>
        </div>
        <p class="goal-chance"><b class="num">{r.copies === 0 ? "✓" : percent(r.chance)}</b><small>{r.copies === 0 ? "you have it" : "chance"}</small></p>
      </div>
      <div class="bar"><i style={{ width: `${r.chance * 100}%` }} /></div>
      <p>{r.copies === 0 ? "You already have what you want here, so it costs nothing."
        : <>You'll have earned <b class="num">{r.budget}</b> {r.budget === 1 ? "pull" : "pulls"} in total by then{index > 0 && ", minus what the banners before this one take"}.
          {r.alone - r.chance >= 0.005 && ` With all of them for this one, the chance would be ${percent(r.alone)}.`}</>}</p>
      <div class="fields">
        <Pick label="You have" value={r.owned} first={-1} last={last} name={(n) => (n < 0 ? "Not owned" : words.short(goal.kind, n))} change={(v) => game.set({ [`warp/owned/${goal.kind}/${goal.id}`]: v })} />
        <Pick label="You want" value={r.target} first={0} last={last} name={(n) => words.short(goal.kind, n)} change={(v) => game.set({ [`warp/target/${goal.kind}/${goal.id}`]: v })} />
        <Num label={index > 0 ? `Extra ${words.money} since the last` : `Extra ${words.money} before then`} value={typeof extra === "number" ? extra : 0} max={999_999} change={(v) => game.set({ [`plan/extra/${goal.id}`]: v })} />
        {goal.open && <label>Pull by<input type="date" value={dayOf(Date.parse(goal.to))} min={dayOf(Date.now())} onChange={(e) => { if (Date.parse(dayEnd(e.currentTarget.value)) > Date.now()) game.set({ [`plan/by/${goal.id}`]: e.currentTarget.value }); }} /></label>}
      </div>
      <div class="row">
        {movable && <button type="button" class="quiet" aria-label={`Pull for ${name} before ${before.name}`} onClick={earlier}>Pull for this first</button>}
        <button type="button" class="quiet" aria-label={`Remove ${name} from the plan`} onClick={drop}>Remove</button>
      </div>
    </li>
  );
}

function Choose({ game, words, goals }: { game: PullGame; words: Words; goals: Planned[] }): JSX.Element {
  const list = game.view.banners.filter((b) => bannerState(b) !== "over");
  const chosen = new Set(goals.map((g) => g.id)), full = goals.length >= MOST;
  const next = Math.max(0, ...goals.map((g) => g.order)) + 1;
  const chips = (which: typeof list): JSX.Element => (
    <div class="chips">{which.map((b) => (
      <button key={b.id} type="button" aria-pressed={chosen.has(b.id)} disabled={full && !chosen.has(b.id)}
        onClick={() => game.set({ [`plan/goal/${b.id}`]: chosen.has(b.id) ? null : next })}>{bannerName(b, game.view.banners, words)}{bannerState(b) === "soon" && " (soon)"}</button>
    ))}</div>
  );
  const dated = list.filter((b) => b.to !== null), lasting = list.filter((b) => b.to === null);
  return (
    <div class="plan-choose">
      {dated.length === 0 && <p class="empty">No banner with dates is listed right now. They come from the game's own notices at the next sync.</p>}
      {(["character", "cone"] as const).map((kind) => dated.some((b) => b.kind === kind) && (
        <div key={kind} role="group" aria-label={upper(words.many[kind])}><h2>{upper(words.many[kind])}</h2>{chips(dated.filter((b) => b.kind === kind))}</div>
      ))}
      {lasting.length > 0 && <details open={lasting.some((b) => chosen.has(b.id)) || undefined}><summary>{words.collab.group}</summary>{chips(lasting)}</details>}
      <Expected words={words} add={(kind, date, name) => {
        const id = `mine-${Date.now().toString(36)}`;
        game.set({ [`plan/mine/${id}`]: kind, [`plan/by/${id}`]: date, [`plan/goal/${id}`]: next, ...(name ? { [`plan/name/${id}`]: name } : {}) });
      }} full={full} />
      {full && <Notice>A plan holds {MOST} banners. Remove one to add another.</Notice>}
    </div>
  );
}

/** For a banner that has no notice yet. The name is only what the player types. */
function Expected({ words, add, full }: { words: Words; add(kind: string, date: string, name: string): void; full: boolean }): JSX.Element {
  const [kind, setKind] = useState("character"), [date, setDate] = useState(""), [name, setName] = useState("");
  const ready = Date.parse(dayEnd(date)) > Date.now();
  return (
    <details><summary>Add one that isn't announced yet</summary>
      <form class="row" onSubmit={(e) => { e.preventDefault(); if (ready && !full) { add(kind, date, name.trim().slice(0, 60)); setDate(""); setName(""); } }}>
        <label>What<select value={kind} onChange={(e) => setKind(e.currentTarget.value)}><option value="character">{upper(a(words.one.character))}</option><option value="cone">{upper(a(words.one.cone))}</option></select></label>
        <label>Pull by<input type="date" required value={date} min={dayOf(Date.now())} onInput={(e) => setDate(e.currentTarget.value)} /></label>
        <label>Name, if you like<input type="text" maxLength={60} value={name} onInput={(e) => setName(e.currentTarget.value)} /></label>
        <button disabled={full || !ready}>Add to plan</button>
      </form></details>
  );
}
