import { A } from "@core/router";
import type { PageProps, Value } from "@core/types";
import { Notice, Redacted, useTitle, when } from "@core/ui";
import type { ComponentChildren, JSX } from "preact";
import { useMemo, useState } from "preact/hooks";
import { Mark, remindable } from "./marks";
import type { Game } from "./parts";
import { isHidden, type Banner, type Rates, type View, type WarpType } from "./types";
import { copiesNeeded, inOrder, pullsFrom, pullsNeeded, rule, shortfall, within, worstCase, type Funds, type Goal } from "./warp";

type Kind = "character" | "cone";
const ORDERS = { character: ["character"], cone: ["cone"], "character-cone": ["character", "cone"], "cone-character": ["cone", "character"] } as const;
type Order = keyof typeof ORDERS;
export const percent = (p: number): string => (p >= 1 ? "100%" : p > 0.999 ? ">99.9%" : p > 0 && p < 0.001 ? "<0.1%" : `${(p * 100).toFixed(1)}%`);

/** Which rules apply to each kind of target, in a normal or a collaboration warp. */
export function typeFor(rates: Rates, kind: Kind, collab: boolean): [string, WarpType] {
  const key = collab ? (kind === "character" ? "collabCharacter" : "collabCone") : kind;
  return [key, rates.types[key]!];
}

export function bannerState(b: Banner, now = Date.now()): "running" | "soon" | "over" {
  return now < Date.parse(b.from) ? "soon" : b.to !== null && now > Date.parse(b.to) ? "over" : "running";
}

/** A name for a list, where nothing can be pressed to reveal it. */
export function bannerName(b: Banner, all: Banner[]): string {
  if (!isHidden(b.name)) return b.name;
  const hidden = all.filter((o) => o.kind === b.kind && isHidden(o.name));
  return `A ${b.kind === "cone" ? "light cone" : "character"} beyond your trail (${hidden.indexOf(b) + 1})`;
}

