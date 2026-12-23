/** What the first bytes of a PC save say. The rest of the file is encrypted, and TrailNet doesn't open it. */
export interface Save { title: string; percent: number }

/** Four bytes, then the name the game shows in its list of saves, as UTF-16 text that ends with a zero. */
export const HEADER = 0x104;
export function readSave(bytes: Uint8Array): Save | null {
  if (bytes.length < HEADER || bytes[0] !== 0 || bytes[1] !== 0 || bytes[2] !== 0 || bytes[3] !== 4) return null;
  const text = new TextDecoder("utf-16le").decode(bytes.subarray(4, HEADER)).split("\0")[0]!;
  // "(Autosave) American Venom (84.0%) - 07/17/21 22:47:38". The first part is there only for automatic ones.
  const match = /^(?:\([^)]*\)\s*)?(.+?)\s*\((\d{1,3}(?:[.,]\d+)?)\s*%\)/.exec(text);
  const percent = match ? Number(match[2]!.replace(",", ".")) : NaN;
  return match && percent <= 100 ? { title: match[1]!, percent } : null;
}

/** Accepts a profile's address, its number, or its custom name. */
export function steamName(typed: string): string | null {
  const text = typed.trim(), link = /steamcommunity\.com\/(?:id|profiles)\/([^/?#\s]+)/i.exec(text);
  const name = link ? link[1]! : text;
  return /^[A-Za-z0-9_-]{2,32}$/.test(name) ? name : null;
}
