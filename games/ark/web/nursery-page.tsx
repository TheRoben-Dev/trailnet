import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { NumberField, Ring, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import { span, stage, type Stage } from "./calc";
import { Pick, ServerRates, Specimen } from "./parts";
import type { Baby, Creature, Game, View } from "./types";
import { babyKey, fresh, NAME, newBaby } from "./view";

/** The time now. The page is drawn again every half minute, and whenever something on it changes. */
export function useClock(): number {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(t); }, []);
  return Date.now();
}

const at = (ms: number): string => new Date(ms).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", ...(Math.abs(ms - Date.now()) > 6 * 86_400_000 ? { day: "numeric", month: "short" } : {}) });
const NOW: Record<Stage, string> = { egg: "Waiting to be born", baby: "Baby, feed it by hand", young: "Juvenile, eats from a trough", teen: "Adolescent", grown: "Grown up" };
const NEXT: Record<Stage, string> = { egg: "Born", baby: "Juvenile", young: "Adolescent", teen: "Grown up", grown: "" };

export function NurseryPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Nursery");
  const now = useClock(), { babies } = game.view;
  return (
    <section>
      <h1>Nursery</h1>
      <p class="lead">Eggs and young ones, and when each needs you next.</p>
      <ServerRates game={game} />
      <Add game={game} />
      {babies.length === 0 ? <p class="empty">Nobody here yet. Pick a creature above the moment its egg is laid or it's born.</p> : <ul class="ark-young">{babies.map((b) => <Young key={b.id} game={game} baby={b} now={now} />)}</ul>}
      <p class="muted">Times go on while you're away, as on a server. In single player the game stops when you do, so set how far it has grown when you come back. TrailNet can <A to="/settings/reminders">remind you</A> on the day somebody grows up.</p>
    </section>
  );
}

function Add({ game }: { game: Game }): JSX.Element {
  const [of, choose] = useState<Creature | null>(null), [name, setName] = useState("");
  const start = (unborn: boolean): void => { game.set({ [babyKey(fresh())]: JSON.stringify(newBaby(of!, name.trim(), unborn, game.view.rates, Date.now())) }); choose(null); setName(""); };
  if (!of) return <Pick game={game} label="Who's on the way?" only={(c) => c.raise !== undefined} onPick={choose} />;
  return (
    <div class="panel ark-new"><Specimen game={game} of={of} />
      <div><h2>{of.name}</h2>
        <label>Name, if you like<input maxLength={NAME} value={name} onInput={(e) => setName(e.currentTarget.value)} /></label>
        <div class="row"><button type="button" class="primary" onClick={() => start(true)}>{of.raise!.egg > 0 ? "The egg is warm now" : "She's pregnant now"}</button><button type="button" onClick={() => start(false)}>It was just born</button><button type="button" class="quiet" onClick={() => choose(null)}>Cancel</button></div></div>
    </div>
  );
}

function Young({ game, baby: b, now }: { game: Game; baby: Baby; now: number }): JSX.Element {
  const s = stage(b.born, b.grown, now), [sure, ask] = useState(false), name = b.name || b.of.name, percent = Math.floor(s.share * 100);
  const set = (born: number): void => game.set({ [babyKey(b.id)]: JSON.stringify({ of: b.of.id, name: b.name, born: Math.round(born), grown: Math.round(born + b.grown - b.born) }) });
  return (
    <li class={`panel ${s.stage === "grown" ? "done" : ""}`}>
      <div class="ark-young-top"><Specimen game={game} of={b.of} /><div><h2>{name}</h2><p class="muted">{b.name ? `${b.of.name} · ` : ""}{NOW[s.stage]}</p></div>
        <Ring score={s.share * 100} size="4.4rem" tone={s.stage === "grown" ? "good" : undefined}><b class="num">{percent}%</b></Ring></div>
      {s.stage !== "grown" && <p>{NEXT[s.stage]} in <strong class="num">{span(s.next - now)}</strong>, {at(s.next)}.{s.stage !== "teen" && <> Grown up {at(b.grown)}.</>}</p>}
      <div class="row">
        {s.stage === "egg" && <button type="button" onClick={() => set(Date.now())}>Born now</button>}
        {s.stage !== "egg" && s.stage !== "grown" && <label class="ark-percent">Grown, in %<NumberField min={0} max={100} value={String(percent)} onChange={(e) => { const p = Math.min(100, Math.max(0, Number(e.currentTarget.value) || 0)) / 100; set(Date.now() - p * (b.grown - b.born)); }} /></label>}
        {sure || s.stage === "grown" ? <button type="button" class={s.stage === "grown" ? "primary" : "danger"} onClick={() => game.set({ [babyKey(b.id)]: null })}>{s.stage === "grown" ? "Out of the nursery" : "Yes, remove it"}</button> : <button type="button" class="quiet" aria-label={`Remove ${name}`} onClick={() => ask(true)}>Remove</button>}
      </div>
    </li>
  );
}