export function WarpPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Pull calculator");
  const { facts, view } = game;
  const { rates } = view;
  const [advanced, setAdvanced] = useState(facts["warp/alt"] === true);
  const number = (key: string, fallback: number): number => (typeof facts[`warp/${key}`] === "number" ? facts[`warp/${key}`] as number : fallback);
  const set = (key: string, value: Value): void => game.set({ [`warp/${key}`]: value });
  const order = (typeof facts["warp/order"] === "string" && facts["warp/order"] in ORDERS ? facts["warp/order"] : "character") as Order;
  const collab = facts["warp/collab"] === true;
  const alternative = facts["warp/alt"] === true;
  const banner = view.banners.find((b) => b.id === facts["warp/banner"]);
  const named = banner && !isHidden(banner.name) ? { kind: banner.kind, name: banner.name } : undefined;
  const who = banner?.featured ? view.characters.get(banner.featured) : undefined;
  // What the profile says is only a starting point. A value typed here wins, and belongs to the chosen banner.
  const suffix = banner ? `/${banner.id}` : "";
  const profileOwned = who?.owned ? who.eidolon ?? 0 : -1;
  const kinds: readonly Kind[] = ORDERS[order];
  const targets = kinds.map((kind) => {
    const [, type] = typeFor(rates, kind, collab);
    const owned = number(`owned/${kind}${suffix}`, kind === "character" ? profileOwned : -1);
    const target = number(`target/${kind}${suffix}`, 0);
    const state = {
      pity: Math.min(number(`pity/${type.pityGroup}`, 0), type.hardPity.value - 1), guaranteed: facts[`warp/sure/${type.pityGroup}`] === true,
    };
    return { kind, type, owned, target, state, goal: { rule: rule(type, alternative), state, copies: copiesNeeded(owned, target) } satisfies Goal };
  });
  const funds: Funds = { jade: number("jade", 0), passes: number("passes", 0), income: number("income", 0) };
  const pulls = pullsFrom(funds, rates);
  const key = JSON.stringify(targets.map((t) => t.goal));
  const outcome = useMemo(() => {
    const goals = JSON.parse(key) as Goal[];
    return { now: inOrder(goals), swapped: goals.length > 1 ? inOrder([...goals].reverse()) : null };
  }, [key]);

  return (
    <section>
      <h1>Pull calculator</h1>
      <p class="lead">Your real odds from where you are now, worked out on this device. Works offline too. Saving for more than one banner? <A to="/hsr/pulls">Plan them together</A>.</p>
      <div class="warp">
        <form class="warp-form" onSubmit={(e) => e.preventDefault()}>
          <Banners game={game} current={banner} choose={(b) => game.set({
            "warp/banner": b?.id ?? null, ...(b ? { "warp/collab": b.type.startsWith("collab") ? true : null, "warp/order": b.kind } : {}),
          })} />
          <label>What are you pulling for?<select value={order} onChange={(e) => set("order", e.currentTarget.value)}>
            <option value="character">A character</option><option value="cone">A light cone</option>
            <option value="character-cone">The character first, then the light cone</option><option value="cone-character">The light cone first, then the character</option>
          </select></label>
          <label class="check switch"><input type="checkbox" checked={collab} onChange={(e) => set("collab", e.currentTarget.checked || null)} />
            <span>Collaboration warp<small>These keep their own pull count and guarantee.</small></span></label>
          {targets.map((t) => (
            <fieldset key={t.kind + t.type.pityGroup}><legend>{t.type.label}</legend>
              <div class="fields">
                <Num label="Pulls since your last 5★" value={t.state.pity} max={t.type.hardPity.value - 1} change={(v) => set(`pity/${t.type.pityGroup}`, v)} />
                {t.kind === "character"
                  ? <><Pick label="You have" value={t.owned} first={-1} last={6} name={(n) => (n < 0 ? "Not owned" : `Eidolon ${n}`)} change={(v) => set(`owned/character${suffix}`, v)} />
                    <Pick label="You want" value={t.target} first={0} last={6} name={(n) => `Eidolon ${n}`} change={(v) => set(`target/character${suffix}`, v)} /></>
                  : <><Pick label="You have" value={t.owned} first={-1} last={4} name={(n) => (n < 0 ? "Not owned" : `Superimposition ${n + 1}`)} change={(v) => set(`owned/cone${suffix}`, v)} />
                    <Pick label="You want" value={t.target} first={0} last={4} name={(n) => `Superimposition ${n + 1}`} change={(v) => set(`target/cone${suffix}`, v)} /></>}
              </div>
              <label class="check switch"><input type="checkbox" checked={t.state.guaranteed} onChange={(e) => set(`sure/${t.type.pityGroup}`, e.currentTarget.checked || null)} />
                <span>My last 5★ here wasn't the featured one<small>Then the next one is guaranteed to be featured.</small></span></label>
            </fieldset>
          ))}
          <details class="help"><summary>Where do I find these?</summary>
            <p>In the game, open Warp, choose the banner, then View Details and Records. The records list your pulls, newest first. Count the pulls above your latest 5★. This count is often called pity.</p>
            <p>If that 5★ was the featured one, leave the box unticked. If it was any other, tick it. Records only reach back a limited time and can lag behind by an hour or so.</p></details>
          <fieldset><legend>What you have</legend>
            <div class="fields">
              <Num label="Stellar Jade" value={funds.jade} max={9_999_999} change={(v) => set("jade", v)} />
              <Num label="Special Passes" value={funds.passes} max={99_999} change={(v) => set("passes", v)} />
              <Num label="Jade you expect to earn before it ends" value={funds.income} max={999_999} change={(v) => set("income", v)} />
            </div>
          </fieldset>
          <details open={advanced} onToggle={(e) => setAdvanced(e.currentTarget.open)}><summary>Advanced</summary>
            {targets.map((t) => t.type.featuredAlternative && (
              <label class="check switch" key={t.kind}><input type="checkbox" checked={alternative} onChange={(e) => set("alt", e.currentTarget.checked || null)} />
                <span>Use a {t.type.featuredAlternative.value * 100}% featured chance instead of the official {t.type.featured.value * 100}%
                  <small>{t.type.featuredAlternative.status}. {t.type.featuredAlternative.note}. Source: {rates.sources[t.type.featuredAlternative.source]?.label}.</small></span></label>
            ))}
            <p class="muted">Undying Starlight refunds aren't counted. They would add a few pulls to what you have.</p></details>
        </form>
        <Results targets={targets} outcome={outcome} pulls={pulls} funds={funds} rates={rates} named={named} />
      </div>
      <RateSources rates={rates} types={targets.map((t) => t.type)} />
    </section>
  );
}

