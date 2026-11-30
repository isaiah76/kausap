import { AlertTriangle } from "lucide-react";

interface ErrorStateProps {
  title?: string;
  error?: unknown;
  onRetry?: () => void;
}

export function ErrorState({ title = "Something went wrong", error, onRetry }: ErrorStateProps) {
  const message = error instanceof Error ? error.message : "Please try again.";
  return (
    <div className="dash-error-state" role="alert">
      <div className="dash-empty-icon">
        <AlertTriangle size={20} />
      </div>
      <h4>{title}</h4>
      <p>{message}</p>
      {onRetry && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
