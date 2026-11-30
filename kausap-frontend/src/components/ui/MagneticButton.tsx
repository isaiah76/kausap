/**
 * Primary CTA link/button. Previously drifted toward the cursor on
 * hover; now a plain, predictable control with a simple hover state.
 */
import type { MouseEventHandler, ReactNode } from "react";

interface MagneticButtonProps {
  children: ReactNode;
  className?: string;
  href?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
}

export function MagneticButton({ children, className = "", href = "#", onClick }: MagneticButtonProps) {
  return (
    <a href={href} onClick={onClick} className={`magnetic ${className}`}>
      {children}
    </a>
  );
}
