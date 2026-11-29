import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth/AuthShell';
import { getSession } from '@/lib/auth';

export const metadata: Metadata = { title: 'Acceso no disponible' };

export default async function BlockedPage() {
  const session = await getSession();
  if (session.status === 'anonymous') redirect('/login');
  if (session.status === 'ok') redirect('/dashboard');

  return (
    <AuthShell title="Acceso no disponible" subtitle={session.email}>
      <div className="login-hint">
        <div className="hint-dot" style={{ background: 'var(--warning)' }} />
        <div>
          Tu usuario está inactivo o el espacio de tu empresa está suspendido.
          Contacta con el administrador de tu empresa o con el soporte de Lumify.
        </div>
      </div>
      <form action="/auth/signout" method="post">
        <button className="btn-login" type="submit">Cerrar sesión</button>
      </form>
    </AuthShell>
  );
}
