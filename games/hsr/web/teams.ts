import { check, MAX_LEVEL, pickBuild } from "./score";
import { isHidden, type Build, type Job, type SafeCharacter, type Seen, type View } from "./types";

/**
 * Picks teams from the characters a player owns, as described in docs/TEAMS.md. Who belongs together comes from the
 * synced teams, and what enemies are weak to from the synced activities. The points are TrailNet's own choices.
 */
export const FIT = { team: 45, lead: 20, helper: 10, level: 15, build: 10 };
export const SIZE = 4;

/** Why someone is in a team, from the strongest reason to the weakest. */
export type Reason = "lead" | "source" | "same-lead" | "same-path" | "same-job" | "path-only" | "filler";
const CLOSE: Record<Exclude<Reason, "lead">, number> = { source: 1, "same-lead": 0.8, "same-path": 0.6, "same-job": 0.4, "path-only": 0.3, filler: 0.15 };

export interface Pick { id: string; reason: Reason; for: Seen<string> | null; job: Job; matches: boolean; level: number | null; build: number | null }
export interface Part { points: number; max: number }
export interface Squad {
  picks: Pick[]; score: number; exact: boolean; sustain: boolean;
  parts: { team: Part; weakness: Part | null; level: Part; build: Part };
}
export interface Wishes { skip: ReadonlySet<string>; include: string | null; sustain: boolean }
export interface Plan {
  /** One team for each side, without anyone in two of them. A side nobody is left for is null. */
  sides: (Squad | null)[];
  /** Other teams for each side that leave the rest of the plan as it is, each with a different lead. */
  others: Squad[][];
}

interface Slot { id: Seen<string>; job: Job; path: string | null }
interface Recipe { lead: SafeCharacter; slots: Slot[] }
interface Member { c: SafeCharacter; person: string; job: Job; level: number | null; build: number | null; known: number }

/** Someone who can walk several paths is still one person, and can be in one team once. */
export function person(c: SafeCharacter): string {
  const suffix = ` • ${c.path}`;
  return c.name.endsWith(suffix) ? c.name.slice(0, -suffix.length) : c.name;
}

/** Imported characters count as owned: they were in the player's own showcase. */
export function owned(view: View): SafeCharacter[] {
  return [...view.characters.values()].filter((c) => c.owned || c.shown);
}

function currentBuild(c: SafeCharacter): Build | null { return c.shown ? pickBuild(c) : c.enhanced ?? c.build; }

export class Planner {
  private readonly members: Member[];
  private readonly recipes: Recipe[] = [];
  /** For each lead, everyone the source puts in one of their teams. */
  private readonly partners = new Map<string, Set<string>>();

  constructor(view: View) {
    const mentions = new Map<string, number>();
    const mine = owned(view), ids = new Set(mine.map((c) => c.id));
    for (const c of view.characters.values()) {
      const build = currentBuild(c);
      for (const v of build?.variants ?? []) {
        for (const t of v.teams) {
          const slots = t.members.map((m, i): Slot => (isHidden(m) ? { id: m, job: t.jobs[i]!, path: null } : { id: m.id, job: t.jobs[i]!, path: view.characters.get(m.id)?.path ?? null }));
          const seen = slots.flatMap((s) => (isHidden(s.id) ? [] : [s.id]));
          for (const id of seen) mentions.set(id, (mentions.get(id) ?? 0) + 1);
          if (v.role !== "dps" || !ids.has(c.id)) continue;
          this.recipes.push({ lead: c, slots });
          const partners = this.partners.get(c.id) ?? new Set();
          for (const id of seen) partners.add(id);
          this.partners.set(c.id, partners);
        }
      }
    }
    this.members = mine.map((c) => {
      const build = currentBuild(c);
      return {
        c, person: person(c), job: c.job, level: c.shown?.level ?? c.level ?? null, known: mentions.get(c.id) ?? 0,
        build: c.shown && build ? check(view.gear, view.cones, c, build, c.shown).total : null,
      };
    });
  }

  get size(): number { return new Set(this.members.map((m) => m.person)).size; }
  get leads(): SafeCharacter[] { return [...new Set(this.recipes.map((r) => r.lead))]; }

  /** The teams for one side, best first, with at most one for each lead. */
  rank(weak: string[], wishes: Wishes, taken: ReadonlySet<string> = new Set()): Squad[] {
    const free = this.members.filter((m) => !wishes.skip.has(m.c.id) && !taken.has(m.person));
    const best = new Map<string, Squad>();
    for (const r of this.recipes) {
      const squad = this.fill(r, free, weak, wishes);
      if (squad && squad.score > (best.get(r.lead.id)?.score ?? -1)) best.set(r.lead.id, squad);
    }
    // Teams often tie. Then a 5-star goes first, and after that the lead the source has more teams for.
    const weight = (s: Squad): [number, number] => {
      const lead = s.picks[0]!.id;
      return [this.members.find((m) => m.c.id === lead)!.c.rarity, this.recipes.filter((r) => r.lead.id === lead).length];
    };
    return [...best.values()].map((s) => ({ s, w: weight(s) }))
      .sort((a, b) => Math.round((b.s.score - a.s.score) * 10) || b.w[0] - a.w[0] || b.w[1] - a.w[1]).map(({ s }) => s);
  }

