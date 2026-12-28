/** Unpacks one LZ4 block into `out` from `at` on, and returns where it ended. A block may copy from the ones before it only if it says so, and these never do. */
export function unpackBlock(from: Uint8Array, out: Uint8Array, at: number, end: number): number {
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
