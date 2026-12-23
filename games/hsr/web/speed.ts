/**
 * Speed in turns. Everyone acts each 10,000 ÷ SPD action value. A fight's first cycle lasts 150 action value and
 * every later one 100, so only some speeds give an extra turn. Those are the breakpoints.
 */
const GAUGE = 10_000, FIRST = 150, LATER = 100;

/** The breakpoints players aim for. Each gives this many turns within this many cycles. */
export const STEPS: { turns: number; cycles: number }[] = [
  { turns: 3, cycles: 2 }, { turns: 2, cycles: 1 }, { turns: 5, cycles: 3 }, { turns: 4, cycles: 2 }, { turns: 6, cycles: 3 }, { turns: 3, cycles: 1 },
];
const length = (cycles: number): number => FIRST + LATER * (cycles - 1);

/** The slowest speed that gets there, rounded up to three decimals so it's safe to store and compare. */
export const speedFor = ({ turns, cycles }: { turns: number; cycles: number }): number => Math.ceil((turns * GAUGE * 1000) / length(cycles) - 1e-6) / 1000;

export const reaches = (now: number, want: number): boolean => now >= want - 1e-3;

export function turns(speed: number, cycles: number): number { return Math.floor((speed + 1e-3) * length(cycles) / GAUGE); }

/** The next speed worth having, or null for someone past them all. */
export function nextStep(now: number): (typeof STEPS)[number] | null { return STEPS.find((s) => !reaches(now, speedFor(s))) ?? null; }

const CYCLES = ["", "the first cycle", "the first two cycles", "the first three cycles"];
export const describe = (s: { turns: number; cycles: number }): string => `${s.turns} turns in ${CYCLES[s.cycles]}`;

/** What you have is rounded down and what you need is rounded up, so a target never looks reached when it isn't. */
export const have = (speed: number): string => (Math.floor(speed * 10 + 1e-3) / 10).toFixed(1);
export const need = (speed: number): string => String(Math.ceil(speed * 10 - 1e-3) / 10);
