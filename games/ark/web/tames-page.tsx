import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { amount, Link, Pick, SEX, Specimen, STATS } from "./parts";
import type { Creature, Game, Own, View } from "./types";
import { best, fresh, NAME, ownKey } from "./view";

export function TamesPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Your tames");
  const { own } = game.view, kinds = [...new Map(own.map((o) => [o.of.id, o.of])).values()], [of, choose] = useState<Creature | null>(null);
  return (
    <section>
      <h1>Your tames</h1>
      <p class="lead">Your creatures side by side, so you see who to breed next.</p>
      <p>On a PC, <A to="/ark/sync">bring them in from the game</A> with their stats and colours. Or write one down here.</p>
      {of ? <Write key={of.id} game={game} of={of} done={() => choose(null)} /> : <Pick game={game} label="Write one down" onPick={choose} />}
      {own.length === 0 && <p class="empty">Nobody here yet.</p>}
      <div class="ark-kinds">{kinds.map((k) => <Kind key={k.id} game={game} of={k} all={own.filter((o) => o.of.id === k.id)} />)}</div>
    </section>
  );
}

function Kind({ game, of, all }: { game: Game; of: Creature; all: Own[] }): JSX.Element {
  const top = best(all);
  return (
    <div class={`ark-kind ${all.length > 1 ? "several" : ""}`}>
      <h2><Link of={of} /> <small class="num">{all.length}</small></h2>
      <ul>{all.map((o) => <One key={o.id} game={game} own={o} top={top} />)}</ul>
      {all.length > 1 && <p class="muted">Marked: the highest of each stat. Levels you gave one after taming count too, and those aren't inherited.</p>}
    </div>
  );
}

function One({ game, own: o, top }: { game: Game; own: Own; top: (number | null)[] }): JSX.Element {
  const [sure, ask] = useState(false), name = o.name || o.of.name;
  return (
    <li class="panel">
      <div class="ark-own"><Specimen game={game} of={o.of} colours={o.colours} /><div><h3>{name}</h3>
        <p class="muted">{[`Level ${o.level}`, SEX[o.sex], o.mutations > 0 && `${o.mutations} ${o.mutations === 1 ? "mutation" : "mutations"}`, o.imprint > 0 && `${Math.round(o.imprint * 100)}% imprint`].filter(Boolean).join(" · ")}</p></div></div>
      <dl>{o.stats.map((v, n) => v !== null && <div key={STATS[n]} class={v === top[n] ? "ark-highest" : ""}><dt>{STATS[n]}</dt><dd class="num">{amount(v, n)}{v === top[n] && <span class="visually-hidden"> (the highest)</span>}</dd></div>)}</dl>
      {sure ? <button type="button" class="danger" onClick={() => game.set({ [ownKey(o.id)]: null })}>Yes, remove it</button> : <button type="button" class="quiet" aria-label={`Remove ${name}`} onClick={() => ask(true)}>Remove</button>}
    </li>
  );
}

function Write({ game, of, done }: { game: Game; of: Creature; done(): void }): JSX.Element {
  const [name, setName] = useState(""), [sex, setSex] = useState<Own["sex"]>("f"), [level, setLevel] = useState(""), [stats, setStats] = useState<string[]>(STATS.map(() => ""));
  const save = (): void => {
    const number = (v: string): number | null => (v.trim() && Number(v) >= 0 ? Math.min(1e7, Number(v)) : null);
    game.set({ [ownKey(fresh())]: JSON.stringify({ of: of.id, name: name.trim(), sex, level: Math.max(1, Math.round(number(level) ?? 1)), stats: stats.map(number), mutations: 0, imprint: 0, colours: [] }) });
    done();
  };
  return (
    <form class="panel" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2>A new {of.name}</h2>
      <div class="fields">
        <label>Name<input maxLength={NAME} value={name} onInput={(e) => setName(e.currentTarget.value)} /></label>
        <label>Sex<select value={sex} onChange={(e) => setSex(e.currentTarget.value as Own["sex"])}><option value="f">Female</option><option value="m">Male</option><option value="">Neither</option></select></label>
        <label>Level<input type="number" inputMode="numeric" min={1} max={2000} value={level} onInput={(e) => setLevel(e.currentTarget.value)} /></label>
        {STATS.map((s, n) => <label key={s}>{s}{n === 5 && ", in %"}<input type="number" inputMode="decimal" step="any" min={0} value={stats[n]} onInput={(e) => { const v = e.currentTarget.value; setStats((all) => all.map((x, i) => (i === n ? v : x))); }} /></label>)}
      </div>
      <div class="row"><button class="primary">Save it</button><button type="button" class="quiet" onClick={done}>Cancel</button></div>
    </form>
  );
}
