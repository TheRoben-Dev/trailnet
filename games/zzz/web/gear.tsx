import { A } from "@core/router";
import type { Hidden, PageProps } from "@core/types";
import { Redacted, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { Credit, Picture, Rank } from "./parts";
import type { SafeCharacter, View } from "./types";

/** One W-Engine or drive disc set: what it does, where it drops and who it's recommended for. */
export function GearPage({ game, params }: PageProps<View>): JSX.Element {
  const { view } = game;
  const [kind = "", id = ""] = (params[0] ?? "").split("-");
  const set = kind === "set" ? view.sets.get(id) : undefined;
  const cone = kind === "cone" ? view.cones.get(id) : undefined;
  const found = set ?? cone;
  useTitle(found?.name ?? "Gear");
  if (!found) {
    const hidden: Hidden = { t: "hidden", key: `${kind === "set" ? "set" : "cone"}:${id}`, hint: "This is gear you haven't reached, or it doesn't exist." };
    return <section class="narrow"><h1>Gear</h1><Redacted node={hidden} game={game} /></section>;
  }
  const users = [...view.characters.values()].filter((c) => (cone ? c.signature === id : c.build?.sets.some((p) => p.four === id || p.two === id)));
  const stages = view.stages.filter((s) => s.sets.includes(id));
  return (
    <section class="narrow">
      <header class="gear-head"><Picture kind={cone ? "cone" : "set"} id={id} name={found.name} size={112} />
        <div><h1>{found.name}</h1><p class="muted">{cone ? <><Rank n={cone.rarity} /> W-Engine · {cone.path}</> : "Drive disc set"}</p></div></header>
      {set && (
        <>
          <dl class="effects panel">{set.effects.map((e, i) => <div key={i}><dt>{(i + 1) * 2} pieces</dt><dd>{e}</dd></div>)}</dl>
          <h2>Where it drops</h2>
          {stages.length > 0 ? <ul>{stages.map((s) => <li key={s.id}>Routine Cleanup: {s.name}</li>)}</ul> : <p class="empty">No data.</p>}
        </>
      )}
      <h2>{cone ? "Made for" : "Recommended for"}</h2>
      {users.length > 0 ? <Users list={users} /> : <p class="empty">{cone ? "No agent you've met has this as their own W-Engine." : "The game recommends this for no agent you've met."}</p>}
      <Credit game={game} name="resources" />
      {set && <Credit game={game} name="builds" />}
    </section>
  );
}

function Users({ list }: { list: SafeCharacter[] }): JSX.Element {
  return <div class="team">{list.map((c) => <A key={c.id} to={`/zzz/agents/${c.id}`} class="member"><Picture kind="character" id={c.id} name={c.name} size={52} class="round" /><span>{c.name}</span></A>)}</div>;
}
