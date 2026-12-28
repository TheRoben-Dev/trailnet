import type { ComponentChildren, JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { GameContext, Hidden, SourceStatus } from "./types";

export function useTitle(title: string): void {
  useEffect(() => { document.title = title === "TrailNet" ? title : `${title} · TrailNet`; }, [title]);
}

export function ago(stamp: string | null | undefined): string {
  if (!stamp) return "never";
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(stamp)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h ago`;
  return `${Math.round(minutes / 1440)} days ago`;
}

export function when(stamp: string): string {
  return new Date(stamp).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function Dialog({ title, open, onClose, children }: {
  title: string; open: boolean; onClose(): void; children: ComponentChildren;
}): JSX.Element | null {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={ref} class="dialog" aria-label={title} onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }}>
      <div class="dialog-body">
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

/** The marker where a spoiler was. Its label is the same for everything it can hide. */
export function Redacted({ node, game, inline = false }: { node: Hidden; game: Pick<GameContext, "reveal">; inline?: boolean }): JSX.Element {
  const [asking, ask] = useState(false);
  const dialog = (
    <Dialog title="Reveal this spoiler?" open={asking} onClose={() => ask(false)}>
      <p>You'll see this part until you leave the page. Your progress stays as it is.</p>
      <div class="row end">
        <button type="button" onClick={() => ask(false)}>Keep hidden</button>
        <button type="button" class="primary" onClick={() => { ask(false); game.reveal(node.key); }}>Reveal once</button>
      </div>
    </Dialog>
  );
  if (inline) {
    return (
      <>
        {node.hint && <span class="hint-text">{node.hint} </span>}
        <button type="button" class="redacted-inline" aria-label="Beyond your trail: hidden spoiler. Reveal once" onClick={() => ask(true)}><span aria-hidden="true">beyond your trail</span></button>
        {dialog}
      </>
    );
  }
  return (
    <div class="redacted" role="note">
      <div class="redacted-label">Beyond your trail</div>
      <p>{node.hint ?? "This part covers story you haven't reached."}</p>
      {node.important && <p class="warn-text">Something you may need here is hidden.</p>}
      <button type="button" class="quiet" onClick={() => ask(true)}>Reveal once</button>
      {dialog}
    </div>
  );
}

export function Notice({ kind = "info", children }: { kind?: "info" | "warn" | "bad"; children: ComponentChildren }): JSX.Element {
  return <div class={`notice ${kind}`} role={kind === "bad" ? "alert" : "status"}>{children}</div>;
}

export function Provenance({ source, version }: { source: SourceStatus | undefined; version?: string | null }): JSX.Element {
  if (!source) return <p class="provenance">Source: no data</p>;
  return (
    <p class="provenance">
      Source: <a href={source.url} rel="noreferrer" target="_blank">{source.label}</a>
      {version ? ` · game version ${version}` : " · game version unknown"} · synced {ago(source.syncedAt)}
      {source.stale && <strong class="warn-text"> · may be out of date</strong>}
    </p>
  );
}

/** A score from 0 to 100 as a ring around whatever is inside it. */
export function Ring({ score, tone, size, children }: { score: number; tone?: "good" | "low" | undefined; size: string; children: ComponentChildren }): JSX.Element {
  return <span class={`ring ${tone ?? ""}`} style={{ "--p": String(Math.round(score)), "--size": size }}>{children}</span>;
}

export function Blazes({ value, of = 5, label }: { value: number; of?: number; label: string }): JSX.Element {
  return (
    <span class="blazes" role="img" aria-label={label}>
      {Array.from({ length: of }, (_, i) => <i key={i} class={i < value ? "on" : ""} />)}
    </span>
  );
}

/**
 * A number that's saved once it's finished. The page may redraw at any time, such as when the field before it has been saved, so what's
 * being typed is kept here until then.
 */
export function NumberField({ value, onChange, ...rest }: {
  value: string; onChange(e: { currentTarget: HTMLInputElement }): void;
  min?: number; max?: number | undefined; step?: string; inputMode?: "numeric" | "decimal"; placeholder?: string; "aria-label"?: string;
}): JSX.Element {
  const [typed, type] = useState<string | null>(null);
  return <input type="number" inputMode="numeric" {...rest} value={typed ?? value}
    onInput={(e) => type(e.currentTarget.value)} onChange={(e) => { onChange(e); type(null); }} />;
}