  plan(sides: string[][], wishes: Wishes): Plan {
    const people = new Map(this.members.map((m) => [m.c.id, m.person]));
    const of = (s: Squad | null): string[] => s?.picks.map((p) => people.get(p.id)!) ?? [];
    const without: Wishes = { ...wishes, include: null };
    let best: (Squad | null)[] = sides.map(() => null), total = -1;
    // The best team for one side can take whoever the other side needs most. So each side gets to choose first, from
    // its best teams, and the best split wins.
    sides.forEach((_, first) => {
      // A character to build around may belong on either side, so both are tried.
      for (const home of wishes.include === null ? [first] : sides.keys()) {
        for (const start of this.rank(sides[first]!, first === home ? wishes : without).slice(0, sides.length > 1 ? 8 : 1)) {
          const split: (Squad | null)[] = sides.map(() => null);
          split[first] = start;
          const taken = new Set(of(start));
          sides.forEach((weak, i) => {
            if (i === first) return;
            split[i] = this.rank(weak, i === home ? wishes : without, taken)[0] ?? null;
            for (const p of of(split[i]!)) taken.add(p);
          });
          if (wishes.include && !split.some((s) => s?.picks.some((p) => p.id === wishes.include))) continue;
          const scores = split.map((s) => s?.score ?? 0);
          // Both sides have to win, so the weaker one counts twice.
          const sum = scores.reduce((a, b) => a + b, 0) + Math.min(...scores);
          if (sum > total) { best = split; total = sum; }
        }
      }
    });
    const others = sides.map((weak, i) => {
      if (!best[i]) return [];
      const taken = new Set(best.flatMap((s, j) => (j === i ? [] : of(s))));
      const here = best[i]!.picks.some((p) => p.id === wishes.include);
      return this.rank(weak, here ? wishes : without, taken).filter((s) => s.picks[0]!.id !== best[i]!.picks[0]!.id).slice(0, 3);
    });
    return { sides: best, others };
  }

  /** Puts the best owned character in every place of a team from the source, closest replacement first. */
  private fill(recipe: Recipe, free: Member[], weak: string[], wishes: Wishes): Squad | null {
    const lead = free.find((m) => m.c.id === recipe.lead.id);
    if (!lead) return null;
    const chosen: { member: Member; reason: Reason; slot: Slot | null }[] = [{ member: lead, reason: "lead", slot: null }];
    const used = new Set([lead.person]);
    const partners = this.partners.get(recipe.lead.id)!;
    let open = [...recipe.slots];
    const reason = (m: Member, slot: Slot): Exclude<Reason, "lead"> => {
      if (slot.id === m.c.id) return "source";
      if ((slot.job === "sustain") !== (m.job === "sustain")) return "filler";
      if (partners.has(m.c.id)) return "same-lead";
      if (slot.job === m.job) return slot.path === m.c.path ? "same-path" : "same-job";
      return slot.path === m.c.path ? "path-only" : "filler";
    };
    const wanted = wishes.include === null || lead.c.id === wishes.include ? null : free.find((m) => m.c.id === wishes.include);
    if (wishes.include !== null && lead.c.id !== wishes.include && (!wanted || used.has(wanted.person))) return null;
    while (open.length > 0) {
      let top: { member: Member; slot: Slot; reason: Exclude<Reason, "lead">; value: number } | null = null;
      const pool = wanted && !used.has(wanted.person) ? [wanted] : free;
      for (const slot of open) {
        for (const m of pool) {
          if (used.has(m.person)) continue;
          const why = reason(m, slot);
          const value = CLOSE[why] * FIT.team / recipe.slots.length + ready(m) / SIZE + (weak.includes(m.c.element) ? 1 : 0) + Math.min(m.known, 50) / 100;
          if (!top || value > top.value) top = { member: m, slot, reason: why, value };
        }
      }
      if (!top) return null;
      chosen.push(top);
      used.add(top.member.person);
      open = open.filter((s) => s !== top.slot);
    }
    const sustain = chosen.some((p) => p.member.job === "sustain");
    if (wishes.sustain && !sustain) return null;
    return score(chosen, weak, sustain);
  }
}

/** What isn't known counts as half, so that filling it in can move a team either way. */
function levelShare(m: Member): number { return m.level === null ? 0.5 : Math.min(1, m.level / MAX_LEVEL); }
function buildShare(m: Member): number { return m.build === null ? 0.5 : m.build / 100; }
function ready(m: Member): number { return FIT.level * levelShare(m) + FIT.build * buildShare(m); }

function score(chosen: { member: Member; reason: Reason; slot: Slot | null }[], weak: string[], sustain: boolean): Squad {
  const mean = (f: (m: Member) => number): number => chosen.reduce((a, p) => a + f(p.member), 0) / chosen.length;
  const helpers = chosen.slice(1);
  const match = (m: Member): boolean => weak.includes(m.c.element);
  const team = FIT.team * helpers.reduce((a, p) => a + CLOSE[p.reason as Exclude<Reason, "lead">], 0) / helpers.length;
  const parts = {
    team: { points: team, max: FIT.team },
    weakness: weak.length === 0 ? null : {
      points: (match(chosen[0]!.member) ? FIT.lead : 0) + (helpers.some((p) => match(p.member)) ? FIT.helper : 0), max: FIT.lead + FIT.helper,
    },
    level: { points: FIT.level * mean(levelShare), max: FIT.level }, build: { points: FIT.build * mean(buildShare), max: FIT.build },
  };
  const all = Object.values(parts).filter((p) => p !== null);
  return {
    // Without known weaknesses there's nothing to match, so the other points are stretched to 100.
    score: 100 * all.reduce((a, p) => a + p.points, 0) / all.reduce((a, p) => a + p.max, 0),
    parts, sustain, exact: helpers.every((p) => p.reason === "source"),
    picks: chosen.map(({ member: m, reason, slot }) => ({
      id: m.c.id, reason, for: slot && reason !== "source" ? slot.id : null, job: m.job, matches: match(m), level: m.level, build: m.build,
    })),
  };
}
