/** A made-up No Man's Sky save, in the form the game writes: short names, then LZ4 blocks with a header each. */
export interface MadeUp { name?: string; stock?: Record<string, number>; chest?: Record<string, number>; known?: string[]; glyphs?: number; bases?: { name: string; address: string; kind?: string; parts?: number }[] }

export function madeUpSave(fields: Record<string, string>, { name = "Made-up trip", stock = {}, chest = {}, known = [], glyphs = 0, bases = [] }: MadeUp, block = 4096): Uint8Array {
  const f = (key: string): string => fields[key] ?? key;
  const slots = (list: Record<string, number>): object => ({ [f("Slots")]: Object.entries(list).map(([id, n]) => ({ [f("Type")]: { [f("InventoryType")]: "Substance" }, [f("Id")]: `^${id}`, [f("Amount")]: n })) });
  const state = {
    [f("Inventory")]: slots(stock), [f("Chest1Inventory")]: slots(chest), [f("KnownProducts")]: known.map((k) => `^${k}`), [f("KnownTech")]: [], [f("KnownPortalRunes")]: glyphs,
    // The game writes amounts above two billion as negative numbers.
    [f("Units")]: -1294967296, [f("Nanites")]: 512, [f("Specials")]: 30,
    [f("PersistentPlayerBases")]: bases.map((b) => ({
      [f("BaseType")]: { [f("PersistentBaseTypes")]: b.kind ?? "HomePlanetBase" }, [f("GalacticAddress")]: `#${b.address}#`, [f("Name")]: b.name, [f("Position")]: [100, 200, 300],
      [f("Objects")]: Array.from({ length: b.parts ?? 3 }, () => ({})), [f("LastUpdateTimestamp")]: 1_790_000_000,
    })),
  };
  const root = {
    [f("CommonStateData")]: { [f("SaveName")]: name, [f("TotalPlayTime")]: 7300 }, [f("BaseContext")]: { [f("PlayerStateData")]: state },
    // An expedition's inventory, which isn't the player's own.
    ExpeditionContext: { [f("PlayerStateData")]: { [f("Inventory")]: slots({ FUEL1: 9999 }) } },
  };
  // Addresses are plain numbers in the file, larger than JavaScript can hold.
  return pack(new TextEncoder().encode(`${JSON.stringify(root).replace(/"#(\d+)#"/g, "$1")}\0`), block);
}

export function pack(bytes: Uint8Array, block: number): Uint8Array {
  const out: number[] = [];
  for (let at = 0; at < bytes.length; at += block) {
    const part = bytes.subarray(at, at + block), body = lz4(part), header = new DataView(new ArrayBuffer(16));
    [0xfeeda1e5, body.length, part.length, 0].forEach((n, i) => header.setUint32(i * 4, n, true));
    out.push(...new Uint8Array(header.buffer), ...body);
  }
  return new Uint8Array(out);
}

/** The simplest compressor that writes real matches: it takes the last place where the next four bytes stood. */
function lz4(from: Uint8Array): number[] {
  const out: number[] = [], seen = new Map<number, number>();
  let start = 0, at = 0;
  const long = (n: number): void => { for (n -= 15; n >= 255; n -= 255) out.push(255); out.push(n); };
  const write = (back: number, run: number): void => {
    const literals = at - start;
    out.push((Math.min(literals, 15) << 4) | (run ? Math.min(run - 4, 15) : 0));
    if (literals >= 15) long(literals);
    out.push(...from.subarray(start, at));
    if (!run) return;
    out.push(back & 255, back >> 8);
    if (run - 4 >= 15) long(run - 4);
  };
  while (at + 12 < from.length) {
    const key = from[at]! | (from[at + 1]! << 8) | (from[at + 2]! << 16) | (from[at + 3]! << 24), before = seen.get(key);
    seen.set(key, at);
    if (before === undefined || at - before > 0xffff) { at++; continue; }
    let run = 4;
    while (at + run < from.length - 5 && from[before + run] === from[at + run]) run++;
    write(at - before, run);
    at += run;
    start = at;
  }
  at = from.length;
  write(0, 0);
  return out;
}
