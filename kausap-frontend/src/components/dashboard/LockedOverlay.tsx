import { Lock } from "lucide-react";

interface LockedOverlayProps {
  title: string;
  description: string;
  onUpgrade: () => void;
}

export function LockedOverlay({ title, description, onUpgrade }: LockedOverlayProps) {
  return (
    <div className="dash-locked-overlay">
      <div className="dash-locked-modal" role="dialog" aria-label={title}>
        <div className="dash-locked-icon">
          <Lock size={22} />
        </div>
        <h3>{title}</h3>
        <p>{description}</p>
        <button type="button" className="btn btn-primary" onClick={onUpgrade}>
          Upgrade to Pro
        </button>
      </div>
    </div>
  );
}
