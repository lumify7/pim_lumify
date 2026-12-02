import { Suspense } from 'react';
import type { Metadata } from 'next';
import { AuthShell } from '@/components/auth/AuthShell';
import { RegisterForm } from '@/components/auth/RegisterForm';

export const metadata: Metadata = {
  title: 'Crear cuenta',
  description: 'Crea tu cuenta de Lumify PIM y empieza tu periodo de prueba gratuito.',
  alternates: { canonical: '/registro' },
};

export default function RegisterPage() {
  return (
    <AuthShell title="Crea tu espacio" subtitle="Empieza tu periodo de prueba de Lumify PIM">
      <Suspense>
        <RegisterForm />
      </Suspense>
    </AuthShell>
  );
}
