'use client';

import { useContext } from 'react';
import { ToastContext } from '@/components/ui/Toast';

export function useToast() {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast debe usarse dentro de ToastProvider');
  return show;
}
