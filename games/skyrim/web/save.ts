import { unpackBlock } from "../../shared/web/lz4";
import type { Saved } from "./types";

/** The layout was compared with the reader in @gsrjs/skyrim (MIT). A save begins with this word, a header, and a picture of where the player stood. */
const MAGIC = "TESV_SAVEGAME";
/** The Special Edition's saves have this version or a later one. Older ones aren't packed, and their picture has no transparency. */
const SPECIAL = 12;
/** No save is this large. A damaged file could claim any size. */
const LIMIT = 512 * 1024 * 1024;

class Reader {
  at = 0;
  readonly #view: DataView;
  readonly #bytes: Uint8Array;
  constructor(bytes: Uint8Array) { this.#bytes = bytes; this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); }
  /** Moves on, and refuses to read past the end. */
  #step(n: number): number {
    if (n < 0 || this.at + n > this.#bytes.length) throw new Error("cut off");
    this.at += n;
    return this.at - n;
  }
  byte(): number { return this.#view.getUint8(this.#step(1)); }
  short(): number { return this.#view.getUint16(this.#step(2), true); }
  long(): number { return this.#view.getUint32(this.#step(4), true); }
  signed(): number { return this.#view.getInt32(this.#step(4), true); }
  take(n: number): Uint8Array { const from = this.#step(n); return this.#bytes.subarray(from, from + n); }
  rest(): Uint8Array { return this.#bytes.subarray(this.at); }
  /** Names are in the encoding of the game's language, which the file doesn't tell. */
  text(): string {
    const raw = this.take(this.short());
    try { return new TextDecoder("utf-8", { fatal: true }).decode(raw); } catch { return new TextDecoder("windows-1252").decode(raw); }
  }
}

async function unpacked(how: number, packed: Uint8Array, size: number): Promise<Uint8Array> {
  if (how === 0) return packed;
  if (how === 1) return new Uint8Array(await new Response(new Blob([new Uint8Array(packed)]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer());
  if (how !== 2 || size > LIMIT) throw new Error("unknown form");
  const out = new Uint8Array(size);
  if (unpackBlock(packed, out, 0, size) !== size) throw new Error("cut off");
  return out;
}

/** The numbers on the game's own page of statistics, by their English names. */
function statistics(body: Uint8Array): Record<string, number> {
  const r = new Reader(body), out: Record<string, number> = {};
  r.byte();
  r.take(r.long());  // The names of the add-ons and mods, which TrailNet has no use for.
  // A table with six places in the file, then how many parts of each kind there are, and room for more.
  r.take(6 * 4);
  const parts = r.long();
  r.take(3 * 4 + 60);
  for (let n = 0; n < parts; n++) {
    const kind = r.long(), part = new Reader(r.take(r.long()));
    if (kind !== 0) continue;
    for (let left = part.long(); left > 0; left--) {
      const name = part.text();
      part.byte();
      out[name] = part.signed();
    }
    return out;
  }
  return out;
}

/** Reads who the player is and what they've done. Null when the file isn't a save, or is damaged. */
export async function readSave(bytes: Uint8Array): Promise<Saved | null> {
  try {
    const r = new Reader(bytes);
    if (new TextDecoder().decode(r.take(MAGIC.length)) !== MAGIC) return null;
    const length = r.long(), end = r.at + length, version = r.long();
    r.long();
    const name = r.text(), level = r.long(), location = r.text();
    r.text();
    r.text();
    r.take(2 + 4 + 4 + 8);
    const wide = r.long(), high = r.long(), special = version >= SPECIAL, how = special ? r.short() : 0;
    r.at = end;
    r.take(wide * high * (special ? 4 : 3));
    const size = special ? r.long() : 0, body = special ? await unpacked(how, r.take(r.long()), size) : r.rest();
    return { name, level, location, stats: statistics(body) };
  } catch {
    return null;
  }
}
