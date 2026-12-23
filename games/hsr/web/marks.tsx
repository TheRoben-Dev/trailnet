import { A } from "@core/router";
import { when } from "@core/ui";
import type { ComponentChildren, JSX } from "preact";
import type { Game } from "./parts";
import { isHidden, type Banner } from "./types";

/** Marks one warp. The server reads the same fact when it looks for something to remind of. */
export function Mark({ game, banner, label, children }: { game: Game; banner: Banner; label: string; children?: ComponentChildren }): JSX.Element {
  const key = `remind/banner/${banner.id}`;
  return (
    <label class="check switch"><input type="checkbox" checked={game.facts[key] === true} onChange={(e) => game.set({ [key]: e.currentTarget.checked || null })} />
      <span><strong>{label}</strong>{children && <small>{children}</small>}</span></label>
  );
}

export function Marks({ game }: { game: Game }): JSX.Element {
  const now = Date.now(), list = game.view.banners.filter((b) => !b.to || Date.parse(b.to) > now);
  return (
    <>
      <h3>Warps you're waiting for</h3>
      {list.length === 0 && <p class="empty">No warp is announced right now. New ones appear here after a sync.</p>}
      {list.map((b, i) => (
        <Mark key={b.id} game={game} banner={b} label={isHidden(b.name) ? `A warp beyond your trail (${i + 1})` : b.name}>
          {Date.parse(b.from) > now ? `Starts ${when(b.from)}` : b.to ? `Ends ${when(b.to)}` : "Running, without an end date"}
        </Mark>
      ))}
      {list.length > 0 && <p class="muted">You can mark these in the <A to="/hsr/warps">pull calculator</A> too.</p>}
    </>
  );
}
