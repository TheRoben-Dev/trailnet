declare module "virtual:games" {
  import type { GameModule, Manifest } from "@core/types";
  const games: [Manifest, GameModule][];
  export default games;
}
declare module "*.css";
