import { MAX_LEVEL, rate } from "./score";
import type { Partners, SafeCharacter, View } from "./types";

/**
 * Picks squads of three from the agents a player owns, as described in docs/TEAMS.md. Who belongs together comes from
 * the game: an agent's Additional Ability names who has to be in the squad. The points are TrailNet's own choices.
 */
export const FIT = { ability: 40, lead: 15, helper: 10, roles: 10, level: 15, build: 10 };
export const SIZE = 3, SIDES = 3;

export type Job = "damage" | "stun" | "support";
export const JOBS: Record<Job, string> = { damage: "Damage", stun: "Stun", support: "Support" };
const JOB: Record<string, Job> = { Attack: "damage", Anomaly: "damage", Rupture: "damage", Armorer: "damage", Stun: "stun", Support: "support", Defense: "support" };
export const jobOf = (c: { path: string }): Job => JOB[c.path] ?? "support";

/** Why a partner sets off an agent's Additional Ability. */
export type Link = "specialty" | "attribute" | "faction" | "defensive";
export interface Pick {
  id: string; lead: boolean; job: Job; matches: boolean; level: number | null; build: number | null;
  /** Who sets off their Additional Ability and how. "none" if nobody here does, "unknown" if the game's text can't be read. */
  ability: { by: string; link: Link } | "none" | "unknown";
}
export interface Part { points: number; max: number }
export interface Squad { picks: Pick[]; score: number; parts: { ability: Part; weakness: Part | null; roles: Part; level: Part; build: Part } }
export interface Wishes { skip: ReadonlySet<string>; include: string | null }
export interface Plan {
  /** One squad for each side, without anyone in two of them. A side nobody is left for is null. */ sides: (Squad | null)[];
  /** Other squads for each side that leave the rest as it is, each with a different lead. */ others: Squad[][];
}

/** Imported agents count as owned: they were in the player's own showcase. */
export const owned = (view: View): SafeCharacter[] => [...view.characters.values()].filter((c) => c.owned || c.shown);

/** Whether `other` is someone this agent's Additional Ability asks for. */
export function link(asks: Partners, me: SafeCharacter, other: SafeCharacter): Link | null {
  if (asks.specialties.includes(other.path)) return "specialty";
  if (asks.attribute && me.element === other.element) return "attribute";
  if (asks.camp && me.camp !== null && me.camp === other.camp) return "faction";
  // Defensive Assists are what most Defense agents have. The game's table doesn't say who, so it isn't counted for anyone else.
  return asks.defensive && other.path === "Defense" ? "defensive" : null;
}

interface Member { c: SafeCharacter; job: Job; level: number | null; build: number | null }
/** What isn't known counts as half, so that filling it in can move a squad either way. */
const levelShare = (m: Member): number => (m.level === null ? 0.5 : Math.min(1, m.level / MAX_LEVEL));
const buildShare = (m: Member): number => (m.build === null ? 0.5 : m.build / 100);

const ORDER = Object.keys(JOBS) as Job[];
interface Trio { all: [Member, Member, Member]; score: number }

export class Planner {
  private readonly members: Member[];
  /** Every possible squad for a set of weaknesses, best first. Planning several sides asks for the same ones many times. */
  private readonly trios = new Map<string, Trio[]>();
  constructor(view: View) {
    this.members = owned(view).map((c) => ({ c, job: jobOf(c), level: c.shown?.level ?? c.level ?? null, build: rate(view, c)?.total ?? null }));
  }
  get size(): number { return this.members.length; }
  get leads(): number { return this.members.filter((m) => m.job === "damage").length; }

  private all(weak: string[]): Trio[] {
    const key = [...weak].sort().join();
    let out = this.trios.get(key);
    if (!out) {
      out = [];
      for (const lead of this.members) {
        if (lead.job !== "damage") continue;
        this.members.forEach((a, i) => {
          if (a !== lead) for (const b of this.members.slice(i + 1)) if (b !== lead) {
            const all: Trio["all"] = ORDER.indexOf(a.job) <= ORDER.indexOf(b.job) ? [lead, a, b] : [lead, b, a];
            out!.push({ all, score: total(parts(all, weak)) });
          }
        });
      }
      // Squads often tie. Then an S-Rank goes first.
      out.sort((x, y) => Math.round((y.score - x.score) * 10) || y.all[0].c.rarity - x.all[0].c.rarity);
      this.trios.set(key, out);
    }
    return out;
  }

