export function ProgressBar({ percent, tone = "brand" }: { percent?: number; tone?: string }) {
  const clamped = Math.max(0, Math.min(100, percent || 0));

  return (
    <div className="dash-progress-track">
      {/* width is genuinely dynamic data, not a design decision — the one
          legitimate place for an inline style in this codebase. */}
      <div className={`dash-progress-fill dash-progress-${tone}`} style={{ width: `${clamped}%` }} />
    </div>
  );
}
