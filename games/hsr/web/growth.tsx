import type { JSX } from "preact";
import { Changed as SharedChanged, Growth as SharedGrowth, type Version } from "../../shared/web/growth";
import { steps, type Step } from "./history";
import { Face, type Game } from "./parts";
import { SLOT_NAMES, type SafeCharacter } from "./types";

const version = (s: Step): Version => ({
  at: s.shown.at, total: s.result.total, gain: s.gain, changes: [...s.slots.map((x) => `${SLOT_NAMES[x.slot]} ${x.from} → ${x.to}`), ...s.other],
});

export function Growth({ game, c }: { game: Game; c: SafeCharacter }): JSX.Element {
  return <SharedGrowth all={steps(game.view, c, game.facts).map(version)} note="Older versions are scored by today's recommendation and speed target, so the numbers compare." />;
}

export function Changed({ game, ids }: { game: Game; ids: string[] }): JSX.Element {
  return <SharedChanged list={ids.flatMap((id) => {
    const c = game.view.characters.get(id), step = c && steps(game.view, c, game.facts).at(-1), total = step?.result.total ?? 0;
    return c && step && step.gain !== null ? [{ id, name: c.name, to: `/hsr/check/${id}`, face: <Face c={c} score={Math.round(total)} size={48} />, total, gain: step.gain }] : [];
  })} />;
}
