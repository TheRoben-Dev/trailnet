import type { Facts } from "@core/types";
import { past } from "../../shared/web/history";
import { rate, type Check } from "./score";
import { unpack } from "./showcase";
import { SLOTS, type SafeCharacter, type Shown, type Slot, type View } from "./types";

export interface Step {
  shown: Shown; result: Check;
  /** Compared with the version before. Null for the first. */
  gain: number | null; slots: { slot: Slot; from: number; to: number }[]; other: string[];
}

/** Every version scored by today's recommendation, so only the agent's own changes count. */
export function steps(view: View, c: SafeCharacter, facts: Facts): Step[] {
  const out: Step[] = [];
  for (const shown of [...past(facts, c.id, (v) => unpack(v, view.gear)), ...(c.shown ? [c.shown] : [])]) {
    const result = rate(view, c, shown), before = out.at(-1);
    if (!result) continue;
    out.push({ shown, result, gain: before ? result.total - before.result.total : null, ...(before ? compare(before, { shown, result }) : { slots: [], other: [] }) });
  }
  return out;
}

function compare(a: Pick<Step, "shown" | "result">, b: Pick<Step, "shown" | "result">): Pick<Step, "slots" | "other"> {
  const slots = SLOTS.flatMap((slot, i) => {
    const from = Math.round(a.result.slots[i]!.score), to = Math.round(b.result.slots[i]!.score);
    return from === to ? [] : [{ slot, from, to }];
  });
  const other: string[] = [];
  if (a.shown.level !== b.shown.level) other.push(`Level ${a.shown.level} → ${b.shown.level}`);
  if (a.shown.eidolon !== b.shown.eidolon) other.push(`Mindscape ${a.shown.eidolon} → ${b.shown.eidolon}`);
  if (a.shown.cone?.id !== b.shown.cone?.id) other.push(b.shown.cone ? "Another W-Engine" : "No W-Engine");
  else if (a.shown.cone && b.shown.cone && a.shown.cone.level !== b.shown.cone.level) other.push(`W-Engine level ${a.shown.cone.level} → ${b.shown.cone.level}`);
  for (const [name, had, has] of [["4-piece set", a.result.four, b.result.four], ["2-piece set", a.result.two, b.result.two]] as const) {
    if (had !== has) other.push(`${name} ${has ? "complete" : "broken up"}`);
  }
  return { slots, other };
}
