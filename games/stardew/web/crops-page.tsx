import type { PageProps } from "@core/types";
import { A } from "@core/router";
import { useTitle } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { dayName, harvest, type Yield } from "./calc";
import { count, Empty, Pixels, source, title } from "./parts";
import { thingTo } from "./todos";
import { SEASONS, type Game, type Season, type View } from "./types";

const SOIL = "now/soil", TILLER = "now/tiller", AGRI = "now/agri";
const SOILS: [string, number][] = [["Nothing for speed", 0], ["Speed-Gro", 0.1], ["Deluxe Speed-Gro", 0.25]];

export function CropsPage({ game }: PageProps<View>): JSX.Element {
  useTitle("Crops");
  const { view, facts } = game, [ahead, look] = useState<string | null>(null);
  const now = ahead && ahead !== view.now.season ? { season: SEASONS.find((s) => s === ahead)!, day: 1 } : view.now;
  const soil = Number(facts[SOIL]) || 0, speed = (SOILS[soil]?.[1] ?? 0) + (facts[AGRI] === true ? 0.1 : 0), more = facts[TILLER] === true ? 1.1 : 1;
  const inSeason = view.crops.filter((c) => c.seasons.includes(now.season)), found = inSeason.map((c) => harvest(c, now, speed, more)).filter((y): y is Yield => y !== null).sort((a, b) => b.gold - a.gold);
  const late = inSeason.filter((c) => !found.some((y) => y.crop.id === c.id));
  // Seeds from a festival are only there on its day, and some are in no shop at all. Those stand apart, so the advice is one the player can follow.
  const inShop = (y: Yield): boolean => y.crop.seed !== null && (!y.crop.shop.includes("Festival") || view.festivals.some((f) => f.name === y.crop.shop && f.season === now.season && f.from === now.day));
  const shops = found.filter(inShop), rare = found.filter((y) => !inShop(y)), best = shops[0];
  if (!view.ready) return <Empty name="Crops" />;
  return (
    <section>
      <h1>Crops</h1>
      <p class="lead">What still ripens if you plant it on {now.season} {now.day}, and what one plant earns.</p>
      <div class="chips" role="group" aria-label="Season">{SEASONS.map((s) => <button key={s} type="button" aria-pressed={s === now.season} onClick={() => look(s)}>{title(s)}</button>)}</div>
      <div class="sdv-tools">
        <label>In the soil<select value={String(soil)} onChange={(e) => game.set({ [SOIL]: Number(e.currentTarget.value) })}>{SOILS.map(([name], n) => <option key={name} value={String(n)}>{name}</option>)}</select></label>
        <label class="check switch"><input type="checkbox" checked={facts[TILLER] === true} onChange={(e) => game.set({ [TILLER]: e.currentTarget.checked })} /><span>I'm a Tiller</span></label>
        <label class="check switch"><input type="checkbox" checked={facts[AGRI] === true} onChange={(e) => game.set({ [AGRI]: e.currentTarget.checked })} /><span>I'm an Agriculturist</span></label>
      </div>
      {best && <div class="today"><div class="card"><span class="badge"><Pixels game={game} image={best.crop.image} name={best.crop.name} /></span><span><small>Earns the most</small><strong>{best.crop.name}</strong><span>{count(best.gold)} g from one plant, first ripe on {dayName(now.season, best.ripe)}. Plant it by {dayName(now.season, best.lastDay)}.</span></span></div></div>}
      {shops.length > 0 && <Table game={game} season={now.season} label="Crops that still ripen" yields={shops} />}
      {rare.length > 0 && <><h2>If you have the seeds</h2><Table game={game} season={now.season} label="Crops with seeds that aren't for sale now" yields={rare} /></>}
      {found.length === 0 && <p class="empty">{inSeason.length === 0 ? "Nothing here grows outdoors in this season." : "Nothing ripens anymore before the season ends."}</p>}
      {late.length > 0 && <p class="muted">Too late for {late.map((c) => c.name.toLowerCase()).join(", ")}.</p>}
      {view.unknownCrops > 0 && <p class="muted">{view.unknownCrops} more beyond your trail.</p>}
      <p class="muted">An estimate for one plant outdoors that's watered every day, planted again as long as there's time. Prices are for normal quality, less the seeds at their cheapest shop.</p>
      {source(game)}
    </section>
  );
}

function Table({ game, season, label, yields }: { game: Game; season: Season; label: string; yields: Yield[] }): JSX.Element {
  return (
    <div class="scroll-x" tabIndex={0} role="region" aria-label={label}><table class="sdv-crops">
      <thead><tr><th scope="col">Crop</th><th scope="col">Earns</th><th scope="col">Ripe on</th><th scope="col">Harvests</th><th scope="col">Seed</th></tr></thead>
      <tbody>{yields.map(({ crop: c, gold, ripe, harvests }) => { const thing = game.view.named(c.name); return <tr key={c.id}><th scope="row"><Pixels game={game} image={c.image} name={c.name} />{thing ? <A to={thingTo(thing)}>{c.name}</A> : c.name}</th><td class="num"><strong>{count(gold)} g</strong></td><td>{dayName(season, ripe)}</td><td class="num">{harvests}</td><td>{c.seed === null ? "Found, not sold" : `${count(c.seed)} g, ${c.shop}`}</td></tr>; })}</tbody></table></div>
  );
}
