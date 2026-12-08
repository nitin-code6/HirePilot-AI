import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

type ToastKind = 'success' | 'error' | 'info';

interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastContextType {
  notify: (message: string, kind?: ToastKind) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

const STYLES: Record<ToastKind, { box: string; icon: React.ElementType }> = {
  success: { box: 'border-emerald-200 bg-white text-stone-800 [&>svg]:text-emerald-600', icon: CheckCircle2 },
  error: { box: 'border-rose-200 bg-white text-stone-800 [&>svg]:text-rose-600', icon: AlertTriangle },
  info: { box: 'border-stone-200 bg-white text-stone-800 [&>svg]:text-brand-600', icon: Info },
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = nextId.current++;
    setToasts((list) => [...list.slice(-3), { id, kind, message }]);
    window.setTimeout(() => dismiss(id), kind === 'error' ? 7000 : 4000);
  }, [dismiss]);

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div
        className="fixed bottom-4 right-4 left-4 sm:left-auto z-[60] flex flex-col gap-2 sm:w-96"
        role="status"
        aria-live="polite"
      >
        {toasts.map((t) => {
          const { box, icon: Icon } = STYLES[t.kind];
          return (
            <div key={t.id} className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-lift ${box}`}>
              <Icon className="w-4 h-4 mt-0.5 shrink-0" />
              <p className="flex-1 break-words">{t.message}</p>
              <button onClick={() => dismiss(t.id)} aria-label="Dismiss notification" className="opacity-70 hover:opacity-100">
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = (): ToastContextType => {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return ctx;
};
