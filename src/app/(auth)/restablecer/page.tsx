import type { Metadata } from 'next';
import { AuthShell } from '@/components/auth/AuthShell';
import { ResetPasswordForm } from '@/components/auth/ResetPasswordForm';

export const metadata: Metadata = { title: 'Nueva contraseña' };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ temporal?: string }> }) {
  const { temporal } = await searchParams;
  return (
    <AuthShell title="Nueva contraseña"
      subtitle={temporal ? 'Has entrado con una contraseña temporal. Elige la tuya para continuar.' : 'Elige una contraseña segura para tu cuenta'}>
      <ResetPasswordForm />
    </AuthShell>
  );
}
