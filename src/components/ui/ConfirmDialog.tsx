'use client';

import { Modal } from '@/components/ui/Modal';

export function ConfirmDialog({
  open, title, message, confirmLabel = 'Eliminar', danger = true, busy, onConfirm, onCancel,
}: {
  open: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title} width={440}
      borderColor={danger ? 'rgba(239,68,68,0.3)' : undefined}
      footer={
        <>
          <button className="btn-secondary" onClick={onCancel} disabled={busy}>Cancelar</button>
          <button className={danger ? 'btn-danger' : 'btn-primary'} onClick={onConfirm} disabled={busy}>
            {busy ? 'Procesando…' : confirmLabel}
          </button>
        </>
      }>
      <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>{message}</div>
    </Modal>
  );
}
