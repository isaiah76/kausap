interface AvatarProps {
  src?: string | null;
  name?: string | null;
  size?: number;
}

export function Avatar({ src, name, size = 32 }: AvatarProps) {
  const initial = (name || "?").trim().charAt(0).toUpperCase() || "?";

  if (src) {
    return (
      <img
        src={src}
        alt={name || "Avatar"}
        className="dash-avatar"
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <div className="dash-avatar dash-avatar-fallback" style={{ width: size, height: size }}>
      {initial}
    </div>
  );
}
