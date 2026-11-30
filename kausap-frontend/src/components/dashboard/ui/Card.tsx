import type { HTMLAttributes, ReactNode } from "react";

export function Card({ className = "", children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`dash-card ${className}`.trim()} {...rest}>
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="dash-stat-card">
      <span className="dash-stat-label">{label}</span>
      <span className="dash-stat-value">{value}</span>
      {hint && <span className="dash-stat-hint">{hint}</span>}
    </div>
  );
}
