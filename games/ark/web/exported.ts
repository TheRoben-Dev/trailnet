/** Reads the file the game writes when a player exports a creature: a list of lines such as `CharacterLevel=212`. */
export interface Exported {
  id: string; className: string; name: string; female: boolean; level: number; /** From 0 to 1, below 1 while it grows. */ age: number;
  /** As in `Own`. */ stats: (number | null)[]; mutations: number; imprint: number; colours: string[];
}

/** The twelve values stand in a fixed order: health, stamina, torpor, oxygen, food, water, temperature, weight, melee damage, speed, fortitude, crafting. */
const PLACES = [0, 1, 3, 4, 7, 8], MELEE = 8;

export function decode(bytes: Uint8Array): string {
  const wide = bytes[0] === 0xff && bytes[1] === 0xfe;
  return new TextDecoder(wide ? "utf-16le" : "utf-8").decode(bytes);
}

export function readExported(text: string): Exported | null {
  const facts = new Map<string, string>(), values: number[] = [];
  let section = "";
  for (const line of text.split(/\r?\n/)) {
    if (line.trimStart().startsWith(";")) continue;
    const head = /^\s*\[(.+)\]\s*$/.exec(line), at = line.indexOf("=");
    if (head) { section = head[1]!; continue; }
    if (at < 0) continue;
    const key = line.slice(0, at).trim(), value = line.slice(at + 1).trim();
    if (section === "Max Character Status Values" && values.length < 12) values.push(Number(value));
    else facts.set(key, value);
  }
  const get = (key: string): string => facts.get(key) ?? "", number = (key: string): number => { const n = Number(get(key)); return Number.isFinite(n) ? n : 0; };
  const className = get("DinoClass").replace(/'|"/g, "").split(".").at(-1)!.replace(/_C$/, ""), level = Math.round(number("CharacterLevel"));
  const id = `${get("DinoID1")}-${get("DinoID2")}`;
  if (!className || level < 1 || !/^-?\d+--?\d+$/.test(id) || values.length < 9) return null;
  return {
    id, className, level, name: get("TamedName").slice(0, 60), female: /^true$/i.test(get("bIsFemale")), age: facts.has("BabyAge") ? Math.min(1, Math.max(0, number("BabyAge"))) : 1,
    // Melee damage is written as what's on top of 100%.
    stats: PLACES.map((p) => { const v = values[p]!; return Number.isFinite(v) ? Math.round((p === MELEE ? (v + 1) * 100 : v) * 10) / 10 : null; }),
    mutations: Math.max(0, Math.round(number("RandomMutationsMale") + number("RandomMutationsFemale"))), imprint: Math.min(1, Math.max(0, number("DinoImprintingQuality"))),
    colours: Array.from({ length: 6 }, (_, n) => colour(get(`ColorSet[${n}]`))),
  };
}

/** "(R=0.5,G=0.2,B=0,A=1)", in the light a screen adds up, to what CSS takes. Black with full alpha means the part has no colour of its own. */
function colour(text: string): string {
  const parts = /R=([\d.]+),G=([\d.]+),B=([\d.]+)/.exec(text)?.slice(1).map(Number);
  if (!parts || parts.some((v) => !Number.isFinite(v)) || parts.every((v) => v === 0)) return "";
  const byte = (v: number): string => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, "0");
  return `#${parts.map(byte).join("")}`;
}
