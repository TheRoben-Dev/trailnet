/** The only place in the web app that knows where game images are. Return undefined to show none. */
export type ImageKind = "character" | "card" | "preview" | "cone" | "set" | "item";

export function image(kind: ImageKind, id: string): string | undefined {
  // No permitted source has pictures of materials.
  return kind === "item" ? undefined : `/data/assets/zzz/${kind}/${id}.png`;
}
