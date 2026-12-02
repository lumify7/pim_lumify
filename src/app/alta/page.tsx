import { Suspense } from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { AuthShell } from '@/components/auth/AuthShell';
import { CompleteSignup } from '@/components/auth/CompleteSignup';

export const metadata: Metadata = { title: 'Completa tu alta', robots: { index: false } };

/** Paso 2 del alta para quien creó la cuenta pero no completó el pago en Stripe. */
export default async function CompleteSignupPage() {
  await requireUser();
  const supabase = await createClient();
  const [{ data: required }, { data: overview }, { data: auth }] = await Promise.all([
    supabase.rpc('billing_setup_required'),
    supabase.rpc('billing_overview'),
    supabase.auth.getUser(),
  ]);
  if (!required) redirect('/dashboard');
  const canManage = Boolean((overview as { can_manage?: boolean } | null)?.can_manage);
  const selected = (auth.user?.user_metadata?.selected_plan as string | undefined) ?? null;

  return (
    <AuthShell title="Completa tu alta" subtitle="Añade los datos de facturación para empezar tu prueba gratuita">
      <Suspense>
        <CompleteSignup selectedPlan={selected} canManage={canManage} />
      </Suspense>
    </AuthShell>
  );
}
