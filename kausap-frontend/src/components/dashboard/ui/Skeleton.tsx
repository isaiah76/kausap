import type { CSSProperties } from "react";

interface SkeletonProps {
  width?: number | string;
  height?: number | string;
  circle?: boolean;
  style?: CSSProperties;
}

/** A pulsing placeholder block shown while data loads. */
export function Skeleton({ width = "100%", height = 14, circle = false, style }: SkeletonProps) {
  return (
    <span
      className={`dash-skeleton ${circle ? "dash-skeleton-circle" : ""}`.trim()}
      style={{ width, height, ...style }}
      aria-hidden="true"
    />
  );
}

/** Announces the loading state to screen readers; wrap a group of Skeletons in it. */
export function SkeletonGroup({
  label = "Loading",
  className = "dash-skeleton-stack",
  children,
}: {
  label?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className} role="status" aria-busy="true" aria-label={label}>
      {children}
    </div>
  );
}
