import type { ComponentChildren, JSX } from "preact";
import { useEffect, useRef } from "preact/hooks";

/** Which light the page is in, from the clock on this device. */
export function light(hour = new Date().getHours()): "dawn" | "day" | "dusk" | "night" {
  return hour < 5 || hour >= 21 ? "night" : hour < 9 ? "dawn" : hour < 17 ? "day" : "dusk";
}

/** Slow, soft colour behind the top of the page, and a game's own moving lines if it has them. Decoration only. */
export function Scene({ children }: { children?: ComponentChildren }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  // Nothing moves once the page is scrolled past it, which saves battery.
  useEffect(() => {
    const watch = new IntersectionObserver((seen) => ref.current?.toggleAttribute("data-away", !seen.at(-1)!.isIntersecting));
    watch.observe(ref.current!);
    return () => watch.disconnect();
  }, []);
  return <div class={`scene ${light()}`} aria-hidden="true" ref={ref}><i /><i /><i /><i />{children}</div>;
}
