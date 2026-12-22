import { defineGame, type Req } from "@core/types";
import { Keepers } from "./keepers";

interface Keeper { id: string; name: string; craft: string; req?: Req }
export interface View { keepers: Omit<Keeper, "req">[]; hidden: number }

export default defineGame<View>({
  pages: [{ path: "keepers", title: "Keepers", capability: "roster", nav: true, component: Keepers }],
  view: (files, { see }) => {
    const all = files.keepers as Keeper[];
    const seen = all.filter((k) => see(k.req, "roster"));
    return { keepers: seen.map(({ req: _, ...k }) => k), hidden: all.length - seen.length };
  },
  entities: (files) => (files.keepers as Keeper[]).map((k) => ({
    kind: "keeper", id: k.id, name: k.name, to: `/lanternfall/keepers/${k.id}`, label: k.craft, scope: "roster" as const, ...(k.req ? { req: k.req } : {}),
  })),
  gameVersion: () => "1.2",
  trackers: [{ key: "lamps", group: "Harbor", label: "Lamps lit", type: "number", max: 40 }],
});
