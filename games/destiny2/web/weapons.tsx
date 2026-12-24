import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useMemo, useState } from "preact/hooks";
import { Picture, source } from "./parts";
import type { Game, View, Weapon } from "./types";
import { canRoll } from "./view";

const PAGE = 48, MOST = 3;
/** What was asked last. It stays while the player looks at a weapon and comes back. */
let last = { perks: [] as string[], kind: "", element: "", name: "" };
const unique = (list: (string | null)[]): string[] => [...new Set(list.filter((x) => x !== null))].sort((a, b) => a.localeCompare(b));

export function Weapons({ game, params }: PageProps<View>): JSX.Element {
  const one = params[0] ? game.view.weapons.find((w) => w.id === params[0]) : undefined;
  if (one) return <One game={game} weapon={one} />;
  return params[0] ? <section><h1>No such weapon</h1><p class="lead">It may be one that always has the same perks. <A to="/destiny2/weapons">See all weapons</A></p></section> : <Finder game={game} />;
}

function Finder({ game }: { game: Game }): JSX.Element {
  useTitle("Weapons");
  const { weapons, perks: known, elements } = game.view, [asked, set] = useState(last), [typed, type] = useState(""), [shown, show] = useState(PAGE);
  const names = useMemo(() => Object.keys(known).sort((a, b) => a.localeCompare(b)), [known]), kinds = useMemo(() => unique(weapons.map((w) => w.kind)), [weapons]);
  const ask = (change: Partial<typeof last>): void => { last = { ...asked, ...change }; set(last); show(PAGE); };
  /** Choosing from the list and typing all of a name do the same. */
  const add = (text: string): void => {
    const perk = names.find((n) => n.toLowerCase() === text.trim().toLowerCase());
    if (perk && !asked.perks.includes(perk) && asked.perks.length < MOST) { ask({ perks: [...asked.perks, perk] }); type(""); }
    else type(text);
  };
  const query = asked.name.trim().toLowerCase();
  const found = weapons.filter((w) => canRoll(w, asked.perks) && (!asked.kind || w.kind === asked.kind) && (!asked.element || w.element === asked.element) && (!query || w.name.toLowerCase().includes(query)));
  return (
    <section>
      <h1>Weapons</h1>
      <p class="lead">Say which perks you want, and see every weapon that can roll them together.</p>
      {weapons.length === 0 ? <p class="empty">The weapons aren't here yet. They come with the server's next sync.</p> : (
        <>
          <div class="fields d2-ask">
            <label>Perk<input list="d2-perks" value={typed} disabled={asked.perks.length === MOST} placeholder={asked.perks.length === MOST ? "That's all that fit" : "Such as Voltshot"} autocomplete="off" onInput={(e) => add(e.currentTarget.value)} /></label>
            <datalist id="d2-perks">{names.filter((n) => !asked.perks.includes(n)).map((n) => <option key={n} value={n} />)}</datalist>
            <label>Kind<select value={asked.kind} onChange={(e) => ask({ kind: e.currentTarget.value })}><option value="">Any kind</option>{kinds.map((k) => <option key={k}>{k}</option>)}</select></label>
            <label>Weapon's name<input type="search" value={asked.name} onInput={(e) => ask({ name: e.currentTarget.value })} /></label>
          </div>
          {asked.perks.length > 0 && <div class="chips" role="group" aria-label="Perks you want">{asked.perks.map((p) => <button type="button" key={p} aria-pressed aria-label={`Remove ${p}`} onClick={() => ask({ perks: asked.perks.filter((x) => x !== p) })}>{p} <span aria-hidden="true">×</span></button>)}</div>}
          <div class="chips" role="group" aria-label="Element">{["", "Kinetic", ...Object.keys(elements)].map((e) => <button type="button" key={e} aria-pressed={e === asked.element} onClick={() => ask({ element: e })}>{e || "Every element"}</button>)}</div>
          <p class="muted" role="status">{found.length === 0 ? "No weapon can do that." : `${found.length} ${found.length === 1 ? "weapon" : "weapons"}`}</p>
          <ul class="d2-guns">{found.slice(0, shown).map((w) => <Row key={w.id} game={game} weapon={w} wanted={asked.perks} />)}</ul>
          {found.length > shown && <button type="button" onClick={() => show(shown + PAGE)}>Show more</button>}
          <p class="muted">For a weapon that came back, this is its newest version. Older ones, and those that always have the same perks, aren't here.</p>
          {source(game, "arsenal")}
        </>
      )}
    </section>
  );
}

function Row({ game, weapon: w, wanted }: { game: Game; weapon: Weapon; wanted: string[] }): JSX.Element {
  return (
    <li data-element={w.element?.toLowerCase()}><A to={`/destiny2/weapons/${w.id}`}>
      <Picture game={game} icon={w.icon} name={w.name} morph="from" />
      <span><strong>{w.name}</strong><small>{w.element} · {w.kind}{w.frame && ` · ${w.frame}`}</small>{wanted.length > 0 && <span class="tags">{wanted.map((p) => <span key={p}>{p}</span>)}</span>}{w.from && <small>{w.from}</small>}</span>
    </A></li>
  );
}

function One({ game, weapon: w }: { game: Game; weapon: Weapon }): JSX.Element {
  useTitle(w.name);
  const { perks } = game.view, isOrigin = (c: string[]): boolean => c.every((p) => perks[p]?.kind === "origin"), traits = w.perks.filter((c) => !isOrigin(c));
  const columns = [...traits.map((c, i) => [traits.length > 1 ? `Perk ${i + 1}` : "Perk", c] as const), ...w.perks.filter(isOrigin).map((c) => ["Origin trait", c] as const)];
  return (
    <section>
      <p class="eyebrow"><A to="/destiny2/weapons">Weapons</A></p>
      <div class="d2-hero" data-element={w.element?.toLowerCase()}>
        <Picture game={game} icon={w.icon} name={w.name} kind="d2-pic large" morph="to" />
        <div><h1>{w.name}</h1><p class="lead">{w.element} {w.kind}{w.frame && `, ${w.frame}`}</p><p>{w.from ?? "The game doesn't say where it drops."}</p></div>
      </div>
      {columns.map(([title, names]) => (
        <div key={names.join()}><h2>{title}</h2>
          <ul class="d2-perks">{names.map((p) => <li key={p}><Picture game={game} icon={perks[p]?.icon ?? null} name={p} /><span><strong>{p}</strong><small>{perks[p]?.about}</small></span></li>)}</ul></div>
      ))}
      {source(game, "arsenal")}
    </section>
  );
}
