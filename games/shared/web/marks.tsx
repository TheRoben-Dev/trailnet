import { A } from "@core/router";
import { when } from "@core/ui";
import type { ComponentChildren, JSX } from "preact";
import type { Banner, PullGame, Words } from "./types";
import { bannerName, upper } from "./warps";

/** Something about it is still to come. A collaboration that runs without an end date has nothing left to say. */
export const remindable = (b: Banner, now = Date.now()): boolean => Date.parse(b.from) > now || (b.to !== null && Date.parse(b.to) > now);

/** Marks one warp. The server reads the same facts, and also counts a warp in the pull planner as marked. */
export function Mark({ game, banner, label, children }: { game: PullGame; banner: Banner; label: string; children?: ComponentChildren }): JSX.Element {
  const key = `remind/banner/${banner.id}`, planned = game.facts[`plan/goal/${banner.id}`] !== undefined;
  const on = game.facts[key] === undefined ? planned : game.facts[key] === true;
  return (
    <label class="check switch"><input type="checkbox" checked={on} onChange={(e) => game.set({ [key]: e.currentTarget.checked === planned ? null : e.currentTarget.checked })} />
      <span><strong>{label}</strong>{children && <small>{children}</small>}</span></label>
  );
}

export function Marks({ game, words }: { game: PullGame; words: Words }): JSX.Element {
  const now = Date.now(), list = game.view.banners.filter((b) => remindable(b, now));
  return (
    <>
      {list.length === 0 && <><h3>{words.warps}</h3><p class="empty">No {words.warp} with dates is listed right now. New ones appear here after a sync.</p></>}
      {(["character", "cone"] as const).map((kind) => ({ kind, title: upper(`${words.one[kind]} ${words.warps.toLowerCase()}`) })).map(({ title, kind }) => list.some((b) => b.kind === kind) && (
        <div key={kind} role="group" aria-label={title}>
          <h3>{title}</h3>
          {list.filter((b) => b.kind === kind).map((b) => (
            <Mark key={b.id} game={game} banner={b} label={bannerName(b, list, words)}>{Date.parse(b.from) > now ? `Starts ${when(b.from)}` : `Ends ${when(b.to!)}`}</Mark>
          ))}
        </div>
      ))}
      <p class="muted">{words.warps} in your <A to={`${words.base}/pulls`}>pull planner</A> are on by themselves.</p>
    </>
  );
}
