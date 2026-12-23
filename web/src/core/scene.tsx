import type { JSX } from "preact";

/** Which light the page is in, from the clock on this device. */
export function light(hour = new Date().getHours()): "dawn" | "day" | "dusk" | "night" {
  return hour < 5 || hour >= 21 ? "night" : hour < 9 ? "dawn" : hour < 17 ? "day" : "dusk";
}

/** Slow, soft colour behind the top of the page, with nothing in it to recognise. Decoration only. */
export function Scene(): JSX.Element {
  return <div class={`scene ${light()}`} aria-hidden="true"><i /><i /><i /><i /></div>;
}
