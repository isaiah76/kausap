import type { ReactNode } from "react";

/**
 * Fades its children in (opacity only: moving it made fixed layouts jump). Give it a `key` that changes with the route so the
 * animation replays on every page switch (fade-in only, there is no exit animation).
 */
export function PageFade({ children }: { children: ReactNode }) {
  return <div className="page-fade">{children}</div>;
}
