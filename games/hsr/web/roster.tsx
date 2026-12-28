import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { Notice, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { Credit, Picture, Stars, type Game } from "./parts";
import type { SafeCharacter, View } from "./types";
import { ownKey } from "./view";
import { CharacterPage } from "./character";

export const ELEMENTS = ["Physical", "Fire", "Ice", "Lightning", "Wind", "Quantum", "Imaginary"];
interface Filters { text: string; path: string; element: string; rarity: string; owned: string }
const NONE: Filters = { text: "", path: "", element: "", rarity: "", owned: "" };

export function Roster({ game, params }: PageProps<View>): JSX.Element {
  return params[0] ? <CharacterPage game={game} id={params[0]} /> : <Browse game={game} />;
}

export function matches(c: SafeCharacter, f: Filters): boolean {
  const text = `${c.name} ${c.path} ${c.element}`.toLowerCase();
  return f.text.toLowerCase().split(/\s+/).every((w) => text.includes(w)) && (!f.path || c.path === f.path) && (!f.element || c.element === f.element)
    && (!f.rarity || String(c.rarity) === f.rarity) && (!f.owned || (f.owned === "yes") === c.owned);
}

function sorted(view: View): SafeCharacter[] {
  return [...view.characters.values()].sort((a, b) => Number(b.owned) - Number(a.owned) || b.rarity - a.rarity || a.name.localeCompare(b.name));
}

export function FilterBar({ view, filters, change }: { view: View; filters: Filters; change(f: Filters): void }): JSX.Element {
  const paths = [...new Set([...view.characters.values()].map((c) => c.path))].sort();
  const set = (k: keyof Filters) => (e: { currentTarget: { value: string } }) => change({ ...filters, [k]: e.currentTarget.value });
  return (
    <div class="filters">
      <label class="find">Find<input type="search" value={filters.text} placeholder="Name, path or element" onInput={set("text")} /></label>
      <label>Path<select value={filters.path} onChange={set("path")}><option value="">All</option>{paths.map((p) => <option key={p}>{p}</option>)}</select></label>
      <label>Element<select value={filters.element} onChange={set("element")}><option value="">All</option>{ELEMENTS.map((p) => <option key={p}>{p}</option>)}</select></label>
      <label>Rarity<select value={filters.rarity} onChange={set("rarity")}><option value="">All</option><option value="5">5★</option><option value="4">4★</option></select></label>
      <label>Owned<select value={filters.owned} onChange={set("owned")}><option value="">All</option><option value="yes">Owned</option><option value="no">Not owned</option></select></label>
    </div>
  );
}

function Browse({ game }: { game: Game }): JSX.Element {
  const [filters, setFilters] = useState(NONE);
  const { view } = game;
  useTitle("Characters");
  const list = sorted(view).filter((c) => matches(c, filters));
  return (
    <section>
      <h1>Characters</h1>
      <p class="lead">Tap someone to see how to build them. <A to="/hsr/progress">Mark the ones you own</A></p>
      <FilterBar view={view} filters={filters} change={setFilters} />
      {view.missing.names.length + view.missing.hidden > 0 && (
        <Notice kind="warn">
          Released, but not in the data source yet: {[...view.missing.names, ...(view.missing.hidden ? [`${view.missing.hidden} beyond your trail`] : [])].join(", ")}.
        </Notice>
      )}
      <p class="muted" role="status">
        {list.length} shown{view.hiddenCharacters > 0 && `, ${view.hiddenCharacters} beyond your trail`}
      </p>
      <ul class="roster">{list.map((c) => <li key={c.id}><Tile c={c} /></li>)}</ul>
      {list.length === 0 && <p class="empty">Nobody you've met fits that. Try fewer filters.</p>}
      <Credit game={game} name="resources" />
    </section>
  );
}

function Tile({ c }: { c: SafeCharacter }): JSX.Element {
  return (
    <A to={`/hsr/characters/${c.id}`} class={`tile e-${c.element.toLowerCase()} ${c.owned ? "owned" : ""}`}>
      <Picture kind="preview" id={c.id} name={c.name} size={240} morph />
      {c.owned && <b class="own">Owned{c.eidolon !== undefined ? ` · E${c.eidolon}` : ""}</b>}
      <span class="tile-text"><Stars n={c.rarity} /><strong>{c.name}</strong><small>{c.element} · {c.path}</small></span>
    </A>
  );
}

/** On the progress page: mark many characters at once, without naming anyone who's still hidden. */
export function OwnedPicker({ game }: { game: Game }): JSX.Element {
  const { view } = game;
  const [filters, setFilters] = useState(NONE);
  const [name, setName] = useState("");
  const [result, setResult] = useState("");
  const count = [...view.characters.values()].filter((c) => c.owned).length;
  return (
    <details class="panel owned-picker">
      <summary><span>Characters you own</span><span class="muted">{count} marked</span></summary>
      <FilterBar view={view} filters={filters} change={setFilters} />
      <div class="pick">
        {sorted(view).filter((c) => matches(c, filters)).sort((a, b) => a.name.localeCompare(b.name)).map((c) => (
          <button type="button" key={c.id} aria-pressed={c.owned} onClick={() => game.set({ [ownKey(c.id)]: c.owned ? null : true })}>
            <Picture kind="character" id={c.id} name={c.name} size={40} class="round" />{c.name}
          </button>
        ))}
      </div>
      <form class="row" onSubmit={(e) => {
        e.preventDefault();
        const id = view.byFullName(name);
        setResult(id ? "Added." : "No character has exactly that name.");
        if (id) { game.set({ [ownKey(id)]: true }); setName(""); }
      }}>
        <label class="grow">{view.hiddenCharacters > 0 ? `${view.hiddenCharacters} characters are hidden. Own one of them? Type the full name` : "Or add by full name"}
          <input value={name} autocomplete="off" onInput={(e) => { setName(e.currentTarget.value); setResult(""); }} /></label>
        <button disabled={!name.trim()}>Add</button>
      </form>
      <p role="status">{result}</p>
    </details>
  );
}
