/** One goal of a game, with only what the player may see. */
export interface Goal {
  id: string; name: string; goal: number; note?: string;
  /** What the player entered here. */ entered: number;
  /** What is known from elsewhere in the app, like ticks on the map. The higher of the two counts. */ counted: number;
  link?: { to: string; label: string };
}
export interface GoalGroup { id: string; name: string; goals: Goal[]; /** Goals the player may not see yet. */ hidden: number }

export const goalKey = (id: string): string => `goal/${id}`;
export const reached = (g: Goal): number => Math.min(g.goal, Math.max(g.entered, g.counted));
