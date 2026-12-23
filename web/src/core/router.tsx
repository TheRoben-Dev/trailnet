import type { ComponentChildren, JSX } from "preact";
import { useEffect, useState } from "preact/hooks";

const listeners = new Set<() => void>();

export function navigate(to: string, replace = false, from?: Element): void {
  const moved = new URL(to, location.href).pathname !== location.pathname;
  history[replace ? "replaceState" : "pushState"](null, "", to);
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
addEventListener("popstate", () => { for (const l of listeners) l(); });

export function usePath(): string {
  const [path, set] = useState(location.pathname);
  useEffect(() => {
    const update = (): void => set(location.pathname);
    listeners.add(update);
    return () => void listeners.delete(update);
  }, []);
  return path;
}

export function A({ to, children, ...rest }: {
  to: string; children: ComponentChildren; class?: string; "aria-label"?: string; "aria-current"?: "page" | undefined;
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
