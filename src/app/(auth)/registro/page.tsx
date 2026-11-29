import type { Metadata } from 'next';
import { AuthShell } from '@/components/auth/AuthShell';
import { RegisterForm } from '@/components/auth/RegisterForm';

export const metadata: Metadata = { title: 'Crear cuenta' };

export default function RegisterPage() {
  return (
    <AuthShell title="Crea tu espacio" subtitle="Empieza tu periodo de prueba de Lumify PIM">
      <RegisterForm />
    </AuthShell>
  );
}
