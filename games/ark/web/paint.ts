/** The parts of a mask, in the order of a creature's six colours: red, green, blue, cyan, yellow and magenta. */
const PARTS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 1, 1], [1, 1, 0], [1, 0, 1]] as const;

/** Colours the grey picture where the mask says so. A mask's pixel can lie between two parts, and then both count for their share. */
export function paint(grey: Uint8ClampedArray, mask: Uint8ClampedArray, colours: string[]): void {
  const inks = colours.map((c) => (c ? [1, 3, 5].map((at) => parseInt(c.slice(at, at + 2), 16) / 255) : null));
  for (let i = 0; i < grey.length; i += 4) {
    if (grey[i + 3] === 0) continue;
    const [r, g, b] = [mask[i]! / 255, mask[i + 1]! / 255, mask[i + 2]! / 255];
    PARTS.forEach((part, n) => {
      const ink = inks[n];
      // As much of this part as all of its channels have, minus what its other channels have.
      const at = [r, g, b], share = Math.min(...at.filter((_, c) => part[c] === 1)) - Math.max(0, ...at.filter((_, c) => part[c] === 0));
      if (!ink || share <= 0) return;
      for (let c = 0; c < 3; c++) {
        const v = grey[i + c]! / 255, on = ink[c]!, over = v < 0.5 ? 2 * v * on : 1 - 2 * (1 - v) * (1 - on);
        grey[i + c] = 255 * (v + (over - v) * share);
      }
    });
  }
}
