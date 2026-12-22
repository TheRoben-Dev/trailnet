import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Progress, pointKey } from "@core/progress";
import { makeSee } from "@core/redact";
import type { Facts, ProgressData, RawGuide, See } from "@core/types";

const root = resolve(import.meta.dirname, "../..");
const venv = resolve(root, ".venv/bin/python");
export const python = existsSync(venv) ? venv : "python3";

export type Published = Record<string, unknown> & { progress: ProgressData; guides: { guides: RawGuide[] } };
export function published(game: string): Published {
  return JSON.parse(execFileSync(python, [resolve(root, "testing/published.py"), game], { encoding: "utf8", maxBuffer: 1e8 })) as Published;
}

/** A profile that has finished everything up to and including these missions. */
export function finished(data: ProgressData, ...ids: string[]): Record<string, true> {
  const facts: Record<string, true> = {};
  for (const id of ids) {
    for (const before of [...new Progress(data, facts).missingBefore(id), id]) facts[pointKey(before)] = true;
  }
  return facts;
}

export function seeFor(data: ProgressData, facts: Facts, show = { story: false, roster: false }): See {
  const p = new Progress(data, facts);
  return makeSee(show, p.done, p.known);
}
