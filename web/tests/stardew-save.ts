/** A made-up Stardew Valley save, in the form the game writes. Everything not given is as on the first day. */
export interface MadeUpFarmer {
  name: string; shipped?: Record<string, number>; fish?: string[]; cooked?: string[]; crafted?: Record<string, number>; friends?: Record<string, number>; mail?: string[]; events?: number[];
  levels?: [number, number, number, number, number]; kills?: Record<string, number>; deepest?: number; mastery?: number;
}
export interface MadeUpFarm {
  name?: string; season?: string; day?: number; year?: number; farmers: MadeUpFarmer[]; museum?: string[]; walnuts?: number; buildings?: string[]; perfect?: boolean;
  bundles?: Record<string, boolean[]>; mixed?: Record<string, string>;
}

const escape = (text: string): string => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const pairs = (list: [string, string][], key = "string"): string => list.map(([k, v]) => `<item><key><${key}>${escape(k)}</${key}></key><value>${v}</value></item>`).join("");
const counts = (list: Record<string, number> = {}): string => pairs(Object.entries(list).map(([k, n]) => [k, `<int>${n}</int>`]));

function farmer(f: MadeUpFarmer, farm: string): string {
  const [farming, fishing, foraging, mining, combat] = f.levels ?? [0, 0, 0, 0, 0];
  return `<name>${escape(f.name)}</name><isEmoting>false</isEmoting><items><Item xsi:type="Hoe"><name>Hoe</name></Item><Item xsi:nil="true" /></items><farmName>${escape(farm)}</farmName>
    <basicShipped>${counts(f.shipped)}</basicShipped><fishCaught>${pairs((f.fish ?? []).map((id) => [`(O)${id}`, "<ArrayOfInt><int>2</int><int>30</int></ArrayOfInt>"]))}</fishCaught>
    <recipesCooked>${counts(Object.fromEntries((f.cooked ?? []).map((id) => [id, 1])))}</recipesCooked><craftingRecipes>${counts(f.crafted)}</craftingRecipes>
    <friendshipData>${pairs(Object.entries(f.friends ?? {}).map(([k, n]) => [k, `<Friendship><Points>${n}</Points><Status>Friendly</Status></Friendship>`]))}</friendshipData>
    <mailReceived>${(f.mail ?? []).map((m) => `<string>${m}</string>`).join("")}</mailReceived><eventsSeen>${(f.events ?? []).map((e) => `<int>${e}</int>`).join("")}</eventsSeen>
    <farmingLevel>${farming}</farmingLevel><fishingLevel>${fishing}</fishingLevel><foragingLevel>${foraging}</foragingLevel><miningLevel>${mining}</miningLevel><combatLevel>${combat}</combatLevel>
    <deepestMineLevel>${f.deepest ?? 0}</deepestMineLevel>
    <stats><Values>${pairs([["daysPlayed", "<unsignedInt>40</unsignedInt>"], ["MasteryExp", `<unsignedInt>${f.mastery ?? 0}</unsignedInt>`]])}</Values><specificMonstersKilled>${counts(f.kills)}</specificMonstersKilled></stats>`;
}

export function madeUpFarm({ name = "Made-up", season = "spring", day = 1, year = 1, farmers, museum = [], walnuts = 0, buildings = [], perfect = false, bundles = {}, mixed = {} }: MadeUpFarm): string {
  const [first, ...rest] = farmers;
  return `<?xml version="1.0" encoding="utf-8"?><SaveGame xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><player>${farmer(first!, name)}</player>
  <farmhands>${rest.map((f) => `<Farmer>${farmer(f, name)}</Farmer>`).join("")}</farmhands>
  <locations>
    <GameLocation xsi:type="Farm"><name>Farm</name><terrainFeatures><item><key><Vector2><X>1</X><Y>2</Y></Vector2></key><value><TerrainFeature><name>CommunityCenter</name></TerrainFeature></value></item></terrainFeatures>
      <buildings>${["Barn", ...buildings].map((b) => `<Building><indoors><name>Secret Shed</name></indoors><buildingType>${b}</buildingType></Building>`).join("")}</buildings></GameLocation>
    <GameLocation xsi:type="CommunityCenter"><name>CommunityCenter</name><bundles>${pairs(Object.entries(bundles).map(([id, done]) => [id, `<ArrayOfBoolean>${done.map((d) => `<boolean>${d}</boolean>`).join("")}</ArrayOfBoolean>`]), "int")}</bundles></GameLocation>
    <GameLocation xsi:type="LibraryMuseum"><name>ArchaeologyHouse</name><museumPieces>${museum.map((id, n) => `<item><key><Vector2><X>${n}</X><Y>9</Y></Vector2></key><value><string>${id}</string></value></item>`).join("")}</museumPieces></GameLocation>
  </locations>
  <currentSeason>${season}</currentSeason><dayOfMonth>${day}</dayOfMonth><year>${year}</year><goldenWalnutsFound>${walnuts}</goldenWalnutsFound><farmPerfect>${perfect}</farmPerfect>
  <bundleData>${pairs(Object.entries(mixed).map(([k, v]) => [k, `<string>${escape(v)}</string>`]))}</bundleData><gameVersion>1.6.15</gameVersion></SaveGame>`;
}
