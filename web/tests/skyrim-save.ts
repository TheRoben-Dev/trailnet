/** A made-up Skyrim save, in the form the Special Edition writes, or an older one without packing. */
export interface MadeUp { name?: string; level?: number; location?: string; stats?: Record<string, number>; version?: number; packing?: 0 | 1 | 2; zlib?: (body: Uint8Array) => Uint8Array }

const long = (n: number): number[] => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const text = (s: string | Uint8Array): number[] => { const b = typeof s === "string" ? new TextEncoder().encode(s) : s; return [b.length & 255, b.length >> 8, ...b]; };

/** One LZ4 block that only has literals. */
function literals(from: number[]): number[] {
  const out = [Math.min(from.length, 15) << 4];
  if (from.length >= 15) { let n = from.length - 15; for (; n >= 255; n -= 255) out.push(255); out.push(n); }
  return [...out, ...from];
}

export function madeUpSkyrimSave({ name = "Made-up Maren", level = 27, location = "Made-up Inn", stats = {}, version = 12, packing = 2, zlib }: MadeUp = {}): Uint8Array {
  const special = version >= 12;
  const header = [...long(version), ...long(3), ...text(name), ...long(level), ...text(location), ...text("027.11.30"), ...text("NordRace"), 1, 0, ...long(0), ...long(0), ...long(0), ...long(0), ...long(2), ...long(1), ...(special ? [packing, 0] : [])];
  const numbers = [...long(Object.keys(stats).length), ...Object.entries(stats).flatMap(([k, v]) => [...text(k), 0, ...long(v)])];
  const plugins = [1, ...text("Skyrim.esm")];
  // Six places in the file, how many parts of each kind there are, room for more, and then the parts. The first isn't the one with the numbers.
  const body = [78, ...long(plugins.length), ...plugins, ...Array(24).fill(0) as number[], ...long(2), ...long(0), ...long(0), ...long(0), ...Array(60).fill(0) as number[],
    ...long(1), ...long(3), 9, 9, 9, ...long(0), ...long(numbers.length), ...numbers];
  const packed = packing === 2 ? literals(body) : packing === 1 && zlib ? [...zlib(new Uint8Array(body))] : body;
  const picture = Array(2 * (special ? 4 : 3)).fill(7) as number[];
  return new Uint8Array([...new TextEncoder().encode("TESV_SAVEGAME"), ...long(header.length), ...header, ...picture, ...(special ? [...long(body.length), ...long(packed.length), ...packed] : body)]);
}