  /** The squads for one side, best first, with at most one for each lead. */
  rank(weak: string[], wishes: Wishes, taken: ReadonlySet<string> = new Set(), most = Infinity): Squad[] {
    const out: Squad[] = [], leads = new Set<Member>();
    for (const { all } of this.all(weak)) {
      if (out.length >= most) break;
      if (leads.has(all[0]) || all.some((m) => wishes.skip.has(m.c.id) || taken.has(m.c.id))) continue;
      if (wishes.include !== null && !all.some((m) => m.c.id === wishes.include)) continue;
      leads.add(all[0]);
      out.push(squad(all, weak));
    }
    return out;
  }

  /** The best squad for one side can take whoever another side needs most. So the sides choose in every order, and the best split wins. */
  plan(sides: string[][], wishes: Wishes): Plan {
    const without: Wishes = { ...wishes, include: null }, ids = (s: Squad | null): string[] => s?.picks.map((p) => p.id) ?? [];
    let best: (Squad | null)[] = sides.map(() => null), home = 0, total = -1;
    for (const order of orders(sides.map((_, i) => i))) {
      // An agent to build around may belong on any side, so all are tried.
      for (const at of wishes.include === null ? [0] : sides.keys()) {
        const split: (Squad | null)[] = sides.map(() => null), taken = new Set<string>(at === order[0] || wishes.include === null ? [] : [wishes.include]);
        for (const i of order) {
          if (i === at && wishes.include !== null) taken.delete(wishes.include);
          split[i] = this.rank(sides[i]!, i === at ? wishes : without, taken, 1)[0] ?? null;
          for (const id of ids(split[i]!)) taken.add(id);
        }
        const scores = split.map((s) => s?.score ?? 0);
        // Every side has to win, so the weakest one counts twice.
        const sum = scores.reduce((a, b) => a + b, 0) + Math.min(...scores);
        if (sum > total) { best = split; total = sum; home = at; }
      }
    }
    return { sides: best, others: sides.map((weak, i) => {
      if (!best[i]) return [];
      const taken = new Set(best.flatMap((s, j) => (j === i ? [] : ids(s))));
      return this.rank(weak, i === home ? wishes : without, taken, 4).filter((s) => s.picks[0]!.id !== best[i]!.picks[0]!.id).slice(0, 3);
    }) };
  }
}

function orders(items: number[]): number[][] {
  return items.length <= 1 ? [items] : items.flatMap((x) => orders(items.filter((y) => y !== x)).map((rest) => [x, ...rest]));
}

type Ability = Pick["ability"];
function ability(m: Member, all: Member[]): Ability {
  if (!m.c.partners) return "unknown";
  for (const other of all) {
    const how = other === m ? null : link(m.c.partners, m.c, other.c);
    if (how) return { by: other.c.id, link: how };
  }
  return "none";
}

function parts(all: Member[], weak: string[]): Squad["parts"] {
  const mean = (f: (m: Member) => number): number => all.reduce((a, m) => a + f(m), 0) / all.length;
  const share = (m: Member): number => { const a = ability(m, all); return a === "unknown" ? 0.5 : a === "none" ? 0 : 1; };
  const match = (m: Member): boolean => weak.includes(m.c.element);
  const jobs = new Set(all.map((m) => m.job)).size;
  return {
    // The lead's ability counts as much as both of the others together.
    ability: { points: FIT.ability * (share(all[0]!) / 2 + (share(all[1]!) + share(all[2]!)) / 4), max: FIT.ability },
    weakness: weak.length === 0 ? null : { points: (match(all[0]!) ? FIT.lead : 0) + (all.slice(1).some(match) ? FIT.helper : 0), max: FIT.lead + FIT.helper },
    roles: { points: FIT.roles * (jobs === 3 ? 1 : jobs === 2 ? 0.7 : 0.2), max: FIT.roles },
    level: { points: FIT.level * mean(levelShare), max: FIT.level }, build: { points: FIT.build * mean(buildShare), max: FIT.build },
  };
}

/** Without known weaknesses there's nothing to match, so the other points are stretched to 100. */
function total(p: Squad["parts"]): number {
  const counted = Object.values(p).filter((x) => x !== null);
  return 100 * counted.reduce((a, x) => a + x.points, 0) / counted.reduce((a, x) => a + x.max, 0);
}

function squad(all: Member[], weak: string[]): Squad {
  const p = parts(all, weak);
  return {
    parts: p, score: total(p),
    picks: all.map((m, i) => ({ id: m.c.id, lead: i === 0, job: m.job, matches: weak.includes(m.c.element), level: m.level, build: m.build, ability: ability(m, all) })),
  };
}
