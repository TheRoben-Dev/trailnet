import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { NumberField, Ring, useTitle } from "@core/ui";
import type { JSX } from "preact";
import { count, Empty, Meter, source } from "./parts";
import type { Part, View } from "./types";
import { dropKey, huntKey, partKey } from "./view";

/** Where a part is counted from the player's own ticks, and where it's a number of its own. */
const FROM: Record<string, string> = { ship: "/stardew/collection", fish: "/stardew/collection", cook: "/stardew/collection", craft: "/stardew/collection", friends: "/stardew/villagers" };
const SELF = new Set(["levels", "walnuts", "obelisks", "clock"]);

export function PerfectionPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Perfection");
  const { view } = game, next = view.parts.filter((p) => p.have < p.goal).sort((a, b) => b.weight * (1 - b.have / b.goal) - a.weight * (1 - a.have / a.goal))[0];
  const whole = (p: Part, value: string): void => game.set({ [partKey(p.id)]: Math.min(p.goal, Math.max(0, Math.round(Number(value)) || 0)) });
  if (!view.ready) return <Empty name="Perfection" />;
  return (
    <section>
      <h1>Perfection</h1>
      <p class="lead">The long run, weighed the way the game weighs it.</p>
      <div class="panel aims-top"><Ring score={view.percent} size="6.5rem"><b class="num">{Math.floor(view.percent)}%</b></Ring>
        <div><h2>{view.percent >= 100 ? "Perfect" : next ? `Most to gain: ${next.name.toLowerCase()}` : "Nearly there"}</h2><p class="muted">{next ? `${next.about}. It counts for ${next.weight}% in all.` : "What's left is beyond your trail for now."}</p></div></div>
      <ul class="sdv-parts">{view.parts.map((p) => (
        <li key={p.id} class="panel"><h2>{p.name}</h2><Meter have={p.have} goal={p.goal} />
          <p><strong class="num">{count(p.have)} of {count(p.goal)}</strong> <span class="muted">· worth {p.weight}%</span></p>
          {SELF.has(p.id) ? <label>{p.about}<NumberField min={0} max={p.goal} value={String(p.have)} onChange={(e) => whole(p, e.currentTarget.value)} /></label> : <p class="muted">{p.about}. {FROM[p.id] && <A to={FROM[p.id]!}>See which</A>}</p>}</li>
      ))}</ul>
      {view.hiddenParts > 0 && <p class="muted">{view.hiddenParts} more beyond your trail.</p>}
      <h2>Monster hunts</h2>
      <p class="muted">From the poster in the Adventurer's Guild. A save fills in the numbers.</p>
      <ul class="sdv-rows sdv-wide">{view.hunts.map((h) => <li key={h.id}><div><label class="check"><input type="checkbox" checked={h.have >= h.goal} onChange={(e) => game.set({ [huntKey(h.id)]: e.currentTarget.checked || null })} /><strong>{h.name}</strong></label><Meter have={h.have} goal={h.goal} /><span class="muted">{count(h.have)} of {count(h.goal)}. {h.where}. Reward: {h.reward}</span></div></li>)}</ul>
      {view.hiddenHunts > 0 && <p class="muted">{view.hiddenHunts} more beyond your trail.</p>}
      <h2>Stardrops</h2>
      <ul class="sdv-rows sdv-wide">{view.drops.map((d) => <li key={d.id}><div><label class="check"><input type="checkbox" checked={d.got} onChange={() => game.set({ [dropKey(d.id)]: !d.got === d.saved ? null : !d.got })} /><strong>{d.name}</strong></label><span class="muted">{d.about}</span></div></li>)}</ul>
      {view.hiddenDrops > 0 && <p class="muted">{view.hiddenDrops} more beyond your trail.</p>}
      {source(game)}
    </section>
  );
}
