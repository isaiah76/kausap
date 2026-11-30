export function Spinner({ size = 14 }: { size?: number }) {
  return <span className="dash-spinner" style={{ width: size, height: size }} aria-hidden="true" />;
}
