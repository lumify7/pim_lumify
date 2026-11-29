import type { Metadata } from 'next';
import { AuthShell } from '@/components/auth/AuthShell';
import { ResetPasswordForm } from '@/components/auth/ResetPasswordForm';

export const metadata: Metadata = { title: 'Nueva contraseña' };

export default function ResetPage() {
  return (
    <AuthShell title="Nueva contraseña" subtitle="Elige una contraseña segura para tu cuenta">
      <ResetPasswordForm />
    </AuthShell>
  );
}
