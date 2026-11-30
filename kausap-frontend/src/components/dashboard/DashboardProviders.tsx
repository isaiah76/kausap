import type { ReactNode } from "react";
import { ToastProvider } from "../../context/ToastContext";
import { ConfirmProvider } from "../../context/ConfirmContext";
import { SocketProvider } from "../../context/SocketContext";
import { ToastStack } from "./ui/Toast";

export function DashboardProviders({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <SocketProvider>
          {children}
          <ToastStack />
        </SocketProvider>
      </ConfirmProvider>
    </ToastProvider>
  );
}
