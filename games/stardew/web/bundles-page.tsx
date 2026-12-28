import { Icon } from "@core/icons";
import { A } from "@core/router";
import type { PageProps } from "@core/types";
import { useTitle } from "@core/ui";
import type { JSX } from "preact";
import { Empty, Meter, Pixels, source } from "./parts";
import { thingTo } from "./todos";
import type { Bundle, Game, View } from "./types";
import { slotKey } from "./view";

export function BundlesPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Bundles");
  const { view } = game, all = view.rooms.flatMap((r) => r.bundles), done = all.filter((b) => b.done).length;
  if (!view.ready) return <Empty name="Bundles" />;
  return (
    <section>
      <h1>Bundles</h1>
      <p class="lead">What the community center still needs, room by room.</p>
      <div class="panel sdv-count"><strong class="num">{done} of {all.length} bundles finished</strong><Meter have={done} goal={all.length} /></div>
      <p class="muted">{view.remixed ? "These are your farm's own mixed bundles, from your save." : view.farm ? "These are the usual bundles, as on your farm." : <>These are the usual bundles. Did you pick mixed ones for your farm? <A to="/stardew/sync">Load your save</A>, and yours show up here.</>}</p>
      {view.rooms.map((r) => (
        <section key={r.id} class="sdv-room">
          <h2>{r.name}</h2>
          <p class="muted">{r.opens}{r.bundles.every((b) => b.done) ? ". Done!" : " when every bundle here is finished."}</p>
          <ul class="sdv-bundles">{r.bundles.map((b) => <li key={b.id} class="panel"><OneBundle game={game} bundle={b} /></li>)}</ul>
        </section>
      ))}
      {source(game)}
    </section>
  );
}

function OneBundle({ game, bundle: b }: { game: Game; bundle: Bundle }): JSX.Element {
  return (
    <>
      <h3>{b.name}{b.done && <Icon name="check" />}</h3>
      <p class="muted">{b.done ? "Finished" : b.need < b.slots.length ? `${b.have} of ${b.need}, any ${b.need} will do` : `${b.have} of ${b.need}`}{b.reward && ` · Gives ${b.reward}`}</p>
      <ul>{b.slots.map((s, n) => (
        <li key={n}>
          <label class="check"><input type="checkbox" checked={s.got} onChange={() => game.set({ [slotKey(b.id, n)]: !s.got === s.saved ? null : !s.got })} />
            {s.thing && <Pixels game={game} image={s.thing.image} name={s.name} />}<span>{s.count > 1 && `${s.count} `}{s.name}{s.quality && <small> {s.quality} or better</small>}</span></label>
          {s.thing && <A to={thingTo(s.thing)} aria-label={`Where to get ${s.name}`}>Where?</A>}
        </li>
      ))}</ul>
    </>
  );
}
