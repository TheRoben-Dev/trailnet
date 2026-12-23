import { A } from "@core/router";
import type { GameContext, SourceStatus } from "@core/types";
import { Provenance, Redacted, Ring } from "@core/ui";
import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";
import { image, type ImageKind } from "./images";
import { TARGET } from "./score";
import { isHidden, type Gear, type Seen, type SetChoice, type View } from "./types";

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

export function Stars({ n }: { n: number }): JSX.Element {
  return <span class={`stars r${n}`} aria-label={`${n} stars`}>{"★".repeat(n)}</span>;
}

export function statName(gear: Gear, property: string): string {
  const p = gear.properties[property];
  if (!p) return property;
  const both = ["HP", "ATK", "DEF", "SPD"].includes(p.name);
  return both && p.percent ? `${p.name}%` : p.name;
}

export function statValue(gear: Gear, property: string, value: number): string {
  if (gear.properties[property]?.percent) return `${(Math.floor(value * 1000 + 1e-6) / 10).toFixed(1)}%`;
  return property === "SpeedDelta" ? value.toFixed(1) : String(Math.floor(value + 1e-6));
}

export function SetLink({ id, game, size = 36 }: { id: Seen<string>; game: Game; size?: number }): JSX.Element {
  if (isHidden(id)) return <Redacted node={id} game={game} inline />;
  const set = game.view.sets.get(id);
  return <A to={`/hsr/gear/set-${id}`} class="gear-link"><Picture kind="set" id={id} size={size} /><span>{set?.name ?? "Unknown set"}</span></A>;
}

export function ConeLink({ id, game, size = 44, note }: { id: Seen<string>; game: Game; size?: number; note?: string }): JSX.Element {
  if (isHidden(id)) return <Redacted node={id} game={game} inline />;
  const cone = game.view.cones.get(id);
  return (
    <A to={`/hsr/gear/cone-${id}`} class="gear-link"><Picture kind="cone" id={id} size={size} />
      <span>{cone?.name ?? "Unknown light cone"}{cone && <small>{cone.rarity}★{note ? ` · ${note}` : ""}</small>}</span></A>
  );
}

export function Choice({ choice, game, pieces }: { choice: SetChoice; game: Game; pieces: number }): JSX.Element {
  const { gear, sets } = game.view;
  const single = choice.sets.length === 1 && !choice.pairStats;
  return (
    <div class="choice">
      {choice.sets.map((s, i) => <span key={i} class="choice-part"><b class="num">{single ? pieces : 2}×</b><SetLink id={s} game={game} /></span>)}
      {choice.pairStats && (
        <details class="any-pair">
          <summary>{choice.sets.length > 0 ? "2× any set" : "Any two 2-piece sets"} with {choice.pairStats.map((p) => statName(gear, p)).join(" or ")}</summary>
          <ul>{(choice.pairs ?? []).map((id) => <li key={id}>{sets.get(id)?.name}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

export function Credit({ game, name }: { game: Game; name: string }): JSX.Element {
  const source: SourceStatus | undefined = game.index.sources.find((s) => s.name === name);
  return <Provenance source={source} version={game.view.gameVersion} />;
}

export function Empty({ children }: { children: ComponentChildren }): JSX.Element { return <p class="empty">{children}</p>; }
