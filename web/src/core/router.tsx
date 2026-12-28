import type { ComponentChildren, JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import { switchFirst } from "./updates";

const listeners = new Set<() => void>();
let visits = 0;
let last = location.pathname;
/** Counts a visit the moment the address changes. The page itself may be drawn later, or never if the player turns back. */
function arrive(): void {
  if (location.pathname !== last) visits++;
  last = location.pathname;
}

export function navigate(to: string, replace = false, from?: Element): void {
  const moved = new URL(to, location.href).pathname !== location.pathname;
  history[replace ? "replaceState" : "pushState"](null, "", to);
  arrive();
  const wait = moved ? switchFirst() : null;
  if (wait) void wait.then(() => draw(moved, from));
  else draw(moved, from);
}

function draw(moved: boolean, from?: Element): void {
  const show = (): void => {
    for (const l of listeners) l();
    scrollTo({ top: 0, behavior: "instant" });
  };
  if (!moved || document.hidden || !("startViewTransition" in document) || matchMedia("(prefers-reduced-motion: reduce)").matches) { show(); return; }
  // A picture marked data-morph grows into the .hero-art of the page it opens.
  const picture = document.querySelector(".hero-art") ? null : from?.querySelector<HTMLElement>("[data-morph]");
  if (picture) picture.style.viewTransitionName = "art";
  const transition = document.startViewTransition(async () => {
    if (picture) picture.style.viewTransitionName = "";
    show();
    await new Promise((done) => setTimeout(done)); // Preact renders in the meantime.
  });
  transition.ready.catch(() => undefined); // Skipped, for example by the next navigation. The page still changes.
}
addEventListener("popstate", () => { arrive(); for (const l of listeners) l(); });

function useNow<T>(read: () => T): T {
  const [value, set] = useState(read);
  useEffect(() => {
    const update = (): void => set(read);
    listeners.add(update);
    return () => void listeners.delete(update);
  }, []);
  return value;
}
export const usePath = (): string => useNow(() => location.pathname);
/** A number that is different for every visit to a page, also when it's the same page again. */
export const useVisit = (): number => useNow(() => visits);

export function A({ to, children, ...rest }: {
  to: string; children: ComponentChildren; class?: string | undefined; "aria-label"?: string; "aria-current"?: "page" | undefined;
}): JSX.Element {
  return (
    <a
      href={to}
      {...rest}
      onClick={(e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(to, false, e.currentTarget);
      }}
    >
      {children}
    </a>
  );
}
