import { AlertTriangle } from "lucide-react";
import { Modal } from "./Modal";

import type { ReactNode } from "react";

export interface ConfirmOptions {
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export function ConfirmDialog({
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmOptions & { onConfirm: () => void; onCancel: () => void }) {
  return (
    <Modal onDismiss={onCancel} labelledBy="dash-confirm-title">
      <div className={`dash-confirm-icon ${danger ? "danger" : ""}`}>
        <AlertTriangle size={20} />
      </div>
      <h3 id="dash-confirm-title">{title}</h3>
      {description && <p>{description}</p>}
      <div className="dash-confirm-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button
          type="button"
          className={`btn btn-sm ${danger ? "btn-danger" : "btn-primary"}`}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
