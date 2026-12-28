import { Icon } from "@core/icons";
import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { Notice, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { boosterOf, GALAXIES, galaxyName, LAST_GALAXY, readAddress, toCentre } from "./address";
import { count, source } from "./parts";
import type { Game, Spot, View } from "./types";
import { glyphKey, newSpot, NOTE, noteKey, SAVE, spotKey } from "./view";

const BASE_KINDS = ["Home", "Farm", "Mine", "Trade", "Settlement", "Other"], KINDS = ["Ship", "Multi-Tool", "Planet", "System", "Freighter", "Other"];

function Glyph({ game, hex }: { game: Game; hex: string }): JSX.Element {
  const g = game.view.glyphs.find((x) => x.hex === hex);
  return g ? <svg class="nms-glyph" viewBox={g.box} aria-hidden="true"><g transform={g.transform}>{g.paths.map((d, n) => <path key={n} d={d} />)}</g></svg> : <span class="nms-glyph" aria-hidden="true">{hex}</span>;
}

/** Twelve glyphs in a row, or in two on a phone. Ones the player hasn't found are marked. */
function Address({ game, code }: { game: Game; code: string }): JSX.Element {
  const known = new Map(game.view.glyphs.map((g) => [g.hex, g.known])), any = [...known.values()].some(Boolean);
  return (
    <span class="nms-address" role="img" aria-label={`Portal address ${[...code].map((c) => parseInt(c, 16) + 1).join(", ")}`}>
      {[...code].map((c, n) => <span key={n} class={any && known.get(c) === false ? "unknown" : ""}><Glyph game={game} hex={c} /></span>)}
    </span>
  );
}

export function PortalsPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Portals");
  const { view } = game, [typed, type] = useState(""), [copied, setCopied] = useState(false);
  const code = readAddress(typed), dialled = /^[0-9A-F]*$/i.test(typed) ? typed.toUpperCase() : null, known = view.glyphs.filter((g) => g.known).length;
  const missing = code ? new Set([...code].filter((c) => view.glyphs.some((g) => g.hex === c && !g.known))).size : 0;
  const change = (text: string): void => { type(text); setCopied(false); };
  const others = view.spots.filter((s) => !s.base);
  return (
    <section>
      <h1>Portals</h1>
      <p class="lead">Turn coordinates into glyphs, or tap the glyphs from a screenshot to get an address.</p>
      <div class="panel">
        <label>Coordinates or address<input class="nms-code" autocomplete="off" autocapitalize="characters" spellcheck={false} maxLength={40} placeholder="0804:0083:0804:0001 or 100104005005" value={typed} onInput={(e) => change(e.currentTarget.value)} /></label>
        <div class="nms-dial" role="group" aria-label="Glyphs">{view.glyphs.map((g, n) => (
          <button type="button" key={g.hex} aria-label={`Glyph ${n + 1}`} disabled={dialled === null || dialled.length >= 12} onClick={() => change(`${dialled ?? ""}${g.hex}`)}><Glyph game={game} hex={g.hex} /></button>
        ))}</div>
        <div class="row">
          <p class="grow muted" role="status">{code ? "That's a full address." : dialled?.length ? `${dialled.length} of 12 glyphs` : typed ? "That isn't an address yet." : "Twelve glyphs make an address."}</p>
          <button type="button" class="quiet" disabled={!dialled} onClick={() => change((dialled ?? "").slice(0, -1))}>Undo</button>
          <button type="button" class="quiet" disabled={!typed} onClick={() => change("")}>Clear</button>
        </div>
      </div>
      {code && (
        <div class="panel nms-result" aria-live="polite">
          <Address game={game} code={code} />
          <dl class="facts">
            <div><dt>Address</dt><dd class="num">{code}</dd></div>
            <div><dt>Signal Booster</dt><dd class="num">{boosterOf(code)}</dd></div>
            <div><dt>To the centre</dt><dd class="num">{count(toCentre(code))} light-years</dd></div>
          </dl>
          {missing > 0 && known > 0 && <p class="muted">You haven't found {missing} of these glyphs yet.</p>}
          {code.startsWith("0") && <p class="muted">Coordinates don't name a planet, so this leads to the first one in the system.</p>}
          <button type="button" onClick={() => { void navigator.clipboard?.writeText(code).then(() => setCopied(true), () => setCopied(false)); }}>{copied ? "Copied" : "Copy the address"}</button>
          <SpotForm key={code} game={game} code={code} base={false} />
        </div>
      )}
      <h2>Your glyphs</h2>
      <p class="muted">{known === 16 ? "You have all sixteen, so you can dial any address." : `You have ${known} of 16. Every Traveller you meet leads you to a grave, and every grave gives you one.`}</p>
      <div class="nms-dial nms-owned" role="group" aria-label="Glyphs you've found">{view.glyphs.map((g, n) => (
        <button type="button" key={g.hex} aria-pressed={g.known} aria-label={`Glyph ${n + 1}`} onClick={() => game.set({ [glyphKey(g.hex)]: g.known ? null : true })}><Glyph game={game} hex={g.hex} /></button>
      ))}</div>
      {view.glyphs.length === 0 && <Notice kind="warn">The glyphs arrive with the server's first sync. Until then, addresses are letters and numbers.</Notice>}
      <h2>Saved places</h2>
      {others.length === 0 ? <p class="empty">Nothing saved yet. Enter an address above and give it a name.</p> : <ul class="nms-spots">{others.map((s) => <Entry key={s.id} game={game} spot={s} />)}</ul>}
      {source(game, "recipes")}
    </section>
  );
}

export function BasesPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Bases");
  const bases = game.view.spots.filter((s) => s.base), [adding, add] = useState(false);
  return (
    <section>
      <h1>Bases</h1>
      <p class="lead">Your logbook: where each base is, what it's for, and what you meant to do there.</p>
      {game.facts[SAVE] === undefined && <p>Playing on a PC or Mac? <A to="/nms/sync">Bring in a save</A> and your bases are here, addresses included.</p>}
      {bases.length === 0 && <p class="empty">No bases yet.</p>}
      <ul class="nms-spots">{bases.map((s) => <Entry key={s.id} game={game} spot={s} />)}</ul>
      {adding ? <div class="panel"><h2>A new base</h2><SpotForm game={game} base done={() => add(false)} /></div> : <button type="button" class={bases.length === 0 ? "primary" : ""} onClick={() => add(true)}>Write down a base</button>}
    </section>
  );
}

function Entry({ game, spot }: { game: Game; spot: Spot }): JSX.Element {
  const [editing, edit] = useState(false), [sure, ask] = useState(false);
  const name = spot.name || (spot.freighter ? "Your freighter" : "A base without a name");
  return (
    <li class="panel">
      <div class="nms-spot"><span class="badge"><Icon name={spot.base ? "bases" : "portals"} /></span><div><h3>{name}</h3>
        <p class="muted">{[spot.kind, spot.place && !spot.freighter && galaxyName(spot.place.galaxy), spot.parts > 0 && `${count(spot.parts)} parts`].filter(Boolean).join(" · ")}</p></div></div>
      {spot.place && !spot.freighter && <><Address game={game} code={spot.place.code} /><p class="num nms-codes">{spot.place.code} <span class="muted">{boosterOf(spot.place.code)}</span></p></>}
      {spot.note && !editing && <p class="nms-note">{spot.note}</p>}
      {editing ? <SpotForm game={game} base={spot.base} spot={spot} done={() => edit(false)} /> : (
        <div class="row">
          <button type="button" class="quiet" aria-label={`Edit ${name}`} onClick={() => edit(true)}>{spot.synced && !spot.note ? "Add a note" : "Edit"}</button>
          {!spot.synced && (sure ? <button type="button" class="danger" onClick={() => game.set({ [spotKey(spot.id)]: null })}>Yes, delete it</button> : <button type="button" class="quiet" aria-label={`Delete ${name}`} onClick={() => ask(true)}>Delete</button>)}
        </div>
      )}
    </li>
  );
}

/** A new place, or a change to one. What a save says about a base isn't the player's to change here, only the note. */
function SpotForm({ game, base, code, spot, done }: { game: Game; base: boolean; code?: string; spot?: Spot; done?: () => void }): JSX.Element {
  const [name, setName] = useState(spot?.name ?? ""), [address, setAddress] = useState(spot?.place?.code ?? code ?? ""), [galaxy, setGalaxy] = useState(spot?.place?.galaxy ?? 1);
  const [kind, setKind] = useState(spot?.kind ?? ""), [note, setNote] = useState(spot?.note ?? ""), [error, setError] = useState<string | null>(null), [saved, setSaved] = useState(false);
  const synced = spot?.synced === true;
  const save = (): void => {
    if (synced) { game.set({ [noteKey(spot.id)]: kind || note.trim() ? JSON.stringify({ kind, note: note.trim() }) : null }); done?.(); return; }
    const found = address.trim() ? readAddress(address) : null;
    if (!name.trim()) { setError("Give it a name first."); return; }
    if (address.trim() && !found) { setError("That isn't an address. It needs twelve glyphs, or a Signal Booster's coordinates."); return; }
    game.set({ [spotKey(spot?.id ?? newSpot(name))]: JSON.stringify({ base, name: name.trim(), ...(found ? { code: found, galaxy } : {}), kind, note: note.trim() }) });
    setSaved(true);
    done?.();
  };
  if (saved && !done) return <p class="good-text" role="status">Saved. It's in your list below.</p>;
  return (
    <form class="nms-form" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div class="fields">
        {!synced && <label>Name<input maxLength={80} value={name} onInput={(e) => { setName(e.currentTarget.value); setError(null); }} /></label>}
        {!synced && !code && <label>Address<input class="nms-code" autocomplete="off" spellcheck={false} maxLength={40} placeholder="Glyphs or coordinates" value={address} onInput={(e) => { setAddress(e.currentTarget.value); setError(null); }} /></label>}
        {!synced && <label>Galaxy<select value={galaxy} onChange={(e) => setGalaxy(Number(e.currentTarget.value))}>{Array.from({ length: LAST_GALAXY }, (_, n) => <option key={n} value={n + 1}>{n < GALAXIES.length ? `${n + 1}. ${galaxyName(n + 1)}` : n + 1}</option>)}</select></label>}
        <label>What's there<select value={kind} onChange={(e) => setKind(e.currentTarget.value)}><option value="">Not set</option>{(base ? BASE_KINDS : KINDS).map((k) => <option key={k}>{k}</option>)}</select></label>
      </div>
      <label>Note<textarea rows={3} maxLength={NOTE} value={note} onInput={(e) => setNote(e.currentTarget.value)} /></label>
      {error && <Notice kind="bad">{error}</Notice>}
      <div class="row"><button class="primary">{synced ? "Save the note" : base ? "Save this base" : "Save this place"}</button>{done && <button type="button" class="quiet" onClick={done}>Cancel</button>}</div>
    </form>
  );
}
