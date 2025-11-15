"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

type ToastVariant = "default" | "success" | "destructive";

type ToastOptions = {
  title?: string;
  description?: string;
  variant?: ToastVariant;
  duration?: number;
};

type ToastRecord = ToastOptions & { id: string };

type ToastContextValue = {
  toast: (options: ToastOptions) => void;
  dismiss: (id: string) => void;
};

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const createId = () => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2);
};

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((toastItem) => toastItem.id !== id));
    const existingTimer = timersRef.current[id];
    if (existingTimer) {
      clearTimeout(existingTimer);
      delete timersRef.current[id];
    }
  }, []);

  const toast = useCallback(
    (options: ToastOptions) => {
      const id = createId();
      setToasts((prev) => [
        ...prev,
        { ...options, id, variant: options.variant ?? "default" },
      ]);
      const timer = setTimeout(() => dismiss(id), options.duration ?? 4000);
      timersRef.current[id] = timer;
    },
    [dismiss],
  );

  const value = useMemo(
    () => ({
      toast,
      dismiss,
    }),
    [toast, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-xs flex-col gap-2 sm:bottom-6 sm:right-6">
        {toasts.map((toastItem) => (
          <div
            key={toastItem.id}
            className={cn(
              "pointer-events-auto rounded-lg border bg-card p-4 shadow-lg transition-all",
              toastItem.variant === "destructive"
                ? "border-destructive/60 bg-destructive/20"
                : toastItem.variant === "success"
                  ? "border-emerald-500/50 bg-emerald-500/15"
                  : "border-border/60",
            )}
          >
            {toastItem.title ? (
              <p className="text-sm font-semibold text-foreground">
                {toastItem.title}
              </p>
            ) : null}
            {toastItem.description ? (
              <p className="mt-1 text-sm text-muted-foreground">
                {toastItem.description}
              </p>
            ) : null}
            <button
              className="mt-3 text-xs font-medium text-primary underline-offset-4 hover:underline"
              onClick={() => dismiss(toastItem.id)}
              type="button"
            >
              Dismiss
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
};


