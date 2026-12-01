import type { Metadata } from 'next';
import { requireUser } from '@/lib/auth';
import { FormulasReference } from '@/components/help/FormulasReference';

export const metadata: Metadata = { title: 'Fórmulas disponibles' };

export default async function FormulasPage() {
  await requireUser();
  return <FormulasReference />;
}
