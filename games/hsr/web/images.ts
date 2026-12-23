/** The only place in the web app that knows where game images are. Return undefined to show none. */
export type ImageKind = "character" | "preview" | "cone" | "set" | "item";

export function image(kind: ImageKind, id: string): string | undefined {
  return `/data/assets/hsr/${kind}/${id}.png`;
}
