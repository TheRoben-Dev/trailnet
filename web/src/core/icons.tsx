import type { JSX } from "preact";

const TEAM = "M12 8.5a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6ZM5.5 20a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6ZM18.5 20a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6ZM10.5 8.2l-3.5 6.3M13.5 8.2l3.5 6.3M8.3 17.2h7.4";

/** Line icons on a 24 by 24 grid. Pages get theirs from the capability they belong to, so games don't draw any. */
const PATHS: Record<string, string> = {
  home: "M4 11.5 12 4l8 7.5M6.5 10v9h11v-9M10 19v-5h4v5",
  roster: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.4-3.6 3-6 6.5-6s6.1 2.4 6.5 6M15.5 4.4a3.5 3.5 0 0 1 0 6.2M18 14.6c2 .9 3.2 2.8 3.5 5.4",
  "build-check": "M12 3 5 5.8v5.7c0 4.3 2.8 7.7 7 9.5 4.2-1.8 7-5.2 7-9.5V5.8L12 3ZM8.7 12l2.3 2.3 4.3-4.6",
  farming: "M5 20c0-4 2-5 5-5h4c3 0 5-1.5 5-4.5S17 6 14 6H9M9 6l3-3M9 6l3 3M5 20h.01",
  "upgrade-planner": "M4 20h4v-5H4v5ZM10 20h4V10h-4v10ZM16 20h4V5h-4v15ZM4.5 9.5 11 3M7 3h4v4",
  "pull-calculator": "M12 3l2.3 5.7L20 11l-5.7 2.3L12 19l-2.3-5.7L4 11l5.7-2.3L12 3ZM19 17v4M17 19h4",
  "pull-planner": "M5 5.5h14v14H5v-14ZM5 10h14M9 3v4M15 3v4M9 14.8l2 2 4-4",
  guides: "M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5ZM12 6.5v13",
  lore: "M7 4h11v16H7.5A2.5 2.5 0 0 1 5 17.5V6a2 2 0 0 1 2-2ZM5 17.5A2.5 2.5 0 0 1 7.5 15H18M11.5 6.8l.9 1.8 1.8.9-1.8.9-.9 1.8-.9-1.8-1.8-.9 1.8-.9.9-1.8Z",
  progress: "M6 21V4M6 5c4-2.5 7 2.5 12 0v9c-5 2.5-8-2.5-12 0",
  "account-import": "M12 4v10M8 10.5l4 4 4-4M5 19.5h14",
  news: "M4 5.5h12v13a1.5 1.5 0 0 0 3 0V9h-3M4 5.5v13A1.5 1.5 0 0 0 5.5 20h12M7.5 9.5h5M7.5 13h5M7.5 16.5h3",
  map: "M9 5 3.5 7.2V19L9 16.8l6 2.2 5.5-2.2V5L15 7.2 9 5ZM9 5v11.8M15 7.2V19",
  checklist: "M4 6.5l1.5 1.5L8 5M4 12.5l1.5 1.5L8 11M4 18.5l1.5 1.5L8 17M12 6.5h8M12 12.5h8M12 18.5h8",
  finder: "M12 19.5c-3 0-5-1-5-3 0-2.5 3-5 5-5s5 2.5 5 5c0 2-2 3-5 3ZM5.3 11.5v.01M9.3 6.5v.01M14.7 6.5v.01M18.7 11.5v.01",
  achievements: "M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM8.4 13.8 7 21l5-2.6 5 2.6-1.4-7.2M12 6.6l.8 1.6 1.8.3-1.3 1.3.3 1.8-1.6-.8-1.6.8.3-1.8-1.3-1.3 1.8-.3.8-1.6Z",
  "drop-picker": "M4 11a8 8 0 0 1 16 0H4ZM4 11l8 9 8-9M9.5 11l2.5 9 2.5-9",
  "item-shop": "M5 9h14l-1 11H6L5 9ZM9 11.5V7a3 3 0 0 1 6 0v4.5",
  live: "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM12 7.5V12l3 2",
  mastery: "M5 12.5l7-7 7 7M5 19l7-7 7 7",
  drops: "M4 10h16v9H4v-9ZM4 10l2.2-5h11.6L20 10M10 10v3.5h4V10",
  recipes: "M9 3.5h6M10 3.5v6L4.8 18a1.7 1.7 0 0 0 1.5 2.5h11.4a1.7 1.7 0 0 0 1.5-2.5L14 9.5v-6M7.5 14.5h9",
  "recipe-planner": "M9 4H6v16.5h12V4h-3M9 3h6v3H9V3ZM9 11h6M9 15h4",
  portals: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7.5l4 4.5-4 4.5L8 12l4-4.5Z",
  bases: "M3 19.5h18M5.5 19.5V14a6.5 6.5 0 0 1 13 0v5.5M10 19.5V15h4v4.5M12 7.5V4",
  garage: "M4 16.5v-4l2-5.5h12l2 5.5v4M4 12.5h16M4 16.5h16M6.5 16.5v2M17.5 16.5v2M7.5 14.5h.01M16.5 14.5h.01",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20",
  "team-builder": TEAM,
  team: TEAM,
  character: "M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c.6-4 3.6-6.5 7.5-6.5s6.9 2.5 7.5 6.5",
  beginner: "M12 21v-9M12 13c0-4 2.5-6.5 7-6.5 0 4.5-2.5 6.5-7 6.5ZM12 16c0-3-2-5-6-5 0 3.5 2 5 6 5Z",
  system: "M4 7h9M17 7h3M4 17h3M11 17h9M15 9.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4ZM9 19.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4Z",
  boss: "M4 8l3.5 3L12 4l4.5 7L20 8l-1.5 10h-13L4 8ZM9 14.5h.01M15 14.5h.01",
  endgame: "M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4c0 3 1 4.5 3.3 5M17 6h3c0 3-1 4.5-3.3 5M12 14v4M8.5 20.5h7",
  quest: "M6 21V4M6 5c4-2.5 7 2.5 12 0v9c-5 2.5-8-2.5-12 0",
  more: "M5 5h5v5H5V5ZM14 5h5v5h-5V5ZM5 14h5v5H5v-5ZM14 14h5v5h-5v-5Z",
  check: "M5 12.5l4.5 4.5L19 7.5",
};

export function Icon({ name }: { name: string }): JSX.Element {
  return <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name] ?? PATHS.progress!} /></svg>;
}
