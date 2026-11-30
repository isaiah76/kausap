import type { SVGProps } from "react";

export function LogoMark({
  className = "logo-mark-svg",
  size = 24,
  style,
  ...props
}: Omit<SVGProps<SVGSVGElement>, "ref"> & { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="currentColor"
      fillRule="evenodd"
      clipRule="evenodd"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={{ flexShrink: 0, display: "block", ...style }}
      aria-label="Kausap Logo"
      {...props}
    >
      <path d="M 50 2 C 76.5 2 98 23.5 98 50 C 98 76.5 76.5 98 50 98 C 40.5 98 31.8 95.2 24.5 90.4 C 17.5 94.6 8.5 97.5 3.5 98.5 C 2.2 98.8 1.2 97.4 1.8 96.3 C 4.6 90.8 7.2 82.8 6.5 75.1 C 3.7 67.8 2 59.2 2 50 C 2 23.5 23.5 2 50 2 Z M 29 43.5 a 6.5 6.5 0 1 0 0 13 a 6.5 6.5 0 0 0 0 -13 Z M 50 43.5 a 6.5 6.5 0 1 0 0 13 a 6.5 6.5 0 0 0 0 -13 Z M 71 43.5 a 6.5 6.5 0 1 0 0 13 a 6.5 6.5 0 0 0 0 -13 Z" />
    </svg>
  );
}
