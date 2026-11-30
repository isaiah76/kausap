import { useState, type ReactNode } from "react";

// Lightweight, dependency-free SVG charts for the dashboard. Styled in the
// spirit of Bklit UI's composable chart components (plain SVG primitives,
// themed entirely off CSS variables, no baked-in color) — that package is a
// shadcn registry add (`npx shadcn add @bklit/...`), which needs a network
// connection and a shadcn/ui setup this project doesn't have yet. If you add
// shadcn + Bklit UI later, these can be swapped 1:1 using the same
// `data={[{ label, value }]}` shape.

const VB_W = 300;
const VB_H = 150;
const PAD_TOP = 12;
const PAD_BOTTOM = 24;
const PLOT_H = VB_H - PAD_TOP - PAD_BOTTOM;

export interface ChartDatum {
  label: string;
  value: number;
}

export function BarChart({
  data,
  color = "var(--brand)",
  ariaLabel,
}: {
  data: ChartDatum[];
  color?: string;
  ariaLabel?: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const slot = VB_W / (data.length || 1);
  const barWidth = slot * 0.5;

  return (
    <div className="dash-chart">
      <svg
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        className="dash-chart-svg"
        preserveAspectRatio="none"
        role="img"
        aria-label={ariaLabel || "Bar chart"}
      >
        {[0, 0.5, 1].map((f) => (
          <line
            key={f}
            x1={0}
            x2={VB_W}
            y1={PAD_TOP + PLOT_H * f}
            y2={PAD_TOP + PLOT_H * f}
            className="dash-chart-grid"
          />
        ))}

        {data.map((d, i) => {
          const h = max > 0 ? (d.value / max) * PLOT_H : 0;
          const x = i * slot + (slot - barWidth) / 2;
          const y = PAD_TOP + PLOT_H - h;
          const isDim = hovered !== null && hovered !== i;

          return (
            <g
              key={d.label + i}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
            >
              <rect
                x={x}
                y={PAD_TOP}
                width={barWidth}
                height={PLOT_H}
                fill="transparent"
              />
              <rect
                className="dash-chart-bar"
                x={x}
                y={y}
                width={barWidth}
                height={Math.max(h, d.value > 0 ? 3 : 1)}
                rx={3}
                fill={color}
                opacity={isDim ? 0.35 : 1}
              />
              <text
                x={x + barWidth / 2}
                y={VB_H - 8}
                textAnchor="middle"
                className="dash-chart-axis-label"
              >
                {d.label}
              </text>
              <title>{`${d.label}: ${d.value}`}</title>
            </g>
          );
        })}
      </svg>
      <div className="dash-chart-tooltip">
        {hovered !== null ? (
          <>
            {data[hovered].label}: <strong>{data[hovered].value}</strong>
          </>
        ) : (
          "\u00A0"
        )}
      </div>
    </div>
  );
}

export function RingChart({
  percent,
  size = 104,
  strokeWidth = 10,
  color = "var(--brand)",
  label,
  sublabel,
}: {
  percent?: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  label?: ReactNode;
  sublabel?: string;
}) {
  const p = Math.max(0, Math.min(100, percent || 0));
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const dash = (p / 100) * circumference;

  return (
    <div
      className="dash-ring-chart"
      style={{ width: size, height: size }}
      role="img"
      aria-label={sublabel ? `${sublabel}: ${Math.round(p)}%` : `${Math.round(p)}%`}
    >
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--overlay-lg)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={`${dash} ${circumference - dash}`}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: "stroke-dasharray 0.4s ease" }}
        />
      </svg>
      <div className="dash-ring-chart-center">
        <span className="dash-ring-chart-value">
          {label ?? `${Math.round(p)}%`}
        </span>
        {sublabel && <span className="dash-ring-chart-sublabel">{sublabel}</span>}
      </div>
    </div>
  );
}
