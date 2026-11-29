import { Suspense } from 'react';
import type { Metadata } from 'next';
import { AuthShell } from '@/components/auth/AuthShell';
import { LoginForm } from '@/components/auth/LoginForm';

export const metadata: Metadata = { title: 'Iniciar sesión' };

export default function LoginPage() {
  return (
    <AuthShell title="Bienvenido" subtitle="Accede a tu panel de gestión de productos">
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
