'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

/**
 * Destino de las invitaciones enviadas por email desde Supabase: el enlace
 * llega con la sesión en el fragmento (#access_token=…). La guardamos,
 * activamos al usuario invitado y le llevamos a elegir su contraseña.
 */
export default function ConfirmPage() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const query = new URLSearchParams(window.location.search);
      const next = query.get('next')?.startsWith('/') && !query.get('next')?.startsWith('//') ? query.get('next')! : '/restablecer';
      if (hash.get('error_description') || hash.get('error')) {
        setError('El enlace no es válido o ha caducado. Pide que te envíen una nueva invitación.');
        return;
      }
      const access_token = hash.get('access_token');
      const refresh_token = hash.get('refresh_token');
      if (!access_token || !refresh_token) {
        setError('Enlace incompleto. Ábrelo de nuevo desde el email.');
        return;
      }
      const supabase = createClient();
      const { error } = await supabase.auth.setSession({ access_token, refresh_token });
      if (error) {
        setError('El enlace no es válido o ha caducado. Pide que te envíen una nueva invitación.');
        return;
      }
      await supabase.rpc('touch_last_access');
      window.history.replaceState(null, '', window.location.pathname); // quita los tokens de la URL
      window.location.replace(next);
    })();
  }, []);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div className="panel" style={{ maxWidth: 420, textAlign: 'center' }}>
        {error ? (
          <>
            <div className="panel-title" style={{ justifyContent: 'center' }}>No se ha podido completar el acceso</div>
            <p className="activity-time" style={{ marginBottom: 14 }}>{error}</p>
            <Link className="btn-primary" href="/login">Ir al inicio de sesión</Link>
          </>
        ) : (
          <p className="activity-time">Verificando tu invitación…</p>
        )}
      </div>
    </div>
  );
}
