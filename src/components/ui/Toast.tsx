'use client';
import { CrossIcon } from '@/components/icons';
import { useEffect, useState } from 'react';

type ToastType = 'success' | 'error' | 'info';
interface ToastData { id: string; type: ToastType; message: string; }

let toastFn: ((t: ToastType, m: string) => void) | null = null;
export const toast = (type: ToastType, message: string) => toastFn?.(type, message);

export function ToastContainer() {
  const [toasts, setToasts] = useState<ToastData[]>([]);

  useEffect(() => {
    toastFn = (type, message) => {
      const id = Math.random().toString(36).substring(7);
      setToasts((t) => [...t, { id, type, message }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-x-4 top-20 z-[60] flex flex-col gap-2 sm:inset-x-auto sm:left-6 sm:w-96" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.type === 'error' ? 'alert' : 'status'}
          className={`pointer-events-auto flex items-center gap-3 rounded-md px-4 py-2 font-semibold text-white ${t.type === 'error' ? 'bg-stamp' : 'bg-ink'}`}
        >
          <span className="flex-1 text-[0.9375rem]">{t.message}</span>
          <button onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))} className="grid size-11 place-items-center" aria-label="إغلاق">
            <CrossIcon size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
