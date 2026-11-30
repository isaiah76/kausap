import type { ReactNode } from "react";

interface ModalProps {
  children: ReactNode;
  onDismiss?: () => void;
  labelledBy?: string;
}

export function Modal({ children, onDismiss, labelledBy }: ModalProps) {
  return (
    <div
      className="dash-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onDismiss?.();
      }}
    >
      <div className="dash-modal" role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
        {children}
      </div>
    </div>
  );
}
