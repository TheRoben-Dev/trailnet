/** What the first bytes of a PC save say. The rest of the file is encrypted, and TrailNet doesn't open it. */
export interface Save { title: string; percent: number }

/** A version of 1, then the name the game shows in its list of saves, as UTF-16 text that ends with a zero. */
export const HEADER = 0x104;
export function readSave(bytes: Uint8Array): Save | null {
  if (bytes.length < HEADER || bytes[0] !== 0 || bytes[1] !== 0 || bytes[2] !== 0 || bytes[3] !== 1) return null;
  const text = new TextDecoder("utf-16le").decode(bytes.subarray(4, HEADER)).split("\0")[0]!;
  // The last mission and the percentage, as in "Hang Ten (54.3%)". Whatever comes before or after them is left out.
  const match = /^(?:\([^)]*\)\s*)?(.+?)\s*\((\d{1,3}(?:[.,]\d+)?)\s*%\)/.exec(text);
  const percent = match ? Number(match[2]!.replace(",", ".")) : NaN;
  return match && percent <= 100 ? { title: match[1]!, percent } : null;
}
