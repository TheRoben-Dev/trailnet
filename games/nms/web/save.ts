import type { Inventory, Save, SavedBase } from "./types";
import { placeOf } from "./address";

/** A save is a row of LZ4 blocks. Each has a header of four numbers: this one, its size, its size unpacked, and nothing. */
const MAGIC = 0xfeeda1e5, HEADER = 16;
/** No save is this large. A damaged file could claim any size. */
const LIMIT = 512 * 1024 * 1024;

/** Unpacks one LZ4 block into `out` from `at` on, and returns where it ended. A block may copy from the ones before it only if it says so, and these never do. */
function unpackBlock(from: Uint8Array, out: Uint8Array, at: number, end: number): number {
  const start = at;
  let i = 0;
  const length = (first: number): number => {
    let n = first;
    if (first === 15) for (let more = 255; more === 255;) { if (i >= from.length) throw new Error("cut off"); more = from[i++]!; n += more; }
    return n;
  };
  while (i < from.length) {
    const token = from[i++]!, literals = length(token >> 4);
    if (i + literals > from.length || at + literals > end) throw new Error("cut off");
    out.set(from.subarray(i, i + literals), at);
    i += literals;
    at += literals;
    if (i >= from.length) break;
    if (i + 2 > from.length) throw new Error("cut off");
    const back = from[i]! | (from[i + 1]! << 8);
    i += 2;
    const run = length(token & 15) + 4;
    if (back === 0 || at - back < start || at + run > end) throw new Error("damaged");
    // Byte by byte, because a run may repeat what it has just written.
    for (let n = 0; n < run; n++, at++) out[at] = out[at - back]!;
  }
  return at;
}

/** The text in a save file. Null when it isn't one. */
export function unpack(bytes: Uint8Array): string | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), blocks: [Uint8Array, number][] = [];
  let total = 0;
  for (let at = 0; at + HEADER <= bytes.length;) {
    if (view.getUint32(at, true) !== MAGIC) return null;
    const packed = view.getUint32(at + 4, true), size = view.getUint32(at + 8, true);
    if (at + HEADER + packed > bytes.length || (total += size) > LIMIT) return null;
    blocks.push([bytes.subarray(at + HEADER, at + HEADER + packed), size]);
    at += HEADER + packed;
  }
  if (blocks.length === 0) return null;
  const out = new Uint8Array(total);
  let at = 0;
  try {
    for (const [block, size] of blocks) if (unpackBlock(block, out, at, at + size) !== at + size) return null; else at += size;
  } catch {
    return null;
  }
  let end = total;
  while (end > 0 && out[end - 1] === 0) end--;
  return new TextDecoder().decode(out.subarray(0, end));
}

type Node = Record<string, unknown>;
const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const word = (value: unknown): string => (typeof value === "string" ? value : "");

/** Addresses are larger than a number can be here, so they're read as text. */
const keepLong = (json: string): string => json.replace(/([:[,]\s*)(\d{16,})(?=\s*[,}\]])/g, '$1"$2"');
/** The game writes some item names with bytes that aren't allowed in JSON. */
const tame = (json: string): string => json.replace(/\p{Cc}/gu, " ");

function parse(json: string): unknown {
  try { return JSON.parse(keepLong(json)); } catch { /* Try once more below. */ }
  try { return JSON.parse(keepLong(tame(json))); } catch { return null; }
}

const CHESTS = Array.from({ length: 10 }, (_, n) => `Chest${n + 1}Inventory`);
const OTHERS = ["Inventory", "Inventory_Cargo", "FreighterInventory", "FreighterInventory_Cargo", "FoodUnitInventory", "ChestMagicInventory", "ChestMagic2Inventory",
  "CookingIngredientsInventory", "FishPlatformInventory", "RocketLockerInventory", "CorvetteStorageInventory"];

/** Reads what TrailNet uses from a save. `fields` are the short names the game writes instead of its real ones. */
export function readSave(bytes: Uint8Array, fields: Readonly<Record<string, string>>): Save | null {
  const text = unpack(bytes), root = text === null ? null : parse(text);
  if (!isNode(root)) return null;
  const at = (node: unknown, name: string): unknown => (isNode(node) ? node[fields[name] ?? name] ?? node[name] : undefined);
  // An expedition has a state of its own. The player's own game is always this one.
  const state = at(at(root, "BaseContext"), "PlayerStateData") ?? at(root, "PlayerStateData");
  if (!isNode(state)) return null;

  const stock: Inventory = {};
  const add = (inventory: unknown): void => {
    for (const slot of list(at(inventory, "Slots"))) {
      const kind = word(at(at(slot, "Type"), "InventoryType")), code = codeOf(at(slot, "Id")), amount = count(at(slot, "Amount"));
      if ((kind === "Substance" || kind === "Product") && code && amount > 0) stock[code] = (stock[code] ?? 0) + amount;
    }
  };
  for (const name of [...OTHERS, ...CHESTS]) add(at(state, name));
  for (const owned of ["ShipOwnership", "VehicleOwnership"]) for (const one of list(at(state, owned))) { add(at(one, "Inventory")); add(at(one, "Inventory_Cargo")); }

  const common = at(root, "CommonStateData"), money = (name: string): number => count(at(state, name)) >>> 0;
  return {
    name: word(at(common, "SaveName")).slice(0, 100), hours: Math.round(count(at(common, "TotalPlayTime") ?? at(state, "TotalPlayTime")) / 3600),
    stock, known: [...list(at(state, "KnownProducts")), ...list(at(state, "KnownTech"))].map(codeOf).filter(Boolean),
    glyphs: count(at(state, "KnownPortalRunes")) & 0xffff, units: money("Units"), nanites: money("Nanites"), quicksilver: money("Specials"),
    bases: list(at(state, "PersistentPlayerBases")).flatMap((b) => base(b, at) ?? []),
  };
}

/** "^FUEL1" is FUEL1, and what follows a # belongs to one single thing. */
const codeOf = (value: unknown): string => word(value).replace(/^\^/, "").split("#")[0]!;

function base(raw: unknown, at: (node: unknown, name: string) => unknown): SavedBase | null {
  const kind = word(at(at(raw, "BaseType"), "PersistentBaseTypes")), place = placeOf(at(raw, "GalacticAddress")), parts = list(at(raw, "Objects")).length;
  // Bases of other players are listed as well, under a type of their own, and so are empty slots.
  if (!place || !/^(HomePlanetBase|FreighterBase)$/.test(kind)) return null;
  const spot = list(at(raw, "Position")).map((n) => Math.round(count(n) / 100)).join("/"), freighter = kind === "FreighterBase";
  return { id: hash(freighter ? kind : `${place.galaxy}/${place.code}/${spot}`), name: word(at(raw, "Name")).trim().slice(0, 100), freighter, place, parts, at: count(at(raw, "LastUpdateTimestamp")) };
}

/** A short id that stays the same for the same base. FNV-1a. */
export function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}