export function Num({ label, value, max, change }: { label: string; value: number; max: number; change(v: number | null): void }): JSX.Element {
  return <label>{label}<input type="number" inputMode="numeric" min={0} max={max} value={String(value)} onFocus={(e) => e.currentTarget.select()}
    onInput={(e) => { const v = Math.round(Number(e.currentTarget.value)); change(e.currentTarget.value === "" || !Number.isFinite(v) ? null : Math.min(max, Math.max(0, v))); }} /></label>;
}

export function Pick({ label, value, first, last, name, change }: { label: string; value: number; first: number; last: number; name(n: number): string; change(v: number): void }): JSX.Element {
  return <label>{label}<select value={String(value)} onChange={(e) => change(Number(e.currentTarget.value))}>
    {Array.from({ length: last - first + 1 }, (_, i) => <option key={i} value={String(first + i)}>{name(first + i)}</option>)}</select></label>;
}

function Banners({ game, current, choose }: { game: Game; current: Banner | undefined; choose(b: Banner | null): void }): JSX.Element {
  const list = game.view.banners.filter((b) => bannerState(b) !== "over" || b.id === current?.id);
  const option = (b: Banner): JSX.Element => (
    <option key={b.id} value={b.id}>{bannerName(b, list)}{bannerState(b) === "soon" ? " (not started)" : bannerState(b) === "over" ? " (ended)" : ""}</option>
  );
  const groups = ([["Characters", "character"], ["Light cones", "cone"]] as const).map(([label, kind]) => ({ label, banners: list.filter((b) => b.kind === kind) }));
  return (
    <>
      <label>Banner<select value={current?.id ?? ""} onChange={(e) => choose(list.find((b) => b.id === e.currentTarget.value) ?? null)}>
        <option value="">Any, I'll fill it in myself</option>
        {groups.map((g) => g.banners.length > 0 && <optgroup key={g.label} label={g.label}>{g.banners.map(option)}</optgroup>)}
      </select></label>
      {list.length === 0 && <p class="muted">No current banner is listed. They come from the game's own notices at the next sync. The calculator works without one.</p>}
      {current && (
        <p class="provenance">{isHidden(current.name) && <Redacted node={current.name} game={game} inline />}{" "}
          {bannerState(current) === "over" ? <strong class="warn-text">This banner has ended.</strong>
            : bannerState(current) === "soon" ? `Starts ${when(current.from)}.`
              : current.to === null ? "No end date announced." : `Ends ${when(current.to)}.`}{" "}
          {current.to !== null && "Times are for the Europe server. "}
          {current.news && game.view.news?.items.some((n) => n.id === current.news) ? <>From <A to={`/hsr/news/${current.news}`}>the game's own notice</A>.</>
            : <>Source: {current.source.url ? <a href={current.source.url} rel="noreferrer" target="_blank">{current.source.label}</a> : current.source.label}{current.checked && `, checked ${current.checked}`}.</>}
          {current.local && " Set on your server."}</p>
      )}
      {current && remindable(current) && <Mark game={game} banner={current} label="Remind me when this warp starts and before it ends" />}
    </>
  );
}

interface Target { kind: Kind; type: WarpType; owned: number; target: number; goal: Goal }
type Named = { kind: Kind; name: string } | undefined;
function noun(t: Target, named: Named): string {
  const name = named?.kind === t.kind ? named.name : undefined;
  return t.kind === "character" ? `${name ?? "the character"}${t.target > 0 ? ` at Eidolon ${t.target}` : ""}` : `${name ?? "the light cone"}${t.target > 0 ? ` at Superimposition ${t.target + 1}` : ""}`;
}

function Results({ targets, outcome, pulls, funds, rates, named }: {
  targets: Target[]; outcome: { now: ReturnType<typeof inOrder>; swapped: ReturnType<typeof inOrder> | null }; pulls: number; funds: Funds; rates: Rates; named: Named;
}): JSX.Element {
  const { all, steps } = outcome.now;
  const chance = within(all, pulls);
  const most = targets.reduce((n, t) => n + worstCase(t.goal.rule, t.goal.state, t.goal.copies), 0);
  const what = targets.map((t) => noun(t, named)).join(" and ");
  if (most === 0) return <div class="warp-results"><Notice>You already have {what}. Pick a higher target to see the chances.</Notice></div>;
  const rows: [string, number][] = [["50%", pullsNeeded(all, 0.5)], ["75%", pullsNeeded(all, 0.75)], ["90%", pullsNeeded(all, 0.9)], ["Guaranteed", most]];
  return (
    <div class="warp-results">
      <div class="outcome">
      <p class="chance" role="status"><b class="num">{percent(chance)}</b><span>chance of {what} with your {pulls} {pulls === 1 ? "pull" : "pulls"}</span></p>
      <p>{chance >= 1 ? `You have enough for ${what}, even with the worst luck.`
        : `With the worst luck you'd need ${most - pulls} more ${most - pulls === 1 ? "pull" : "pulls"}, ${most} in total.`}</p>
      </div>
      <Curve curve={all} pulls={pulls} marks={rows} />
      <div class="scroll-x" tabIndex={0} role="region" aria-label="Pulls needed"><table>
        <thead><tr><th scope="col">Chance</th><th scope="col">Pulls</th><th scope="col">Stellar Jade</th><th scope="col">Still missing</th></tr></thead>
        <tbody>{rows.map(([label, n]) => {
          const missing = shortfall(n, funds, rates);
          return <tr key={label}><th scope="row">{label}</th><td class="num">{n}</td><td class="num">{(n * rates.jadePerPull.value).toLocaleString()}</td>
            <td class="num">{missing.pulls === 0 ? <span class="good-text">Covered</span> : `${missing.pulls} pulls, ${missing.jade.toLocaleString()} Jade`}</td></tr>;
        })}</tbody></table></div>
      {outcome.swapped && targets.length === 2 && (
        <Order targets={targets} pulls={pulls} named={named} now={[within(steps[0]!, pulls), within(steps[1]!, pulls)]}
          swapped={[within(outcome.swapped.steps[1]!, pulls), within(outcome.swapped.steps[0]!, pulls)]} both={chance} />
      )}
    </div>
  );
}

function Order({ targets, pulls, named, now, swapped, both }: { targets: Target[]; pulls: number; named: Named; now: number[]; swapped: number[]; both: number }): JSX.Element {
  const names = targets.map((t) => noun(t, named));
  const kinds = targets.map((t) => (t.kind === "character" ? "Character" : "Light cone"));
  return (
    <>
      <h2>Does the order matter?</h2>
      <p>For getting both, no. It decides which one you're more likely to end up with if the pulls run out.</p>
      <div class="scroll-x" tabIndex={0} role="region" aria-label="Order"><table>
        <thead><tr><th scope="col">With {pulls} pulls</th><th scope="col">{kinds[0]} first</th><th scope="col">{kinds[1]} first</th></tr></thead>
        <tbody>
          {names.map((n, i) => <tr key={n}><th scope="row">{n[0]!.toUpperCase() + n.slice(1)}</th><td class="num">{percent(now[i]!)}</td><td class="num">{percent(swapped[i]!)}</td></tr>)}
          <tr><th scope="row">Both</th><td class="num">{percent(both)}</td><td class="num">{percent(both)}</td></tr>
        </tbody></table></div>
    </>
  );
}

const H = 260, L = 44, R = 14, T = 16, B = 34;
function Curve({ curve, pulls, marks }: { curve: Float64Array; pulls: number; marks: [string, number][] }): JSX.Element {
  // The text keeps its size on a phone because the drawing gets narrower instead of being scaled down.
  const W = innerWidth < 560 ? 360 : 640;
  const last = curve.length - 1;
  const span = Math.max(last, 1);
  const [hover, setHover] = useState<number | null>(null);
  const x = (n: number): number => L + (Math.min(n, span) / span) * (W - L - R);
  const y = (p: number): number => T + (1 - p) * (H - T - B);
  const path = Array.from(curve, (p, n) => `${n ? "L" : "M"}${x(n).toFixed(1)},${y(p).toFixed(1)}`).join("");
  const tick = [20, 25, 50, 100, 200, 250, 500].find((s) => span / s <= (W < 400 ? 4 : 6)) ?? 500;
  const at = hover ?? Math.min(pulls, last);
  const right = x(at) > W * 0.6;
  return (
    <figure class="curve">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Chance by number of pulls. It rises from 0 to 100% at ${last} pulls. The table below has the key points.`}
        onPointerMove={(e) => { const box = e.currentTarget.getBoundingClientRect(); setHover(Math.round(Math.min(1, Math.max(0, (((e.clientX - box.left) / box.width) * W - L) / (W - L - R))) * span)); }}
        onPointerLeave={() => setHover(null)}>
        {[0, 0.25, 0.5, 0.75, 1].map((p) => <g key={p}><line class="grid" x1={L} x2={W - R} y1={y(p)} y2={y(p)} /><text x={L - 8} y={y(p) + 4} text-anchor="end">{p * 100}%</text></g>)}
        {Array.from({ length: Math.floor(span / tick) + 1 }, (_, i) => <text key={i} x={x(i * tick)} y={H - 12} text-anchor="middle">{i * tick}</text>)}
        <path class="area" d={`${path} L${x(last)},${y(0)} L${x(0)},${y(0)} Z`} />
        <path class="line" d={path} />
        {marks.slice(0, 3).map(([label, n]) => <circle key={label} class="mark" cx={x(n)} cy={y(curve[n]!)} r="4" />)}
        <line class="cross" x1={x(at)} x2={x(at)} y1={T} y2={y(0)} />
        <circle class="you" cx={x(at)} cy={y(within(curve, at))} r="6" />
        <text class="you-label" x={x(at) + (right ? -12 : 12)} y={Math.min(y(within(curve, at)) + (right ? -10 : 22), y(0) - 8)} text-anchor={right ? "end" : "start"}>
          {hover === null ? `You: ${pulls} pulls` : `${at} pulls`}, {percent(within(curve, at))}</text>
      </svg>
      <figcaption>Pulls from now. The dots are 50%, 75% and 90%.</figcaption>
    </figure>
  );
}

function RateSources({ rates, types }: { rates: Rates; types: WarpType[] }): JSX.Element {
  const row = (label: string, v: { value?: number | boolean; status: string; source: string }, text: string): ComponentChildren => {
    const source = rates.sources[v.source];
    return <tr key={label}><th scope="row">{label}</th><td class="num">{text}</td><td>{v.status}</td><td>{source?.url ? <a href={source.url} rel="noreferrer" target="_blank">{source.label}</a> : source?.label}</td></tr>;
  };
  const pc = (n: number): string => `${+(n * 100).toFixed(3)}%`;
  return (
    <details class="sums"><summary>Rates and where they come from</summary>
      {types.map((t) => (
        <div key={t.label} class="scroll-x" tabIndex={0} role="region" aria-label={t.label}><h3>{t.label}</h3><table>
          <thead><tr><th scope="col">Rule</th><th scope="col">Value</th><th scope="col">Status</th><th scope="col">Source</th></tr></thead>
          <tbody>
            {row("5★ base rate", t.base, pc(t.base.value))}{row("5★ rate including pity", t.consolidated, pc(t.consolidated.value))}
            {row("5★ guaranteed by", t.hardPity, `pull ${t.hardPity.value}`)}{row("Featured share of 5★", t.featured, pc(t.featured.value))}
            {row("Rising rate before that", t.softPity, `from pull ${t.softPity.start}, +${pc(t.softPity.step)} each`)}
          </tbody></table></div>
      ))}
      <p class="muted">Checked {rates.checked}. The rising rate is a community model. It's tuned so the average matches the official rate including pity.</p>
    </details>
  );
}

