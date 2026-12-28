import type { Hidden, PageProps } from "@core/types";
import { Redacted, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { A } from "@core/router";
import { Credit, Picture, Stars } from "./parts";
import { isHidden, type SafeCharacter, type View } from "./types";

/** One light cone or relic set: what it does, where it drops and who it's recommended for. */
export function GearPage({ game, params }: PageProps<View>): JSX.Element {
  const [kind = "", id = ""] = (params[0] ?? "").split("-");
  const set = kind === "set" ? game.view.sets.get(id) : undefined;
  const cone = kind === "cone" ? game.view.cones.get(id) : undefined;
  const found = set ?? cone;
  useTitle(found?.name ?? "Gear");
  if (!found) {
    const hidden: Hidden = { t: "hidden", key: `${kind === "set" ? "set" : "cone"}:${id}`, hint: "This is gear you haven't reached, or it doesn't exist." };
    return <section class="narrow"><h1>Gear</h1><Redacted node={hidden} game={game} /></section>;
  }
  const uses = (c: SafeCharacter): boolean => [c.build, c.enhanced].some((b) => b && (cone
    ? b.cones.includes(id)
    : b.variants.some((v) => [...v.sets, ...v.planars].some((x) => !x.alternative && x.sets.includes(id)))));
  const users = [...game.view.characters.values()].filter(uses);
  return (
    <section class="narrow">
      <header class="gear-head"><Picture kind={cone ? "cone" : "set"} id={id} name={found.name} size={112} />
        <div><h1>{found.name}</h1><p class="muted">{cone ? <><Stars n={cone.rarity} /> Light cone · {cone.path}</> : set!.kind === "relic" ? "Relic set" : "Planar ornament"}</p></div></header>
      {set && (
        <>
          <dl class="effects panel">{set.effects.map((e, i) => <div key={i}><dt>{(i + 1) * 2} pieces</dt><dd>{e}</dd></div>)}</dl>
          <h2>Where it drops</h2>
          {set.places.length > 0 ? <ul>{set.places.map((p, i) => <li key={i}>{isHidden(p) ? <Redacted node={p} game={game} inline /> : p}</li>)}</ul> : <p class="empty">No data.</p>}
        </>
      )}
      <h2>Recommended for</h2>
      {users.length > 0 ? <Users list={users} /> : <p class="empty">No character you've met has this as a first recommendation.</p>}
      <Credit game={game} name="resources" />
      <Credit game={game} name="builds" />
    </section>
  );
}

function Users({ list }: { list: SafeCharacter[] }): JSX.Element {
  return <div class="team">{list.map((c) => <A key={c.id} to={`/hsr/characters/${c.id}`} class="member"><Picture kind="character" id={c.id} name={c.name} size={52} class="round" /><span>{c.name}</span></A>)}</div>;
}

