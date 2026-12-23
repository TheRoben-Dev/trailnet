import type { JSX } from "preact";
import { plain } from "./redact";
import { A } from "./router";
import type { GameContext, SafeBlock, SafeInline } from "./types";
import { Redacted } from "./ui";

export function Text({ nodes, game }: { nodes: SafeInline[]; game: GameContext }): JSX.Element {
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.t) {
          case "text": return n.v;
          case "br": return <br key={i} />;
          case "code": return <code key={i}>{n.v}</code>;
          case "b": return <strong key={i}><Text nodes={n.c} game={game} /></strong>;
          case "i": return <em key={i}><Text nodes={n.c} game={game} /></em>;
          case "a": return <a key={i} href={n.href} rel="noreferrer" target="_blank"><Text nodes={n.c} game={game} /></a>;
          case "link": return <A key={i} to={n.to}><Text nodes={n.c} game={game} /></A>;
          case "hidden": return <Redacted key={n.key} node={n} game={game} inline />;
        }
      })}
    </>
  );
}

export function Blocks({ blocks, game }: { blocks: SafeBlock[]; game: GameContext }): JSX.Element {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.t) {
          case "h": {
            const Tag = `h${b.level}` as "h2" | "h3" | "h4";
            return <Tag key={b.id} id={b.id}><Text nodes={b.c} game={game} /></Tag>;
          }
          case "p": return <p key={i} class={b.align && `to-${b.align}`}><Text nodes={b.c} game={game} /></p>;
          case "ul": return <ul key={i}>{b.items.map((x, j) => <li key={j}><Text nodes={x} game={game} /></li>)}</ul>;
          case "ol": return <ol key={i}>{b.items.map((x, j) => <li key={j}><Text nodes={x} game={game} /></li>)}</ol>;
          case "table":
            return (
              <div class="scroll-x" key={i} tabIndex={0} role="region" aria-label="Table">
                <table>
                  <thead><tr>{b.head.map((c, j) => <th key={j} scope="col"><Text nodes={c} game={game} /></th>)}</tr></thead>
                  <tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}><Text nodes={c} game={game} /></td>)}</tr>)}</tbody>
                </table>
              </div>
            );
          case "img": return <img key={i} class="guide-image" src={game.asset(b.src)} alt={b.alt} loading="lazy" />;
          case "hidden": return <Redacted key={b.key} node={b} game={game} />;
        }
      })}
    </>
  );
}

export function headings(blocks: SafeBlock[]): { id: string; level: number; text: string }[] {
  return blocks.flatMap((b) => (b.t === "h" ? [{ id: b.id, level: b.level, text: plain(b.c) }] : []));
}
