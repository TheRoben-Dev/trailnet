import { A } from "@core/router";
import type { GameContext, SourceStatus } from "@core/types";
import { Provenance, Redacted, Ring } from "@core/ui";
import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";
import { image, type ImageKind } from "./images";
import { TARGET } from "./score";
import { isHidden, type Build, type Gear, type Seen, type View } from "./types";
import { rank } from "./view";

export type Game = GameContext<View>;

export function Picture({ kind, id, name = "", size, class: extra = "", morph = false }: { kind: ImageKind; id: string; name?: string; size: number; class?: string; morph?: boolean }): JSX.Element {
  const [broken, setBroken] = useState(false);
  const src = image(kind, id);
  if (!src || broken) return <span class={`picture none ${extra}`} style={{ width: size, height: size }} aria-hidden="true">{name.slice(0, 1)}</span>;
  return <img class={`picture ${extra}`} src={src} alt="" width={size} height={size} loading="lazy" data-morph={morph || undefined} onError={() => setBroken(true)} />;
}

/** A portrait with the build check score around it. */
export function Face({ c, score, size = 72 }: { c: { id: string; name: string }; score: number | null; size?: number }): JSX.Element {
  return <Ring score={score ?? 0} tone={score === null ? undefined : tone(score)} size={`${size}px`}><Picture kind="character" id={c.id} name={c.name} size={size - 14} class="round" /></Ring>;
}
export const tone = (score: number): "good" | "low" | undefined => (score >= TARGET ? "good" : score < 45 ? "low" : undefined);

export function Rank({ n }: { n: number }): JSX.Element { return <span class={`stars r${n} zzz-rank`}>{rank(n)}-Rank</span>; }

export function statName(gear: Gear, property: string): string {
  const p = gear.properties[property];
  if (!p) return "a stat TrailNet doesn't know";
  return p.percent && ["HP", "ATK", "DEF", "Impact", "Anomaly Mastery", "Energy Regen"].includes(p.name) ? `${p.name}%` : p.name;
}
export function statValue(gear: Gear, property: string, value: number): string {
  return gear.properties[property]?.percent ? `${(Math.floor(value * 1000 + 1e-6) / 10).toFixed(1)}%` : String(Math.floor(value + 1e-6));
}
export const statList = (gear: Gear, list: string[], word = "or"): string => new Intl.ListFormat("en", { type: word === "or" ? "disjunction" : "conjunction" }).format(list.map((p) => statName(gear, p)));

export function SetLink({ id, game, size = 40 }: { id: Seen<string>; game: Game; size?: number }): JSX.Element {
  if (isHidden(id)) return <Redacted node={id} game={game} inline />;
  return <A to={`/zzz/gear/set-${id}`} class="gear-link"><Picture kind="set" id={id} size={size} /><span>{game.view.sets.get(id)?.name ?? "Unknown set"}</span></A>;
}
export function ConeLink({ id, game, size = 48, note }: { id: Seen<string>; game: Game; size?: number; note?: string }): JSX.Element {
  if (isHidden(id)) return <Redacted node={id} game={game} inline />;
  const cone = game.view.cones.get(id);
  return (
    <A to={`/zzz/gear/cone-${id}`} class="gear-link"><Picture kind="cone" id={id} size={size} />
      <span>{cone?.name ?? "Unknown W-Engine"}{cone && <small>{rank(cone.rarity)}-Rank{note ? ` · ${note}` : ""}</small>}</span></A>
  );
}
export function Pair({ pair, game }: { pair: Build["sets"][number]; game: Game }): JSX.Element {
  return <div class="choice"><span class="choice-part"><b class="num">4×</b><SetLink id={pair.four} game={game} /></span><span class="choice-part"><b class="num">2×</b><SetLink id={pair.two} game={game} /></span></div>;
}

export function Credit({ game, name }: { game: Game; name: string }): JSX.Element {
  const source: SourceStatus | undefined = game.index.sources.find((s) => s.name === name);
  // Only the notices say which version they are for. The other sources can be behind it and don't tell.
  return <Provenance source={source} version={name === "news" ? game.view.gameVersion : null} />;
}
export function Empty({ children }: { children: ComponentChildren }): JSX.Element { return <p class="empty">{children}</p>; }
