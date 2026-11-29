'use client';

import { createContext, useCallback, useState } from 'react';

type Toast = { id: number; title: string; message?: string; tone: 'info' | 'error' };
type ToastFn = (title: string, message?: string, tone?: Toast['tone']) => void;

export const ToastContext = createContext<ToastFn | null>(null);

/** Avisos flotantes con el mismo estilo que showToast() de la maqueta. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const show = useCallback<ToastFn>((title, message, tone = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, title, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 6000 : 3500);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toast-container" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={t.tone === 'error' ? 'toast toast-error' : 'toast'} role={t.tone === 'error' ? 'alert' : 'status'}>
            <div className="toast-title">{t.title}</div>
            {t.message && <div className="toast-msg">{t.message}</div>}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
