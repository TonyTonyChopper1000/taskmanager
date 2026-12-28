"use client";

import { CircleAlert, X } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

type Toast = { id: number; message: string; tone: "info" | "error"; action?: { label: string; run: () => void } };
type ShowToast = (toast: Omit<Toast, "id">) => void;

const ToastContext = createContext<ShowToast>(() => {});
export const useToast = () => useContext(ToastContext);

const VISIBLE_FOR = 8_000;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);

  const show = useCallback<ShowToast>(
    (toast) => {
      const id = nextId.current++;
      setToasts((all) => [...all.slice(-2), { ...toast, id }]);
      // Errors stay until someone deals with them.
      if (toast.tone === "info") setTimeout(() => dismiss(id), VISIBLE_FOR);
    },
    [dismiss],
  );

  return (
    <ToastContext value={useMemo(() => show, [show])}>
      {children}
      {/* pointer-events stay on the toasts so they work above an open drawer */}
      <div
        data-toasts
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-20 z-[70] flex flex-col items-center gap-2 md:bottom-6"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === "error" ? "alert" : undefined}
            className="pointer-events-auto flex max-w-lg animate-fade-in items-center gap-2 rounded-panel bg-ink py-2 pr-2 pl-4 text-[0.9375rem] text-white shadow-lift"
          >
            {t.tone === "error" && <CircleAlert aria-hidden className="size-4 shrink-0" />}
            <p className="min-w-0 py-1 break-words">{t.message}</p>
            {t.action && (
              <button
                type="button"
                className="ml-1 min-h-9 shrink-0 rounded-lg px-3 font-medium underline underline-offset-4 hover:bg-white/15 focus-visible:outline-white"
                onClick={() => {
                  dismiss(t.id);
                  t.action!.run();
                }}
              >
                {t.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss"
              className="flex size-9 shrink-0 items-center justify-center rounded-lg hover:bg-white/15 focus-visible:outline-white"
              onClick={() => dismiss(t.id)}
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext>
  );
}
