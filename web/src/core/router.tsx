import type { ComponentChildren, JSX } from "preact";
import { useEffect, useState } from "preact/hooks";

const listeners = new Set<() => void>();

export function navigate(to: string, replace = false): void {
  history[replace ? "replaceState" : "pushState"](null, "", to);
  for (const l of listeners) l();
  scrollTo(0, 0);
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
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}
