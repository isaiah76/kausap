import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type ToastVariant = "neutral" | "success" | "danger" | "info";

export interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
}

interface ToastOptions {
  variant?: ToastVariant;
  duration?: number;
}

export interface ToastFn {
  (message: string, options?: ToastOptions): number;
  success: (message: string, options?: ToastOptions) => number;
  error: (message: string, options?: ToastOptions) => number;
  info: (message: string, options?: ToastOptions) => number;
}

interface ToastValue {
  toasts: ToastItem[];
  toast: ToastFn;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastValue | null>(null);

let idCounter = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    clearTimeout(timers.current[id]);
    delete timers.current[id];
  }, []);

  const push = useCallback(
    (message: string, { variant = "neutral", duration = 4000 }: ToastOptions = {}) => {
      const id = ++idCounter;
      setToasts((prev) => [...prev, { id, message, variant }]);
      if (duration) {
        timers.current[id] = setTimeout(() => dismiss(id), duration);
      }
      return id;
    },
    [dismiss],
  );

  const toast = useMemo(() => {
    const fn = ((message: string, options?: ToastOptions) => push(message, options)) as ToastFn;
    fn.success = (message, options) => push(message, { variant: "success", ...options });
    fn.error = (message, options) => push(message, { variant: "danger", duration: 6000, ...options });
    fn.info = (message, options) => push(message, { variant: "info", ...options });
    return fn;
  }, [push]);

  const value = useMemo(() => ({ toasts, toast, dismiss }), [toasts, toast, dismiss]);

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}

/** For components that just want to fire a toast: `const toast = useToast();` */
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within a ToastProvider");
  return ctx.toast;
}

/** For the renderer (ToastStack) that needs the live list + dismiss handler. */
export function useToastList() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToastList must be used within a ToastProvider");
  return ctx;
}
