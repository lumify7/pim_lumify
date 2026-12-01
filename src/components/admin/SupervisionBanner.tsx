'use client';

import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';

/** Aviso fijo mientras el superadmin está dentro del espacio de un cliente. */
export function SupervisionBanner() {
  const user = useCurrentUser();
  const [busy, setBusy] = useState(false);
  if (!user.supervising) return null;

  async function exit() {
    setBusy(true);
    await createClient().rpc('stop_supervision');
    // Recarga completa: todos los datos en memoria pertenecen a la empresa supervisada
    window.location.assign(`/admin/empresas/${user.supervising!.id}`);
  }

  return (
    <div role="status" style={{
      display: 'flex', alignItems: 'center', gap: 12, padding: '8px 18px', fontSize: 13,
      background: 'rgba(245,158,11,0.12)', borderBottom: '1px solid rgba(245,158,11,0.35)', color: 'var(--warning)',
    }}>
      <span>👁</span>
      <span style={{ flex: 1 }}>
        <strong>Modo supervisión</strong> · Estás en el espacio de <strong>{user.supervising.name}</strong>
        {user.supervising.status !== 'active' && ' (empresa suspendida)'}. Todo lo que hagas se aplica a esta empresa y queda registrado.
      </span>
      <button className="btn-secondary" style={{ fontSize: 12, padding: '5px 12px' }} disabled={busy} onClick={exit}>
        {busy ? 'Saliendo…' : 'Salir de la supervisión'}
      </button>
    </div>
  );
}
