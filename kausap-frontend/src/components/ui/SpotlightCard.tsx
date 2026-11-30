/**
 * Wraps a card with a static hover highlight (a centered radial glow
 * defined in index.css). Previously tracked the cursor position to
 * move the glow with the pointer.
 */
import type { ReactNode } from "react";

export function SpotlightCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`spotlight-card ${className}`}>{children}</div>;
}
