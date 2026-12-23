import type { PageProps } from "@core/types";
import { Notice, useTitle, when } from "@core/ui";
import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { source } from "./pages";
import type { Game, ShopItem, View } from "./types";
import { grouped, wishKey } from "./view";

const vbucks = (n: number): string => `${n.toLocaleString("en")} V-Bucks`;
export function left(until: string, now = Date.now()): string {
  const hours = Math.max(1, Math.round((Date.parse(until) - now) / 3_600_000));
  return hours < 48 ? `Leaves in ${hours} h` : `Leaves in ${Math.round(hours / 24)} days`;
}

export function Shop({ game }: PageProps<View>): JSX.Element {
  useTitle("Item shop");
  const { items, wishes, date } = game.view.shop;
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const kinds = [...new Set(items.map((i) => i.kind))].sort((a, b) => items.filter((i) => i.kind === b).length - items.filter((i) => i.kind === a).length);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = items.filter((i) => (!kind || i.kind === kind) && words.every((w) => `${i.name} ${i.kind} ${i.section} ${i.holds.join(" ")}`.toLowerCase().includes(w)));
  const sections = grouped(shown, (i) => i.section);
  // The shop changes at midnight UTC. A copy from an earlier day is still worth showing, as long as it says so.
  const old = date !== null && date.slice(0, 10) < new Date().toISOString().slice(0, 10);
  if (date === null) return <><h1>Item shop</h1><Notice kind="warn">No data yet. The shop arrives with the server's first sync.</Notice></>;
  return (
    <section>
      <h1>Item shop</h1>
      <p class="lead">What's in the shop today. It changes every day at {new Date("2026-01-01T00:00:00Z").toLocaleTimeString(undefined, { timeStyle: "short" })} your time.</p>
      {old && <Notice kind="warn">This is the shop from {when(date)}. Your server hasn't fetched today's yet, and offers that ended since are left out.</Notice>}
      {wishes.length > 0 && <Wishlist game={game} />}
      <div class="row"><label class="grow">Search<input type="search" value={query} onInput={(e) => setQuery(e.currentTarget.value)} /></label></div>
      <div class="chips" role="group" aria-label="Kind">
        {["", ...kinds].map((k) => <button type="button" key={k} aria-pressed={k === kind} onClick={() => setKind(k)}>{k || "Everything"}</button>)}
      </div>
      {shown.length === 0 && <p class="empty">{items.length === 0 ? "Every offer TrailNet knew has ended. The next sync brings the new ones." : "Nothing in the shop fits that."}</p>}
      {sections.map(([name, list]) => (
        <section key={name}><h2>{name}</h2><ul class="fn-shop">{list.map((i) => <Card key={i.id} game={game} item={i} />)}</ul></section>
      ))}
      <p class="muted">Prices are what the game asks. TrailNet can't buy anything.</p>
      {source(game, "shop")}
    </section>
  );
}

const wish = (game: Game, item: string, name: string, on: boolean): void => game.set({ [wishKey(item)]: on ? name.slice(0, 200) : null });

function Card({ game, item: i }: { game: Game; item: ShopItem }): JSX.Element {
  return (
    <li>
      <div class="fn-art">{i.image ? <img src={game.asset(i.image)} alt="" loading="lazy" width="512" height="512" /> : <span aria-hidden="true">{i.name[0]}</span>}</div>
      <div class="fn-item">
        <strong>{i.name}</strong>
        <small>{i.kind}{i.holds.length > 0 && ` with ${i.holds.length} items`}</small>
        <span class="num">{vbucks(i.price)}{i.was !== null && <> <s aria-label={`before ${vbucks(i.was)}`}>{i.was.toLocaleString("en")}</s></>}</span>
        {i.until && <small>{left(i.until)}</small>}
        <button type="button" class="quiet" aria-pressed={i.wished} aria-label={`Wishlist: ${i.name}`} onClick={() => wish(game, i.item, i.name, !i.wished)}>{i.wished ? "On your wishlist" : "Add to wishlist"}</button>
      </div>
    </li>
  );
}

function Wishlist({ game }: { game: Game }): JSX.Element {
  return (
    <div class="panel"><h2>Your wishlist</h2>
      <ul class="fn-wishes">{game.view.shop.wishes.map((w) => (
        <li key={w.item}><span><strong>{w.name}</strong><small>{w.offer ? `In the shop now for ${vbucks(w.offer.price)}${w.offer.until ? `. ${left(w.offer.until)}` : ""}` : "Not in the shop today"}</small></span>
          <button type="button" class="quiet" aria-label={`Remove ${w.name}`} onClick={() => wish(game, w.item, w.name, false)}>Remove</button></li>
      ))}</ul>
      <p class="muted">With reminders on, you hear about it before one of these leaves the shop again.</p>
    </div>
  );
}
