import { SEASONS, type Farm, type Farmer } from "./types";

/** No save is this large. A damaged file could claim any size. */
const LIMIT = 400 * 1024 * 1024;

/** The text in a save file. Some versions of the game pack it. */
export async function unpack(bytes: Uint8Array): Promise<string> {
  if (bytes[0] !== 0x78) return new TextDecoder().decode(bytes);
  const reader = new Blob([bytes.slice()]).stream().pipeThrough(new DecompressionStream("deflate")).getReader(), decoder = new TextDecoder();
  let text = "", size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    if ((size += value.length) > LIMIT) throw new Error("too large");
    text += decoder.decode(value, { stream: true });
  }
}

/** Which parts of a save to keep. `true` keeps everything below. A save is mostly trees and grass, and those are only skipped over. */
interface Wanted { [tag: string]: true | Wanted }
const FARMER: Wanted = {
  name: true, farmName: true, basicShipped: true, fishCaught: true, recipesCooked: true, craftingRecipes: true, friendshipData: true, mailReceived: true, eventsSeen: true, stats: true,
  experiencePoints: true, farmingLevel: true, fishingLevel: true, foragingLevel: true, miningLevel: true, combatLevel: true, deepestMineLevel: true, hasRustyKey: true, hasMagicInk: true,
};
const WANTED: Wanted = {
  player: FARMER, farmhands: { Farmer: FARMER }, year: true, currentSeason: true, dayOfMonth: true, goldenWalnutsFound: true, bundleData: true, farmPerfect: true, gameVersion: true,
  locations: { GameLocation: { name: true, bundles: true, museumPieces: true, buildings: { Building: { buildingType: true } } } },
};
interface Node { tag: string; text: string; kids: Node[] }
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (text: string): string => text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec?: string, hex?: string, name?: string) => {
  const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : null;
  return code === null ? ENTITIES[name!.toLowerCase()] ?? all : code <= 0x10ffff ? String.fromCodePoint(code) : all;
});

/** A small reader for the XML the game writes. Null when it isn't a save. */
function tree(xml: string): Node | null {
  const pattern = /<(?:!--[\s\S]*?--|[?!][^>]*|(\/?)([\w:.-]+)[^<>]*?(\/?))>|([^<]+)/g;
  const root: Node = { tag: "SaveGame", text: "", kids: [] }, open: { node: Node; wanted: true | Wanted }[] = [];
  let skipping = 0, begun = false;
  for (let m = pattern.exec(xml); m; m = pattern.exec(xml)) {
    const [, end, tag, alone, text] = m, top = open.at(-1);
    if (text !== undefined) { if (skipping === 0 && top && top.node !== root) top.node.text += text; continue; }
    if (tag === undefined) continue;
    if (!begun) { if (tag !== "SaveGame" || end || alone) return null; begun = true; open.push({ node: root, wanted: WANTED }); continue; }
    if (end) { if (skipping > 0) skipping--; else if (open.pop()?.node === root) return root; continue; }
    const wanted = skipping > 0 || !top ? undefined : top.wanted === true ? true : top.wanted[tag];
    if (wanted === undefined) { if (!alone) skipping++; continue; }
    const node: Node = { tag, text: "", kids: [] };
    top!.node.kids.push(node);
    if (!alone) open.push({ node, wanted });
  }
  return null;
}

const child = (n: Node | undefined, ...path: string[]): Node | undefined => path.reduce<Node | undefined>((at, tag) => at?.kids.find((k) => k.tag === tag), n);
const textOf = (n: Node | undefined): string => (n ? plain(n.text).trim() : "");
const number = (n: Node | undefined): number => { const v = Number(textOf(n)); return Number.isFinite(v) ? v : 0; };
const list = (n: Node | undefined): string[] => (n?.kids ?? []).map(textOf);
/** From 1.6 on an item's number may have its kind in front of it. */
const bare = (id: string): string => id.replace(/^\([A-Z]+\)/, "");
/** The game's dictionaries: an item with a key and a value, each wrapped in the name of its type. */
const pairs = (n: Node | undefined): [string, Node | undefined][] => (n?.kids ?? []).map((item) => [textOf(child(item, "key")?.kids[0]), child(item, "value")?.kids[0]]);
const counted = (n: Node | undefined): string[] => pairs(n).filter(([, v]) => (v?.kids.length ? number(v.kids[0]) : number(v)) > 0).map(([k]) => bare(k));
const yes = (n: Node | undefined): boolean => textOf(n) === "true";

function farmer(n: Node): Farmer {
  const stats = child(n, "stats"), values = Object.fromEntries(pairs(child(stats, "Values")).map(([k, v]) => [k, number(v)]));
  const mail = list(child(n, "mailReceived"));
  // Before 1.6 these were switches of their own.
  if (yes(child(n, "hasRustyKey"))) mail.push("HasRustyKey");
  if (yes(child(n, "hasMagicInk"))) mail.push("HasMagicInk");
  return {
    name: textOf(child(n, "name")), shipped: counted(child(n, "basicShipped")), fish: counted(child(n, "fishCaught")), cooked: counted(child(n, "recipesCooked")),
    crafted: pairs(child(n, "craftingRecipes")).filter(([, v]) => number(v) > 0).map(([k]) => k),
    friends: Object.fromEntries(pairs(child(n, "friendshipData")).map(([k, v]) => [k, number(child(v, "Points"))])),
    mail, events: list(child(n, "eventsSeen")).map(Number), levels: ["farming", "fishing", "foraging", "mining", "combat"].map((s) => number(child(n, `${s}Level`))),
    kills: Object.fromEntries(pairs(child(stats, "specificMonstersKilled")).map(([k, v]) => [k, number(v)])), deepest: number(child(n, "deepestMineLevel")), mastery: values.MasteryExp ?? 0,
  };
}

/** What TrailNet uses from a save, or null when the text isn't one. */
export function readFarm(xml: string): Farm | null {
  const root = tree(xml.replace(/^\uFEFF/, "")), player = child(root ?? undefined, "player"), season = SEASONS.find((s) => s === textOf(child(root ?? undefined, "currentSeason")).toLowerCase());
  if (!root || !player || !season) return null;
  const places = child(root, "locations")?.kids ?? [], place = (name: string): Node | undefined => places.find((p) => textOf(child(p, "name")) === name);
  return {
    name: textOf(child(player, "farmName")), version: textOf(child(root, "gameVersion")), season, day: Math.min(28, Math.max(1, number(child(root, "dayOfMonth")))), year: Math.max(1, number(child(root, "year"))),
    farmers: [player, ...child(root, "farmhands")?.kids ?? []].map(farmer).filter((f) => f.name), museum: pairs(child(place("ArchaeologyHouse"), "museumPieces")).map(([, v]) => bare(textOf(v))),
    walnuts: number(child(root, "goldenWalnutsFound")), buildings: places.flatMap((p) => (child(p, "buildings")?.kids ?? []).map((b) => textOf(child(b, "buildingType")))), perfect: yes(child(root, "farmPerfect")),
    bundles: Object.fromEntries(pairs(child(place("CommunityCenter"), "bundles")).map(([k, v]) => [k, list(v).map((b) => b === "true")])),
    bundleData: Object.fromEntries(pairs(child(root, "bundleData")).map(([k, v]) => [k, textOf(v)])),
  };
}
