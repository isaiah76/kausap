import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";
import { useToastList } from "../../../context/ToastContext";

const ICONS: Record<string, typeof Info> = {
  success: CheckCircle2,
  danger: AlertTriangle,
  info: Info,
  neutral: Info,
};

export function ToastStack() {
  const { toasts, dismiss } = useToastList();

  if (toasts.length === 0) return null;

  return (
    <div className="dash-toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => {
        const Icon = ICONS[t.variant] || Info;
        return (
          <div key={t.id} className={`dash-toast dash-toast-${t.variant}`}>
            <Icon size={16} />
            <span>{t.message}</span>
            <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)}>
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
