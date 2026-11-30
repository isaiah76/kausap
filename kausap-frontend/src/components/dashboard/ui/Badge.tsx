import type { ReactNode } from "react";

const VARIANT_CLASS = {
  neutral: "dash-badge-neutral",
  brand: "dash-badge-brand",
  success: "dash-badge-success",
  danger: "dash-badge-danger",
  info: "dash-badge-info",
};

export type BadgeVariant = keyof typeof VARIANT_CLASS;

export function Badge({
  variant = "neutral",
  children,
}: {
  variant?: BadgeVariant;
  children: ReactNode;
}) {
  return <span className={`dash-badge ${VARIANT_CLASS[variant] || VARIANT_CLASS.neutral}`}>{children}</span>;
}
