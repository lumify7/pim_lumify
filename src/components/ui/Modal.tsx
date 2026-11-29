'use client';

import { useEffect } from 'react';

/** Modal de la maqueta (.modal-backdrop / .modal-panel). */
export function Modal({
  open, onClose, title, subtitle, children, footer, width = 620, borderColor,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
  borderColor?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <div className={open ? 'modal-backdrop open' : 'modal-backdrop'} onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      aria-hidden={!open}>
      <div className="modal-panel" role="dialog" aria-modal="true" aria-label={title}
        style={{ width, ...(borderColor ? { borderColor } : {}) }}>
        <div className="modal-header">
          <div>
            <div className="modal-title">{title}</div>
            {subtitle && <div className="modal-subtitle">{subtitle}</div>}
          </div>
          <button className="modal-close" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>
        <div className="modal-body">{open ? children : null}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}
